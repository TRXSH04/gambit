import * as THREE from "three";
import type { PieceColor } from "@/types/chess";

/**
 * Procedural 3D weapon & prop builders for Kill Pack A (Pawn, Rook, En Passant).
 *
 * Rules:
 * - Every prop creates fresh geometries/materials added to `ctx.sceneGroup`.
 * - NEVER mark any geometry/material with `userData.shared = true` so
 *   CutsceneDirector disposes 100% of temporary GPU resources on cutscene end.
 * - NEVER create shadow-casting lights inside props (use emissive/additive
 *   meshes + `ctx.vfx.flashLight(...)` only).
 */

function stdMat(
  color: number,
  metalness: number,
  roughness: number,
  emissive = 0x000000,
  emissiveIntensity = 0
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    emissive,
    emissiveIntensity,
  });
}

function glowMat(color: number, opacity = 0.92): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// ============================================================================
// 1. PAWN DROPKICK — Sneakers & Kinetic Speed Cone
// ============================================================================

export interface DropkickProps {
  bootGroup: THREE.Group;
  speedCone: THREE.Mesh;
  speedConeMat: THREE.MeshBasicMaterial;
}

export function createDropkickProps(): DropkickProps {
  const bootGroup = new THREE.Group();

  const soleMat = stdMat(0xf4f4f6, 0.05, 0.7);
  const upperMat = stdMat(0xd9383a, 0.15, 0.45);
  const stripeMat = stdMat(0xffffff, 0.1, 0.5);

  const buildBoot = (xOffset: number): THREE.Group => {
    const boot = new THREE.Group();
    boot.position.set(xOffset, 0, 0);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.28), soleMat);
    sole.position.set(0, 0.025, 0.04);
    boot.add(sole);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.22), upperMat);
    body.position.set(0, 0.085, 0.02);
    boot.add(body);

    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), soleMat);
    toe.scale.set(0.95, 0.65, 1.1);
    toe.position.set(0, 0.06, 0.13);
    boot.add(toe);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.025, 0.1), stripeMat);
    stripe.position.set(0, 0.088, 0.03);
    boot.add(stripe);

    return boot;
  };

  bootGroup.add(buildBoot(-0.11));
  bootGroup.add(buildBoot(0.11));
  bootGroup.visible = false;

  const speedConeMat = glowMat(0xffe099, 0.45);
  const speedConeGeo = new THREE.ConeGeometry(0.42, 1.35, 14, 1, true);
  // Orient tip forward along +Z, open skirt trailing -Z in geometry space
  speedConeGeo.rotateX(Math.PI / 2);
  const speedCone = new THREE.Mesh(speedConeGeo, speedConeMat);
  speedCone.visible = false;

  return { bootGroup, speedCone, speedConeMat };
}

// ============================================================================
// 2. PAWN BAT — Sculpted Baseball Bat + Star Twinkle
// ============================================================================

export interface BaseballBatProps {
  root: THREE.Group;
  starTwinkle: THREE.Group;
  starMat: THREE.MeshBasicMaterial;
}

