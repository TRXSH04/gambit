import * as THREE from "three";
import type { PieceColor } from "@/types/chess";

/**
 * Procedural 3D weapon & prop builders for Kill Pack A (Pawn, Rook, En Passant).
 * OOMPH v2 Overhaul: +20-30% chunkier silhouettes, hotter emissives, massive muzzle flashes.
 *
 * Rules:
 * - Every prop creates fresh geometries/materials added to `ctx.sceneGroup`.
 * - NEVER mark any geometry/material with `userData.shared = true` so
 *   CutsceneDirector disposes 100% of temporary GPU resources on cutscene end.
 * - NEVER create shadow-casting or temporary THREE.Lights inside props
 *   (use emissive/additive meshes + `ctx.vfx.flashLight(...)` only).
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

function glowMat(color: number, opacity = 0.94): THREE.MeshBasicMaterial {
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
// 1. PAWN DROPKICK — Chunky Sneakers & Dual-Layer Mach-1 Kinetic Speed Cone
// ============================================================================

export interface DropkickProps {
  bootGroup: THREE.Group;
  speedCone: THREE.Mesh;
  speedConeMat: THREE.MeshBasicMaterial;
}

export function createDropkickProps(): DropkickProps {
  const bootGroup = new THREE.Group();

  const soleMat = stdMat(0xffffff, 0.08, 0.55, 0x332c22, 0.2);
  const upperMat = stdMat(0xe62e35, 0.2, 0.36, 0x770d12, 0.42);
  const stripeMat = stdMat(0xffdf6b, 0.55, 0.25, 0x885500, 0.45);

  const buildBoot = (xOffset: number): THREE.Group => {
    const boot = new THREE.Group();
    boot.position.set(xOffset, 0, 0);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.068, 0.35), soleMat);
    sole.position.set(0, 0.034, 0.05);
    boot.add(sole);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.115, 0.28), upperMat);
    body.position.set(0, 0.11, 0.025);
    boot.add(body);

    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), soleMat);
    toe.scale.set(0.96, 0.68, 1.15);
    toe.position.set(0, 0.078, 0.165);
    boot.add(toe);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.178, 0.036, 0.13), stripeMat);
    stripe.position.set(0, 0.112, 0.04);
    boot.add(stripe);

    return boot;
  };

  bootGroup.add(buildBoot(-0.135));
  bootGroup.add(buildBoot(0.135));
  bootGroup.visible = false;

  // Bigger blazing Mach-1 shock cone with hot inner plasma core
  const speedConeMat = glowMat(0xffbe55, 0.62);
  const speedConeGeo = new THREE.ConeGeometry(0.58, 1.85, 16, 1, true);
  // Orient tip forward along +Z, open skirt trailing -Z in geometry space
  speedConeGeo.rotateX(Math.PI / 2);
  const speedCone = new THREE.Mesh(speedConeGeo, speedConeMat);

  const innerConeGeo = new THREE.ConeGeometry(0.32, 1.28, 12, 1, true);
  innerConeGeo.rotateX(Math.PI / 2);
  const innerCone = new THREE.Mesh(innerConeGeo, glowMat(0xfff6cc, 0.72));
  innerCone.position.z = 0.2;
  speedCone.add(innerCone);

  speedCone.visible = false;

  return { bootGroup, speedCone, speedConeMat };
}

// ============================================================================
// 2. PAWN BAT — Oversized Pro Slugger Bat + Blazing Horizon Star Twinkle
// ============================================================================

export interface BaseballBatProps {
  root: THREE.Group;
  starTwinkle: THREE.Group;
  starMat: THREE.MeshBasicMaterial;
}

export function createBaseballBatProps(): BaseballBatProps {
  const root = new THREE.Group();

  // Chunkier +25% Lathe profile for authentic heavy slugger bat (origin at grip knob, pointing +Y)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.006, 0.0),
    new THREE.Vector2(0.058, 0.02),
    new THREE.Vector2(0.062, 0.058),
    new THREE.Vector2(0.034, 0.082),
    new THREE.Vector2(0.037, 0.4),
    new THREE.Vector2(0.056, 0.72),
    new THREE.Vector2(0.088, 1.06),
    new THREE.Vector2(0.099, 1.36),
    new THREE.Vector2(0.094, 1.56),
    new THREE.Vector2(0.058, 1.6),
    new THREE.Vector2(0.005, 1.58),
  ];
  const batGeo = new THREE.LatheGeometry(pts, 18);
  const woodMat = stdMat(0xe2ad6b, 0.16, 0.3, 0x3b2108, 0.16);
  const batMesh = new THREE.Mesh(batGeo, woodMat);
  root.add(batMesh);

  // Dark pro grip tape wrap around lower handle
  const gripGeo = new THREE.CylinderGeometry(0.041, 0.041, 0.32, 12);
  const gripMat = stdMat(0x1b1e25, 0.12, 0.82);
  const grip = new THREE.Mesh(gripGeo, gripMat);
  grip.position.y = 0.24;
  root.add(grip);

  // Hot crimson & glowing gold pro slugger barrel rings
  const ringMat = stdMat(0xe6353a, 0.35, 0.26, 0x881014, 0.48);
  const band1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.09, 0.085, 16),
    ringMat
  );
  band1.position.y = 1.1;
  root.add(band1);

  const goldRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.101, 0.099, 0.045, 16),
    stdMat(0xffd24d, 0.86, 0.18, 0x996600, 0.55)
  );
  goldRing.position.y = 1.18;
  root.add(goldRing);

  // Blazing Team-Rocket style 3D horizon star twinkle (+35% bolder!)
  const starTwinkle = new THREE.Group();
  const starMat = glowMat(0xfff9d6, 0.98);

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), starMat);
  starTwinkle.add(core);

  const spikeGeo = new THREE.OctahedronGeometry(0.19, 0);
  const spikeX = new THREE.Mesh(spikeGeo, starMat);
  spikeX.scale.set(11.5, 0.78, 0.78);
  starTwinkle.add(spikeX);

  const spikeY = new THREE.Mesh(spikeGeo, starMat);
  spikeY.scale.set(0.78, 11.5, 0.78);
  starTwinkle.add(spikeY);

  const spikeZ = new THREE.Mesh(spikeGeo, starMat);
  spikeZ.scale.set(0.78, 0.78, 11.5);
  starTwinkle.add(spikeZ);

  const diag1 = new THREE.Mesh(spikeGeo, starMat);
  diag1.scale.set(6.5, 0.52, 0.52);
  diag1.rotation.z = Math.PI / 4;
  starTwinkle.add(diag1);

  const diag2 = new THREE.Mesh(spikeGeo, starMat);
  diag2.scale.set(6.5, 0.52, 0.52);
  diag2.rotation.z = -Math.PI / 4;
  starTwinkle.add(diag2);

  starTwinkle.visible = false;

  return { root, starTwinkle, starMat };
}

// ============================================================================
// 3. PAWN GLOCK — Chunky Sideways Pistol with Recoiling Slide & HUGE Muzzle Flash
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

  const polymerMat = stdMat(0x1a1d24, 0.24, 0.58);
  const steelMat = stdMat(0x555d6e, 0.88, 0.22, 0x161c28, 0.2);
  const barrelMat = stdMat(0x14161a, 0.92, 0.2);
  const sightMat = glowMat(0x3bff7c, 0.98);

  // Lower polymer frame (+25% chunkier, points +Z)
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.084, 0.54), polymerMat);
  frame.position.set(0, 0.05, 0.175);
  root.add(frame);

  // Angled extended grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.31, 0.165), polymerMat);
  grip.position.set(0, -0.115, -0.015);
  grip.rotation.x = -0.24;
  root.add(grip);

  // Chunky extended magazine baseplate
  const magPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.122, 0.048, 0.18),
    stdMat(0xd4a438, 0.85, 0.24, 0x442a00, 0.25)
  );
  magPlate.position.set(0, -0.275, -0.055);
  magPlate.rotation.x = -0.24;
  root.add(magPlate);

  // Trigger guard
  const guardBottom = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.15), polymerMat);
  guardBottom.position.set(0, -0.045, 0.14);
  root.add(guardBottom);

  const guardFront = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.082, 0.024), polymerMat);
  guardFront.position.set(0, -0.006, 0.21);
  root.add(guardFront);

  // Heavy recoiling top slide
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.102, 0.56), steelMat);
  slide.position.set(0, 0.132, 0.17);
  root.add(slide);

  // Glowing neon-green tritium sights mounted on slide
  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.032, 0.032), sightMat);
  frontSight.position.set(0, 0.064, 0.24);
  slide.add(frontSight);

  const rearSightL = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.028, 0.026), sightMat);
  rearSightL.position.set(0.034, 0.062, -0.24);
  slide.add(rearSightL);

  const rearSightR = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.028, 0.026), sightMat);
  rearSightR.position.set(-0.034, 0.062, -0.24);
  slide.add(rearSightR);

  // Inner barrel bore tip
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.032, 0.16, 10),
    barrelMat
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.132, 0.44);
  root.add(barrel);

  // Muzzle marker & HUGE star muzzle flash
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.132, 0.54);
  root.add(muzzlePoint);

  const ejectionPoint = new THREE.Object3D();
  ejectionPoint.position.set(-0.072, 0.158, 0.15);
  root.add(ejectionPoint);

  const muzzleFlash = new THREE.Group();
  muzzleFlash.position.copy(muzzlePoint.position);
  const flashMat = glowMat(0xffb833, 0.96);
  const flashCoreMat = glowMat(0xffffff, 0.99);

  const fCore = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), flashCoreMat);
  muzzleFlash.add(fCore);

  const fForward = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.62, 7), flashMat);
  fForward.rotation.x = Math.PI / 2;
  fForward.position.z = 0.29;
  muzzleFlash.add(fForward);

  for (let i = 0; i < 6; i++) {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.4, 5), flashMat);
    fin.rotation.z = (i * Math.PI) / 3 + Math.PI / 6;
    fin.position.z = 0.06;
    muzzleFlash.add(fin);
  }
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  return { root, slide, muzzleFlash, muzzlePoint, ejectionPoint };
}

// ============================================================================
// 4. PAWN GRENADE — Chunky Frag Grenade + Hot LED + Bold Tactical Cover Barrier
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

  const oliveMat = stdMat(0x4c613c, 0.3, 0.52);
  const ribMat = stdMat(0x36472a, 0.34, 0.6);
  const fuseMat = stdMat(0xb2bac6, 0.88, 0.22);
  const leverMat = stdMat(0x3f4754, 0.78, 0.32);

  // Chunkier +28% Pineapple / M67 ovoid body
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.148, 14, 10), oliveMat);
  body.scale.set(0.92, 1.16, 0.92);
  grenade.add(body);

  // Horizontal segmentation bands
  for (let i = -1; i <= 1; i++) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.134 - Math.abs(i) * 0.018, 0.016, 6, 14),
      ribMat
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = i * 0.066;
    grenade.add(band);
  }

  // Hot crimson danger band around neck
  const dangerBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.064, 0.032, 12),
    stdMat(0xff2b2b, 0.3, 0.3, 0xaa1111, 0.7)
  );
  dangerBand.position.y = 0.142;
  grenade.add(dangerBand);

  // Top metallic fuse neck
  const fuse = new THREE.Mesh(
    new THREE.CylinderGeometry(0.046, 0.056, 0.095, 10),
    fuseMat
  );
  fuse.position.y = 0.19;
  grenade.add(fuse);

  // Curved safety lever / spoon
  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.19, 0.018), leverMat);
  lever.position.set(0, 0.12, -0.1);
  lever.rotation.x = 0.32;
  grenade.add(lever);

  // Big blinding red fuse indicator LED + additive halo for instant readability
  const blinkMat = glowMat(0xff2222, 0.98);
  const blinkLed = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), blinkMat);
  blinkLed.position.set(0, 0.25, 0);
  const blinkHalo = new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 8, 6),
    glowMat(0xff4422, 0.55)
  );
  blinkLed.add(blinkHalo);
  blinkLed.visible = false;
  grenade.add(blinkLed);

  // Detachable gleaming silver pull-pin ring (+25%)
  const pinRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.062, 0.013, 8, 16),
    stdMat(0xe8eef6, 0.94, 0.16, 0x333c48, 0.25)
  );

  // Bold Mini Tactical Cover Barrier (+22% chunkier sandbags & hazard shield)
  const coverBarrier = new THREE.Group();
  const sandMat = stdMat(0xc4ad7f, 0.06, 0.84);
  const steelFrameMat = stdMat(0x2b303a, 0.82, 0.32);
  const hazardMat = stdMat(0xffc314, 0.28, 0.38, 0x664400, 0.38);
  const stripeDarkMat = stdMat(0x14161b, 0.2, 0.58);

  // Armored blast shield backing plate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.68, 0.1), steelFrameMat);
  plate.position.set(0, 0.34, 0);
  coverBarrier.add(plate);

  // Hot yellow top caution strip + black stripes
  const cautionBar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 0.118), hazardMat);
  cautionBar.position.set(0, 0.58, 0);
  coverBarrier.add(cautionBar);

  for (let i = -2; i <= 2; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.146, 0.125), stripeDarkMat);
    stripe.position.set(i * 0.21, 0.58, 0);
    stripe.rotation.z = -0.35;
    coverBarrier.add(stripe);
  }

  // Plump stacked sandbags in front of the shield
  const bagGeo = new THREE.SphereGeometry(0.195, 10, 8);
  const bagOffsets: [number, number, number][] = [
    [-0.34, 0.12, 0.15],
    [0.0, 0.12, 0.16],
    [0.34, 0.12, 0.15],
    [-0.18, 0.32, 0.14],
    [0.18, 0.32, 0.14],
  ];
  for (const [bx, by, bz] of bagOffsets) {
    const bag = new THREE.Mesh(bagGeo, sandMat);
    bag.scale.set(1.25, 0.64, 0.8);
    bag.position.set(bx, by, bz);
    coverBarrier.add(bag);
  }

  coverBarrier.visible = false;

  return { grenade, pinRing, blinkLed, blinkMat, coverBarrier };
}

// ============================================================================
// 5. PAWN BONK — ABSURDLY COLOSSAL Gleaming Chrome Bonk Mallet
// ============================================================================

export interface BonkMalletProps {
  pivot: THREE.Group;
  headCenter: THREE.Object3D;
}

export function createBonkMalletProps(): BonkMalletProps {
  const pivot = new THREE.Group();

  const chromeMat = stdMat(0xf0f4fa, 0.96, 0.1, 0x222a38, 0.2);
  const goldMat = stdMat(0xffcf40, 0.9, 0.18, 0x885200, 0.42);
  const redBandMat = stdMat(0xf02e35, 0.35, 0.26, 0x991015, 0.52);
  const gripMat = stdMat(0x20232b, 0.15, 0.76);

  // Tall sturdy handle extending upward from pivot (y = 0 -> 2.35)
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.085, 2.26, 14),
    chromeMat
  );
  handle.position.y = 1.16;
  pivot.add(handle);

  // Rubber grip at bottom
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.098, 0.104, 0.48, 14),
    gripMat
  );
  grip.position.y = 0.26;
  pivot.add(grip);

  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.122, 12, 10), goldMat);
  pommel.position.y = 0.04;
  pivot.add(pommel);

  // Comically MASSIVE gleaming chrome barrel head (+26% chonkier!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 2.35, 0.1);
  pivot.add(headGroup);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.58, 0.58, 1.72, 24),
    chromeMat
  );
  barrel.rotation.x = Math.PI / 2;
  headGroup.add(barrel);

  // Beveled glowing gold end-caps on front & back strike faces
  const capGeo = new THREE.CylinderGeometry(0.52, 0.61, 0.15, 24);
  const frontCap = new THREE.Mesh(capGeo, goldMat);
  frontCap.rotation.x = Math.PI / 2;
  frontCap.position.z = 0.91;
  headGroup.add(frontCap);

  const backCap = new THREE.Mesh(capGeo, goldMat);
  backCap.rotation.x = -Math.PI / 2;
  backCap.position.z = -0.91;
  headGroup.add(backCap);

  // Hot glowing crimson comic racing stripes around barrel
  const stripeGeo = new THREE.TorusGeometry(0.588, 0.04, 8, 24);
  const stripe1 = new THREE.Mesh(stripeGeo, redBandMat);
  stripe1.position.z = 0.42;
  headGroup.add(stripe1);

  const stripe2 = new THREE.Mesh(stripeGeo, redBandMat);
  stripe2.position.z = -0.42;
  headGroup.add(stripe2);

  // Center collar mount
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.15, 0.28, 14),
    goldMat
  );
  collar.position.y = -0.54;
  headGroup.add(collar);

  const headCenter = new THREE.Object3D();
  headCenter.position.set(0, 2.35, 0.9);
  pivot.add(headCenter);

  return { pivot, headCenter };
}

// ============================================================================
// 6. ROOK MISSILE — Split Crown, Chunky 4-Tube Turret, Hot Laser & Rocket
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

  const stoneHex = attackerColor === "w" ? 0xeae7df : 0x262932;
  const stoneMat = stdMat(stoneHex, 0.18, 0.44);
  const steelMat = stdMat(0x414858, 0.84, 0.28);
  const darkMat = stdMat(0x181b21, 0.78, 0.36);
  const accentRed = stdMat(0xf02e35, 0.35, 0.28, 0xaa1114, 0.62);

  // Two semicircular crown cap halves that split open on top of the rook
  const halfGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.16, 14, 1, false, 0, Math.PI);
  const capLeft = new THREE.Mesh(halfGeo, stoneMat);
  capLeft.position.set(0, 0.04, 0);
  turretBase.add(capLeft);

  const capRight = new THREE.Mesh(halfGeo, stoneMat);
  capRight.rotation.y = Math.PI;
  capRight.position.set(0, 0.04, 0);
  turretBase.add(capRight);

  // Rising chunky 4-tube rocket turret pod (+22%)
  const launcherPod = new THREE.Group();
  turretBase.add(launcherPod);

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.3, 0.3, 14),
    darkMat
  );
  pedestal.position.y = 0.1;
  launcherPod.add(pedestal);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.46, 0.54), steelMat);
  housing.position.set(0, 0.42, 0);
  launcherPod.add(housing);

  // 4 launch tubes with hot glowing crimson warhead tips visible inside
  const tubeGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.58, 12);
  const tipGeo = new THREE.ConeGeometry(0.075, 0.14, 10);
  const offsets: [number, number][] = [
    [-0.135, 0.52],
    [0.135, 0.52],
    [-0.135, 0.32],
    [0.135, 0.32],
  ];
  for (const [ox, oy] of offsets) {
    const tube = new THREE.Mesh(tubeGeo, darkMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(ox, oy, 0.05);
    launcherPod.add(tube);

    const tip = new THREE.Mesh(tipGeo, accentRed);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(ox, oy, 0.34);
    launcherPod.add(tip);
  }

  // Blazing red targeting sensor eye
  const sensorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.18), darkMat);
  sensorHousing.position.set(0, 0.7, 0.14);
  launcherPod.add(sensorHousing);

  const sensorLens = new THREE.Mesh(
    new THREE.SphereGeometry(0.062, 10, 8),
    glowMat(0xff2424, 0.99)
  );
  sensorLens.position.set(0, 0.7, 0.23);
  launcherPod.add(sensorLens);

  // Hot sweeping red target-lock laser beam (unit length along +Z, scaled dynamically)
  const laserMat = glowMat(0xff2233, 0.94);
  const laserGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.0, 8);
  laserGeo.rotateX(Math.PI / 2);
  laserGeo.translate(0, 0, 0.5);
  const laserBeam = new THREE.Mesh(laserGeo, laserMat);
  laserBeam.visible = false;

  // Bold ground target-lock reticle around victim (+25%)
  const reticle = new THREE.Group();
  const retMat = glowMat(0xff2838, 0.95);
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.66, 28), retMat);
  outerRing.rotation.x = -Math.PI / 2;
  reticle.add(outerRing);

  const reticleInner = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 4), retMat);
  reticleInner.rotation.x = -Math.PI / 2;
  reticle.add(reticleInner);

  for (let i = 0; i < 4; i++) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.055), retMat);
    const angle = (i * Math.PI) / 2;
    tick.position.set(Math.cos(angle) * 0.66, 0.012, Math.sin(angle) * 0.66);
    tick.rotation.y = -angle;
    reticle.add(tick);
  }
  reticle.visible = false;

  // Chunky Homing Missile (+28% scale, points +Z in local space)
  const missile = new THREE.Group();
  const fuselageMat = stdMat(0xf4f6fb, 0.38, 0.24, 0x1c2028, 0.15);
  const fuselage = new THREE.Mesh(
    new THREE.CylinderGeometry(0.098, 0.106, 0.8, 14),
    fuselageMat
  );
  fuselage.rotation.x = Math.PI / 2;
  missile.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.098, 0.32, 14), accentRed);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 0.56;
  missile.add(nose);

  const stripe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.105, 0.12, 14),
    darkMat
  );
  stripe.rotation.x = Math.PI / 2;
  stripe.position.z = 0.16;
  missile.add(stripe);

  // 4 bold swept tail fins
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.29, 0.21), darkMat);
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    fin.position.set(Math.cos(angle) * 0.13, Math.sin(angle) * 0.13, -0.31);
    fin.rotation.z = angle - Math.PI / 2;
    missile.add(fin);
  }

  // Roaring dual-layer rocket exhaust plume at tail (-Z)
  const flameMat = glowMat(0xff7718, 0.96);
  const missileFlame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.82, 10), flameMat);
  missileFlame.rotation.x = -Math.PI / 2;
  missileFlame.position.z = -0.8;

  const innerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.52, 8),
    glowMat(0xfff6cc, 0.99)
  );
  innerFlame.position.y = -0.14;
  missileFlame.add(innerFlame);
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
// 7. ROOK MINIGUN — Chunky 6-Barrel Gatling Gun + BLINDING Muzzle Flare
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

  const gunmetalMat = stdMat(0x323845, 0.9, 0.24);
  const barrelMat = stdMat(0x5b6476, 0.94, 0.2);
  const hotTipMat = stdMat(0x4b3532, 0.85, 0.26, 0xcc3300, 0.65);
  const brassMat = stdMat(0xefb93c, 0.88, 0.2, 0x553300, 0.3);
  const darkMat = stdMat(0x181a20, 0.72, 0.42);

  // Articulated heavy mounting arm attaching to Rook's side (+25%)
  const mountArm = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.15, 0.2), darkMat);
  mountArm.position.set(0.22, 0.0, -0.06);
  root.add(mountArm);

  // Heavy cylindrical electric drive motor & breech housing
  const breech = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.19, 0.55, 14),
    gunmetalMat
  );
  breech.rotation.x = Math.PI / 2;
  breech.position.set(0, 0, -0.08);
  root.add(breech);

  // Oversized ammo drum + gleaming brass belt
  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.28), darkMat);
  ammoBox.position.set(0.18, -0.18, -0.05);
  root.add(ammoBox);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.16), brassMat);
  belt.position.set(0.11, -0.05, -0.02);
  root.add(belt);

  // Top tactical chainsaw carry handle
  const handleTop = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.045, 0.35), darkMat);
  handleTop.position.set(0, 0.28, -0.05);
  root.add(handleTop);

  // Spinning chunky 6-barrel cluster!
  const barrelCluster = new THREE.Group();
  barrelCluster.position.set(0, 0, 0.2);
  root.add(barrelCluster);

  const singleBarrelGeo = new THREE.CylinderGeometry(0.029, 0.029, 1.12, 8);
  const barrelRadius = 0.108;
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const b = new THREE.Mesh(singleBarrelGeo, barrelMat);
    b.rotation.x = Math.PI / 2;
    b.position.set(Math.cos(angle) * barrelRadius, Math.sin(angle) * barrelRadius, 0.56);
    barrelCluster.add(b);
  }

  // Two heavy barrel clamps (front clamp glowing red-hot from firing!)
  const clampGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.06, 14);
  const clampMid = new THREE.Mesh(clampGeo, gunmetalMat);
  clampMid.rotation.x = Math.PI / 2;
  clampMid.position.z = 0.54;
  barrelCluster.add(clampMid);

  const clampFront = new THREE.Mesh(clampGeo, hotTipMat);
  clampFront.rotation.x = Math.PI / 2;
  clampFront.position.z = 1.04;
  barrelCluster.add(clampFront);

  // Muzzle & ejection points
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, 1.36);
  root.add(muzzlePoint);

  const ejectionPoint = new THREE.Object3D();
  ejectionPoint.position.set(-0.19, 0.03, 0.02);
  root.add(ejectionPoint);

  // MASSIVE blinding multi-petal muzzle flare (~1.8x bigger!)
  const muzzleFlare = new THREE.Group();
  muzzleFlare.position.copy(muzzlePoint.position);
  const flareOuterMat = glowMat(0xff9922, 0.96);
  const flareCoreMat = glowMat(0xffffff, 0.99);

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), flareCoreMat);
  muzzleFlare.add(core);

  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.05, 8), flareOuterMat);
  jet.rotation.x = Math.PI / 2;
  jet.position.z = 0.48;
  muzzleFlare.add(jet);

  for (let i = 0; i < 8; i++) {
    const petal = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.62, 5), flareOuterMat);
    petal.rotation.z = (i * Math.PI) / 4;
    petal.position.z = 0.09;
    muzzleFlare.add(petal);
  }
  muzzleFlare.visible = false;
  root.add(muzzleFlare);

  return { root, barrelCluster, muzzleFlare, muzzlePoint, ejectionPoint };
}

// ============================================================================
// 8. ROOK TANK — Heavy Armored Cannon Turret + COLOSSAL Muzzle Blast & AP Shell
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

  const armorMat = stdMat(0x4b5946, 0.48, 0.48);
  const darkSteelMat = stdMat(0x282e38, 0.86, 0.28);
  const accentMat = stdMat(0x6b7a64, 0.42, 0.46);

  // Chunkier +24% sloped tank turret hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.35, 0.9), armorMat);
  hull.position.set(0, 0.2, -0.02);
  turret.add(hull);

  // Sloped front armor cheeks
  const glacis = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.28, 0.28), accentMat);
  glacis.position.set(0, 0.18, 0.45);
  glacis.rotation.x = 0.36;
  turret.add(glacis);

  // Commander cupola hatch + glowing tactical rangefinder optic
  const cupola = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.2, 0.11, 12),
    darkSteelMat
  );
  cupola.position.set(0.16, 0.41, -0.12);
  turret.add(cupola);

  const optic = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.07, 0.08),
    glowMat(0xff3322, 0.95)
  );
  optic.position.set(-0.2, 0.4, 0.26);
  turret.add(optic);

  // Rear turret bustle
  const bustle = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.23, 0.28), darkSteelMat);
  bustle.position.set(0, 0.22, -0.55);
  turret.add(bustle);

  // Heavy recoiling 120mm barrel assembly
  const barrelAssembly = new THREE.Group();
  barrelAssembly.position.set(0, 0.2, 0.45);
  turret.add(barrelAssembly);

  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.23, 0.23), darkSteelMat);
  barrelAssembly.add(mantlet);

  const tubeRear = new THREE.Mesh(
    new THREE.CylinderGeometry(0.088, 0.105, 0.6, 14),
    armorMat
  );
  tubeRear.rotation.x = Math.PI / 2;
  tubeRear.position.z = 0.32;
  barrelAssembly.add(tubeRear);

  // Bore evacuator (fume extractor) bulge
  const evacuator = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.115, 0.28, 14),
    darkSteelMat
  );
  evacuator.rotation.x = Math.PI / 2;
  evacuator.position.z = 0.7;
  barrelAssembly.add(evacuator);

  const tubeFront = new THREE.Mesh(
    new THREE.CylinderGeometry(0.074, 0.084, 0.66, 14),
    armorMat
  );
  tubeFront.rotation.x = Math.PI / 2;
  tubeFront.position.z = 1.1;
  barrelAssembly.add(tubeFront);

  // Massive iconic muzzle brake
  const brake = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.19, 0.24), darkSteelMat);
  brake.position.z = 1.48;
  barrelAssembly.add(brake);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, 1.65);
  barrelAssembly.add(muzzlePoint);

  // COLOSSAL muzzle blast flash cones (~1.9x bigger!)
  const muzzleBlast = new THREE.Group();
  muzzleBlast.position.copy(muzzlePoint.position);
  const blastMat = glowMat(0xff9d2e, 0.96);
  const blastCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 12, 8),
    glowMat(0xffffff, 0.99)
  );
  muzzleBlast.add(blastCore);

  const blastForward = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.65, 10), blastMat);
  blastForward.rotation.x = Math.PI / 2;
  blastForward.position.z = 0.74;
  muzzleBlast.add(blastForward);

  const brakeJetL = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.95, 8), blastMat);
  brakeJetL.rotation.z = -Math.PI / 2;
  brakeJetL.position.set(0.46, 0, -0.18);
  muzzleBlast.add(brakeJetL);

  const brakeJetR = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.95, 8), blastMat);
  brakeJetR.rotation.z = Math.PI / 2;
  brakeJetR.position.set(-0.46, 0, -0.18);
  muzzleBlast.add(brakeJetR);

  muzzleBlast.visible = false;
  barrelAssembly.add(muzzleBlast);

  // Chunky glowing Explosive AP Shell (+30%, points +Z)
  const shell = new THREE.Group();
  const brassShellMat = stdMat(0xf5c445, 0.9, 0.18, 0x553300, 0.32);
  const warheadMat = stdMat(0xff2e2e, 0.4, 0.26, 0xcc2200, 0.85);

  const shellBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.092, 0.096, 0.42, 12),
    brassShellMat
  );
  shellBody.rotation.x = Math.PI / 2;
  shell.add(shellBody);

  const shellTip = new THREE.Mesh(new THREE.ConeGeometry(0.092, 0.3, 12), warheadMat);
  shellTip.rotation.x = Math.PI / 2;
  shellTip.position.z = 0.36;
  shell.add(shellTip);

  const shellTail = new THREE.Mesh(
    new THREE.ConeGeometry(0.13, 0.78, 8),
    glowMat(0xffaa22, 0.96)
  );
  shellTail.rotation.x = -Math.PI / 2;
  shellTail.position.z = -0.54;
  shell.add(shellTail);

  const shellTailInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.075, 0.45, 8),
    glowMat(0xffffff, 0.98)
  );
  shellTailInner.rotation.x = -Math.PI / 2;
  shellTailInner.position.z = -0.4;
  shell.add(shellTailInner);

  shell.visible = false;

  return { turret, barrelAssembly, muzzlePoint, muzzleBlast, shell };
}

// ============================================================================
// 9. ROOK ANVIL — GIGANTIC 100T Black-Iron Cartoon Anvil + Pulsing Shadow Disc
// ============================================================================

export interface AnvilProps {
  anvil: THREE.Group;
  shadowGroup: THREE.Group;
  shadowMat: THREE.MeshBasicMaterial;
  warningMat: THREE.MeshBasicMaterial;
}

export function createAnvilProps(): AnvilProps {
  const anvil = new THREE.Group();

  const ironMat = stdMat(0x1b1e26, 0.85, 0.28);
  const topSteelMat = stdMat(0x636c82, 0.94, 0.16, 0x161a24, 0.22);
  const badgeMat = stdMat(0xffd455, 0.9, 0.2, 0x995500, 0.55);

  // Heavy flared base foot (bottom at y = 0)
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.2, 0.64), ironMat);
  foot.position.set(0, 0.1, 0);
  anvil.add(foot);

  // Tapered waist column
  const waist = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.35, 0.44), ironMat);
  waist.position.set(-0.04, 0.35, 0);
  anvil.add(waist);

  // Massive overhanging top block
  const topBody = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.38, 0.58), ironMat);
  topBody.position.set(-0.05, 0.68, 0);
  anvil.add(topBody);

  // Gleaming forged striking face plate on very top
  const facePlate = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.06, 0.6), topSteelMat);
  facePlate.position.set(-0.05, 0.89, 0);
  anvil.add(facePlate);

  // Iconic pointed tapered anvil horn extending +X
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.76, 12), ironMat);
  horn.rotation.z = -Math.PI / 2;
  horn.scale.set(0.76, 1.0, 0.94);
  horn.position.set(0.76, 0.71, 0);
  anvil.add(horn);

  // Squared heel extending -X
  const heel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.5), ironMat);
  heel.position.set(-0.64, 0.74, 0);
  anvil.add(heel);

  // Glowing forged gold "100T" accent plates on both sides
  const emblemFront = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.11, 0.04), badgeMat);
  emblemFront.position.set(-0.05, 0.66, 0.295);
  anvil.add(emblemFront);

  const emblemBack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.11, 0.04), badgeMat);
  emblemBack.position.set(-0.05, 0.66, -0.295);
  anvil.add(emblemBack);

  // Scale anvil +25% bigger (1.52!) — comically dwarfing the board square!
  anvil.scale.setScalar(1.52);
  anvil.visible = false;

  // Growing dark shadow disc + hot crimson danger ring on victim's square
  const shadowGroup = new THREE.Group();
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x040508,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.68, 28), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowGroup.add(shadowDisc);

  const warningMat = glowMat(0xff4422, 0.0);
  const warningRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.72, 28), warningMat);
  warningRing.rotation.x = -Math.PI / 2;
  warningRing.position.y = 0.005;
  shadowGroup.add(warningRing);

  return { anvil, shadowGroup, shadowMat, warningMat };
}

// ============================================================================
// 10. SPECIAL EN PASSANT — Bold Deal-With-It Shades + Huge Sideways Slap Arc
// ============================================================================

export interface EnPassantProps {
  shades: THREE.Group;
  slapArc: THREE.Group;
  slapMat: THREE.MeshBasicMaterial;
}

export function createEnPassantProps(): EnPassantProps {
  // Crisp bold glossy black "Deal With It" pixel sunglasses (+22%)
  const shades = new THREE.Group();
  const frameMat = stdMat(0x0a0b0f, 0.45, 0.12);
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // Main horizontal brow bar
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.068, 0.062), frameMat);
  brow.position.set(0, 0.042, 0.21);
  shades.add(brow);

  // Left & right lens blocks
  const lensL = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.125, 0.064), frameMat);
  lensL.position.set(0.14, -0.03, 0.21);
  shades.add(lensL);

  const lensR = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.125, 0.064), frameMat);
  lensR.position.set(-0.14, -0.03, 0.21);
  shades.add(lensR);

  // Side arms wrapping around pawn head
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.05, 0.34), frameMat);
  armL.position.set(0.26, 0.024, 0.04);
  shades.add(armL);

  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.05, 0.34), frameMat);
  armR.position.set(-0.26, 0.024, 0.04);
  shades.add(armR);

  // Crisp bright white diagonal pixel glints on lenses
  const glint1 = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.028, 0.072), glintMat);
  glint1.position.set(0.17, 0.004, 0.214);
  shades.add(glint1);

  const glint2 = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.028, 0.072), glintMat);
  glint2.position.set(0.128, -0.034, 0.214);
  shades.add(glint2);

  const glint3 = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.028, 0.072), glintMat);
  glint3.position.set(-0.11, 0.004, 0.214);
  shades.add(glint3);

  const glint4 = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.028, 0.072), glintMat);
  glint4.position.set(-0.152, -0.034, 0.214);
  shades.add(glint4);

  shades.visible = false;

  // Bold blazing sideways slap/snipe kinetic arc + oversized cartoon slap glove (+28%)
  const slapArc = new THREE.Group();
  const slapMat = glowMat(0xffe885, 0.96);

  const arcMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.7, 0.068, 8, 20, Math.PI * 0.78),
    slapMat
  );
  arcMesh.rotation.x = Math.PI / 2;
  slapArc.add(arcMesh);

  const gloveMat = stdMat(0xffffff, 0.1, 0.34, 0x333333, 0.25);
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.31), gloveMat);
  palm.position.set(0.7, 0, 0);
  slapArc.add(palm);

  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.118, 0.12, 10),
    stdMat(0xf02e35, 0.25, 0.4, 0x881115, 0.45)
  );
  cuff.rotation.z = Math.PI / 2;
  cuff.position.set(0.51, 0, 0);
  slapArc.add(cuff);

  slapArc.visible = false;

  return { shades, slapArc, slapMat };
}
