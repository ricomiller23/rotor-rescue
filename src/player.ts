import * as THREE from 'three';
import { addInkOutline, createToonMaterial } from './toon';
import {
  FacingMode,
  HELI_CAPACITY,
  InputState,
  WORLD_CEILING_Y,
  WORLD_GROUND_Y,
} from './types';

export interface HelicopterCallbacks {
  onFire: (origin: THREE.Vector3, direction: THREE.Vector3, muzzlePos: THREE.Vector3) => void;
  onHardLanding: (impactSpeed: number, position: THREE.Vector3) => void;
  onDestroyed: (position: THREE.Vector3) => void;
  onDownwash: (groundPos: THREE.Vector3, intensity: number) => void;
}

export class PlayerHelicopter {
  public readonly group = new THREE.Group();
  public position = new THREE.Vector3(0, 2.2, 0);
  public velocity = new THREE.Vector3();
  public facing: FacingMode = 'left';
  public hull = 100;
  public readonly maxHull = 100;
  public aboard = 0;
  public readonly capacity = HELI_CAPACITY;
  public landed = false;
  public alive = true;
  public invulnTimer = 0;

  // Animated sub-parts
  private bodyGroup = new THREE.Group();
  private mainRotorGroup = new THREE.Group();
  private tailRotorGroup = new THREE.Group();
  private mainBlurDisc!: THREE.Mesh;
  private tailBlurDisc!: THREE.Mesh;
  private skidGroup = new THREE.Group();
  private cabinDoor!: THREE.Mesh;
  private pilotHead!: THREE.Mesh;
  private chinTurret = new THREE.Group();
  private muzzlePoint = new THREE.Object3D();
  private muzzleFlashMesh!: THREE.Mesh;
  private strobeRed!: THREE.Mesh;
  private strobeGreen!: THREE.Mesh;
  private searchlightCone!: THREE.Mesh;

  // Kinematics
  private targetYaw = Math.PI; // left = PI, front = PI/2, right = 0
  private currentYaw = Math.PI;
  private currentPitch = 0;
  private currentRoll = 0;
  private skidCompression = 0;
  private doorOpenAmount = 0;
  private fireCooldown = 0;
  private muzzleFlashTimer = 0;
  private downwashTimer = 0;
  private rotorAngle = 0;
  private strobeTimer = 0;

  // Bounds
  private minX = -10;
  private maxX = 240;

  constructor() {
    this.buildModel();
    this.group.add(this.bodyGroup);
  }

