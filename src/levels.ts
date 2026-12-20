import * as THREE from 'three';
import { addInkOutline, createToonMaterial } from './toon';
import { LevelConfig, QualityLevel, QUALITY_PRESETS, WORLD_GROUND_Y } from './types';

export const LEVELS: LevelConfig[] = [
  {
    id: 'desert',
    index: 0,
    name: 'Desert Canyon',
    subtitle: 'Red-rock mesas • Armored patrols & flak jeeps',
    worldWidth: 220,
    baseX: 192,
    compoundXs: [32, 74, 114, 152],
    hostagesPerCompound: [12, 14, 14, 16],
    enemyTypes: ['tank', 'jeep'],
    maxTanks: 3,
    maxJeeps: 2,
    jetInterval: 999,
    droneInterval: 999,
    skyTopDay: '#2b6cb0',
    skyHorizonDay: '#f6c28b',
    skyTopDusk: '#2d2352',
    skyHorizonDusk: '#e8744f',
    fogColorDay: '#ecc498',
    fogColorDusk: '#bd6c5a',
    sunColorDay: '#fff2d1',
    sunColorDusk: '#ff9659',
    groundColor: '#c98a55',
    groundAccent: '#9b5c34',
    downwashColor: '#e0b37a',
    isNight: false,
    weather: 'none',
    gradeTint: [1.04, 1.0, 0.94],
    gradeSaturation: 1.15,
    gradeContrast: 1.06,
  },
  {
    id: 'snow',
    index: 1,
    name: 'Mountain Valley',
    subtitle: 'Alpine snowfall • Interceptor jets join the defense',
    worldWidth: 230,
    baseX: 202,
    compoundXs: [30, 74, 118, 160],
    hostagesPerCompound: [14, 14, 15, 16],
    enemyTypes: ['tank', 'jeep', 'jet'],
    maxTanks: 3,
    maxJeeps: 3,
    jetInterval: 16,
    droneInterval: 999,
    skyTopDay: '#355c8c',
    skyHorizonDay: '#cfe5f5',
    skyTopDusk: '#1f2b4d',
    skyHorizonDusk: '#d99aa8',
    fogColorDay: '#c7dced',
    fogColorDusk: '#9aa0bd',
    sunColorDay: '#eef7ff',
    sunColorDusk: '#ffbfa8',
    groundColor: '#e4eef5',
    groundAccent: '#9eb6c9',
    downwashColor: '#f5fbff',
    isNight: false,
    weather: 'snow',
    gradeTint: [0.96, 1.01, 1.06],
    gradeSaturation: 1.08,
    gradeContrast: 1.05,
  },
  {
    id: 'night_city',
    index: 2,
    name: 'Coastal City at Night',
    subtitle: 'Harbor searchlights • Attack drones deployed',
    worldWidth: 235,
    baseX: 206,
    compoundXs: [28, 72, 118, 164],
    hostagesPerCompound: [14, 15, 15, 16],
    enemyTypes: ['tank', 'jeep', 'jet', 'drone'],
    maxTanks: 3,
    maxJeeps: 3,
    jetInterval: 15,
    droneInterval: 13,
    skyTopDay: '#0b1026',
    skyHorizonDay: '#20335c',
    skyTopDusk: '#080c1c',
    skyHorizonDusk: '#36244f',
    fogColorDay: '#182542',
    fogColorDusk: '#1a1936',
    sunColorDay: '#9ec5ff',
    sunColorDusk: '#c7a4ff',
    groundColor: '#3b4252',
    groundAccent: '#262b36',
    downwashColor: '#7fb3d5',
    waterLevel: -0.35,
    isNight: true,
    weather: 'none',
    gradeTint: [0.94, 0.98, 1.08],
    gradeSaturation: 1.18,
    gradeContrast: 1.1,
  },
  {
    id: 'jungle',
    index: 3,
    name: 'Jungle River',
    subtitle: 'Monsoon rain • Full combined-arms air defense',
    worldWidth: 245,
    baseX: 214,
    compoundXs: [28, 74, 122, 170],
    hostagesPerCompound: [15, 16, 16, 16],
    enemyTypes: ['tank', 'jeep', 'jet', 'drone'],
    maxTanks: 4,
    maxJeeps: 3,
    jetInterval: 13,
    droneInterval: 11,
    skyTopDay: '#215c63',
    skyHorizonDay: '#9ad1b8',
    skyTopDusk: '#1b2c3d',
    skyHorizonDusk: '#cc7a5e',
    fogColorDay: '#8ac2ad',
    fogColorDusk: '#6e6a68',
    sunColorDay: '#e8ffe6',
    sunColorDusk: '#ffa870',
    groundColor: '#4b6e3c',
    groundAccent: '#2f4d26',
    downwashColor: '#98d9c8',
    waterLevel: -0.3,
    isNight: false,
    weather: 'rain',
    gradeTint: [0.97, 1.05, 0.96],
    gradeSaturation: 1.18,
    gradeContrast: 1.07,
  },
];

