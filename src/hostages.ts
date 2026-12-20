import * as THREE from 'three';
import { addInkOutline, createToonMaterial } from './toon';
import { LevelConfig, WORLD_GROUND_Y } from './types';

export type HostageState =
  | 'imprisoned'
  | 'running'
  | 'boarding'
  | 'aboard'
  | 'exiting'
  | 'hugging'
  | 'rescued'
  | 'lost'
  | 'killed';

export interface HostageCallbacks {
  onCompoundOpened: (pos: THREE.Vector3) => void;
  onHostageBoarded: () => void;
  onHostageRescued: () => void;
  onHostageKilled: (pos: THREE.Vector3) => void;
}

interface Compound {
  x: number;
  hp: number;
  maxHp: number;
  opened: boolean;
  group: THREE.Group;
  gateMesh: THREE.Mesh;
  beaconMesh: THREE.Mesh;
  hostageIndices: number[];
}

interface HostageUnit {
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  state: HostageState;
  x: number;
  z: number;
  runSpeed: number;
  phase: number;
  stumbleTimer: number;
  stumbleCooldown: number;
  hugTimer: number;
  targetX: number;
}

export class HostageSystem {
  public readonly group = new THREE.Group();
  public compounds: Compound[] = [];
  public hostages: HostageUnit[] = [];
  public baseX = 160;
  public savedCount = 0;
  public lostCount = 0;
  public killedCount = 0;
  public totalHostages = 0;

  private baseFlagMesh: THREE.Mesh | null = null;
  private baseRadarMesh: THREE.Mesh | null = null;
  private boardTimer = 0;
  private unloadTimer = 0;
  private elapsed = 0;

  // Shared materials for hostages
  private skinMat = createToonMaterial({ color: 0xf4c29f, bands: 3 });
  private vestMat = createToonMaterial({ color: 0xff922b, bands: 3, rimColor: 0xfff3bf, rimStrength: 0.45 });
  private pantsMat = createToonMaterial({ color: 0x2b4c7e, bands: 3 });
  private hairMat = createToonMaterial({ color: 0x222026, bands: 3 });

  public buildForLevel(level: LevelConfig): void {
    this.clear();
    this.baseX = level.baseX;
    this.savedCount = 0;
    this.lostCount = 0;
    this.killedCount = 0;
    this.totalHostages = 0;

    this.buildHomeBase(level.baseX);

    for (let c = 0; c < level.compoundXs.length; c++) {
      const cx = level.compoundXs[c];
      const count = level.hostagesPerCompound[c] ?? 14;
      const compound = this.buildCompound(cx, c);
      for (let i = 0; i < count; i++) {
        const h = this.createHostage(cx + (Math.random() - 0.5) * 2.2);
        h.group.visible = false;
        const idx = this.hostages.length;
        this.hostages.push(h);
        compound.hostageIndices.push(idx);
        this.totalHostages++;
      }
      this.compounds.push(compound);
    }
  }

