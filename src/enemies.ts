import * as THREE from 'three';
import { addInkOutline, createToonMaterial } from './toon';
import { EnemyType, LevelConfig, Projectile, WORLD_GROUND_Y } from './types';

export interface EnemyCallbacks {
  onFireProjectile: (proj: Projectile) => void;
  onEnemyDestroyed: (pos: THREE.Vector3, type: EnemyType) => void;
  onJetContrail: (pos: THREE.Vector3) => void;
}

interface EnemyUnit {
  id: number;
  type: EnemyType;
  group: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  burstLeft: number;
  patrolMinX: number;
  patrolMaxX: number;
  patrolDir: number;
  // Animated parts
  turretPivot?: THREE.Object3D;
  barrelMesh?: THREE.Object3D;
  recoilOffset: number;
  treadBlocks?: THREE.Mesh[];
  wheels?: THREE.Mesh[];
  rotors?: THREE.Object3D[];
  ledMesh?: THREE.Mesh;
  phase: number;
  contrailTimer: number;
}

export class EnemyManager {
  public readonly group = new THREE.Group();
  public enemies: EnemyUnit[] = [];
  private nextId = 1;
  private jetSpawnTimer = 14;
  private droneSpawnTimer = 11;
  private level: LevelConfig | null = null;

  // Shared materials
  private oliveMat = createToonMaterial({ color: 0x4b5d44, bands: 3, rimColor: 0xd9e8b8, rimStrength: 0.3 });
  private darkSteelMat = createToonMaterial({ color: 0x262b33, bands: 3 });
  private jeepMat = createToonMaterial({ color: 0x6f684e, bands: 3, rimColor: 0xffe4b8, rimStrength: 0.3 });
  private jetMat = createToonMaterial({ color: 0x607082, bands: 4, rimColor: 0xdcf0ff, rimStrength: 0.45 });
  private jetAccentMat = createToonMaterial({ color: 0xd93829, bands: 3 });
  private droneMat = createToonMaterial({ color: 0x333945, bands: 3, rimColor: 0x99d6ff, rimStrength: 0.4 });

  public buildForLevel(level: LevelConfig): void {
    this.clear();
    this.level = level;
    this.jetSpawnTimer = Math.max(8, level.jetInterval * 0.75);
    this.droneSpawnTimer = Math.max(7, level.droneInterval * 0.7);

    // Spawn initial tanks patrolling between compounds
    const tankCount = level.maxTanks;
    for (let i = 0; i < tankCount; i++) {
      const cx = level.compoundXs[i % level.compoundXs.length];
      const spawnX = cx + (i % 2 === 0 ? 11 : -11);
      this.spawnTank(spawnX, Math.max(8, spawnX - 18), Math.min(level.baseX - 24, spawnX + 18));
    }

    // Spawn anti-air jeeps
    if (level.enemyTypes.includes('jeep')) {
      for (let i = 0; i < level.maxJeeps; i++) {
        const cx = level.compoundXs[(i + 1) % level.compoundXs.length];
        const spawnX = cx + 6 + i * 7;
        this.spawnJeep(spawnX, Math.max(10, spawnX - 22), Math.min(level.baseX - 20, spawnX + 22));
      }
    }
  }

