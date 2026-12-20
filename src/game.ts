import * as THREE from 'three';
import { SoundEngine } from './audio';
import { EffectsManager } from './effects';
import { EnemyManager } from './enemies';
import { HostageSystem } from './hostages';
import { InputController } from './input';
import { LEVELS, WorldEnvironment } from './levels';
import { PlayerHelicopter } from './player';
import { AnimeRenderPipeline, setSceneOutlinesEnabled } from './toon';
import {
  GameState,
  GameStats,
  HELI_CAPACITY,
  HELI_STARTING_LIVES,
  Projectile,
  QualityLevel,
  QUALITY_PRESETS,
  WORLD_GROUND_Y,
} from './types';
import { GameUI } from './ui';

export class RotorRescueGame {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pipeline: AnimeRenderPipeline;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;

  private world: WorldEnvironment;
  private player: PlayerHelicopter;
  private hostages: HostageSystem;
  private enemies: EnemyManager;
  private effects: EffectsManager;
  private audio: SoundEngine;
  private input: InputController;
  private ui: GameUI;

  private projectiles: Projectile[] = [];
  private state: GameState = 'title';
  private levelIndex = 0;
  private lives = HELI_STARTING_LIVES;
  private respawnTimer = 0;
  private quality: QualityLevel = 'high';

  private cameraPos = new THREE.Vector3(160, 8, 25);
  private cameraLook = new THREE.Vector3(160, 5, 0);