export function createBaseballBatProps(): BaseballBatProps {
  const root = new THREE.Group();

  // Lathe profile for authentic baseball bat (origin at grip knob, pointing +Y)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.005, 0.0),
    new THREE.Vector2(0.045, 0.015),
    new THREE.Vector2(0.048, 0.045),
    new THREE.Vector2(0.026, 0.065),
    new THREE.Vector2(0.028, 0.32),
    new THREE.Vector2(0.042, 0.58),
    new THREE.Vector2(0.068, 0.85),
    new THREE.Vector2(0.076, 1.08),
    new THREE.Vector2(0.072, 1.24),
    new THREE.Vector2(0.045, 1.27),
    new THREE.Vector2(0.004, 1.255),
  ];
  const batGeo = new THREE.LatheGeometry(pts, 18);
  const woodMat = stdMat(0xd6a46c, 0.14, 0.34);
  const batMesh = new THREE.Mesh(batGeo, woodMat);
  root.add(batMesh);

  // Dark grip wrap around lower handle
  const gripGeo = new THREE.CylinderGeometry(0.031, 0.031, 0.25, 12);
  const gripMat = stdMat(0x1f2229, 0.1, 0.85);
  const grip = new THREE.Mesh(gripGeo, gripMat);
  grip.position.y = 0.19;
  root.add(grip);

  // Crimson & gold pro barrel rings
  const ringMat = stdMat(0xc93b3b, 0.35, 0.3);
  const band1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.073, 0.069, 0.06, 16),
    ringMat
  );
  band1.position.y = 0.88;
  root.add(band1);

  const goldRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.077, 0.076, 0.03, 16),
    stdMat(0xf5c95d, 0.8, 0.22)
  );
  goldRing.position.y = 0.94;
  root.add(goldRing);

  // Team-Rocket style 3D horizon star twinkle
  const starTwinkle = new THREE.Group();
  const starMat = glowMat(0xfff7cc, 0.95);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), starMat);
  starTwinkle.add(core);

  const spikeGeo = new THREE.OctahedronGeometry(0.14, 0);
  const spikeX = new THREE.Mesh(spikeGeo, starMat);
  spikeX.scale.set(9.5, 0.7, 0.7);
  starTwinkle.add(spikeX);

  const spikeY = new THREE.Mesh(spikeGeo, starMat);
  spikeY.scale.set(0.7, 9.5, 0.7);
  starTwinkle.add(spikeY);

  const spikeZ = new THREE.Mesh(spikeGeo, starMat);
  spikeZ.scale.set(0.7, 0.7, 9.5);
  starTwinkle.add(spikeZ);

  const diag1 = new THREE.Mesh(spikeGeo, starMat);
  diag1.scale.set(5.2, 0.45, 0.45);
  diag1.rotation.z = Math.PI / 4;
  starTwinkle.add(diag1);

  const diag2 = new THREE.Mesh(spikeGeo, starMat);
  diag2.scale.set(5.2, 0.45, 0.45);
  diag2.rotation.z = -Math.PI / 4;
  starTwinkle.add(diag2);

  starTwinkle.visible = false;

  return { root, starTwinkle, starMat };
}

// ============================================================================
// 3. PAWN GLOCK — Compact 3D Pistol with Recoiling Slide & Muzzle Flash
// ============================================================================

export interface GlockProps {
  root: THREE.Group;
  slide: THREE.Mesh;
  muzzleFlash: THREE.Group;
  muzzlePoint: THREE.Object3D;
  ejectionPoint: THREE.Object3D;
}

export function createGlockProps(): GlockProps {
  const root = new THREE.Group();

  const polymerMat = stdMat(0x1e2026, 0.2, 0.65);
  const steelMat = stdMat(0x4a505e, 0.85, 0.28);
  const barrelMat = stdMat(0x14161a, 0.9, 0.25);
  const sightMat = glowMat(0x4dff88, 0.95);

  // Lower polymer frame (points +Z)
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.065, 0.42), polymerMat);
  frame.position.set(0, 0.04, 0.14);
  root.add(frame);

  // Angled grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.24, 0.13), polymerMat);
  grip.position.set(0, -0.09, -0.01);
  grip.rotation.x = -0.24;
  root.add(grip);

  // Magazine baseplate
  const magPlate = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.03, 0.14), steelMat);
  magPlate.position.set(0, -0.21, -0.04);
  magPlate.rotation.x = -0.24;
  root.add(magPlate);

  // Trigger guard
  const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.016, 0.12), polymerMat);
  guardBottom.position.set(0, -0.035, 0.11);
  root.add(guardBottom);

  const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.065, 0.018), polymerMat);
  guardFront.position.set(0, -0.005, 0.165);
  root.add(guardFront);

  // Recoiling top slide
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.08, 0.44), steelMat);
  slide.position.set(0, 0.105, 0.135);
  root.add(slide);

  // Glowing tritium front/rear sights mounted on slide
  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.024, 0.024), sightMat);
  frontSight.position.set(0, 0.05, 0.19);
  slide.add(frontSight);

  const rearSightL = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.022, 0.02), sightMat);
  rearSightL.position.set(0.026, 0.048, -0.19);
  slide.add(rearSightL);

  const rearSightR = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.022, 0.02), sightMat);
  rearSightR.position.set(-0.026, 0.048, -0.19);
  slide.add(rearSightR);

  // Inner barrel bore tip
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.12, 10),
    barrelMat
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.105, 0.34);
  root.add(barrel);

  // Muzzle marker & star muzzle flash
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.105, 0.42);
  root.add(muzzlePoint);

  const ejectionPoint = new THREE.Object3D();
  ejectionPoint.position.set(-0.055, 0.125, 0.12);
  root.add(ejectionPoint);

  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.copy(muzzlePoint.position);
  const flashMat = glowMat(0xffd266, 0.95);
  const flashCoreMat = glowMat(0xffffff, 0.98);

  const fCore = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), flashCoreMat);
  muzzleFlash.add(fCore);

  const fSpikeGeo = new THREE.ConeGeometry(0.045, 0.34, 6);
  const fForward = new THREE.Mesh(fSpikeGeo, flashMat);
  fForward.rotation.x = Math.PI / 2;
  fForward.position.z = 0.16;
  muzzleFlash.add(fForward);

  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.22, 5), flashMat);
    fin.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
    fin.position.z = 0.04;
    muzzleFlash.add(fin);
  }
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  return { root, slide, muzzleFlash, muzzlePoint, ejectionPoint };
}