interface CloudItem {
  group: THREE.Group;
  speed: number;
  baseY: number;
  phase: number;
}

interface BirdItem {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  velocity: THREE.Vector3;
  baseY: number;
  phase: number;
  scaredTimer: number;
}

interface GrassItem {
  mesh: THREE.Mesh;
  x: number;
  baseRotZ: number;
  phase: number;
}

interface SwayItem {
  mesh: THREE.Object3D;
  phase: number;
  amp: number;
}

export class WorldEnvironment {
  public readonly group = new THREE.Group();
  private skyMesh!: THREE.Mesh;
  private skyUniforms = {
    uTopColor: { value: new THREE.Color('#2b6cb0') },
    uHorizonColor: { value: new THREE.Color('#f6c28b') },
  };
  private clouds: CloudItem[] = [];
  private birds: BirdItem[] = [];
  private grassBlades: GrassItem[] = [];
  private swayTrees: SwayItem[] = [];
  private searchlights: { mesh: THREE.Mesh; baseAngle: number; speed: number; phase: number }[] = [];
  private waterMesh: THREE.Mesh | null = null;
  private weatherPoints: THREE.Points | null = null;
  private weatherVelocities: Float32Array | null = null;

  private level: LevelConfig = LEVELS[0];
  private quality: QualityLevel = 'high';
  private elapsed = 0;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private scene: THREE.Scene;

  constructor(
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight
  ) {
    this.scene = scene;
    this.sunLight = sunLight;
    this.hemiLight = hemiLight;
    this.buildSkyBackdrop();
  }