  private lastTime = performance.now();
  private elapsed = 0;
  private fps = 60;
  private fpsFrames = 0;
  private fpsAccum = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      44,
      window.innerWidth / window.innerHeight,
      0.5,
      360
    );

    // Three-point anime sunlight + sky hemisphere fill
    this.hemiLight = new THREE.HemisphereLight(0xd9f0ff, 0x5c4738, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff2d1, 1.85);
    this.sunLight.position.set(45, 72, 34);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 190;
    const d = 48;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.pipeline = new AnimeRenderPipeline(this.renderer, this.scene, this.camera);
    this.world = new WorldEnvironment(this.scene, this.sunLight, this.hemiLight);
    this.player = new PlayerHelicopter();
    this.hostages = new HostageSystem();
    this.enemies = new EnemyManager();
    this.effects = new EffectsManager();
    this.audio = new SoundEngine();

    this.scene.add(
      this.world.group,
      this.hostages.group,
      this.enemies.group,
      this.player.group,
      this.effects.group
    );

    this.input = new InputController(
      () => this.audio.unlock(),
      () => {
        this.audio.unlock();
        this.audio.setMuted(!this.audio.muted);
        this.ui.updateMuteIcon(this.audio.muted);
      }
    );

    this.ui = new GameUI({
      onStartGame: (idx) => this.startCampaignAt(idx),
      onNextLevel: () => this.loadLevel(this.levelIndex + 1, false),
      onRetryLevel: () => this.loadLevel(this.levelIndex, true),
      onReturnTitle: () => this.enterTitleScreen(),
      onQualityChange: (q) => this.applyQuality(q),
      onToggleMute: () => {
        this.audio.unlock();
        this.audio.setMuted(!this.audio.muted);
        return this.audio.muted;
      },
      onPauseChange: (paused) => {
        if (this.state === 'playing' && paused) {
          this.state = 'paused';
          this.audio.updateRotor(false, 0);
        } else if (this.state === 'paused' && !paused) {
          this.state = 'playing';
        }
      },
      onUiClick: () => {
        this.audio.unlock();
        this.audio.playUiClick();
      },
    });

    const touch = this.ui.getTouchElements();
    this.input.bindTouchControls(
      touch.stickBase,
      touch.stickKnob,
      touch.fireBtn,
      touch.rotLeftBtn,
      touch.rotRightBtn,
      () => this.audio.unlock()
    );

    window.addEventListener('resize', () => this.onResize());
    this.onResize();
    this.enterTitleScreen();
    requestAnimationFrame((t) => this.loop(t));
  }

  private applyQuality(q: QualityLevel): void {
    this.quality = q;
    const preset = QUALITY_PRESETS[q];
    this.pipeline.setQuality(q);
    this.world.setQuality(q);
    this.effects.setQuality(q);
    this.sunLight.castShadow = preset.shadows;
    if (this.sunLight.shadow.mapSize.width !== preset.shadowMapSize) {
      this.sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    setSceneOutlinesEnabled(this.scene, preset.outlines);
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.pipeline.resize(w, h);
    if (this.state === 'playing') {
      this.ui.setState(this.state, this.getStats());
    }
  }

  private enterTitleScreen(): void {
    this.clearProjectiles();
    this.effects.clear();
    this.state = 'title';
    this.loadLevelVisuals(0);
    this.audio.updateRotor(false, 0);
    this.ui.setState('title', this.getStats());
  }

  private startCampaignAt(levelIdx: number): void {
    this.lives = HELI_STARTING_LIVES;
    this.loadLevel(levelIdx, true);
  }

  private loadLevelVisuals(idx: number): void {
    this.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, idx));
    const level = LEVELS[this.levelIndex];
    this.world.buildLevel(level);
    this.hostages.buildForLevel(level);
    this.enemies.buildForLevel(level);
    this.player.setWorldBounds(6, level.baseX + 8);
    this.player.setNightMode(level.isNight);
    this.player.resetAtBase(level.baseX);
    this.pipeline.setLevelGrading(
      level.gradeTint,
      level.gradeSaturation,
      level.gradeContrast,
      level.isNight
    );
    setSceneOutlinesEnabled(this.scene, QUALITY_PRESETS[this.quality].outlines);
  }

  private loadLevel(idx: number, resetLives: boolean): void {
    this.clearProjectiles();
    this.effects.clear();
    if (resetLives) this.lives = HELI_STARTING_LIVES;
    this.respawnTimer = 0;
    this.loadLevelVisuals(idx);
    this.state = 'playing';

    const level = LEVELS[this.levelIndex];
    this.cameraPos.set(level.baseX - 6, 8.5, 25);
    this.cameraLook.set(level.baseX - 4, 4.5, 0);

    this.ui.setState('playing', this.getStats());
    this.ui.updateHUD(this.getStats());
    this.ui.showBanner(`ZONE ${level.index + 1}: ${level.name.toUpperCase()} — RESCUE HOSTAGES`, 3200);
  }

  private clearProjectiles(): void {
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles = [];
  }

  private getStats(): GameStats {
    return {
      levelIndex: this.levelIndex,
      lives: this.lives,
      aboard: this.player.aboard,
      capacity: HELI_CAPACITY,
      saved: this.hostages.savedCount,
      lost: this.hostages.lostCount,
      killed: this.hostages.killedCount,
      totalHostages: this.hostages.totalHostages,
      hull: this.player.hull,
      maxHull: this.player.maxHull,
      facing: this.player.facing,
      fps: this.fps,
      timeElapsed: this.elapsed,
    };
  }

  private loop(now: number): void {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    // FPS tracking
    this.fpsFrames++;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.4) {
      this.fps = this.fpsFrames / this.fpsAccum;
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    const input = this.input.sample();
    if (input.pauseJustPressed && (this.state === 'playing' || this.state === 'paused')) {
      if (this.ui.isDialogOpen()) {
        this.ui.closeSettingsDialog();
      } else {
        this.ui.openSettingsDialog();
      }
    }

    if (this.state === 'title') {
      const centerX = 110;
      this.player.updateTitleFlyby(dt, this.elapsed, centerX);
      this.world.update(dt, this.player.position, centerX);
      this.camera.position.set(centerX + Math.sin(this.elapsed * 0.25) * 8, 9.5, 25);
      this.camera.lookAt(centerX, 6.2, 0);
      this.pipeline.render();
      return;
    }

    if (this.state === 'playing') {
      this.updatePlaying(dt, input);
    } else if (this.state === 'level_cleared' || this.state === 'victory') {
      this.world.update(dt, this.player.position, this.cameraPos.x);
      this.effects.update(dt);
    }

    this.pipeline.render();
  }

  private updatePlaying(dt: number, input: ReturnType<InputController['sample']>): void {
    const level = LEVELS[this.levelIndex];

    // Respawn countdown if helicopter was destroyed
    if (!this.player.alive) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        if (this.lives > 0) {
          this.player.resetAtBase(level.baseX);
          this.ui.showBanner(`REPLACEMENT CHOPPER LAUNCHED (${this.lives} LEFT)`, 2400);
        } else {
          this.state = 'game_over';
          this.audio.updateRotor(false, 0);
          this.ui.setState('game_over', this.getStats());
          return;
        }
      }
    }

    // Update helicopter
    this.player.update(dt, input, {
      onFire: (origin, dir, muzzlePos) => {
        this.audio.playCannon();
        const bulletMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 0.14, 0.14),
          new THREE.MeshBasicMaterial({ color: 0xfff394 })
        );
        bulletMesh.position.copy(origin);
        bulletMesh.rotation.z = Math.atan2(dir.y, dir.x);
        this.scene.add(bulletMesh);
        this.projectiles.push({
          mesh: bulletMesh,
          position: origin,
          velocity: dir.multiplyScalar(54),
          fromPlayer: true,
          kind: 'bullet',
          damage: 14,
          life: 1.5,
          gravity: 0,
          smokeTimer: 0,
        });
        const faceSign = this.player.facing === 'left' ? -1 : 1;
        this.effects.spawnShellCasing(muzzlePos, faceSign);
      },
      onHardLanding: (impactSpeed, pos) => {
        this.audio.playWarning();
        this.effects.addCameraShake(pos, this.cameraPos, 0.45);
        const crushed = this.hostages.damageHostagesInRadius(pos, 2.2, {
          onCompoundOpened: () => {},
          onHostageBoarded: () => {},
          onHostageRescued: () => {},
          onHostageKilled: () => {},
        });
        if (crushed > 0) {
          this.ui.showBanner(`HARD LANDING! ${crushed} HOSTAGE(S) CRUSHED`, 2400);
        } else if (impactSpeed > 8.5) {
          this.ui.showBanner('HARD LANDING — WATCH DESCENT SPEED!', 1800);
        }
      },
      onDestroyed: (pos) => {
        this.lives = Math.max(0, this.lives - 1);
        const lostNow = this.hostages.loseAboardHostages();
        this.player.aboard = 0;
        this.effects.spawnExplosion(pos, 1.8, this.cameraPos);
        this.audio.playExplosion(1.6);
        this.respawnTimer = 2.4;
        if (lostNow > 0) {
          this.ui.showBanner(`CHOPPER DOWN — ${lostNow} HOSTAGES LOST`, 2600);
        } else {
          this.ui.showBanner('CHOPPER DESTROYED!', 2200);
        }
      },
      onDownwash: (groundPos, intensity) => {
        this.effects.spawnDownwash(groundPos, level.downwashColor, intensity);
      },
    });

    // Update rotor sound
    const speedNorm = Math.min(1, this.player.velocity.length() / 22);
    this.audio.updateRotor(this.player.alive, speedNorm);

    // Update hostages & compounds
    const hostageCallbacks = {
      onCompoundOpened: (pos: THREE.Vector3) => {
        this.effects.spawnExplosion(pos, 1.15, this.cameraPos);
        this.audio.playExplosion(1.0);
        this.ui.showBanner('COMPOUND BREACHED — LAND NEARBY TO EXTRACT!', 2600);
      },
      onHostageBoarded: () => {
        this.audio.playBoarded();
      },
      onHostageRescued: () => {
        this.audio.playRescued();
      },
      onHostageKilled: (pos: THREE.Vector3) => {
        this.effects.spawnSmokePuff(pos, 0xff6b6b, 0.25, 0.5);
      },
    };
    this.player.aboard = this.hostages.update(
      dt,
      this.player.position,
      this.player.landed,
      this.player.alive,
      HELI_CAPACITY,
      hostageCallbacks
    );

    // Update enemies
    this.enemies.update(dt, this.player.position, this.player.alive, {
      onFireProjectile: (proj) => {
        this.scene.add(proj.mesh);
        this.projectiles.push(proj);
        this.audio.playEnemyShot();
      },
      onEnemyDestroyed: (pos, type) => {
        this.effects.spawnExplosion(pos, type === 'tank' || type === 'jet' ? 1.4 : 1.1, this.cameraPos);
        this.audio.playExplosion(1.1);
      },
      onJetContrail: (pos) => {
        this.effects.spawnSmokePuff(pos, 0xf2f7ff, 0.22, 0.9);
      },
    });

    // Update projectiles & collisions
    this.updateProjectiles(dt, hostageCallbacks);

    // Update environment & VFX
    this.effects.update(dt);
    this.world.update(dt, this.player.position, this.cameraPos.x);

    // Keep shadow camera centered around player for crisp shadows
    this.sunLight.position.set(this.player.position.x + 28, 62, 32);
    this.sunLight.target.position.set(this.player.position.x, 0, 0);
    this.sunLight.target.updateMatrixWorld();

    // Smooth side-scrolling 2.5D camera with subtle lead & proximity shake
    const leadX =
      this.player.facing === 'left' ? -5.5 : this.player.facing === 'right' ? 5.5 : 0;
    const targetCamX = THREE.MathUtils.clamp(
      this.player.position.x + leadX,
      14,
      level.baseX + 6
    );
    const targetCamY = THREE.MathUtils.clamp(6.8 + this.player.position.y * 0.26, 7.2, 14.5);

    this.cameraPos.x = THREE.MathUtils.lerp(this.cameraPos.x, targetCamX, 1 - Math.exp(-5.2 * dt));
    this.cameraPos.y = THREE.MathUtils.lerp(this.cameraPos.y, targetCamY, 1 - Math.exp(-4.5 * dt));

    const shake = this.effects.getCameraShakeOffset(dt);
    this.camera.position.set(this.cameraPos.x + shake.x, this.cameraPos.y + shake.y, 25.5);

    this.cameraLook.x = THREE.MathUtils.lerp(
      this.cameraLook.x,
      this.cameraPos.x + leadX * 0.15,
      1 - Math.exp(-6 * dt)
    );
    this.cameraLook.y = THREE.MathUtils.lerp(
      this.cameraLook.y,
      Math.max(3.8, this.player.position.y * 0.48),
      1 - Math.exp(-5 * dt)
    );
    this.camera.lookAt(this.cameraLook.x, this.cameraLook.y, 0);

    // Update HUD
    this.ui.updateHUD(this.getStats());

    // Check if all hostages in level have been accounted for (rescued, lost, or killed)
    if (this.hostages.isLevelResolved()) {
      this.audio.updateRotor(false, 0);
      if (this.levelIndex >= LEVELS.length - 1) {
        this.state = 'victory';
      } else {
        this.state = 'level_cleared';
      }
      this.ui.setState(this.state, this.getStats());
    }
  }

  private updateProjectiles(
    dt: number,
    hostageCallbacks: {
      onCompoundOpened: (pos: THREE.Vector3) => void;
      onHostageBoarded: () => void;
      onHostageRescued: () => void;
      onHostageKilled: (pos: THREE.Vector3) => void;
    }
  ): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      p.velocity.y -= p.gravity * dt;
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      if (p.kind === 'missile') {
        p.smokeTimer -= dt;
        if (p.smokeTimer <= 0) {
          p.smokeTimer = 0.04;
          this.effects.spawnSmokePuff(p.position, 0xdbe2eb, 0.18, 0.5);
        }
      }

      // Ground impact
      if (p.position.y <= WORLD_GROUND_Y + 0.1) {
        if (p.kind === 'shell' || p.kind === 'missile') {
          this.effects.spawnExplosion(p.position, 0.72, this.cameraPos);
          this.audio.playExplosion(0.6);
          this.hostages.damageHostagesInRadius(p.position, 2.3, hostageCallbacks);
        } else {
          this.effects.spawnSmokePuff(p.position, 0xc9b59c, 0.2, 0.35);
          if (!p.fromPlayer) {
            this.hostages.damageHostagesInRadius(p.position, 1.0, hostageCallbacks);
          }
        }
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.fromPlayer) {
        // Check compound gate hit
        if (this.hostages.hitCompoundAt(p.position, p.damage, hostageCallbacks)) {
          this.effects.spawnSmokePuff(p.position, 0xffd166, 0.24, 0.3);
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          continue;
        }
        // Check enemy hit
        if (
          this.enemies.hitEnemyAt(p.position, p.damage, {
            onFireProjectile: () => {},
            onEnemyDestroyed: (pos, type) => {
              this.effects.spawnExplosion(pos, type === 'tank' || type === 'jet' ? 1.4 : 1.1, this.cameraPos);
              this.audio.playExplosion(1.1);
            },
            onJetContrail: () => {},
          })
        ) {
          this.effects.spawnSmokePuff(p.position, 0xffe066, 0.22, 0.25);
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
          continue;
        }
      } else {
        // Enemy projectile vs player helicopter
        if (this.player.alive) {
          const dx = p.position.x - this.player.position.x;
          const dy = p.position.y - this.player.position.y;
          if (dx * dx + dy * dy < 3.4) {
            this.effects.spawnExplosion(p.position, 0.65, this.cameraPos);
            this.audio.playExplosion(0.55);
            this.player.takeDamage(p.damage, {
              onFire: () => {},
              onHardLanding: () => {},
              onDestroyed: (pos) => {
                this.lives = Math.max(0, this.lives - 1);
                const lostNow = this.hostages.loseAboardHostages();
                this.player.aboard = 0;
                this.effects.spawnExplosion(pos, 1.8, this.cameraPos);
                this.audio.playExplosion(1.6);
                this.respawnTimer = 2.4;
                this.ui.showBanner(
                  lostNow > 0 ? `CHOPPER DOWN — ${lostNow} HOSTAGES LOST` : 'CHOPPER DESTROYED!',
                  2400
                );
              },
              onDownwash: () => {},
            });
            this.scene.remove(p.mesh);
            this.projectiles.splice(i, 1);
            continue;
          }
        }
      }
    }
  }
}