// ============================================================================
// 4. PAWN GRENADE — Frag Grenade + Detachable Pin + Mini Tactical Cover Barrier
// ============================================================================

export interface GrenadeProps {
  grenade: THREE.Group;
  pinRing: THREE.Mesh;
  blinkLed: THREE.Mesh;
  blinkMat: THREE.MeshBasicMaterial;
  coverBarrier: THREE.Group;
}

export function createGrenadeProps(): GrenadeProps {
  const grenade = new THREE.Group();

  const oliveMat = stdMat(0x47593a, 0.28, 0.58);
  const ribMat = stdMat(0x35442b, 0.3, 0.65);
  const fuseMat = stdMat(0x9ca4b0, 0.85, 0.28);
  const leverMat = stdMat(0x3a424d, 0.75, 0.35);

  // Pineapple / M67 ovoid body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 10), oliveMat);
  body.scale.set(0.92, 1.16, 0.92);
  grenade.add(body);

  // Horizontal segmentation bands
  for (let i = -1; i <= 1; i++) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.104 - Math.abs(i) * 0.014, 0.012, 6, 14),
      ribMat
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = i * 0.052;
    grenade.add(band);
  }

  // Top metallic fuse neck
  const fuse = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.044, 0.075, 10),
    fuseMat
  );
  fuse.position.y = 0.145;
  grenade.add(fuse);

  // Curved safety lever / spoon
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.15, 0.014), leverMat);
  lever.position.set(0, 0.095, -0.078);
  lever.rotation.x = 0.32;
  grenade.add(lever);

  // Blinking red fuse indicator LED for comedy readability
  const blinkMat = glowMat(0xff3333, 0.95);
  const blinkLed = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), blinkMat);
  blinkLed.position.set(0, 0.19, 0);
  blinkLed.visible = false;
  grenade.add(blinkLed);

  // Detachable silver pull-pin ring (added separately to sceneGroup by packA)
  const pinRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.048, 0.009, 8, 16),
    stdMat(0xdce2ea, 0.92, 0.18)
  );

  // Mini Tactical Cover Barrier (sandbags + yellow/black hazard shield)
  const coverBarrier = new THREE.Group();
  const sandMat = stdMat(0xb8a37a, 0.05, 0.88);
  const steelFrameMat = stdMat(0x2e333c, 0.78, 0.35);
  const hazardMat = stdMat(0xeab308, 0.25, 0.45);
  const stripeDarkMat = stdMat(0x181a1f, 0.2, 0.6);

  // Armored blast shield backing plate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.08), steelFrameMat);
  plate.position.set(0, 0.28, 0);
  coverBarrier.add(plate);

  // Yellow top caution strip + black stripes
  const cautionBar = new THREE.Mesh(new THREE.BoxGeometry(0.91, 0.11, 0.095), hazardMat);
  cautionBar.position.set(0, 0.48, 0);
  coverBarrier.add(cautionBar);

  for (let i = -2; i <= 2; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.115, 0.1), stripeDarkMat);
    stripe.position.set(i * 0.17, 0.48, 0);
    stripe.rotation.z = -0.35;
    coverBarrier.add(stripe);
  }

  // Stacked sandbags in front of the shield
  const bagGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const bagOffsets: [number, number, number][] = [
    [-0.28, 0.1, 0.12],
    [0.0, 0.1, 0.13],
    [0.28, 0.1, 0.12],
    [-0.15, 0.26, 0.11],
    [0.15, 0.26, 0.11],
  ];
  for (const [bx, by, bz] of bagOffsets) {
    const bag = new THREE.Mesh(bagGeo, sandMat);
    bag.scale.set(1.25, 0.62, 0.78);
    bag.position.set(bx, by, bz);
    coverBarrier.add(bag);
  }

  coverBarrier.visible = false;

  return { grenade, pinRing, blinkLed, blinkMat, coverBarrier };
}