  private spawnTank(x: number, minX: number, maxX: number): void {
    const g = new THREE.Group();
    g.position.set(x, WORLD_GROUND_Y, 0);

    // Armored hull
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.86, 1.85), this.oliveMat);
    hull.position.y = 0.82;
    hull.castShadow = true;
    hull.receiveShadow = true;
    addInkOutline(hull, 0.04);
    g.add(hull);

    // Track housing + animated rolling tread blocks
    const trackBox = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.56, 2.02), this.darkSteelMat);
    trackBox.position.y = 0.32;
    addInkOutline(trackBox, 0.03);
    g.add(trackBox);

    const treadBlocks: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 2.08, 8),
        this.oliveMat
      );
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(-1.35 + i * 0.54, 0.28, 0);
      g.add(wheel);
      treadBlocks.push(wheel);
    }

    // Rotating turret + recoiling cannon barrel
    const turretPivot = new THREE.Group();
    turretPivot.position.set(0, 1.45, 0);
    const turretBody = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.62, 1.32), this.oliveMat);
    addInkOutline(turretBody, 0.036);
    turretPivot.add(turretBody);

    const barrelMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.11, 2.35, 8),
      this.darkSteelMat
    );
    barrelMesh.rotation.z = -Math.PI / 2;
    barrelMesh.position.set(1.45, 0.04, 0);
    addInkOutline(barrelMesh, 0.024);
    turretPivot.add(barrelMesh);
    g.add(turretPivot);

    this.group.add(g);
    this.enemies.push({
      id: this.nextId++,
      type: 'tank',
      group: g,
      position: new THREE.Vector3(x, WORLD_GROUND_Y, 0),
      velocity: new THREE.Vector3(),
      hp: 45,
      maxHp: 45,
      fireCooldown: 2.2 + Math.random() * 2.0,
      burstLeft: 0,
      patrolMinX: minX,
      patrolMaxX: maxX,
      patrolDir: Math.random() < 0.5 ? 1 : -1,
      turretPivot,
      barrelMesh,
      recoilOffset: 0,
      treadBlocks,
      phase: Math.random() * Math.PI * 2,
      contrailTimer: 0,
    });
  }

  private spawnJeep(x: number, minX: number, maxX: number): void {
    const g = new THREE.Group();
    g.position.set(x, WORLD_GROUND_Y, 0);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.72, 1.42), this.jeepMat);
    chassis.position.y = 0.72;
    chassis.castShadow = true;
    addInkOutline(chassis, 0.035);
    g.add(chassis);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.62, 1.32), this.jeepMat);
    cab.position.set(0.55, 1.32, 0);
    addInkOutline(cab, 0.03);
    g.add(cab);

    const wheels: THREE.Mesh[] = [];
    for (const wx of [-0.95, 0.95]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.38, 1.56, 10),
        this.darkSteelMat
      );
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.38, 0);
      addInkOutline(wheel, 0.022);
      g.add(wheel);
      wheels.push(wheel);
    }

    // Twin AA flak turret on rear bed
    const turretPivot = new THREE.Group();
    turretPivot.position.set(-0.65, 1.25, 0);
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.45, 0.68), this.darkSteelMat);
    turretPivot.add(mount);

    const barrelGroup = new THREE.Group();
    for (const bz of [-0.16, 0.16]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.55, 6), this.darkSteelMat);
      b.rotation.z = -Math.PI / 2;
      b.position.set(0.8, 0.08, bz);
      barrelGroup.add(b);
    }
    turretPivot.add(barrelGroup);
    g.add(turretPivot);

    this.group.add(g);
    this.enemies.push({
      id: this.nextId++,
      type: 'jeep',
      group: g,
      position: new THREE.Vector3(x, WORLD_GROUND_Y, 0),
      velocity: new THREE.Vector3(),
      hp: 30,
      maxHp: 30,
      fireCooldown: 1.8 + Math.random() * 1.5,
      burstLeft: 0,
      patrolMinX: minX,
      patrolMaxX: maxX,
      patrolDir: Math.random() < 0.5 ? 1 : -1,
      turretPivot,
      barrelMesh: barrelGroup,
      recoilOffset: 0,
      wheels,
      phase: Math.random() * Math.PI * 2,
      contrailTimer: 0,
    });
  }

  private spawnJet(heliX: number): void {
    const g = new THREE.Group();
    const fromLeft = Math.random() < 0.55;
    const spawnX = heliX + (fromLeft ? -68 : 68);
    const spawnY = 17 + Math.random() * 5;
    g.position.set(spawnX, spawnY, 0);

    // Sleek swept-wing jet fuselage (local +X is forward)
    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.46, 4.4, 8), this.jetMat);
    fuselage.rotation.z = -Math.PI / 2;
    addInkOutline(fuselage, 0.036);
    g.add(fuselage);

    const cockpit = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 8, 6),
      createToonMaterial({ color: 0x62c4ff, bands: 3 })
    );
    cockpit.scale.set(1.8, 0.85, 0.9);
    cockpit.position.set(0.9, 0.25, 0);
    g.add(cockpit);

    // Swept wings
    const wings = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 4.6), this.jetMat);
    wings.position.set(-0.35, 0, 0);
    addInkOutline(wings, 0.028);
    g.add(wings);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 4.62), this.jetAccentMat);
    stripe.position.set(-0.55, 0, 0);
    g.add(stripe);

    // Tail fin + afterburner glow
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.15, 0.12), this.jetAccentMat);
    fin.position.set(-1.7, 0.6, 0);
    addInkOutline(fin, 0.025);
    g.add(fin);

    const burner = new THREE.Mesh(
      new THREE.ConeGeometry(0.26, 1.1, 8),
      new THREE.MeshBasicMaterial({ color: 0xffa938 })
    );
    burner.rotation.z = Math.PI / 2;
    burner.position.set(-2.65, 0, 0);
    g.add(burner);

    const dir = fromLeft ? 1 : -1;
    g.rotation.y = dir > 0 ? 0 : Math.PI;
    this.group.add(g);

    this.enemies.push({
      id: this.nextId++,
      type: 'jet',
      group: g,
      position: new THREE.Vector3(spawnX, spawnY, 0),
      velocity: new THREE.Vector3(dir * 27, -1.8, 0),
      hp: 35,
      maxHp: 35,
      fireCooldown: 0.7,
      burstLeft: 3,
      patrolMinX: -999,
      patrolMaxX: 999,
      patrolDir: dir,
      recoilOffset: 0,
      phase: 0,
      contrailTimer: 0,
    });
  }

  private spawnDrone(heliX: number): void {
    const g = new THREE.Group();
    const spawnX = Math.max(12, heliX - 28 + (Math.random() < 0.5 ? -10 : 52));
    const spawnY = 12 + Math.random() * 6;
    g.position.set(spawnX, spawnY, 0);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), this.droneMat);
    core.scale.set(1.3, 0.75, 1.1);
    addInkOutline(core, 0.032);
    g.add(core);

    // Blinking sensor eye LED
    const ledMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xff2d2d })
    );
    ledMesh.position.set(0, -0.08, 0.62);
    g.add(ledMesh);

    // 4 quad-rotor arms & spinning blades
    const rotors: THREE.Object3D[] = [];
    for (const [ax, az] of [[-0.85, -0.65], [0.85, -0.65], [-0.85, 0.65], [0.85, 0.65]]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.09), this.droneMat);
      arm.position.set(ax * 0.5, 0.16, az * 0.5);
      g.add(arm);

      const rotor = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.03, 0.09),
        new THREE.MeshBasicMaterial({ color: 0xd0d8e0 })
      );
      rotor.position.set(ax, 0.25, az);
      g.add(rotor);
      rotors.push(rotor);
    }

    this.group.add(g);
    this.enemies.push({
      id: this.nextId++,
      type: 'drone',
      group: g,
      position: new THREE.Vector3(spawnX, spawnY, 0),
      velocity: new THREE.Vector3(),
      hp: 24,
      maxHp: 24,
      fireCooldown: 2.0,
      burstLeft: 0,
      patrolMinX: 8,
      patrolMaxX: (this.level?.baseX ?? 160) - 16,
      patrolDir: 1,
      recoilOffset: 0,
      rotors,
      ledMesh,
      phase: Math.random() * Math.PI * 2,
      contrailTimer: 0,
    });
  }

  public hitEnemyAt(pos: THREE.Vector3, damage: number, callbacks: EnemyCallbacks): boolean {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const hitRadius = e.type === 'tank' ? 2.15 : e.type === 'jet' ? 2.2 : e.type === 'jeep' ? 1.85 : 1.35;
      const centerY = e.type === 'tank' || e.type === 'jeep' ? e.position.y + 0.95 : e.position.y;
      const dx = pos.x - e.position.x;
      const dy = pos.y - centerY;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        e.hp -= damage;
        if (e.hp <= 0) {
          this.group.remove(e.group);
          this.enemies.splice(i, 1);
          callbacks.onEnemyDestroyed(new THREE.Vector3(e.position.x, centerY, 0), e.type);
        }
        return true;
      }
    }
    return false;
  }

  public update(
    dt: number,
    heliPos: THREE.Vector3,
    heliAlive: boolean,
    callbacks: EnemyCallbacks
  ): void {
    if (!this.level) return;

    // Periodic Jet Fighter passes on levels with jets
    if (this.level.enemyTypes.includes('jet') && heliAlive && heliPos.x < this.level.baseX - 18) {
      this.jetSpawnTimer -= dt;
      if (this.jetSpawnTimer <= 0) {
        this.jetSpawnTimer = this.level.jetInterval;
        this.spawnJet(heliPos.x);
      }
    }

    // Periodic Attack Drones on levels with drones
    if (this.level.enemyTypes.includes('drone') && heliAlive && heliPos.x < this.level.baseX - 18) {
      const activeDrones = this.enemies.filter((e) => e.type === 'drone').length;
      if (activeDrones < 2) {
        this.droneSpawnTimer -= dt;
        if (this.droneSpawnTimer <= 0) {
          this.droneSpawnTimer = this.level.droneInterval;
          this.spawnDrone(heliPos.x);
        }
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.phase += dt;

      if (e.type === 'tank') {
        this.updateTank(e, dt, heliPos, heliAlive, callbacks);
      } else if (e.type === 'jeep') {
        this.updateJeep(e, dt, heliPos, heliAlive, callbacks);
      } else if (e.type === 'jet') {
        const remove = this.updateJet(e, dt, heliPos, heliAlive, callbacks);
        if (remove) {
          this.group.remove(e.group);
          this.enemies.splice(i, 1);
          continue;
        }
      } else if (e.type === 'drone') {
        this.updateDrone(e, dt, heliPos, heliAlive, callbacks);
      }
    }
  }

  private updateTank(
    e: EnemyUnit,
    dt: number,
    heliPos: THREE.Vector3,
    heliAlive: boolean,
    callbacks: EnemyCallbacks
  ): void {
    const speed = 3.2;
    e.position.x += e.patrolDir * speed * dt;
    if (e.position.x < e.patrolMinX) e.patrolDir = 1;
    if (e.position.x > e.patrolMaxX) e.patrolDir = -1;
    e.group.position.x = e.position.x;

    // Roll track wheels
    if (e.treadBlocks) {
      for (const w of e.treadBlocks) {
        w.rotation.y += e.patrolDir * speed * dt * 2.5;
      }
    }

    // Turret tracks player
    const dx = heliPos.x - e.position.x;
    const dy = Math.max(0.8, heliPos.y - (e.position.y + 1.45));
    const dist = Math.hypot(dx, dy);

    if (e.turretPivot) {
      const faceLeft = dx < 0;
      e.turretPivot.rotation.y = faceLeft ? Math.PI : 0;
      const elev = THREE.MathUtils.clamp(Math.atan2(dy, Math.max(1.5, Math.abs(dx))), 0.12, 1.15);
      e.turretPivot.rotation.z = elev;
    }

    // Barrel recoil recovery
    e.recoilOffset = THREE.MathUtils.lerp(e.recoilOffset, 0, 1 - Math.exp(-12 * dt));
    if (e.barrelMesh) {
      e.barrelMesh.position.x = 1.45 - e.recoilOffset;
    }

    // Fire shell if player is within range
    e.fireCooldown -= dt;
    if (heliAlive && dist < 34 && e.fireCooldown <= 0) {
      e.fireCooldown = 2.6 + Math.random() * 1.2;
      e.recoilOffset = 0.42;

      const origin = new THREE.Vector3(e.position.x + Math.sign(dx) * 1.6, e.position.y + 2.0, 0);
      const dir = new THREE.Vector3(dx, dy + 2.2, 0).normalize();
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xffb833 })
      );
      mesh.position.copy(origin);
      callbacks.onFireProjectile({
        mesh,
        position: origin,
        velocity: dir.multiplyScalar(22),
        fromPlayer: false,
        kind: 'shell',
        damage: 24,
        life: 3.0,
        gravity: 5.5,
        smokeTimer: 0,
      });
    }
  }

  private updateJeep(
    e: EnemyUnit,
    dt: number,
    heliPos: THREE.Vector3,
    heliAlive: boolean,
    callbacks: EnemyCallbacks
  ): void {
    const speed = 5.4;
    e.position.x += e.patrolDir * speed * dt;
    if (e.position.x < e.patrolMinX) e.patrolDir = 1;
    if (e.position.x > e.patrolMaxX) e.patrolDir = -1;
    e.group.position.x = e.position.x;

    if (e.wheels) {
      for (const w of e.wheels) {
        w.rotation.y += e.patrolDir * speed * dt * 2.6;
      }
    }

    const dx = heliPos.x - e.position.x;
    const dy = Math.max(1.2, heliPos.y - (e.position.y + 1.3));
    const dist = Math.hypot(dx, dy);

    if (e.turretPivot) {
      e.turretPivot.rotation.y = dx < 0 ? Math.PI : 0;
      e.turretPivot.rotation.z = THREE.MathUtils.clamp(Math.atan2(dy, Math.max(1.2, Math.abs(dx))), 0.15, 1.35);
    }

    e.recoilOffset = THREE.MathUtils.lerp(e.recoilOffset, 0, 1 - Math.exp(-16 * dt));
    if (e.barrelMesh) {
      e.barrelMesh.position.x = -e.recoilOffset;
    }

    e.fireCooldown -= dt;
    if (heliAlive && dist < 32 && e.fireCooldown <= 0) {
      if (e.burstLeft <= 0) e.burstLeft = 3;
      e.burstLeft--;
      e.fireCooldown = e.burstLeft > 0 ? 0.16 : 2.3 + Math.random() * 0.9;
      e.recoilOffset = 0.22;

      const origin = new THREE.Vector3(e.position.x, e.position.y + 1.9, 0);
      const dir = new THREE.Vector3(dx + (Math.random() - 0.5) * 2.2, dy + (Math.random() - 0.5) * 1.4, 0).normalize();
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.12, 0.12),
        new THREE.MeshBasicMaterial({ color: 0xff5a36 })
      );
      mesh.position.copy(origin);
      mesh.rotation.z = Math.atan2(dir.y, dir.x);
      callbacks.onFireProjectile({
        mesh,
        position: origin,
        velocity: dir.multiplyScalar(32),
        fromPlayer: false,
        kind: 'flak',
        damage: 11,
        life: 2.2,
        gravity: 0,
        smokeTimer: 0,
      });
    }
  }

  private updateJet(
    e: EnemyUnit,
    dt: number,
    heliPos: THREE.Vector3,
    heliAlive: boolean,
    callbacks: EnemyCallbacks
  ): boolean {
    e.position.addScaledVector(e.velocity, dt);
    // Gentle pull-up dive curve
    const distX = Math.abs(e.position.x - heliPos.x);
    if (e.position.y < 9.5) {
      e.velocity.y = Math.min(4.5, e.velocity.y + 5.5 * dt);
    }
    e.group.position.copy(e.position);

    // Bank visibly during strafing pass
    const bank = Math.sin(e.phase * 2.2) * 0.55;
    e.group.rotation.x = bank;
    e.group.rotation.z = e.velocity.y * 0.04 * e.patrolDir;

    // Wingtip contrails
    e.contrailTimer -= dt;
    if (e.contrailTimer <= 0) {
      e.contrailTimer = 0.045;
      callbacks.onJetContrail(new THREE.Vector3(e.position.x - e.patrolDir * 1.6, e.position.y, 1.8));
      callbacks.onJetContrail(new THREE.Vector3(e.position.x - e.patrolDir * 1.6, e.position.y, -1.8));
    }

    // Strafing fire
    e.fireCooldown -= dt;
    if (heliAlive && distX < 30 && e.fireCooldown <= 0 && e.burstLeft > 0) {
      e.burstLeft--;
      e.fireCooldown = 0.24;
      const origin = e.position.clone().add(new THREE.Vector3(e.patrolDir * 1.6, -0.4, 0));
      const dir = new THREE.Vector3(e.patrolDir * 0.88, -0.46, 0).normalize();
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.16, 0.16),
        new THREE.MeshBasicMaterial({ color: 0xffde59 })
      );
      mesh.position.copy(origin);
      mesh.rotation.z = Math.atan2(dir.y, dir.x);
      callbacks.onFireProjectile({
        mesh,
        position: origin,
        velocity: dir.multiplyScalar(38),
        fromPlayer: false,
        kind: 'flak',
        damage: 16,
        life: 2.0,
        gravity: 0,
        smokeTimer: 0,
      });
    }

    // Despawn once well past the player
    return Math.abs(e.position.x - heliPos.x) > 88;
  }

  private updateDrone(
    e: EnemyUnit,
    dt: number,
    heliPos: THREE.Vector3,
    heliAlive: boolean,
    callbacks: EnemyCallbacks
  ): void {
    // Hover and bob toward a standoff position near player
    const desiredX = THREE.MathUtils.clamp(heliPos.x + (e.position.x > heliPos.x ? 14 : -14), e.patrolMinX, e.patrolMaxX);
    const desiredY = THREE.MathUtils.clamp(heliPos.y + 3.2 + Math.sin(e.phase * 3.1) * 1.3, 6.5, 22);

    e.velocity.x += (desiredX - e.position.x) * 1.4 * dt;
    e.velocity.y += (desiredY - e.position.y) * 2.2 * dt;
    e.velocity.multiplyScalar(Math.exp(-2.4 * dt));
    e.position.addScaledVector(e.velocity, dt);
    e.group.position.copy(e.position);
    e.group.rotation.z = -e.velocity.x * 0.04;

    if (e.rotors) {
      for (const r of e.rotors) r.rotation.y += dt * 36;
    }
    if (e.ledMesh) {
      (e.ledMesh.material as THREE.MeshBasicMaterial).color.setHex(
        Math.sin(e.phase * 11) > 0 ? 0xff2d2d : 0xffaa00
      );
    }

    // Fire mini-missile with smoke trail
    e.fireCooldown -= dt;
    if (heliAlive && e.position.distanceTo(heliPos) < 34 && e.fireCooldown <= 0) {
      e.fireCooldown = 3.2 + Math.random() * 1.2;
      const origin = e.position.clone().add(new THREE.Vector3(0, -0.5, 0));
      const dir = heliPos.clone().sub(origin).normalize();
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.14, 0.72, 6),
        new THREE.MeshBasicMaterial({ color: 0xff6b35 })
      );
      mesh.position.copy(origin);
      mesh.rotation.z = Math.atan2(dir.y, dir.x) - Math.PI / 2;
      callbacks.onFireProjectile({
        mesh,
        position: origin,
        velocity: dir.multiplyScalar(19),
        fromPlayer: false,
        kind: 'missile',
        damage: 20,
        life: 3.4,
        gravity: 0,
        smokeTimer: 0,
      });
    }
  }

  public clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.enemies = [];
  }
}