  private buildSkyBackdrop(): void {
    const skyGeo = new THREE.PlaneGeometry(520, 220);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        varying vec2 vUv;
        void main() {
          // Painterly anime stepped-soft sky gradient
          float h = smoothstep(0.18, 0.92, vUv.y);
          float band = floor(h * 14.0) / 14.0;
          float mixVal = mix(h, band, 0.28);
          vec3 col = mix(uHorizonColor, uTopColor, mixVal);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      depthWrite: false,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.position.set(100, 42, -95);
    this.group.add(this.skyMesh);
  }

  public setQuality(q: QualityLevel): void {
    this.quality = q;
    this.rebuildWeather();
  }

  public buildLevel(level: LevelConfig): void {
    this.level = level;
    this.elapsed = 0;

    // Remove previous level props (keep skyMesh)
    for (let i = this.group.children.length - 1; i >= 0; i--) {
      const child = this.group.children[i];
      if (child !== this.skyMesh) {
        this.group.remove(child);
      }
    }
    this.clouds = [];
    this.birds = [];
    this.grassBlades = [];
    this.swayTrees = [];
    this.searchlights = [];
    this.waterMesh = null;
    this.weatherPoints = null;

    this.scene.fog = new THREE.Fog(level.fogColorDay, 42, 145);
    this.skyUniforms.uTopColor.value.set(level.skyTopDay);
    this.skyUniforms.uHorizonColor.value.set(level.skyHorizonDay);
    this.sunLight.color.set(level.sunColorDay);
    this.sunLight.intensity = level.isNight ? 0.95 : 1.85;
    this.hemiLight.intensity = level.isNight ? 0.55 : 0.95;

    const w = level.worldWidth;

    // Main playable ground strip
    const groundMat = createToonMaterial({ color: level.groundColor, bands: 3, rimStrength: 0.08 });
    const ground = new THREE.Mesh(new THREE.BoxGeometry(w + 120, 4, 18), groundMat);
    ground.position.set(w * 0.5, WORLD_GROUND_Y - 2, -2);
    ground.receiveShadow = true;
    this.group.add(ground);

    // Subtle road/track along playable corridor
    const roadMat = createToonMaterial({ color: level.groundAccent, bands: 3, rimStrength: 0 });
    const road = new THREE.Mesh(new THREE.BoxGeometry(w + 40, 0.08, 3.6), roadMat);
    road.position.set(w * 0.5, WORLD_GROUND_Y + 0.02, 0);
    road.receiveShadow = true;
    this.group.add(road);

    // Animated water plane for Coastal City & Jungle River
    if (level.waterLevel !== undefined) {
      const waterGeo = new THREE.PlaneGeometry(w + 140, 56, 64, 8);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = createToonMaterial({
        color: level.id === 'night_city' ? 0x163159 : 0x2b7a78,
        bands: 3,
        rimColor: 0x8be9fd,
        rimStrength: 0.35,
        transparent: true,
        opacity: 0.88,
      });
      this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
      this.waterMesh.position.set(w * 0.5, level.waterLevel, -26);
      this.group.add(this.waterMesh);
    }

    // Parallax Layer 1 (Far Mountains / Distant Skyline, z = -58)
    this.buildParallaxFar(level, w);
    // Parallax Layer 2 (Mid Hills / Ridges / Mid Buildings, z = -30)
    this.buildParallaxMid(level, w);
    // Parallax Layer 3 (Near Trees / Structures / Streetlights, z = -9)
    this.buildParallaxNear(level, w);
    // Parallax Layer 4 (Foreground Grass & Rubble Silhouettes, z = +4.6)
    this.buildForeground(level, w);
    // Big painterly cumulus clouds
    this.buildClouds(level, w);
    // Flocks of birds that scatter when helicopter flies near
    this.buildBirds(w);
    // Weather particles (snow / rain)
    this.rebuildWeather();
  }

  private buildParallaxFar(level: LevelConfig, w: number): void {
    const color =
      level.id === 'desert'
        ? 0xb56d57
        : level.id === 'snow'
          ? 0x7c97b8
          : level.id === 'night_city'
            ? 0x16203a
            : 0x38665e;
    const mat = createToonMaterial({ color, bands: 3, rimStrength: 0.12 });

    for (let x = -40; x < w + 80; x += 18) {
      if (level.id === 'night_city') {
        const h = 14 + Math.random() * 24;
        const b = new THREE.Mesh(new THREE.BoxGeometry(8 + Math.random() * 6, h, 8), mat);
        b.position.set(x, h * 0.5 - 2, -58 + Math.random() * 6);
        this.group.add(b);
        // Lit windows strip
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(5.5, h * 0.65, 0.3),
          new THREE.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xffd166 : 0x64dfdf })
        );
        win.position.set(x, h * 0.55 - 2, b.position.z + 4.1);
        this.group.add(win);
      } else if (level.id === 'desert') {
        // Flat-topped mesas
        const h = 14 + Math.random() * 18;
        const mesa = new THREE.Mesh(new THREE.CylinderGeometry(6 + Math.random() * 5, 11 + Math.random() * 5, h, 6), mat);
        mesa.position.set(x, h * 0.5 - 2, -58 + Math.random() * 8);
        this.group.add(mesa);
      } else {
        // Alpine or jungle mountain peaks
        const h = 18 + Math.random() * 24;
        const peak = new THREE.Mesh(new THREE.ConeGeometry(13 + Math.random() * 6, h, 5), mat);
        peak.position.set(x, h * 0.5 - 2, -58 + Math.random() * 8);
        this.group.add(peak);
        if (level.id === 'snow') {
          const cap = new THREE.Mesh(
            new THREE.ConeGeometry(5.2, h * 0.36, 5),
            createToonMaterial({ color: 0xf0f6fc, bands: 3, rimStrength: 0.2 })
          );
          cap.position.set(x, h * 0.82 - 2, peak.position.z);
          this.group.add(cap);
        }
      }
    }
  }

  private buildParallaxMid(level: LevelConfig, w: number): void {
    const color =
      level.id === 'desert'
        ? 0xc47747
        : level.id === 'snow'
          ? 0x99b3cc
          : level.id === 'night_city'
            ? 0x22304d
            : 0x3b6e4c;
    const mat = createToonMaterial({ color, bands: 3, rimStrength: 0.16 });

    for (let x = -30; x < w + 60; x += 15) {
      if (level.id === 'night_city') {
        const h = 8 + Math.random() * 14;
        const b = new THREE.Mesh(new THREE.BoxGeometry(6.5, h, 6.5), mat);
        b.position.set(x, h * 0.5 - 1, -30 + Math.random() * 5);
        addInkOutline(b, 0.06);
        this.group.add(b);
      } else {
        const h = 7 + Math.random() * 10;
        const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(6.5 + Math.random() * 3.5, 0), mat);
        hill.scale.set(1.5, h / 8, 0.9);
        hill.position.set(x, h * 0.35 - 1.5, -30 + Math.random() * 5);
        this.group.add(hill);
      }
    }
  }

  private buildParallaxNear(level: LevelConfig, w: number): void {
    const trunkMat = createToonMaterial({ color: 0x5c4033, bands: 3 });
    const leafColor =
      level.id === 'desert'
        ? 0x6b8c42
        : level.id === 'snow'
          ? 0x2d5948
          : level.id === 'night_city'
            ? 0x384661
            : 0x2f8a48;
    const leafMat = createToonMaterial({ color: leafColor, bands: 3, rimStrength: 0.25 });

    for (let x = -15; x < w + 35; x += 8.5) {
      // Avoid crowding directly behind compounds
      if (level.compoundXs.some((cx) => Math.abs(cx - x) < 5.2)) continue;
      if (Math.abs(level.baseX - x) < 12) continue;

      const z = -7.5 - Math.random() * 5.5;
      if (level.id === 'night_city') {
        // City harbor lamp post + occasional sweeping searchlight
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.2, 6), trunkMat);
        pole.position.set(x, 2.6, z);
        const lamp = new THREE.Mesh(
          new THREE.SphereGeometry(0.32, 6, 6),
          new THREE.MeshBasicMaterial({ color: 0xffd97d })
        );
        lamp.position.set(x, 5.3, z);
        this.group.add(pole, lamp);

        if (Math.floor(x) % 34 === 0) {
          const coneGeo = new THREE.ConeGeometry(2.8, 34, 12, 1, true);
          coneGeo.translate(0, 17, 0);
          const beam = new THREE.Mesh(
            coneGeo,
            new THREE.MeshBasicMaterial({
              color: 0xb8dcff,
              transparent: true,
              opacity: 0.14,
              side: THREE.DoubleSide,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            })
          );
          beam.position.set(x, 0.5, z - 2);
          this.group.add(beam);
          this.searchlights.push({
            mesh: beam,
            baseAngle: (Math.random() - 0.5) * 0.4,
            speed: 0.65 + Math.random() * 0.55,
            phase: Math.random() * Math.PI * 2,
          });
        }
      } else if (level.id === 'desert') {
        // Saguaro cactus or canyon boulder
        if (Math.random() < 0.55) {
          const cactus = new THREE.Group();
          cactus.position.set(x, 0, z);
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 3.2, 7), leafMat);
          stem.position.y = 1.6;
          addInkOutline(stem, 0.035);
          cactus.add(stem);
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 1.3, 6), leafMat);
          arm.position.set(0.55, 2.0, 0);
          arm.rotation.z = -0.5;
          cactus.add(arm);
          this.group.add(cactus);
          this.swayTrees.push({ mesh: cactus, phase: Math.random() * 6, amp: 0.025 });
        } else {
          const rock = new THREE.Mesh(
            new THREE.DodecahedronGeometry(1.4 + Math.random() * 1.1, 0),
            createToonMaterial({ color: 0xa85f3b, bands: 3 })
          );
          rock.position.set(x, 0.8, z);
          addInkOutline(rock, 0.04);
          this.group.add(rock);
        }
      } else {
        // Pine or tropical palm tree
        const tree = new THREE.Group();
        tree.position.set(x, 0, z);
        const h = 3.2 + Math.random() * 2.2;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, h, 6), trunkMat);
        trunk.position.y = h * 0.5;
        tree.add(trunk);

        const crown = new THREE.Mesh(
          level.id === 'snow' ? new THREE.ConeGeometry(1.9, 4.2, 7) : new THREE.DodecahedronGeometry(1.8, 0),
          leafMat
        );
        crown.position.y = h + 1.1;
        addInkOutline(crown, 0.045);
        tree.add(crown);

        this.group.add(tree);
        this.swayTrees.push({ mesh: tree, phase: Math.random() * 6, amp: 0.055 });
      }
    }
  }

  private buildForeground(level: LevelConfig, w: number): void {
    const grassColor =
      level.id === 'desert'
        ? 0x99793a
        : level.id === 'snow'
          ? 0xd2e2ed
          : level.id === 'night_city'
            ? 0x262e3d
            : 0x358c44;
    const grassMat = createToonMaterial({ color: grassColor, bands: 3, side: THREE.DoubleSide });
    const bladeGeo = new THREE.ConeGeometry(0.18, 1.05, 4);
    bladeGeo.translate(0, 0.52, 0);

    for (let x = -10; x < w + 25; x += 2.2) {
      const z = Math.random() < 0.65 ? 2.4 + Math.random() * 2.2 : -2.6 - Math.random() * 1.6;
      const blade = new THREE.Mesh(bladeGeo, grassMat);
      blade.position.set(x, WORLD_GROUND_Y, z);
      blade.scale.set(0.8 + Math.random() * 0.7, 0.7 + Math.random() * 0.9, 1);
      const baseRotZ = (Math.random() - 0.5) * 0.25;
      blade.rotation.z = baseRotZ;
      this.group.add(blade);
      this.grassBlades.push({ mesh: blade, x, baseRotZ, phase: Math.random() * Math.PI * 2 });
    }
  }

  private buildClouds(level: LevelConfig, w: number): void {
    const cloudMat = createToonMaterial({
      color: level.isNight ? 0x2b3c61 : 0xfbf8f2,
      bands: 3,
      rimColor: level.isNight ? 0x5c7eb8 : 0xffffff,
      rimStrength: 0.25,
    });

    for (let i = 0; i < 18; i++) {
      const cg = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const r = 2.2 + Math.random() * 2.4;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 9, 7), cloudMat);
        puff.position.set((p - puffs * 0.5) * 2.6, Math.sin(p) * 0.8, (Math.random() - 0.5) * 1.4);
        puff.scale.set(1.25, 0.78, 0.85);
        cg.add(puff);
      }
      const cy = 22 + Math.random() * 14;
      cg.position.set(Math.random() * (w + 90) - 45, cy, -42 - Math.random() * 26);
      this.group.add(cg);
      this.clouds.push({
        group: cg,
        speed: 0.8 + Math.random() * 1.1,
        baseY: cy,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private buildBirds(w: number): void {
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x1e222a, side: THREE.DoubleSide });
    const wingGeo = new THREE.PlaneGeometry(0.42, 0.16);
    wingGeo.translate(0.21, 0, 0);

    for (let i = 0; i < 12; i++) {
      const bg = new THREE.Group();
      const leftWing = new THREE.Mesh(wingGeo, birdMat);
      leftWing.rotation.y = Math.PI;
      const rightWing = new THREE.Mesh(wingGeo, birdMat);
      bg.add(leftWing, rightWing);
      const bx = 15 + Math.random() * (w - 30);
      const by = 8 + Math.random() * 12;
      bg.position.set(bx, by, -4 + Math.random() * 3);
      this.group.add(bg);
      this.birds.push({
        group: bg,
        leftWing,
        rightWing,
        velocity: new THREE.Vector3((Math.random() < 0.5 ? -1 : 1) * (2.5 + Math.random() * 2), 0, 0),
        baseY: by,
        phase: Math.random() * Math.PI * 2,
        scaredTimer: 0,
      });
    }
  }

  private rebuildWeather(): void {
    if (this.weatherPoints) {
      this.group.remove(this.weatherPoints);
      this.weatherPoints.geometry.dispose();
      (this.weatherPoints.material as THREE.Material).dispose();
      this.weatherPoints = null;
    }
    if (this.level.weather === 'none') return;

    const count = QUALITY_PRESETS[this.quality].weatherCount;
    const positions = new Float32Array(count * 3);
    this.weatherVelocities = new Float32Array(count * 2);

    for (let i = 0; i < count; i++) {
      positions[i * 3 + 0] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = Math.random() * 34;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 24;
      if (this.level.weather === 'snow') {
        this.weatherVelocities[i * 2 + 0] = -1.2 - Math.random() * 1.4;
        this.weatherVelocities[i * 2 + 1] = -2.4 - Math.random() * 1.8;
      } else {
        this.weatherVelocities[i * 2 + 0] = -4.5;
        this.weatherVelocities[i * 2 + 1] = -24 - Math.random() * 8;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: this.level.weather === 'snow' ? 0xffffff : 0xb8e6ff,
      size: this.level.weather === 'snow' ? 0.34 : 0.26,
      transparent: true,
      opacity: this.level.weather === 'snow' ? 0.85 : 0.65,
      depthWrite: false,
    });
    this.weatherPoints = new THREE.Points(geo, mat);
    this.group.add(this.weatherPoints);
  }

  public update(dt: number, heliPos: THREE.Vector3, cameraX: number): void {
    this.elapsed += dt;

    // Keep sky backdrop centered behind camera
    this.skyMesh.position.x = cameraX;

    // Smooth day-to-dusk lighting shift across the level & elapsed time
    const duskT = THREE.MathUtils.clamp((1 - heliPos.x / this.level.worldWidth) * 0.55 + (this.elapsed / 240) * 0.45, 0, 1);
    const tmpTop = new THREE.Color(this.level.skyTopDay).lerp(new THREE.Color(this.level.skyTopDusk), duskT);
    const tmpHor = new THREE.Color(this.level.skyHorizonDay).lerp(new THREE.Color(this.level.skyHorizonDusk), duskT);
    const tmpFog = new THREE.Color(this.level.fogColorDay).lerp(new THREE.Color(this.level.fogColorDusk), duskT);
    const tmpSun = new THREE.Color(this.level.sunColorDay).lerp(new THREE.Color(this.level.sunColorDusk), duskT);

    this.skyUniforms.uTopColor.value.copy(tmpTop);
    this.skyUniforms.uHorizonColor.value.copy(tmpHor);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(tmpFog);
    }
    this.sunLight.color.copy(tmpSun);

    // Drifting clouds
    const maxW = this.level.worldWidth + 60;
    for (const c of this.clouds) {
      c.group.position.x += c.speed * dt;
      if (c.group.position.x > maxW) c.group.position.x = -50;
      c.group.position.y = c.baseY + Math.sin(this.elapsed * 0.5 + c.phase) * 0.35;
    }

    // Swaying trees
    for (const t of this.swayTrees) {
      t.mesh.rotation.z = Math.sin(this.elapsed * 1.8 + t.phase) * t.amp;
    }

    // Grass swaying + flattening under helicopter rotor downwash!
    for (const g of this.grassBlades) {
      if (Math.abs(g.x - cameraX) > 36) continue;
      const dx = g.x - heliPos.x;
      let targetRot = g.baseRotZ + Math.sin(this.elapsed * 2.6 + g.phase) * 0.14;
      if (Math.abs(dx) < 7.5 && heliPos.y < 10) {
        const downwash = (1 - Math.abs(dx) / 7.5) * (1 - heliPos.y / 10);
        targetRot += Math.sign(dx || 1) * -downwash * 1.15;
      }
      g.mesh.rotation.z = THREE.MathUtils.lerp(g.mesh.rotation.z, targetRot, 1 - Math.exp(-10 * dt));
    }

    // Animated water waves
    if (this.waterMesh) {
      const pos = this.waterMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vz = pos.getZ(i);
        pos.setY(i, Math.sin(vx * 0.24 + this.elapsed * 2.6) * 0.24 + Math.cos(vz * 0.32 + this.elapsed * 2.1) * 0.14);
      }
      pos.needsUpdate = true;
    }

    // Night sweeping searchlights
    for (const sl of this.searchlights) {
      sl.mesh.rotation.z = sl.baseAngle + Math.sin(this.elapsed * sl.speed + sl.phase) * 0.58;
    }

    // Birds that scatter when helicopter approaches
    for (const b of this.birds) {
      const dist = b.group.position.distanceTo(heliPos);
      if (dist < 11 && b.scaredTimer <= 0) {
        b.scaredTimer = 2.6;
        b.velocity.set(
          Math.sign(b.group.position.x - heliPos.x || 1) * (10 + Math.random() * 5),
          6 + Math.random() * 5,
          0
        );
      }
      if (b.scaredTimer > 0) {
        b.scaredTimer -= dt;
        b.velocity.y = THREE.MathUtils.lerp(b.velocity.y, 0.5, 1 - Math.exp(-2 * dt));
      } else {
        b.velocity.y = (b.baseY + Math.sin(this.elapsed * 1.8 + b.phase) * 1.4 - b.group.position.y) * 1.5;
      }
      b.group.position.addScaledVector(b.velocity, dt);
      if (b.group.position.x < -15) b.group.position.x = this.level.worldWidth + 15;
      if (b.group.position.x > this.level.worldWidth + 15) b.group.position.x = -15;
      if (b.group.position.y > 28) b.group.position.y = b.baseY;

      const flapSpeed = b.scaredTimer > 0 ? 24 : 11;
      const flap = Math.sin(this.elapsed * flapSpeed + b.phase) * 0.72;
      b.leftWing.rotation.z = -flap;
      b.rightWing.rotation.z = flap;
    }

    // Weather particles wrapped around camera X
    if (this.weatherPoints && this.weatherVelocities) {
      const pos = this.weatherPoints.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let px = pos.getX(i) + this.weatherVelocities[i * 2 + 0] * dt;
        let py = pos.getY(i) + this.weatherVelocities[i * 2 + 1] * dt;
        if (py < 0) {
          py = 30 + Math.random() * 5;
          px = cameraX + (Math.random() - 0.5) * 85;
        }
        if (px < cameraX - 45) px += 90;
        if (px > cameraX + 45) px -= 90;
        pos.setXY(i, px, py);
      }
      pos.needsUpdate = true;
    }
  }
}