// ============================================================================
// 5. PAWN BONK — Colossal Gleaming Chrome Bonk Mallet
// ============================================================================

export interface BonkMalletProps {
  pivot: THREE.Group;
  headCenter: THREE.Object3D;
}

export function createBonkMalletProps(): BonkMalletProps {
  const pivot = new THREE.Group();

  const chromeMat = stdMat(0xe6ebf2, 0.95, 0.12);
  const goldMat = stdMat(0xf5c84c, 0.88, 0.2);
  const redBandMat = stdMat(0xd9383a, 0.35, 0.3);
  const gripMat = stdMat(0x23262e, 0.15, 0.78);

  // Tall sturdy handle extending upward from pivot (y = 0 -> 2.15)
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.068, 2.05, 14),
    chromeMat
  );
  handle.position.y = 1.05;
  pivot.add(handle);

  // Rubber grip at bottom
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.078, 0.082, 0.42, 14),
    gripMat
  );
  grip.position.y = 0.24;
  pivot.add(grip);

  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), goldMat);
  pommel.position.y = 0.03;
  pivot.add(pommel);

  // Comically colossal gleaming chrome barrel head!
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 2.15, 0.08);
  pivot.add(headGroup);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 1.38, 22),
    chromeMat
  );
  barrel.rotation.x = Math.PI / 2;
  headGroup.add(barrel);

  // Beveled gold end-caps on front & back strike faces
  const capGeo = new THREE.CylinderGeometry(0.41, 0.48, 0.12, 22);
  const frontCap = new THREE.Mesh(capGeo, goldMat);
  frontCap.rotation.x = Math.PI / 2;
  frontCap.position.z = 0.73;
  headGroup.add(frontCap);

  const backCap = new THREE.Mesh(capGeo, goldMat);
  backCap.rotation.x = -Math.PI / 2;
  backCap.position.z = -0.73;
  headGroup.add(backCap);

  // Red comic racing stripes around barrel
  const stripeGeo = new THREE.TorusGeometry(0.465, 0.028, 8, 24);
  const stripe1 = new THREE.Mesh(stripeGeo, redBandMat);
  stripe1.position.z = 0.34;
  headGroup.add(stripe1);

  const stripe2 = new THREE.Mesh(stripeGeo, redBandMat);
  stripe2.position.z = -0.34;
  headGroup.add(stripe2);

  // Center collar mount
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.12, 0.22, 14),
    goldMat
  );
  collar.position.y = -0.44;
  headGroup.add(collar);

  const headCenter = new THREE.Object3D();
  headCenter.position.set(0, 2.15, 0.72);
  pivot.add(headCenter);

  return { pivot, headCenter };
}

// ============================================================================
// 6. ROOK MISSILE — Split Crown, 4-Tube Rocket Turret, Laser Lock & Missile
// ============================================================================

export interface RookMissileProps {
  turretBase: THREE.Group;
  capLeft: THREE.Mesh;
  capRight: THREE.Mesh;
  launcherPod: THREE.Group;
  laserBeam: THREE.Mesh;
  laserMat: THREE.MeshBasicMaterial;
  reticle: THREE.Group;
  reticleInner: THREE.Mesh;
  missile: THREE.Group;
  missileFlame: THREE.Mesh;
}