  private buildModel(): void {
    const hullMainMat = createToonMaterial({
      color: 0xd94b2b, // High-visibility rescue vermilion
      rimColor: 0xffe4b5,
      rimStrength: 0.42,
    });
    const hullStripeMat = createToonMaterial({
      color: 0xf4f1e6, // Rescue cream stripe
      rimColor: 0xffffff,
      rimStrength: 0.3,
    });
    const darkMetalMat = createToonMaterial({
      color: 0x2b313a,
      bands: 3,
      rimColor: 0x99b4d4,
      rimStrength: 0.25,
    });
    const glassMat = createToonMaterial({
      color: 0x4ca9d4,
      bands: 3,
      rimColor: 0xd8f6ff,
      rimStrength: 0.55,
      transparent: true,
      opacity: 0.78,
    });
    const safetyYellowMat = createToonMaterial({
      color: 0xf6b922,
      bands: 3,
    });

    // Main fuselage cabin (facing +X in local space)
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.38, 1.48), hullMainMat);
    cabin.position.set(0.1, 0.25, 0);
    cabin.castShadow = true;
    cabin.receiveShadow = true;
    addInkOutline(cabin, 0.045);
    this.bodyGroup.add(cabin);

    // Rescue white stripe along sides
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.34, 0.28, 1.51), hullStripeMat);
    stripe.position.set(0.1, 0.14, 0);
    this.bodyGroup.add(stripe);

    // Tapered nose cone
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.72, 1.15, 8), hullMainMat);
    nose.rotation.z = -Math.PI / 2;
    nose.scale.set(0.86, 1, 1.0);
    nose.position.set(2.15, 0.05, 0);
    nose.castShadow = true;
    addInkOutline(nose, 0.04);
    this.bodyGroup.add(nose);

    // Cockpit canopy glass
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.78, 1.34), glassMat);
    canopy.position.set(1.32, 0.58, 0);
    canopy.rotation.z = -0.26;
    addInkOutline(canopy, 0.032);
    this.bodyGroup.add(canopy);

    // Pilot inside cockpit (head turns!)
    const pilotBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.42, 6), darkMetalMat);
    pilotBody.position.set(1.22, 0.28, 0.16);
    this.bodyGroup.add(pilotBody);

    this.pilotHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 10, 8),
      createToonMaterial({ color: 0xf0f4f8, bands: 3 })
    );
    this.pilotHead.position.set(1.25, 0.62, 0.16);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.26), darkMetalMat);
    visor.position.set(0.12, 0.02, 0);
    this.pilotHead.add(visor);
    this.bodyGroup.add(this.pilotHead);

    // Sliding side cabin door (slides back when landed to load hostages)
    this.cabinDoor = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.96, 0.12), hullStripeMat);
    this.cabinDoor.position.set(-0.22, 0.16, 0.74);
    const doorWindow = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.36, 0.14), glassMat);
    doorWindow.position.set(0, 0.2, 0);
    this.cabinDoor.add(doorWindow);
    const doorHazard = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.12, 0.13), safetyYellowMat);
    doorHazard.position.set(0, -0.38, 0);
    this.cabinDoor.add(doorHazard);
    addInkOutline(this.cabinDoor, 0.028);
    this.bodyGroup.add(this.cabinDoor);

    // Dark recessed cabin interior behind sliding door
    const interior = new THREE.Mesh(
      new THREE.BoxGeometry(1.08, 0.88, 0.1),
      new THREE.MeshBasicMaterial({ color: 0x181c24 })
    );
    interior.position.set(-0.22, 0.16, 0.7);
    this.bodyGroup.add(interior);

    // Twin turbine cowling on top
    const turbine = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.46, 0.94), darkMetalMat);
    turbine.position.set(-0.15, 1.12, 0);
    turbine.castShadow = true;
    addInkOutline(turbine, 0.035);
    this.bodyGroup.add(turbine);

    // Exhaust ports
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.45, 8), darkMetalMat);
    exhaust.rotation.z = Math.PI / 2;
    exhaust.position.set(-1.35, 1.1, 0);
    this.bodyGroup.add(exhaust);

    // Tail boom
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.38, 3.6, 8), hullMainMat);
    boom.rotation.z = Math.PI / 2;
    boom.position.set(-3.1, 0.48, 0);
    boom.castShadow = true;
    addInkOutline(boom, 0.036);
    this.bodyGroup.add(boom);

    // Horizontal stabilizer
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.09, 1.56), safetyYellowMat);
    hStab.position.set(-4.0, 0.52, 0);
    addInkOutline(hStab, 0.025);
    this.bodyGroup.add(hStab);

    // Vertical tail fin
    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.25, 0.16), hullMainMat);
    vFin.position.set(-4.72, 0.92, 0);
    vFin.rotation.z = 0.25;
    addInkOutline(vFin, 0.032);
    this.bodyGroup.add(vFin);

    // Main rotor mast & hub
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.55, 8), darkMetalMat);
    mast.position.set(0.05, 1.55, 0);
    this.bodyGroup.add(mast);

    this.mainRotorGroup.position.set(0.05, 1.84, 0);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.18, 8), safetyYellowMat);
    addInkOutline(hub, 0.024);
    this.mainRotorGroup.add(hub);

    // 4 realistic main rotor blades
    for (let i = 0; i < 4; i++) {
      const bladePivot = new THREE.Group();
      bladePivot.rotation.y = (i * Math.PI) / 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.05, 0.22), darkMetalMat);
      blade.position.set(1.85, 0, 0);
      blade.rotation.x = 0.08;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.055, 0.23), safetyYellowMat);
      tip.position.set(3.45, 0, 0);
      bladePivot.add(blade, tip);
      this.mainRotorGroup.add(bladePivot);
    }

    // Motion-blur rotor disc
    const blurDiscMat = new THREE.MeshBasicMaterial({
      color: 0xd8e2ec,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.mainBlurDisc = new THREE.Mesh(new THREE.RingGeometry(0.6, 3.65, 28), blurDiscMat);
    this.mainBlurDisc.rotation.x = -Math.PI / 2;
    this.mainRotorGroup.add(this.mainBlurDisc);
    this.bodyGroup.add(this.mainRotorGroup);

    // Tail rotor
    this.tailRotorGroup.position.set(-4.92, 1.05, 0.24);
    const tailHub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 6), safetyYellowMat);
    tailHub.rotation.x = Math.PI / 2;
    this.tailRotorGroup.add(tailHub);
    for (let i = 0; i < 2; i++) {
      const tBlade = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 0.04), darkMetalMat);
      tBlade.rotation.z = (i * Math.PI) / 2;
      this.tailRotorGroup.add(tBlade);
    }
    this.tailBlurDisc = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.62, 16), blurDiscMat);
    this.tailRotorGroup.add(this.tailBlurDisc);
    this.bodyGroup.add(this.tailRotorGroup);

    // Landing skids (separate group so they compress/flex on touchdown)
    this.skidGroup.position.set(0.1, -0.58, 0);
    for (const zSign of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 3.55, 8), darkMetalMat);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(0.1, -0.35, zSign * 0.88);
      addInkOutline(rail, 0.02);
      this.skidGroup.add(rail);

      // Curved front skid tip
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.52, 6), darkMetalMat);
      tip.rotation.z = Math.PI / 2 + 0.55;
      tip.position.set(2.02, -0.22, zSign * 0.88);
      this.skidGroup.add(tip);

      // Front & rear struts
      for (const xPos of [-0.75, 0.95]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.62, 6), darkMetalMat);
        strut.position.set(xPos, -0.08, zSign * 0.68);
        strut.rotation.x = zSign * -0.45;
        this.skidGroup.add(strut);
      }
    }
    this.bodyGroup.add(this.skidGroup);

    // Chin-mounted autocannon turret
    this.chinTurret.position.set(1.95, -0.42, 0);
    const turretMount = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), darkMetalMat);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.92, 6), darkMetalMat);
    barrel.rotation.z = -Math.PI / 2;
    barrel.position.set(0.45, 0, 0);
    this.chinTurret.add(turretMount, barrel);

    this.muzzlePoint.position.set(0.96, 0, 0);
    this.chinTurret.add(this.muzzlePoint);

    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff099 })
    );
    this.muzzleFlashMesh.position.set(1.02, 0, 0);
    this.muzzleFlashMesh.visible = false;
    this.chinTurret.add(this.muzzleFlashMesh);
    this.bodyGroup.add(this.chinTurret);

    // Navigation strobes
    this.strobeRed = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xff2a2a })
    );
    this.strobeRed.position.set(0.2, 0.45, -0.82);
    this.strobeGreen = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x38ff6e })
    );
    this.strobeGreen.position.set(0.2, 0.45, 0.82);
    this.bodyGroup.add(this.strobeRed, this.strobeGreen);

    // Night searchlight cone (toggled on night level)
    const coneGeo = new THREE.ConeGeometry(2.8, 12, 14, 1, true);
    coneGeo.translate(0, -6, 0);
    this.searchlightCone = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfff4c2,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.searchlightCone.position.set(2.1, -0.2, 0);
    this.searchlightCone.rotation.z = 0.52;
    this.searchlightCone.visible = false;
    this.bodyGroup.add(this.searchlightCone);
  }

  public setWorldBounds(minX: number, maxX: number): void {
    this.minX = minX;
    this.maxX = maxX;
  }

  public setNightMode(isNight: boolean): void {
    this.searchlightCone.visible = isNight;
  }

  public resetAtBase(baseX: number): void {
    this.position.set(baseX, WORLD_GROUND_Y + 0.96, 0);
    this.velocity.set(0, 0, 0);
    this.facing = 'left';
    this.targetYaw = Math.PI;
    this.currentYaw = Math.PI;
    this.currentPitch = 0;
    this.currentRoll = 0;
    this.hull = this.maxHull;
    this.aboard = 0;
    this.landed = true;
    this.alive = true;
    this.invulnTimer = 2.0;
    this.skidCompression = 0;
    this.doorOpenAmount = 0;
    this.group.visible = true;
    this.syncTransform();
  }

  public rotateFacing(dir: -1 | 1): void {
    const order: FacingMode[] = ['left', 'front', 'right'];
    const idx = order.indexOf(this.facing);
    const nextIdx = Math.max(0, Math.min(order.length - 1, idx + dir));
    this.facing = order[nextIdx];
    this.updateTargetYaw();
  }

  private updateTargetYaw(): void {
    if (this.facing === 'right') this.targetYaw = 0;
    else if (this.facing === 'front') this.targetYaw = Math.PI / 2;
    else this.targetYaw = Math.PI;
  }

  public takeDamage(amount: number, callbacks: HelicopterCallbacks): void {
    if (!this.alive || this.invulnTimer > 0) return;
    this.hull = Math.max(0, this.hull - amount);
    if (this.hull <= 0) {
      this.alive = false;
      this.group.visible = false;
      callbacks.onDestroyed(this.position.clone());
    }
  }

  /**
   * Title-screen autonomous fly-past animation.
   */
  public updateTitleFlyby(dt: number, elapsed: number, centerX: number): void {
    this.alive = true;
    this.group.visible = true;
    const sweep = ((elapsed * 14) % 120) - 60;
    this.position.set(
      centerX + sweep,
      7.5 + Math.sin(elapsed * 2.1) * 1.4,
      0
    );
    this.facing = 'right';
    this.currentYaw = 0;
    this.currentPitch = -0.14 + Math.cos(elapsed * 2.1) * 0.05;
    this.currentRoll = Math.sin(elapsed * 1.4) * 0.08;
    this.animateParts(dt, 1.0, false);
    this.syncTransform();
  }

  public update(dt: number, input: InputState, callbacks: HelicopterCallbacks): void {
    if (!this.alive) return;

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this.group.visible = Math.floor(this.invulnTimer * 16) % 2 === 0 || this.invulnTimer === 0;
    } else {
      this.group.visible = true;
    }

    // Facing rotation
    if (input.rotateLeftJustPressed) this.rotateFacing(-1);
    if (input.rotateRightJustPressed) this.rotateFacing(1);

    // Smooth flight physics locked to XY plane
    const accelX = 36;
    const accelY = 34;
    const dragX = 2.6;
    const dragY = 2.9;
    const gravity = this.landed && input.moveY <= 0.05 ? 0 : 8.5;

    this.velocity.x += input.moveX * accelX * dt;
    this.velocity.y += (input.moveY * accelY - gravity) * dt;

    // Hover assist when no vertical input and airborne
    if (!this.landed && Math.abs(input.moveY) < 0.08) {
      this.velocity.y += (gravity - this.velocity.y * 2.2) * dt;
    }

    this.velocity.x *= Math.exp(-dragX * dt);
    this.velocity.y *= Math.exp(-dragY * dt);

    // Clamp max speeds
    const maxVx = 24;
    const maxVy = 17;
    this.velocity.x = THREE.MathUtils.clamp(this.velocity.x, -maxVx, maxVx);
    this.velocity.y = THREE.MathUtils.clamp(this.velocity.y, -maxVy, maxVy);

    // Prevent horizontal sliding while firmly landed
    if (this.landed && input.moveY <= 0.1) {
      this.velocity.x *= Math.exp(-9 * dt);
    }

    const prevY = this.position.y;
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt;

    // World bounds
    this.position.x = THREE.MathUtils.clamp(this.position.x, this.minX, this.maxX);
    if (this.position.y > WORLD_CEILING_Y) {
      this.position.y = WORLD_CEILING_Y;
      this.velocity.y = Math.min(0, this.velocity.y);
    }

    // Ground contact & gentle vs hard landing
    const groundRestY = WORLD_GROUND_Y + 0.96;
    if (this.position.y <= groundRestY) {
      const impactSpeed = -this.velocity.y;
      if (!this.landed && prevY > groundRestY + 0.05) {
        // Compress landing skids proportionally to touchdown speed
        this.skidCompression = Math.min(0.28, impactSpeed * 0.032);
        if (impactSpeed > 7.8) {
          callbacks.onHardLanding(impactSpeed, this.position.clone());
          this.takeDamage(Math.min(45, (impactSpeed - 6.5) * 6.5), callbacks);
        }
      }
      this.position.y = groundRestY;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.landed = true;
    } else if (this.position.y > groundRestY + 0.12) {
      this.landed = false;
    }

    // Smooth yaw interpolation
    this.currentYaw = THREE.MathUtils.lerp(this.currentYaw, this.targetYaw, 1 - Math.exp(-12 * dt));

    // Body tilt with acceleration & velocity
    let targetPitch = 0;
    let targetRoll = 0;
    if (!this.landed) {
      if (this.facing === 'right') {
        targetPitch = -this.velocity.x * 0.017;
      } else if (this.facing === 'left') {
        targetPitch = this.velocity.x * 0.017;
      } else {
        targetRoll = -this.velocity.x * 0.018;
        targetPitch = -0.14; // slight forward dip when facing camera
      }
    }
    this.currentPitch = THREE.MathUtils.lerp(this.currentPitch, targetPitch, 1 - Math.exp(-8 * dt));
    this.currentRoll = THREE.MathUtils.lerp(this.currentRoll, targetRoll, 1 - Math.exp(-8 * dt));

    // Chin turret aim: facing sideways fires horizontally, facing camera fires downward/forward at ground
    const turretPitch = this.facing === 'front' ? -0.46 : -0.06;
    this.chinTurret.rotation.z = THREE.MathUtils.lerp(
      this.chinTurret.rotation.z,
      turretPitch,
      1 - Math.exp(-14 * dt)
    );

    // Firing autocannon
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (input.fire && this.fireCooldown <= 0) {
      this.fireCooldown = 0.13;
      this.muzzleFlashTimer = 0.045;
      this.syncTransform();
      const muzzlePos = new THREE.Vector3();
      this.muzzlePoint.getWorldPosition(muzzlePos);

      const dir = new THREE.Vector3();
      if (this.facing === 'right') {
        dir.set(1, -0.06 + this.currentPitch * 0.4, 0).normalize();
      } else if (this.facing === 'left') {
        dir.set(-1, -0.06 - this.currentPitch * 0.4, 0).normalize();
      } else {
        // Facing camera: shoot downward at ground targets (with slight bias from horizontal velocity)
        dir.set(THREE.MathUtils.clamp(this.velocity.x * 0.035, -0.45, 0.45), -0.92, 0).normalize();
      }
      callbacks.onFire(muzzlePos.clone(), dir, muzzlePos);
    }

    // Rotor downwash spray when flying low over ground/water
    const altitude = this.position.y - groundRestY;
    if (altitude < 8.5) {
      this.downwashTimer -= dt;
      if (this.downwashTimer <= 0) {
        const intensity = 1 - altitude / 8.5;
        this.downwashTimer = 0.045;
        callbacks.onDownwash(new THREE.Vector3(this.position.x, WORLD_GROUND_Y + 0.08, 0), intensity);
      }
    }

    const thrustFactor = this.landed ? 0.65 : 1.0 + Math.min(0.45, this.velocity.length() * 0.025);
    this.animateParts(dt, thrustFactor, this.landed);
    this.syncTransform();
  }

  private animateParts(dt: number, thrustFactor: number, openDoor: boolean): void {
    // Spinning rotors
    this.rotorAngle += dt * (26 * thrustFactor);
    this.mainRotorGroup.rotation.y = this.rotorAngle;
    this.tailRotorGroup.rotation.z = this.rotorAngle * 2.4;
    (this.mainBlurDisc.material as THREE.MeshBasicMaterial).opacity =
      0.14 + Math.min(0.24, thrustFactor * 0.16);

    // Skid flex spring recovery
    this.skidCompression = THREE.MathUtils.lerp(this.skidCompression, 0, 1 - Math.exp(-10 * dt));
    this.skidGroup.position.y = -0.58 + this.skidCompression;
    this.skidGroup.scale.y = 1 - this.skidCompression * 0.9;

    // Sliding cabin door opens when landed
    const targetDoor = openDoor ? 1 : 0;
    this.doorOpenAmount = THREE.MathUtils.lerp(this.doorOpenAmount, targetDoor, 1 - Math.exp(-8 * dt));
    this.cabinDoor.position.x = -0.22 - this.doorOpenAmount * 0.92;

    // Pilot head looks toward velocity/facing
    const headLook = THREE.MathUtils.clamp(this.velocity.x * 0.03, -0.5, 0.5);
    this.pilotHead.rotation.y = headLook;

    // Muzzle flash
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      this.muzzleFlashMesh.visible = true;
      const s = 0.8 + Math.random() * 0.6;
      this.muzzleFlashMesh.scale.set(s * 1.4, s, s);
      this.muzzleFlashMesh.rotation.x += dt * 40;
    } else {
      this.muzzleFlashMesh.visible = false;
    }

    // Navigation strobe blink
    this.strobeTimer += dt;
    const blinkOn = Math.sin(this.strobeTimer * 7.5) > 0.3;
    this.strobeRed.visible = blinkOn;
    this.strobeGreen.visible = !blinkOn;
  }

  private syncTransform(): void {
    this.group.position.copy(this.position);
    this.bodyGroup.rotation.set(this.currentRoll, this.currentYaw, this.currentPitch, 'YXZ');
  }
}
