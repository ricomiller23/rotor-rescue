import * as THREE from 'three';
import { createToonMaterial } from './toon';
import { QualityLevel, QUALITY_PRESETS, WORLD_GROUND_Y } from './types';

interface Particle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  scaleStart: number;
  scaleEnd: number;
  fadeOut: boolean;
  bounceGround: boolean;
}

interface ScorchMark {
  mesh: THREE.Mesh;
  life: number;
}

export class EffectsManager {
  public readonly group = new THREE.Group();
  private particles: Particle[] = [];
  private scorches: ScorchMark[] = [];
  private quality: QualityLevel = 'high';
  private shakeIntensity = 0;

  // Shared geometries for high FPS
  private sphereGeo = new THREE.SphereGeometry(1, 8, 6);
  private boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private casingGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.14, 5);
  private scorchGeo = new THREE.CircleGeometry(1.5, 14);

  public setQuality(q: QualityLevel): void {
    this.quality = q;
  }

  public addCameraShake(worldPos: THREE.Vector3, cameraPos: THREE.Vector3, power: number): void {
    const dist = Math.max(4, worldPos.distanceTo(cameraPos));
    const scaled = (power * 18) / dist;
    this.shakeIntensity = Math.min(1.6, this.shakeIntensity + scaled);
  }

  public getCameraShakeOffset(dt: number): THREE.Vector3 {
    if (this.shakeIntensity <= 0.002) {
      this.shakeIntensity = 0;
      return new THREE.Vector3();
    }
    const offset = new THREE.Vector3(
      (Math.random() - 0.5) * 2 * this.shakeIntensity,
      (Math.random() - 0.5) * 2 * this.shakeIntensity,
      0
    );
    this.shakeIntensity *= Math.exp(-9.5 * dt);
    return offset;
  }

  public spawnShellCasing(pos: THREE.Vector3, facingDirX: number): void {
    const scale = QUALITY_PRESETS[this.quality].particleScale;
    if (Math.random() > scale) return;

    const mat = new THREE.MeshBasicMaterial({ color: 0xf4c542 });
    const mesh = new THREE.Mesh(this.casingGeo, mat);
    mesh.position.copy(pos);
    this.group.add(mesh);

    this.particles.push({
      mesh,
      velocity: new THREE.Vector3(
        -facingDirX * (1.8 + Math.random() * 2.2) + (Math.random() - 0.5),
        2.5 + Math.random() * 2.2,
        1.2 + Math.random() * 1.4
      ),
      rotVel: new THREE.Vector3(14, 18, 12),
      life: 1.4,
      maxLife: 1.4,
      gravity: 16,
      scaleStart: 1,
      scaleEnd: 0.9,
      fadeOut: false,
      bounceGround: true,
    });
  }

  public spawnDownwash(groundPos: THREE.Vector3, colorHex: string, intensity: number): void {
    const count = Math.max(1, Math.round(3 * intensity * QUALITY_PRESETS[this.quality].particleScale));
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.52 * intensity,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sphereGeo, mat);
      const side = Math.random() < 0.5 ? -1 : 1;
      mesh.position.set(
        groundPos.x + (Math.random() - 0.5) * 2.4,
        WORLD_GROUND_Y + 0.15,
        (Math.random() - 0.5) * 1.8
      );
      this.group.add(mesh);

      this.particles.push({
        mesh,
        velocity: new THREE.Vector3(
          side * (4.5 + Math.random() * 6.5) * intensity,
          0.9 + Math.random() * 1.8 * intensity,
          (Math.random() - 0.5) * 2.2
        ),
        rotVel: new THREE.Vector3(),
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        gravity: 2.2,
        scaleStart: 0.18 + intensity * 0.16,
        scaleEnd: 0.55 + intensity * 0.35,
        fadeOut: true,
        bounceGround: false,
      });
    }
  }

  public spawnSmokePuff(pos: THREE.Vector3, color = 0xdadfe6, size = 0.28, life = 0.65): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sphereGeo, mat);
    mesh.position.copy(pos);
    this.group.add(mesh);

    this.particles.push({
      mesh,
      velocity: new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.8 + Math.random() * 0.6, (Math.random() - 0.5) * 0.5),
      rotVel: new THREE.Vector3(),
      life,
      maxLife: life,
      gravity: -0.6,
      scaleStart: size,
      scaleEnd: size * 2.5,
      fadeOut: true,
      bounceGround: false,
    });
  }

  /**
   * Multi-stage anime explosion:
   * 1. Blinding white flash sphere
   * 2. Cel-shaded expanding fireball spheres
   * 3. Flying 3D debris chunks
   * 4. Rising dark smoke column
   * 5. Persistent ground scorch mark (if near ground)
   */
  public spawnExplosion(pos: THREE.Vector3, scale = 1.0, cameraPos?: THREE.Vector3): void {
    const pScale = QUALITY_PRESETS[this.quality].particleScale;

    if (cameraPos) {
      this.addCameraShake(pos, cameraPos, 0.85 * scale);
    }

    // Stage 1: Blinding flash sphere
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
    });
    const flash = new THREE.Mesh(this.sphereGeo, flashMat);
    flash.position.copy(pos);
    this.group.add(flash);
    this.particles.push({
      mesh: flash,
      velocity: new THREE.Vector3(),
      rotVel: new THREE.Vector3(),
      life: 0.14,
      maxLife: 0.14,
      gravity: 0,
      scaleStart: 0.6 * scale,
      scaleEnd: 2.3 * scale,
      fadeOut: true,
      bounceGround: false,
    });

    // Stage 2: Cel-shaded fireball clusters
    const fireCount = Math.max(3, Math.round(7 * pScale));
    const fireColors = [0xffe066, 0xff8c2b, 0xe84118];
    for (let i = 0; i < fireCount; i++) {
      const mat = createToonMaterial({
        color: fireColors[i % fireColors.length],
        bands: 3,
        emissive: fireColors[i % fireColors.length],
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.95,
        rimStrength: 0,
      });
      const mesh = new THREE.Mesh(this.sphereGeo, mat);
      mesh.position.copy(pos).add(
        new THREE.Vector3(
          (Math.random() - 0.5) * 0.9 * scale,
          (Math.random() - 0.3) * 0.9 * scale,
          (Math.random() - 0.5) * 0.7 * scale
        )
      );
      this.group.add(mesh);
      this.particles.push({
        mesh,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 5 * scale,
          1.5 + Math.random() * 4.5 * scale,
          (Math.random() - 0.5) * 3 * scale
        ),
        rotVel: new THREE.Vector3(),
        life: 0.38 + Math.random() * 0.28,
        maxLife: 0.66,
        gravity: -2.2,
        scaleStart: 0.45 * scale,
        scaleEnd: 1.55 * scale,
        fadeOut: true,
        bounceGround: false,
      });
    }

    // Stage 3: Flying 3D debris chunks
    const debrisCount = Math.max(4, Math.round(10 * pScale));
    for (let i = 0; i < debrisCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x26262d : 0x5c4b3c,
      });
      const mesh = new THREE.Mesh(this.boxGeo, mat);
      mesh.position.copy(pos);
      this.group.add(mesh);
      this.particles.push({
        mesh,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 14 * scale,
          5 + Math.random() * 11 * scale,
          (Math.random() - 0.5) * 6 * scale
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18
        ),
        life: 1.0 + Math.random() * 0.6,
        maxLife: 1.6,
        gravity: 22,
        scaleStart: (0.14 + Math.random() * 0.22) * scale,
        scaleEnd: 0.04,
        fadeOut: false,
        bounceGround: true,
      });
    }

    // Stage 4: Rising dark smoke column
    const smokeCount = Math.max(3, Math.round(6 * pScale));
    for (let i = 0; i < smokeCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x2b2d34 : 0x454952,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sphereGeo, mat);
      mesh.position.set(
        pos.x + (Math.random() - 0.5) * 1.1 * scale,
        pos.y + 0.4 * scale,
        (Math.random() - 0.5) * 0.6
      );
      this.group.add(mesh);
      this.particles.push({
        mesh,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 1.5,
          2.6 + Math.random() * 2.8,
          (Math.random() - 0.5) * 0.8
        ),
        rotVel: new THREE.Vector3(),
        life: 1.1 + Math.random() * 0.7,
        maxLife: 1.8,
        gravity: -0.9,
        scaleStart: 0.45 * scale,
        scaleEnd: 1.95 * scale,
        fadeOut: true,
        bounceGround: false,
      });
    }

    // Stage 5: Ground scorch mark
    if (pos.y < WORLD_GROUND_Y + 3.2) {
      const scorchMat = new THREE.MeshBasicMaterial({
        color: 0x161414,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const scorch = new THREE.Mesh(this.scorchGeo, scorchMat);
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.set(pos.x, WORLD_GROUND_Y + 0.04, (Math.random() - 0.5) * 0.4);
      scorch.scale.setScalar(scale * (0.85 + Math.random() * 0.45));
      this.group.add(scorch);
      this.scorches.push({ mesh: scorch, life: 22 });
      if (this.scorches.length > 24) {
        const old = this.scorches.shift()!;
        this.group.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
    }
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.velocity.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      if (p.bounceGround && p.mesh.position.y < WORLD_GROUND_Y + 0.08) {
        p.mesh.position.y = WORLD_GROUND_Y + 0.08;
        p.velocity.y = Math.abs(p.velocity.y) * 0.42;
        p.velocity.x *= 0.65;
        p.velocity.z *= 0.65;
      }
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;

      const t = 1 - p.life / p.maxLife;
      const s = THREE.MathUtils.lerp(p.scaleStart, p.scaleEnd, t);
      p.mesh.scale.setScalar(Math.max(0.01, s));

      if (p.fadeOut) {
        const mat = p.mesh.material as THREE.MeshBasicMaterial | THREE.MeshToonMaterial;
        mat.opacity = Math.max(0, (1 - t) * 0.9);
      }
    }

    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const s = this.scorches[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.group.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.scorches.splice(i, 1);
      } else if (s.life < 4) {
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = (s.life / 4) * 0.65;
      }
    }
  }

  public clear(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
    for (const s of this.scorches) {
      this.group.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.scorches = [];
    this.shakeIntensity = 0;
  }
}