export function createRookMissileProps(attackerColor: PieceColor): RookMissileProps {
  const turretBase = new THREE.Group();

  const stoneHex = attackerColor === "w" ? 0xe6e4dc : 0x262932;
  const stoneMat = stdMat(stoneHex, 0.18, 0.45);
  const steelMat = stdMat(0x3a404d, 0.82, 0.32);
  const darkMat = stdMat(0x181b21, 0.75, 0.4);
  const accentRed = stdMat(0xd9383a, 0.35, 0.35);

  // Two semicircular crown cap halves that split open on top of the rook
  const halfGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.14, 14, 1, false, 0, Math.PI);
  const capLeft = new THREE.Mesh(halfGeo, stoneMat);
  capLeft.position.set(0, 0.04, 0);
  turretBase.add(capLeft);

  const capRight = new THREE.Mesh(halfGeo, stoneMat);
  capRight.rotation.y = Math.PI;
  capRight.position.set(0, 0.04, 0);
  turretBase.add(capRight);

  // Rising 4-tube rocket turret pod
  const launcherPod = new THREE.Group();
  turretBase.add(launcherPod);

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.25, 0.26, 14),
    darkMat
  );
  pedestal.position.y = 0.08;
  launcherPod.add(pedestal);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.44), steelMat);
  housing.position.set(0, 0.36, 0);
  launcherPod.add(housing);

  // 4 launch tubes with crimson warhead tips visible inside
  const tubeGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.48, 12);
  const tipGeo = new THREE.ConeGeometry(0.06, 0.11, 10);
  const offsets: [number, number][] = [
    [-0.11, 0.44],
    [0.11, 0.44],
    [-0.11, 0.28],
    [0.11, 0.28],
  ];
  for (const [ox, oy] of offsets) {
    const tube = new THREE.Mesh(tubeGeo, darkMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(ox, oy, 0.04);
    launcherPod.add(tube);

    const tip = new THREE.Mesh(tipGeo, accentRed);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(ox, oy, 0.28);
    launcherPod.add(tip);
  }

  // Glowing red targeting sensor eye
  const sensorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.14), darkMat);
  sensorHousing.position.set(0, 0.58, 0.12);
  launcherPod.add(sensorHousing);

  const sensorLens = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 10, 8),
    glowMat(0xff2a2a, 0.98)
  );
  sensorLens.position.set(0, 0.58, 0.19);
  launcherPod.add(sensorLens);

  // Sweeping red target-lock laser beam (unit length along +Z, scaled dynamically)
  const laserMat = glowMat(0xff2233, 0.88);
  const laserGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 8);
  laserGeo.rotateX(Math.PI / 2);
  laserGeo.translate(0, 0, 0.5);
  const laserBeam = new THREE.Mesh(laserGeo, laserMat);
  laserBeam.visible = false;

  // Ground target-lock reticle around victim
  const reticle = new THREE.Group();
  const retMat = glowMat(0xff2838, 0.9);
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.53, 24), retMat);
  outerRing.rotation.x = -Math.PI / 2;
  reticle.add(outerRing);

  const reticleInner = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.29, 4), retMat);
  reticleInner.rotation.x = -Math.PI / 2;
  reticle.add(reticleInner);

  for (let i = 0; i < 4; i++) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.015, 0.04), retMat);
    const angle = (i * Math.PI) / 2;
    tick.position.set(Math.cos(angle) * 0.52, 0.01, Math.sin(angle) * 0.52);
    tick.rotation.y = -angle;
    reticle.add(tick);
  }
  reticle.visible = false;

  // Detailed Homing Missile (points +Z in local space)
  const missile = new THREE.Group();
  const fuselageMat = stdMat(0xf0f2f7, 0.35, 0.28);
  const fuselage = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.082, 0.62, 14),
    fuselageMat
  );
  fuselage.rotation.x = Math.PI / 2;
  missile.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 14), accentRed);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 0.43;
  missile.add(nose);

  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.09, 14),
    darkMat
  );
  stripe.rotation.x = Math.PI / 2;
  stripe.position.z = 0.12;
  missile.add(stripe);

  // 4 swept tail fins
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.22, 0.16), darkMat);
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    fin.position.set(Math.cos(angle) * 0.1, Math.sin(angle) * 0.1, -0.24);
    fin.rotation.z = angle - Math.PI / 2;
    missile.add(fin);
  }

  // Glowing rocket exhaust cone at tail (-Z)
  const flameMat = glowMat(0xff9922, 0.95);
  const missileFlame = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.46, 10), flameMat);
  missileFlame.rotation.x = -Math.PI / 2;
  missileFlame.position.z = -0.54;
  missile.add(missileFlame);

  missile.visible = false;

  return {
    turretBase,
    capLeft,
    capRight,
    launcherPod,
    laserBeam,
    laserMat,
    reticle,
    reticleInner,
    missile,
    missileFlame,
  };
}

// ============================================================================
// 7. ROOK MINIGUN — 6-Barrel Spinning Gatling Gun + Muzzle Flare
// ============================================================================

export interface RookMinigunProps {
  root: THREE.Group;
  barrelCluster: THREE.Group;
  muzzleFlare: THREE.Group;
  muzzlePoint: THREE.Object3D;
  ejectionPoint: THREE.Object3D;
}