  private buildHomeBase(baseX: number): void {
    const baseGroup = new THREE.Group();
    baseGroup.position.set(baseX, WORLD_GROUND_Y, 0);

    const concreteMat = createToonMaterial({ color: 0xcbd2da, bands: 3 });
    const roofMat = createToonMaterial({ color: 0x2f5d8c, bands: 3 });
    const yellowMat = createToonMaterial({ color: 0xf7c948, bands: 3 });
    const windowMat = createToonMaterial({
      color: 0x74d4ff,
      bands: 3,
      emissive: 0x3ba6d8,
      emissiveIntensity: 0.45,
    });

    // Concrete helipad with crisp H marking
    const pad = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.22, 6.2), concreteMat);
    pad.position.set(0, 0.11, 0);
    pad.receiveShadow = true;
    addInkOutline(pad, 0.03);
    baseGroup.add(pad);

    const hLeft = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 3.0), yellowMat);
    hLeft.position.set(-1.3, 0.23, 0);
    const hRight = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 3.0), yellowMat);
    hRight.position.set(1.3, 0.23, 0);
    const hMid = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 0.45), yellowMat);
    hMid.position.set(0, 0.23, 0);
    baseGroup.add(hLeft, hRight, hMid);

    // Command & rescue hangar building to the right of the pad
    const hangar = new THREE.Mesh(new THREE.BoxGeometry(7.8, 4.6, 5.4), concreteMat);
    hangar.position.set(9.8, 2.3, -0.6);
    hangar.castShadow = true;
    hangar.receiveShadow = true;
    addInkOutline(hangar, 0.05);
    baseGroup.add(hangar);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.65, 6.0), roofMat);
    roof.position.set(9.8, 4.85, -0.6);
    addInkOutline(roof, 0.04);
    baseGroup.add(roof);

    // Hangar illuminated doorway
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 2.3, 2.1),
      new THREE.MeshBasicMaterial({ color: 0xffe08a })
    );
    door.position.set(5.9, 1.15, -0.2);
    baseGroup.add(door);

    // Upper observation windows
    for (let i = 0; i < 3; i++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 0.2), windowMat);
      win.position.set(7.6 + i * 2.1, 3.3, 2.12);
      baseGroup.add(win);
    }

    // Rotating radar dish on roof
    const radar = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.85, 0.45, 8), yellowMat);
    radar.position.set(11.6, 5.8, -0.6);
    radar.rotation.x = 0.55;
    addInkOutline(radar, 0.03);
    baseGroup.add(radar);
    this.baseRadarMesh = radar;

    // Flagpole + rippling rescue flag
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 6.8, 6),
      createToonMaterial({ color: 0x5c6470, bands: 3 })
    );
    pole.position.set(5.8, 3.4, -2.5);
    baseGroup.add(pole);

    const flagGeo = new THREE.PlaneGeometry(2.5, 1.35, 8, 2);
    flagGeo.translate(1.25, 0, 0);
    const flag = new THREE.Mesh(
      flagGeo,
      createToonMaterial({ color: 0x2ecc71, bands: 3, side: THREE.DoubleSide })
    );
    flag.position.set(5.8, 6.0, -2.5);
    baseGroup.add(flag);
    this.baseFlagMesh = flag;

    this.group.add(baseGroup);
  }

  private buildCompound(x: number, index: number): Compound {
    const g = new THREE.Group();
    g.position.set(x, WORLD_GROUND_Y, -1.6);

    const wallMat = createToonMaterial({ color: 0x7d766d, bands: 3 });
    const darkMat = createToonMaterial({ color: 0x353942, bands: 3 });
    const roofMat = createToonMaterial({ color: 0x5a3e36, bands: 3 });
    const gateMat = createToonMaterial({ color: 0xb8462c, bands: 3 });

    // Main compound building
    const main = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.8, 4.2), wallMat);
    main.position.set(0, 1.9, 0);
    main.castShadow = true;
    main.receiveShadow = true;
    addInkOutline(main, 0.05);
    g.add(main);

    // Sloped concrete parapet roof + vents
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.5, 4.6), roofMat);
    parapet.position.set(0, 3.95, 0);
    addInkOutline(parapet, 0.04);
    g.add(parapet);

    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.9, 1.8), darkMat);
    tower.position.set(index % 2 === 0 ? -2.4 : 2.4, 4.9, -0.4);
    addInkOutline(tower, 0.04);
    g.add(tower);

    // Barred windows
    for (const wx of [-2.2, 2.2]) {
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.9, 0.16), darkMat);
      winFrame.position.set(wx, 2.35, 2.12);
      g.add(winFrame);
      for (let b = -1; b <= 1; b++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.86, 0.2), wallMat);
        bar.position.set(wx + b * 0.32, 2.35, 2.15);
        g.add(bar);
      }
    }

    // Destructible steel gate on front center
    const gateMesh = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.5, 0.32), gateMat);
    gateMesh.position.set(0, 1.25, 2.1);
    addInkOutline(gateMesh, 0.035);
    g.add(gateMesh);

    // Dark doorway behind gate
    const openDoor = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 2.35, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x15151a })
    );
    openDoor.position.set(0, 1.18, 2.04);
    g.add(openDoor);

    // Flashing status beacon on roof (red = locked, green = opened)
    const beaconMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 })
    );
    beaconMesh.position.set(0, 4.55, 0.9);
    g.add(beaconMesh);

    this.group.add(g);

    return {
      x,
      hp: 25,
      maxHp: 25,
      opened: false,
      group: g,
      gateMesh,
      beaconMesh,
      hostageIndices: [],
    };
  }

  private createHostage(x: number): HostageUnit {
    const g = new THREE.Group();
    const z = (Math.random() - 0.5) * 1.1;
    g.position.set(x, WORLD_GROUND_Y, z);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.52, 0.24), this.vestMat);
    torso.position.y = 0.78;
    addInkOutline(torso, 0.022);
    g.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), this.skinMat);
    head.position.y = 1.2;
    addInkOutline(head, 0.02);
    g.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), this.hairMat);
    hair.position.y = 1.23;
    g.add(hair);

    const armGeo = new THREE.BoxGeometry(0.11, 0.42, 0.11);
    armGeo.translate(0, -0.18, 0);
    const leftArm = new THREE.Mesh(armGeo, this.skinMat);
    leftArm.position.set(-0.24, 1.0, 0);
    const rightArm = new THREE.Mesh(armGeo, this.skinMat);
    rightArm.position.set(0.24, 1.0, 0);
    g.add(leftArm, rightArm);

    const legGeo = new THREE.BoxGeometry(0.13, 0.48, 0.13);
    legGeo.translate(0, -0.24, 0);
    const leftLeg = new THREE.Mesh(legGeo, this.pantsMat);
    leftLeg.position.set(-0.1, 0.5, 0);
    const rightLeg = new THREE.Mesh(legGeo, this.pantsMat);
    rightLeg.position.set(0.1, 0.5, 0);
    g.add(leftLeg, rightLeg);

    this.group.add(g);

    return {
      group: g,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      state: 'imprisoned',
      x,
      z,
      runSpeed: 3.1 + Math.random() * 1.1,
      phase: Math.random() * Math.PI * 2,
      stumbleTimer: 0,
      stumbleCooldown: 3 + Math.random() * 6,
      hugTimer: 0,
      targetX: x,
    };
  }

  /**
   * Checks if a player projectile hits a locked compound gate.
   */
  public hitCompoundAt(pos: THREE.Vector3, damage: number, callbacks: HostageCallbacks): boolean {
    for (const c of this.compounds) {
      if (c.opened) continue;
      if (Math.abs(pos.x - c.x) < 3.4 && pos.y >= WORLD_GROUND_Y && pos.y <= WORLD_GROUND_Y + 4.0) {
        c.hp -= damage;
        if (c.hp <= 0) {
          c.opened = true;
          c.gateMesh.visible = false;
          (c.beaconMesh.material as THREE.MeshBasicMaterial).color.setHex(0x2ecc71);
          callbacks.onCompoundOpened(new THREE.Vector3(c.x, WORLD_GROUND_Y + 1.5, 0.4));

          // Release hostages staggered cleanly
          c.hostageIndices.forEach((hIdx, order) => {
            const h = this.hostages[hIdx];
            if (h.state === 'imprisoned') {
              h.state = 'running';
              h.x = c.x + (order - c.hostageIndices.length / 2) * 0.42;
              h.z = 0.5 + (Math.random() - 0.5) * 0.8;
              h.targetX = c.x + (Math.random() - 0.5) * 9.5;
              h.group.position.set(h.x, WORLD_GROUND_Y, h.z);
              h.group.visible = true;
            }
          });
        }
        return true;
      }
    }
    return false;
  }

  /**
   * Checks if an explosion or enemy shot kills exposed hostages on the ground.
   */
  public damageHostagesInRadius(pos: THREE.Vector3, radius: number, callbacks: HostageCallbacks): number {
    let killedNow = 0;
    for (const h of this.hostages) {
      if (h.state !== 'running' && h.state !== 'boarding') continue;
      const dx = h.x - pos.x;
      const dy = WORLD_GROUND_Y + 0.7 - pos.y;
      if (dx * dx + dy * dy <= radius * radius) {
        h.state = 'killed';
        h.group.visible = false;
        this.killedCount++;
        killedNow++;
        callbacks.onHostageKilled(new THREE.Vector3(h.x, WORLD_GROUND_Y + 0.6, h.z));
      }
    }
    return killedNow;
  }

  /**
   * Called when the player helicopter is destroyed while carrying hostages.
   */
  public loseAboardHostages(): number {
    let lostNow = 0;
    for (const h of this.hostages) {
      if (h.state === 'aboard') {
        h.state = 'lost';
        this.lostCount++;
        lostNow++;
      }
    }
    return lostNow;
  }

  public getAboardCount(): number {
    let count = 0;
    for (const h of this.hostages) {
      if (h.state === 'aboard') count++;
    }
    return count;
  }

  public isLevelResolved(): boolean {
    for (const h of this.hostages) {
      if (
        h.state === 'imprisoned' ||
        h.state === 'running' ||
        h.state === 'boarding' ||
        h.state === 'aboard' ||
        h.state === 'exiting' ||
        h.state === 'hugging'
      ) {
        return false;
      }
    }
    return this.totalHostages > 0;
  }

  public update(
    dt: number,
    heliPos: THREE.Vector3,
    heliLanded: boolean,
    heliAlive: boolean,
    heliCapacity: number,
    callbacks: HostageCallbacks
  ): number {
    this.elapsed += dt;

    // Animate base radar & rippling rescue flag
    if (this.baseRadarMesh) {
      this.baseRadarMesh.rotation.y += dt * 1.4;
    }
    if (this.baseFlagMesh) {
      const posAttr = this.baseFlagMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const wave = Math.sin(vx * 2.6 - this.elapsed * 7.5) * 0.14 * (vx / 2.5);
        posAttr.setZ(i, wave);
      }
      posAttr.needsUpdate = true;
    }

    const nearBase = heliLanded && heliAlive && Math.abs(heliPos.x - this.baseX) < 6.8;
    let aboardCount = this.getAboardCount();

    // Unload hostages one-by-one when landed at Home Base
    if (nearBase && aboardCount > 0) {
      this.unloadTimer -= dt;
      if (this.unloadTimer <= 0) {
        this.unloadTimer = 0.22;
        const unit = this.hostages.find((h) => h.state === 'aboard');
        if (unit) {
          unit.state = 'exiting';
          unit.x = heliPos.x + 0.6;
          unit.z = 0.6;
          unit.group.position.set(unit.x, WORLD_GROUND_Y, unit.z);
          unit.group.visible = true;
          aboardCount--;
        }
      }
    } else {
      this.unloadTimer = 0.08;
    }

    // Board hostages one-by-one when landed outside base
    this.boardTimer = Math.max(0, this.boardTimer - dt);

    for (const h of this.hostages) {
      if (h.state === 'running' || h.state === 'boarding') {
        const distToHeli = Math.abs(h.x - heliPos.x);
        const canSeekHeli = heliAlive && heliLanded && !nearBase && aboardCount < heliCapacity && distToHeli < 34;

        if (canSeekHeli) {
          h.targetX = heliPos.x;
        } else if (Math.abs(h.x - h.targetX) < 0.8) {
          // Pace/wave nervously near compound
          h.targetX = h.x + (Math.random() - 0.5) * 5;
        }

        // Occasional stumble animation while running
        if (h.stumbleTimer > 0) {
          h.stumbleTimer -= dt;
          h.group.rotation.z = Math.sin(h.stumbleTimer * 10) * 0.45;
          h.group.position.y = WORLD_GROUND_Y;
          continue;
        } else {
          h.group.rotation.z = 0;
          h.stumbleCooldown -= dt;
          if (h.stumbleCooldown <= 0 && canSeekHeli && distToHeli > 4) {
            h.stumbleTimer = 0.36;
            h.stumbleCooldown = 6 + Math.random() * 8;
          }
        }

        const dx = h.targetX - h.x;
        const speed = canSeekHeli ? h.runSpeed * 1.25 : h.runSpeed * 0.55;
        if (Math.abs(dx) > 0.35) {
          const dir = Math.sign(dx);
          h.x += dir * speed * dt;
          h.group.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
          h.phase += dt * (canSeekHeli ? 14 : 7);
          h.leftLeg.rotation.x = Math.sin(h.phase) * 0.75;
          h.rightLeg.rotation.x = -Math.sin(h.phase) * 0.75;
        } else {
          h.leftLeg.rotation.x = 0;
          h.rightLeg.rotation.x = 0;
        }

        // Wave arms up at the helicopter when it is within sight!
        if (heliAlive && distToHeli < 38) {
          const wave = Math.sin(this.elapsed * 12 + h.phase) * 0.45;
          h.leftArm.rotation.z = 2.55 + wave;
          h.rightArm.rotation.z = -2.55 - wave;
          h.group.position.y = WORLD_GROUND_Y + Math.abs(Math.sin(h.phase * 0.5)) * 0.14;
        } else {
          h.leftArm.rotation.z = 0.2;
          h.rightArm.rotation.z = -0.2;
          h.group.position.y = WORLD_GROUND_Y;
        }

        h.group.position.x = h.x;

        // Climb in one by one when right at the open cabin door
        if (canSeekHeli && distToHeli < 1.35 && this.boardTimer <= 0 && aboardCount < heliCapacity) {
          h.state = 'aboard';
          h.group.visible = false;
          aboardCount++;
          this.boardTimer = 0.22;
          callbacks.onHostageBoarded();
        }
      } else if (h.state === 'exiting') {
        const doorX = this.baseX + 5.7;
        const dx = doorX - h.x;
        h.x += Math.sign(dx) * h.runSpeed * 1.35 * dt;
        h.group.rotation.y = Math.PI / 2;
        h.phase += dt * 15;
        h.leftLeg.rotation.x = Math.sin(h.phase) * 0.75;
        h.rightLeg.rotation.x = -Math.sin(h.phase) * 0.75;
        // Cheer arms raised while running to base
        h.leftArm.rotation.z = 2.75;
        h.rightArm.rotation.z = -2.75;
        h.group.position.set(h.x, WORLD_GROUND_Y + Math.abs(Math.sin(h.phase)) * 0.16, h.z);

        if (Math.abs(doorX - h.x) < 0.75) {
          h.state = 'hugging';
          h.hugTimer = 0.75;
        }
      } else if (h.state === 'hugging') {
        // Brief celebration/hug hop at the base doorway before entering
        h.hugTimer -= dt;
        h.group.position.y = WORLD_GROUND_Y + Math.abs(Math.sin(this.elapsed * 14 + h.phase)) * 0.34;
        h.leftArm.rotation.z = 1.9 + Math.sin(this.elapsed * 16) * 0.35;
        h.rightArm.rotation.z = -1.9 - Math.sin(this.elapsed * 16) * 0.35;
        if (h.hugTimer <= 0) {
          h.state = 'rescued';
          h.group.visible = false;
          this.savedCount++;
          callbacks.onHostageRescued();
        }
      }
    }

    return aboardCount;
  }

  public clear(): void {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.compounds = [];
    this.hostages = [];
    this.baseFlagMesh = null;
    this.baseRadarMesh = null;
  }
}