export function createRookMinigunProps(): RookMinigunProps {
  const root = new THREE.Group();

  const gunmetalMat = stdMat(0x303540, 0.88, 0.28);
  const barrelMat = stdMat(0x525a6a, 0.92, 0.22);
  const brassMat = stdMat(0xd4a438, 0.86, 0.24);
  const darkMat = stdMat(0x181a20, 0.7, 0.45);

  // Articulated mounting arm attaching to Rook's side
  const mountArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.16), darkMat);
  mountArm.position.set(0.18, 0.0, -0.05);
  root.add(mountArm);

  // Cylindrical electric drive motor & breech housing
  const breech = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.15, 0.44, 14),
    gunmetalMat
  );
  breech.rotation.x = Math.PI / 2;
  breech.position.set(0, 0, -0.06);
  root.add(breech);

  // Ammo feed box + brass belt hint
  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.22), darkMat);
  ammoBox.position.set(0.14, -0.14, -0.04);
  root.add(ammoBox);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.12), brassMat);
  belt.position.set(0.09, -0.04, -0.02);
  root.add(belt);

  // Top tactical carry handle
  const handleTop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.28), darkMat);
  handleTop.position.set(0, 0.22, -0.04);
  root.add(handleTop);

  // Spinning 6-barrel cluster!
  const barrelCluster = new THREE.Group();
  barrelCluster.position.set(0, 0, 0.16);
  root.add(barrelCluster);

  const singleBarrelGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.88, 8);
  const barrelRadius = 0.085;
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const b = new THREE.Mesh(singleBarrelGeo, barrelMat);
    b.rotation.x = Math.PI / 2;
    b.position.set(Math.cos(angle) * barrelRadius, Math.sin(angle) * barrelRadius, 0.44);
    barrelCluster.add(b);
  }

  // Two perforated barrel clamps
  const clampGeo = new THREE.CylinderGeometry(0.118, 0.118, 0.045, 14);
  const clampMid = new THREE.Mesh(clampGeo, gunmetalMat);
  clampMid.rotation.x = Math.PI / 2;
  clampMid.position.z = 0.42;
  barrelCluster.add(clampMid);

  const clampFront = new THREE.Mesh(clampGeo, gunmetalMat);
  clampFront.rotation.x = Math.PI / 2;
  clampFront.position.z = 0.82;
  barrelCluster.add(clampFront);

  // Muzzle & ejection points
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, 1.08);
  root.add(muzzlePoint);

  const ejectionPoint = new THREE.Object3D();
  ejectionPoint.position.set(-0.15, 0.02, 0.02);
  root.add(ejectionPoint);

  // Blinding multi-petal muzzle flare
  const muzzleFlare = new THREE.Group();
  muzzleFlare.position.copy(muzzlePoint.position);
  const flareOuterMat = glowMat(0xffaa33, 0.92);
  const flareCoreMat = glowMat(0xffffff, 0.98);

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), flareCoreMat);
  muzzleFlare.add(core);

  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.62, 8), flareOuterMat);
  jet.rotation.x = Math.PI / 2;
  jet.position.z = 0.28;
  muzzleFlare.add(jet);

  for (let i = 0; i < 6; i++) {
    const petal = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.36, 5), flareOuterMat);
    petal.rotation.z = (i * Math.PI) / 3;
    petal.position.z = 0.06;
    muzzleFlare.add(petal);
  }
  muzzleFlare.visible = false;
  root.add(muzzleFlare);

  return { root, barrelCluster, muzzleFlare, muzzlePoint, ejectionPoint };
}

// ============================================================================
// 8. ROOK TANK — Heavy Armored Tank Cannon Turret + Explosive AP Shell
// ============================================================================

export interface RookTankProps {
  turret: THREE.Group;
  barrelAssembly: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleBlast: THREE.Group;
  shell: THREE.Group;
}

export function createRookTankProps(): RookTankProps {
  const turret = new THREE.Group();

  const armorMat = stdMat(0x465242, 0.45, 0.52);
  const darkSteelMat = stdMat(0x282d35, 0.82, 0.32);
  const accentMat = stdMat(0x63705e, 0.4, 0.5);

  // Main sloped tank turret hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.28, 0.72), armorMat);
  hull.position.set(0, 0.16, -0.02);
  turret.add(hull);

  // Sloped front armor cheeks
  const glacis = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.22), accentMat);
  glacis.position.set(0, 0.14, 0.36);
  glacis.rotation.x = 0.36;
  turret.add(glacis);

  // Commander cupola hatch
  const cupola = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.16, 0.09, 12),
    darkSteelMat
  );
  cupola.position.set(0.13, 0.33, -0.1);
  turret.add(cupola);

  // Rear turret bustle
  const bustle = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.18, 0.22), darkSteelMat);
  bustle.position.set(0, 0.18, -0.44);
  turret.add(bustle);

  // Recoiling barrel assembly
  const barrelAssembly = new THREE.Group();
  barrelAssembly.position.set(0, 0.16, 0.36);
  turret.add(barrelAssembly);

  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.18), darkSteelMat);
  barrelAssembly.add(mantlet);

  const tubeRear = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.082, 0.48, 14),
    armorMat
  );
  tubeRear.rotation.x = Math.PI / 2;
  tubeRear.position.z = 0.26;
  barrelAssembly.add(tubeRear);

  // Bore evacuator (fume extractor) bulge
  const evacuator = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.088, 0.22, 14),
    darkSteelMat
  );
  evacuator.rotation.x = Math.PI / 2;
  evacuator.position.z = 0.56;
  barrelAssembly.add(evacuator);

  const tubeFront = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.064, 0.52, 14),
    armorMat
  );
  tubeFront.rotation.x = Math.PI / 2;
  tubeFront.position.z = 0.88;
  barrelAssembly.add(tubeFront);

  // Iconic heavy muzzle brake
  const brake = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.14, 0.18), darkSteelMat);
  brake.position.z = 1.18;
  barrelAssembly.add(brake);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, 1.32);
  barrelAssembly.add(muzzlePoint);

  // Muzzle blast flash cones
  const muzzleBlast = new THREE.Group();
  muzzleBlast.position.copy(muzzlePoint.position);
  const blastMat = glowMat(0xffbb44, 0.94);
  const blastCore = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), glowMat(0xffffff, 0.98));
  muzzleBlast.add(blastCore);

  const blastForward = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.95, 10), blastMat);
  blastForward.rotation.x = Math.PI / 2;
  blastForward.position.z = 0.42;
  muzzleBlast.add(blastForward);

  const brakeJetL = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 8), blastMat);
  brakeJetL.rotation.z = -Math.PI / 2;
  brakeJetL.position.set(0.26, 0, -0.14);
  muzzleBlast.add(brakeJetL);

  const brakeJetR = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 8), blastMat);
  brakeJetR.rotation.z = Math.PI / 2;
  brakeJetR.position.set(-0.26, 0, -0.14);
  muzzleBlast.add(brakeJetR);

  muzzleBlast.visible = false;
  barrelAssembly.add(muzzleBlast);

  // Explosive AP Shell (points +Z)
  const shell = new THREE.Group();
  const brassShellMat = stdMat(0xe5b84b, 0.88, 0.2);
  const warheadMat = stdMat(0xd9383a, 0.4, 0.3, 0x661100, 0.35);

  const shellBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.072, 0.32, 12),
    brassShellMat
  );
  shellBody.rotation.x = Math.PI / 2;
  shell.add(shellBody);

  const shellTip = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.22, 12), warheadMat);
  shellTip.rotation.x = Math.PI / 2;
  shellTip.position.z = 0.27;
  shell.add(shellTip);

  const shellTail = new THREE.Mesh(
    new THREE.ConeGeometry(0.075, 0.45, 8),
    glowMat(0xffaa22, 0.95)
  );
  shellTail.rotation.x = -Math.PI / 2;
  shellTail.position.z = -0.36;
  shell.add(shellTail);

  shell.visible = false;

  return { turret, barrelAssembly, muzzlePoint, muzzleBlast, shell };
}

// ============================================================================
// 9. ROOK ANVIL — Giant Black-Iron Cartoon Anvil + Growing Shadow Disc
// ============================================================================

export interface AnvilProps {
  anvil: THREE.Group;
  shadowGroup: THREE.Group;
  shadowMat: THREE.MeshBasicMaterial;
  warningMat: THREE.MeshBasicMaterial;
}

export function createAnvilProps(): AnvilProps {
  const anvil = new THREE.Group();

  const ironMat = stdMat(0x1f222a, 0.82, 0.32);
  const topSteelMat = stdMat(0x4b5263, 0.9, 0.2);
  const badgeMat = stdMat(0xd8dde8, 0.9, 0.18);

  // Heavy flared base foot (bottom at y = 0)
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.62), ironMat);
  foot.position.set(0, 0.09, 0);
  anvil.add(foot);

  // Tapered waist column
  const waist = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.42), ironMat);
  waist.position.set(-0.04, 0.34, 0);
  anvil.add(waist);

  // Massive overhanging top block
  const topBody = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.36, 0.56), ironMat);
  topBody.position.set(-0.05, 0.66, 0);
  anvil.add(topBody);

  // Gleaming forged striking face plate on very top
  const facePlate = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.05, 0.58), topSteelMat);
  facePlate.position.set(-0.05, 0.855, 0);
  anvil.add(facePlate);

  // Iconic pointed tapered anvil horn extending +X
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.72, 12), ironMat);
  horn.rotation.z = -Math.PI / 2;
  horn.scale.set(0.75, 1.0, 0.92);
  horn.position.set(0.74, 0.69, 0);
  anvil.add(horn);

  // Squared heel extending -X
  const heel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.48), ironMat);
  heel.position.set(-0.62, 0.72, 0);
  anvil.add(heel);

  // Metallic "100T" accent bar on side for light-catching readability
  const emblemFront = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.03), badgeMat);
  emblemFront.position.set(-0.05, 0.64, 0.285);
  anvil.add(emblemFront);

  const emblemBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.03), badgeMat);
  emblemBack.position.set(-0.05, 0.64, -0.285);
  anvil.add(emblemBack);

  // Scale anvil to be hilariously imposing (wider than a board square!)
  anvil.scale.setScalar(1.22);
  anvil.visible = false;

  // Growing dark shadow disc on victim's square
  const shadowGroup = new THREE.Group();
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x050608,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.58, 24), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowGroup.add(shadowDisc);

  const warningMat = glowMat(0xff6644, 0.0);
  const warningRing = new THREE.Mesh(new THREE.RingGeometry(0.54, 0.6, 24), warningMat);
  warningRing.rotation.x = -Math.PI / 2;
  warningRing.position.y = 0.004;
  shadowGroup.add(warningRing);

  return { anvil, shadowGroup, shadowMat, warningMat };
}

// ============================================================================
// 10. SPECIAL EN PASSANT — Deal-With-It Shades + Sideways Slap Kinetic Arc
// ============================================================================

export interface EnPassantProps {
  shades: THREE.Group;
  slapArc: THREE.Group;
  slapMat: THREE.MeshBasicMaterial;
}

export function createEnPassantProps(): EnPassantProps {
  // Crisp glossy black "Deal With It" pixel sunglasses
  const shades = new THREE.Group();
  const frameMat = stdMat(0x0c0d11, 0.4, 0.15);
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // Main horizontal brow bar
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.05), frameMat);
  brow.position.set(0, 0.035, 0.18);
  shades.add(brow);

  // Left & right lens blocks
  const lensL = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.052), frameMat);
  lensL.position.set(0.115, -0.025, 0.18);
  shades.add(lensL);

  const lensR = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.052), frameMat);
  lensR.position.set(-0.115, -0.025, 0.18);
  shades.add(lensR);

  // Side arms wrapping around pawn head
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 0.28), frameMat);
  armL.position.set(0.215, 0.02, 0.04);
  shades.add(armL);

  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 0.28), frameMat);
  armR.position.set(-0.215, 0.02, 0.04);
  shades.add(armR);

  // Classic diagonal white pixel glints on lenses
  const glint1 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.022, 0.058), glintMat);
  glint1.position.set(0.14, 0.002, 0.182);
  shades.add(glint1);

  const glint2 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.022, 0.058), glintMat);
  glint2.position.set(0.105, -0.028, 0.182);
  shades.add(glint2);

  const glint3 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.022, 0.058), glintMat);
  glint3.position.set(-0.09, 0.002, 0.182);
  shades.add(glint3);

  const glint4 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.022, 0.058), glintMat);
  glint4.position.set(-0.125, -0.028, 0.182);
  shades.add(glint4);

  shades.visible = false;

  // Casual sideways slap/snipe kinetic arc + cartoon white slap glove
  const slapArc = new THREE.Group();
  const slapMat = glowMat(0xfff1a8, 0.92);

  const arcMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.045, 8, 18, Math.PI * 0.72),
    slapMat
  );
  arcMesh.rotation.x = Math.PI / 2;
  slapArc.add(arcMesh);

  const gloveMat = stdMat(0xf8fafc, 0.08, 0.4);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.24), gloveMat);
  palm.position.set(0.55, 0, 0);
  slapArc.add(palm);

  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.09, 0.09, 10),
    stdMat(0xd9383a, 0.2, 0.5)
  );
  cuff.rotation.z = Math.PI / 2;
  cuff.position.set(0.4, 0, 0);
  slapArc.add(cuff);

  slapArc.visible = false;

  return { shades, slapArc, slapMat };
}
