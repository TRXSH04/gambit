import type * as THREE from "three";

type ThreeNS = typeof THREE;

function addMesh(
  THREE: ThreeNS,
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos?: [number, number, number],
  rot?: [number, number, number],
  scale?: [number, number, number]
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  parent.add(m);
  return m;
}

function createMuzzleFlash(THREE: ThreeNS, color = 0xffdd77, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Forward cone spike
  addMesh(
    THREE,
    g,
    new THREE.ConeGeometry(0.11 * scale, 0.42 * scale, 6),
    outerMat,
    [0, 0, 0.2 * scale],
    [Math.PI / 2, 0, 0]
  );
  // Inner hot core
  addMesh(
    THREE,
    g,
    new THREE.SphereGeometry(0.08 * scale, 8, 6),
    coreMat,
    [0, 0, 0.04 * scale]
  );
  // Cross star petals
  const petalGeo = new THREE.PlaneGeometry(0.32 * scale, 0.07 * scale);
  addMesh(THREE, g, petalGeo, outerMat, [0, 0, 0.05 * scale], [0, 0, 0]);
  addMesh(
    THREE,
    g,
    new THREE.PlaneGeometry(0.32 * scale, 0.07 * scale),
    outerMat,
    [0, 0, 0.05 * scale],
    [0, 0, Math.PI / 2]
  );
  g.visible = false;
  return g;
}

// ============================================================================
// 1. PUMP-ACTION SHOTGUN (knight_shotgun)
// ============================================================================
export interface ShotgunProp {
  group: THREE.Group;
  pump: THREE.Mesh;
  muzzleFlash: THREE.Group;
  muzzleTip: THREE.Object3D;
}

export function createShotgun(THREE: ThreeNS): ShotgunProp {
  const group = new THREE.Group();

  const gunmetal = new THREE.MeshStandardMaterial({
    color: 0x262930,
    metalness: 0.82,
    roughness: 0.28,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: 0x454a54,
    metalness: 0.9,
    roughness: 0.22,
  });
  const wood = new THREE.MeshStandardMaterial({
    color: 0x6b3d22,
    metalness: 0.1,
    roughness: 0.65,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: 0xff5522,
    emissive: 0xff3300,
    emissiveIntensity: 0.8,
    roughness: 0.3,
  });

  // Receiver
  addMesh(THREE, group, new THREE.BoxGeometry(0.11, 0.14, 0.34), gunmetal, [0, 0, 0]);
  // Barrel (pointing +Z)
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.028, 0.03, 0.64, 10),
    steel,
    [0, 0.036, 0.48],
    [Math.PI / 2, 0, 0]
  );
  // Under-barrel magazine tube
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.024, 0.024, 0.56, 10),
    gunmetal,
    [0, -0.022, 0.44],
    [Math.PI / 2, 0, 0]
  );
  // Sliding ribbed pump forend
  const pump = addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.042, 0.042, 0.22, 10),
    wood,
    [0, -0.022, 0.42],
    [Math.PI / 2, 0, 0]
  );
  // Stock & angled grip
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.085, 0.13, 0.34),
    wood,
    [0, -0.05, -0.31],
    [0.18, 0, 0]
  );
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.07, 0.15, 0.09),
    gunmetal,
    [0, -0.1, -0.14],
    [0.35, 0, 0]
  );
  // Front glowing bead sight
  addMesh(THREE, group, new THREE.SphereGeometry(0.015, 6, 6), accent, [0, 0.072, 0.77]);

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.036, 0.82);
  group.add(muzzleTip);

  const muzzleFlash = createMuzzleFlash(THREE, 0xffaa33, 1.4);
  muzzleFlash.position.copy(muzzleTip.position);
  group.add(muzzleFlash);

  return { group, pump, muzzleFlash, muzzleTip };
}

// ============================================================================
// 2. TACTICAL SNIPER RIFLE (bishop_360_noscope, bishop_720_quickscope)
// ============================================================================
export interface SniperRifleProp {
  group: THREE.Group;
  laserBeam: THREE.Mesh;
  muzzleFlash: THREE.Group;
  muzzleTip: THREE.Object3D;
  scopeGlint: THREE.Mesh;
}

export function createSniperRifle(THREE: ThreeNS, laserColor = 0xff1a33): SniperRifleProp {
  const group = new THREE.Group();

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x1e2228,
    metalness: 0.75,
    roughness: 0.32,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x383e48,
    metalness: 0.92,
    roughness: 0.2,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x5c6472,
    metalness: 0.8,
    roughness: 0.3,
  });
  const lensMat = new THREE.MeshBasicMaterial({
    color: 0x55ffee,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Receiver & rail
  addMesh(THREE, group, new THREE.BoxGeometry(0.095, 0.13, 0.46), chassisMat, [0, 0, 0.04]);
  // Extended precision barrel (+Z)
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.022, 0.028, 0.92, 10),
    barrelMat,
    [0, 0.03, 0.72],
    [Math.PI / 2, 0, 0]
  );
  // Rectangular heavy muzzle brake
  addMesh(THREE, group, new THREE.BoxGeometry(0.072, 0.062, 0.13), trimMat, [0, 0.03, 1.2]);
  // Magazine & pistol grip
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.065, 0.18, 0.13),
    trimMat,
    [0, -0.14, 0.14],
    [-0.1, 0, 0]
  );
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.06, 0.16, 0.08),
    chassisMat,
    [0, -0.12, -0.12],
    [0.28, 0, 0]
  );
  // Skeleton stock + cheek riser
  addMesh(THREE, group, new THREE.BoxGeometry(0.075, 0.11, 0.42), chassisMat, [0, -0.02, -0.36]);
  addMesh(THREE, group, new THREE.BoxGeometry(0.082, 0.045, 0.18), trimMat, [0, 0.055, -0.32]);
  // Bolt handle
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.012, 0.012, 0.11, 6),
    trimMat,
    [0.07, 0.02, -0.04],
    [0, 0, Math.PI / 2]
  );
  // Bipod legs (folded slightly forward)
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.01, 0.01, 0.28, 6),
    trimMat,
    [-0.06, -0.09, 0.56],
    [0.4, 0, 0.25]
  );
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.01, 0.01, 0.28, 6),
    trimMat,
    [0.06, -0.09, 0.56],
    [0.4, 0, -0.25]
  );
  // High-mount tactical scope
  addMesh(THREE, group, new THREE.BoxGeometry(0.04, 0.07, 0.04), trimMat, [0, 0.09, 0.02]);
  addMesh(THREE, group, new THREE.BoxGeometry(0.04, 0.07, 0.04), trimMat, [0, 0.09, 0.2]);
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.042, 0.034, 0.42, 12),
    chassisMat,
    [0, 0.145, 0.12],
    [Math.PI / 2, 0, 0]
  );
  const scopeGlint = addMesh(
    THREE,
    group,
    new THREE.CircleGeometry(0.038, 12),
    lensMat,
    [0, 0.145, 0.335]
  );

  // Laser sight beam (oriented +Z from muzzle rail, length 1 scaled dynamically in Z)
  const laserGeo = new THREE.CylinderGeometry(0.008, 0.008, 1.0, 6);
  laserGeo.rotateX(Math.PI / 2);
  laserGeo.translate(0, 0, 0.5);
  const laserMat = new THREE.MeshBasicMaterial({
    color: laserColor,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const laserBeam = new THREE.Mesh(laserGeo, laserMat);
  laserBeam.position.set(0.045, 0.02, 0.52);
  laserBeam.visible = false;
  group.add(laserBeam);

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.03, 1.28);
  group.add(muzzleTip);

  const muzzleFlash = createMuzzleFlash(THREE, 0x99eeff, 1.65);
  muzzleFlash.position.copy(muzzleTip.position);
  group.add(muzzleFlash);

  return { group, laserBeam, muzzleFlash, muzzleTip, scopeGlint };
}

// ============================================================================
// 3. ANIME KATANA + GLINT + 20 NEON SLASH BEAMS (queen_anime_slash)
// ============================================================================
export interface SlashBeamEntry {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  startT: number;
  length: number;
}

export interface KatanaSetProp {
  katana: THREE.Group;
  scabbard: THREE.Group;
  eyeGlint: THREE.Group;
  slashGroup: THREE.Group;
  slashes: SlashBeamEntry[];
}

export function createKatanaSet(THREE: ThreeNS): KatanaSetProp {
  // Katana (blade extends along +Z from hilt at origin)
  const katana = new THREE.Group();
  const handleMat = new THREE.MeshStandardMaterial({
    color: 0x161820,
    roughness: 0.7,
    metalness: 0.2,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf5c84c,
    metalness: 0.9,
    roughness: 0.2,
  });
  const bladeCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });
  const bladeAuraMat = new THREE.MeshBasicMaterial({
    color: 0x22eeff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Handle (tsuka)
  addMesh(
    THREE,
    katana,
    new THREE.CylinderGeometry(0.022, 0.025, 0.34, 8),
    handleMat,
    [0, 0, -0.17],
    [Math.PI / 2, 0, 0]
  );
  // Handguard (tsuba)
  addMesh(
    THREE,
    katana,
    new THREE.CylinderGeometry(0.075, 0.075, 0.018, 12),
    goldMat,
    [0, 0, 0],
    [Math.PI / 2, 0, 0]
  );
  // Razor blade core + neon glow sheath
  addMesh(THREE, katana, new THREE.BoxGeometry(0.012, 0.044, 1.18), bladeCoreMat, [0, 0, 0.6]);
  addMesh(THREE, katana, new THREE.BoxGeometry(0.036, 0.088, 1.24), bladeAuraMat, [0, 0, 0.61]);

  // Scabbard (saya)
  const scabbard = new THREE.Group();
  const sayaMat = new THREE.MeshStandardMaterial({
    color: 0x12131c,
    metalness: 0.55,
    roughness: 0.25,
  });
  addMesh(THREE, scabbard, new THREE.BoxGeometry(0.042, 0.075, 1.22), sayaMat, [0, 0, 0.61]);
  addMesh(THREE, scabbard, new THREE.BoxGeometry(0.052, 0.085, 0.06), goldMat, [0, 0, 0.03]);
  addMesh(THREE, scabbard, new THREE.BoxGeometry(0.05, 0.082, 0.08), goldMat, [0, 0, 1.18]);

  // Piercing Red Eye Glint (4-point anime cross flare)
  const eyeGlint = new THREE.Group();
  const glintRedMat = new THREE.MeshBasicMaterial({
    color: 0xff1133,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glintWhiteMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(1.5, 0.06), glintRedMat);
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(0.06, 0.95), glintRedMat);
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(0.85, 0.035), glintWhiteMat);
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(0.035, 0.45), glintWhiteMat);
  addMesh(THREE, eyeGlint, new THREE.SphereGeometry(0.08, 8, 8), glintWhiteMat);
  eyeGlint.visible = false;

  // 20 Crisscrossing Neon Slash Beams
  const slashGroup = new THREE.Group();
  const slashes: SlashBeamEntry[] = [];
  const palette = [0x00f5ff, 0xff22aa, 0xffffff, 0x66ddff, 0xff4488];
  for (let i = 0; i < 20; i++) {
    const color = palette[i % palette.length];
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const length = 1.65 + ((i * 37) % 10) * 0.11;
    const thickness = i % 4 === 0 ? 0.052 : 0.034;
    const geo = new THREE.PlaneGeometry(length, thickness);
    const mesh = new THREE.Mesh(geo, mat);

    // Distribute slashes in dramatic crisscrossing planes around victim center
    const angleA = ((i * 137.5) % 360) * (Math.PI / 180);
    const angleB = (((i * 61) % 140) - 70) * (Math.PI / 180);
    const angleC = (((i * 97) % 180) - 90) * (Math.PI / 180);
    const yOff = 0.18 + ((i * 29) % 100) * 0.011;
    const rOff = ((i % 5) - 2) * 0.1;

    mesh.position.set(Math.cos(angleA) * rOff, yOff, Math.sin(angleA) * rOff);
    mesh.rotation.set(angleB, angleA, angleC);
    mesh.visible = false;
    slashGroup.add(mesh);

    slashes.push({
      mesh,
      mat,
      startT: 0.35 + (i / 20) * 0.28,
      length,
    });
  }

  return { katana, scabbard, eyeGlint, slashGroup, slashes };
}

// ============================================================================
// 4. ORBITAL LASER PROPS (queen_orbital_laser)
// ============================================================================
export interface OrbitalLaserProps {
  crownHalo: THREE.Group;
  targetGroup: THREE.Group;
  targetRings: THREE.Mesh[];
  beamGroup: THREE.Group;
  beamCore: THREE.Mesh;
  beamOuter: THREE.Mesh;
  beamFlare: THREE.Mesh;
  scorchGroup: THREE.Group;
  scorchRingMat: THREE.MeshBasicMaterial;
}

export function createOrbitalLaserProps(THREE: ThreeNS): OrbitalLaserProps {
  // Queen levitating crown halo
  const crownHalo = new THREE.Group();
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x55f0ff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const goldHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffd566,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  addMesh(THREE, crownHalo, new THREE.TorusGeometry(0.42, 0.025, 8, 28), haloMat, [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(
      THREE,
      crownHalo,
      new THREE.OctahedronGeometry(0.065, 0),
      goldHaloMat,
      [Math.cos(a) * 0.46, 0.08, Math.sin(a) * 0.46]
    );
  }
  crownHalo.visible = false;

  // Concentric rotating targeting lock rings
  const targetGroup = new THREE.Group();
  const targetRings: THREE.Mesh[] = [];
  const radii = [0.36, 0.62, 0.88];
  const colors = [0xffffff, 0x00eeff, 0x4488ff];
  for (let i = 0; i < 3; i++) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: colors[i],
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = addMesh(
      THREE,
      targetGroup,
      new THREE.TorusGeometry(radii[i], 0.022, 6, 32),
      ringMat,
      [0, 0.04 + i * 0.03, 0],
      [Math.PI / 2, 0, 0]
    );
    targetRings.push(ring);
  }
  // 4 corner ticks
  const tickMat = new THREE.MeshBasicMaterial({
    color: 0x00ffff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    addMesh(
      THREE,
      targetGroup,
      new THREE.PlaneGeometry(0.28, 0.045),
      tickMat,
      [Math.cos(a) * 0.95, 0.05, Math.sin(a) * 0.95],
      [-Math.PI / 2, 0, -a]
    );
  }
  targetGroup.visible = false;

  // Sky-to-ground orbital ion beam
  const beamGroup = new THREE.Group();
  const beamHeight = 20;
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0x22d8ff,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flareMat = new THREE.MeshBasicMaterial({
    color: 0xaaeeff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const beamCore = addMesh(
    THREE,
    beamGroup,
    new THREE.CylinderGeometry(0.22, 0.26, beamHeight, 14, 1, true),
    coreMat,
    [0, beamHeight / 2, 0]
  );
  const beamOuter = addMesh(
    THREE,
    beamGroup,
    new THREE.CylinderGeometry(0.54, 0.68, beamHeight, 16, 1, true),
    outerMat,
    [0, beamHeight / 2, 0]
  );
  const beamFlare = addMesh(
    THREE,
    beamGroup,
    new THREE.SphereGeometry(0.85, 14, 10),
    flareMat,
    [0, 0.25, 0]
  );
  beamGroup.visible = false;

  // Scorched glowing ring decal on tile
  const scorchGroup = new THREE.Group();
  const charMat = new THREE.MeshBasicMaterial({
    color: 0x090a0e,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const scorchRingMat = new THREE.MeshBasicMaterial({
    color: 0xff6622,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  addMesh(
    THREE,
    scorchGroup,
    new THREE.CircleGeometry(0.52, 24),
    charMat,
    [0, 0.014, 0],
    [-Math.PI / 2, 0, 0]
  );
  addMesh(
    THREE,
    scorchGroup,
    new THREE.RingGeometry(0.42, 0.58, 28),
    scorchRingMat,
    [0, 0.018, 0],
    [-Math.PI / 2, 0, 0]
  );
  scorchGroup.visible = false;

  return {
    crownHalo,
    targetGroup,
    targetRings,
    beamGroup,
    beamCore,
    beamOuter,
    beamFlare,
    scorchGroup,
    scorchRingMat,
  };
}

// ============================================================================
// 5. AIRSTRIKE PROPS (queen_airstrike)
// ============================================================================
export interface SmgProp {
  group: THREE.Group;
  muzzleFlash: THREE.Group;
  muzzleTip: THREE.Object3D;
}

export interface AirstrikeProps {
  smgLeft: SmgProp;
  smgRight: SmgProp;
  flare: THREE.Group;
  jets: THREE.Group[];
  bombs: THREE.Group[];
}

function createSingleSmg(THREE: ThreeNS): SmgProp {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x22262e,
    metalness: 0.8,
    roughness: 0.3,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x4b5260,
    metalness: 0.85,
    roughness: 0.25,
  });
  addMesh(THREE, group, new THREE.BoxGeometry(0.08, 0.11, 0.34), bodyMat, [0, 0, 0.05]);
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.02, 0.022, 0.16, 8),
    trimMat,
    [0, 0.015, 0.28],
    [Math.PI / 2, 0, 0]
  );
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.045, 0.22, 0.065),
    trimMat,
    [0, -0.14, 0.12],
    [0.18, 0, 0]
  );
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.05, 0.13, 0.065),
    bodyMat,
    [0, -0.1, -0.05],
    [0.25, 0, 0]
  );
  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.015, 0.38);
  group.add(muzzleTip);
  const muzzleFlash = createMuzzleFlash(THREE, 0xffcc44, 0.9);
  muzzleFlash.position.copy(muzzleTip.position);
  group.add(muzzleFlash);
  return { group, muzzleFlash, muzzleTip };
}

function createFighterJet(THREE: ThreeNS): THREE.Group {
  const jet = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x191d24,
    metalness: 0.72,
    roughness: 0.32,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffaa33,
    emissive: 0x884400,
    emissiveIntensity: 0.5,
    metalness: 0.9,
    roughness: 0.15,
  });
  const burnerMat = new THREE.MeshBasicMaterial({
    color: 0x44ccff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Fuselage pointing +Z
  addMesh(
    THREE,
    jet,
    new THREE.ConeGeometry(0.16, 1.35, 6),
    hullMat,
    [0, 0, 0.35],
    [Math.PI / 2, 0, 0]
  );
  addMesh(THREE, jet, new THREE.BoxGeometry(0.32, 0.12, 0.85), hullMat, [0, -0.01, -0.35]);
  // Swept delta wings
  addMesh(THREE, jet, new THREE.BoxGeometry(1.55, 0.035, 0.44), hullMat, [0, -0.02, -0.32], [0, 0, 0]);
  // Twin angled vertical tail fins
  addMesh(THREE, jet, new THREE.BoxGeometry(0.03, 0.28, 0.3), hullMat, [-0.18, 0.14, -0.62], [0, 0, 0.3]);
  addMesh(THREE, jet, new THREE.BoxGeometry(0.03, 0.28, 0.3), hullMat, [0.18, 0.14, -0.62], [0, 0, -0.3]);
  // Cockpit canopy
  addMesh(THREE, jet, new THREE.SphereGeometry(0.1, 8, 6), canopyMat, [0, 0.08, 0.18], [0, 0, 0], [0.7, 0.65, 2.0]);
  // Twin glowing afterburners
  addMesh(
    THREE,
    jet,
    new THREE.ConeGeometry(0.065, 0.55, 8),
    burnerMat,
    [-0.09, -0.01, -1.04],
    [-Math.PI / 2, 0, 0]
  );
  addMesh(
    THREE,
    jet,
    new THREE.ConeGeometry(0.065, 0.55, 8),
    burnerMat,
    [0.09, -0.01, -1.04],
    [-Math.PI / 2, 0, 0]
  );
  jet.visible = false;
  return jet;
}

export function createAirstrikeProps(THREE: ThreeNS): AirstrikeProps {
  const smgLeft = createSingleSmg(THREE);
  const smgRight = createSingleSmg(THREE);

  // Smoking Red Signal Flare
  const flare = new THREE.Group();
  const canisterMat = new THREE.MeshStandardMaterial({
    color: 0xcc2222,
    metalness: 0.4,
    roughness: 0.4,
  });
  const flareGlowMat = new THREE.MeshBasicMaterial({
    color: 0xff3344,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  addMesh(THREE, flare, new THREE.CylinderGeometry(0.045, 0.045, 0.22, 10), canisterMat);
  addMesh(THREE, flare, new THREE.SphereGeometry(0.09, 8, 8), flareGlowMat, [0, 0.12, 0]);
  flare.visible = false;

  const jets = [createFighterJet(THREE), createFighterJet(THREE), createFighterJet(THREE)];

  const bombs: THREE.Group[] = [];
  const bombMat = new THREE.MeshStandardMaterial({
    color: 0x262a32,
    metalness: 0.8,
    roughness: 0.3,
  });
  const finMat = new THREE.MeshBasicMaterial({ color: 0xff5522 });
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Group();
    addMesh(THREE, b, new THREE.CylinderGeometry(0.06, 0.08, 0.36, 8), bombMat);
    addMesh(THREE, b, new THREE.ConeGeometry(0.08, 0.16, 8), bombMat, [0, -0.26, 0], [Math.PI, 0, 0]);
    addMesh(THREE, b, new THREE.BoxGeometry(0.22, 0.1, 0.025), finMat, [0, 0.18, 0]);
    addMesh(THREE, b, new THREE.BoxGeometry(0.025, 0.1, 0.22), finMat, [0, 0.18, 0]);
    b.visible = false;
    bombs.push(b);
  }

  return { smgLeft, smgRight, flare, jets, bombs };
}

// ============================================================================
// 6. BLACK HOLE PROPS (queen_blackhole)
// ============================================================================
export interface BlackHoleProps {
  snapStar: THREE.Group;
  singularity: THREE.Group;
  diskInner: THREE.Mesh;
  diskOuter: THREE.Mesh;
  lensRing: THREE.Mesh;
}

export function createBlackHoleProps(THREE: ThreeNS): BlackHoleProps {
  // Golden Thanos-snap star
  const snapStar = new THREE.Group();
  const goldMat = new THREE.MeshBasicMaterial({
    color: 0xffdd55,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  addMesh(THREE, snapStar, new THREE.SphereGeometry(0.16, 10, 10), coreMat);
  for (let i = 0; i < 3; i++) {
    addMesh(THREE, snapStar, new THREE.PlaneGeometry(1.4, 0.09), goldMat, [0, 0, 0], [0, 0, (i * Math.PI) / 3]);
  }
  snapStar.visible = false;

  // Singularity assembly
  const singularity = new THREE.Group();
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const photonRingMat = new THREE.MeshBasicMaterial({
    color: 0xffcc88,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const diskInnerMat = new THREE.MeshBasicMaterial({
    color: 0xff8822,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const diskOuterMat = new THREE.MeshBasicMaterial({
    color: 0x9933ff,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lensMat = new THREE.MeshBasicMaterial({
    color: 0xcc88ff,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Dark event horizon sphere
  addMesh(THREE, singularity, new THREE.SphereGeometry(0.46, 20, 16), voidMat);
  // Bright photon halo
  const lensRing = addMesh(THREE, singularity, new THREE.TorusGeometry(0.5, 0.032, 8, 32), photonRingMat);
  // Tilted glowing accretion disk (inner hot orange-gold + outer swirling violet)
  const diskInner = addMesh(
    THREE,
    singularity,
    new THREE.RingGeometry(0.54, 1.05, 32),
    diskInnerMat,
    [0, 0, 0],
    [Math.PI / 2 - 0.38, 0.15, 0]
  );
  const diskOuter = addMesh(
    THREE,
    singularity,
    new THREE.RingGeometry(0.95, 1.65, 32),
    diskOuterMat,
    [0, 0, 0],
    [Math.PI / 2 - 0.38, 0.15, 0]
  );
  // Vertical warped Einstein halo
  addMesh(THREE, singularity, new THREE.TorusGeometry(0.68, 0.025, 8, 28), lensMat, [0, 0, 0], [0.25, 0, 0]);
  singularity.visible = false;

  return { snapStar, singularity, diskInner, diskOuter, lensRing };
}

// ============================================================================
// 7. GOLDEN NUKE PROPS (king_golden_nuke)
// ============================================================================
export interface GoldenNukeProps {
  briefcase: THREE.Group;
  lidPivot: THREE.Group;
  keypadMat: THREE.MeshBasicMaterial;
  strobeGroup: THREE.Group;
  strobeMat: THREE.MeshBasicMaterial;
  warhead: THREE.Group;
  mushroom: THREE.Group;
  condensationRing: THREE.Mesh;
  mushroomCap: THREE.Group;
  mushroomStem: THREE.Group;
}

export function createGoldenNukeProps(THREE: ThreeNS): GoldenNukeProps {
  // Golden tactical launch briefcase
  const briefcase = new THREE.Group();
  const goldMetal = new THREE.MeshStandardMaterial({
    color: 0xffcc33,
    metalness: 0.92,
    roughness: 0.18,
    emissive: 0x553300,
    emissiveIntensity: 0.35,
  });
  const darkTrim = new THREE.MeshStandardMaterial({
    color: 0x1a1c22,
    metalness: 0.6,
    roughness: 0.4,
  });
  const keypadMat = new THREE.MeshBasicMaterial({
    color: 0x00ffaa,
  });

  // Base half
  addMesh(THREE, briefcase, new THREE.BoxGeometry(0.56, 0.08, 0.4), goldMetal, [0, 0.04, 0]);
  addMesh(THREE, briefcase, new THREE.BoxGeometry(0.46, 0.02, 0.3), darkTrim, [0, 0.085, 0]);
  // Glowing keypad & launch button
  addMesh(THREE, briefcase, new THREE.BoxGeometry(0.18, 0.018, 0.16), keypadMat, [-0.1, 0.098, 0.02]);
  addMesh(
    THREE,
    briefcase,
    new THREE.CylinderGeometry(0.055, 0.055, 0.03, 12),
    new THREE.MeshBasicMaterial({ color: 0xff2222 }),
    [0.12, 0.105, 0.02]
  );

  // Hinged lid
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.08, -0.2);
  addMesh(THREE, lidPivot, new THREE.BoxGeometry(0.56, 0.07, 0.4), goldMetal, [0, 0.035, 0.2]);
  addMesh(
    THREE,
    lidPivot,
    new THREE.PlaneGeometry(0.42, 0.24),
    new THREE.MeshBasicMaterial({ color: 0xffaa22, side: THREE.DoubleSide }),
    [0, -0.002, 0.2],
    [Math.PI / 2, 0, 0]
  );
  briefcase.add(lidPivot);
  briefcase.visible = false;

  // Warning strobe rings on victim square
  const strobeGroup = new THREE.Group();
  const strobeMat = new THREE.MeshBasicMaterial({
    color: 0xff2222,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, strobeGroup, new THREE.RingGeometry(0.52, 0.68, 28), strobeMat, [0, 0.025, 0], [-Math.PI / 2, 0, 0]);
  addMesh(THREE, strobeGroup, new THREE.RingGeometry(0.86, 0.96, 28), strobeMat, [0, 0.025, 0], [-Math.PI / 2, 0, 0]);
  strobeGroup.visible = false;

  // Gleaming golden nuclear warhead (nose pointing -Y)
  const warhead = new THREE.Group();
  const warheadGold = new THREE.MeshStandardMaterial({
    color: 0xffd744,
    metalness: 0.95,
    roughness: 0.14,
    emissive: 0x885500,
    emissiveIntensity: 0.4,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0x181a20,
    metalness: 0.6,
    roughness: 0.35,
  });
  const flameConeMat = new THREE.MeshBasicMaterial({
    color: 0xffaa22,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  addMesh(THREE, warhead, new THREE.CylinderGeometry(0.24, 0.26, 0.95, 14), warheadGold, [0, 0.3, 0]);
  addMesh(THREE, warhead, new THREE.ConeGeometry(0.26, 0.65, 14), warheadGold, [0, -0.5, 0], [Math.PI, 0, 0]);
  addMesh(THREE, warhead, new THREE.CylinderGeometry(0.255, 0.255, 0.14, 14), bandMat, [0, 0.1, 0]);
  // 4 tail fins
  addMesh(THREE, warhead, new THREE.BoxGeometry(0.82, 0.36, 0.045), warheadGold, [0, 0.72, 0]);
  addMesh(THREE, warhead, new THREE.BoxGeometry(0.045, 0.36, 0.82), warheadGold, [0, 0.72, 0]);
  // Re-entry plasma cone
  addMesh(THREE, warhead, new THREE.ConeGeometry(0.42, 1.35, 10), flameConeMat, [0, 1.4, 0]);
  warhead.visible = false;

  // Towering 3D volumetric procedural mushroom cloud
  const mushroom = new THREE.Group();
  const mushroomStem = new THREE.Group();
  const mushroomCap = new THREE.Group();

  const incandescentMat = new THREE.MeshBasicMaterial({
    color: 0xffaa22,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const hotCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff3b0,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const darkCloudMat = new THREE.MeshStandardMaterial({
    color: 0x3b2c26,
    emissive: 0xff5511,
    emissiveIntensity: 0.55,
    roughness: 0.95,
    transparent: true,
    opacity: 0.9,
  });
  const condMat = new THREE.MeshBasicMaterial({
    color: 0xfff6e0,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Glowing inner stem + billowing outer stem spheres
  addMesh(THREE, mushroomStem, new THREE.CylinderGeometry(0.32, 0.58, 3.2, 14), hotCoreMat, [0, 1.6, 0]);
  for (let i = 0; i < 6; i++) {
    const r = 0.55 - i * 0.035;
    addMesh(
      THREE,
      mushroomStem,
      new THREE.IcosahedronGeometry(r, 1),
      i < 2 ? incandescentMat : darkCloudMat,
      [Math.cos(i * 1.9) * 0.14, 0.35 + i * 0.52, Math.sin(i * 1.9) * 0.14]
    );
  }
  // Ground fire skirt
  addMesh(
    THREE,
    mushroomStem,
    new THREE.TorusGeometry(0.95, 0.32, 10, 22),
    incandescentMat,
    [0, 0.22, 0],
    [Math.PI / 2, 0, 0]
  );

  // Volumetric multi-lobed mushroom cap
  addMesh(THREE, mushroomCap, new THREE.SphereGeometry(1.45, 16, 12), incandescentMat, [0, 0, 0], [0, 0, 0], [1.2, 0.62, 1.2]);
  addMesh(THREE, mushroomCap, new THREE.SphereGeometry(1.18, 14, 10), darkCloudMat, [0, 0.38, 0], [0, 0, 0], [1.22, 0.58, 1.22]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addMesh(
      THREE,
      mushroomCap,
      new THREE.IcosahedronGeometry(0.66, 1),
      i % 2 === 0 ? incandescentMat : darkCloudMat,
      [Math.cos(a) * 1.18, 0.08 + (i % 2) * 0.16, Math.sin(a) * 1.18]
    );
  }
  mushroomCap.position.set(0, 3.3, 0);

  // Wilson condensation torus ring
  const condensationRing = addMesh(
    THREE,
    mushroom,
    new THREE.TorusGeometry(1.25, 0.14, 10, 28),
    condMat,
    [0, 2.0, 0],
    [Math.PI / 2, 0, 0]
  );

  mushroom.add(mushroomStem);
  mushroom.add(mushroomCap);
  mushroom.visible = false;

  return {
    briefcase,
    lidPivot,
    keypadMat,
    strobeGroup,
    strobeMat,
    warhead,
    mushroom,
    condensationRing,
    mushroomCap,
    mushroomStem,
  };
}

// ============================================================================
// 8. ROYAL BAN-HAMMER + GOLDEN SEAL (king_banhammer)
// ============================================================================
export interface BanHammerProps {
  hammer: THREE.Group;
  seal: THREE.Group;
  sealMat: THREE.MeshBasicMaterial;
}

export function createBanHammerProps(THREE: ThreeNS): BanHammerProps {
  // Pivot at bottom of handle so swinging rotates naturally from King's grip
  const hammer = new THREE.Group();
  const royalGold = new THREE.MeshStandardMaterial({
    color: 0xffd23f,
    metalness: 0.92,
    roughness: 0.16,
    emissive: 0x8a5a00,
    emissiveIntensity: 0.45,
  });
  const obsidian = new THREE.MeshStandardMaterial({
    color: 0x1b1e26,
    metalness: 0.65,
    roughness: 0.3,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xffee88,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const crimsonMat = new THREE.MeshBasicMaterial({
    color: 0xff3344,
  });

  // Long handle extending upward along +Y
  addMesh(THREE, hammer, new THREE.CylinderGeometry(0.065, 0.075, 2.25, 10), obsidian, [0, 1.12, 0]);
  addMesh(THREE, hammer, new THREE.CylinderGeometry(0.11, 0.08, 0.18, 10), royalGold, [0, 0.08, 0]);
  addMesh(THREE, hammer, new THREE.CylinderGeometry(0.11, 0.11, 0.16, 10), royalGold, [0, 1.82, 0]);

  // Colossal double-headed royal warhammer head (at y = 2.28, striking along +/- Z)
  addMesh(THREE, hammer, new THREE.BoxGeometry(0.78, 0.72, 1.48), royalGold, [0, 2.28, 0]);
  // Beveled oversized impact plates
  addMesh(THREE, hammer, new THREE.BoxGeometry(0.86, 0.8, 0.18), royalGold, [0, 2.28, 0.74]);
  addMesh(THREE, hammer, new THREE.BoxGeometry(0.86, 0.8, 0.18), royalGold, [0, 2.28, -0.74]);
  // Crimson royal X-emblem & glow aura bands
  addMesh(THREE, hammer, new THREE.BoxGeometry(0.82, 0.14, 0.96), crimsonMat, [0, 2.28, 0]);
  addMesh(THREE, hammer, new THREE.BoxGeometry(0.82, 0.56, 0.16), glowMat, [0, 2.28, 0]);
  // Top crown spike
  addMesh(THREE, hammer, new THREE.ConeGeometry(0.24, 0.42, 6), royalGold, [0, 2.84, 0]);
  hammer.visible = false;

  // Golden royal shockwave seal flat on tile
  const seal = new THREE.Group();
  const sealMat = new THREE.MeshBasicMaterial({
    color: 0xffdd55,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, seal, new THREE.RingGeometry(0.72, 0.88, 8), sealMat, [0, 0.018, 0], [-Math.PI / 2, 0, 0]);
  addMesh(THREE, seal, new THREE.RingGeometry(0.38, 0.48, 32), sealMat, [0, 0.02, 0], [-Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) {
    addMesh(
      THREE,
      seal,
      new THREE.PlaneGeometry(1.55, 0.06),
      sealMat,
      [0, 0.021, 0],
      [-Math.PI / 2, 0, (i * Math.PI) / 4]
    );
  }
  seal.visible = false;

  return { hammer, seal, sealMat };
}

// ============================================================================
// 9. ROYAL CHECKMATE CROWN (special_checkmate)
// ============================================================================
export interface CheckmateProps {
  crown: THREE.Group;
  strikeBurst: THREE.Group;
}

export function createCheckmateProps(THREE: ThreeNS): CheckmateProps {
  const crown = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffd24a,
    metalness: 0.95,
    roughness: 0.15,
    emissive: 0x664400,
    emissiveIntensity: 0.35,
  });
  const velvet = new THREE.MeshStandardMaterial({
    color: 0x8b1428,
    roughness: 0.8,
    metalness: 0.1,
  });
  const gemMat = new THREE.MeshBasicMaterial({ color: 0xff3355 });

  // Base circlet ring
  addMesh(THREE, crown, new THREE.CylinderGeometry(0.24, 0.2, 0.14, 16, 1, true), gold, [0, 0.07, 0]);
  addMesh(THREE, crown, new THREE.TorusGeometry(0.21, 0.024, 8, 20), gold, [0, 0.01, 0], [Math.PI / 2, 0, 0]);
  // Inner crimson velvet cushion
  addMesh(THREE, crown, new THREE.SphereGeometry(0.18, 12, 8), velvet, [0, 0.11, 0], [0, 0, 0], [1, 0.7, 1]);
  // 6 crown spikes + ruby studs
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(
      THREE,
      crown,
      new THREE.ConeGeometry(0.055, 0.18, 5),
      gold,
      [Math.cos(a) * 0.21, 0.2, Math.sin(a) * 0.21]
    );
    addMesh(
      THREE,
      crown,
      new THREE.OctahedronGeometry(0.026, 0),
      gemMat,
      [Math.cos(a) * 0.23, 0.08, Math.sin(a) * 0.23]
    );
  }
  // Top royal cross finial
  addMesh(THREE, crown, new THREE.BoxGeometry(0.032, 0.16, 0.032), gold, [0, 0.29, 0]);
  addMesh(THREE, crown, new THREE.BoxGeometry(0.11, 0.032, 0.032), gold, [0, 0.32, 0]);
  crown.visible = false;

  // Dramatic final strike burst star
  const strikeBurst = new THREE.Group();
  const burstMat = new THREE.MeshBasicMaterial({
    color: 0xffe488,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, strikeBurst, new THREE.SphereGeometry(0.45, 12, 10), burstMat);
  for (let i = 0; i < 3; i++) {
    addMesh(THREE, strikeBurst, new THREE.PlaneGeometry(2.6, 0.14), burstMat, [0, 0, 0], [0, (i * Math.PI) / 3, Math.PI / 6]);
  }
  strikeBurst.visible = false;

  return { crown, strikeBurst };
}

// ============================================================================
// 10. PROMOTION LIGHT PILLAR & RINGS (special_promotion)
// ============================================================================
export interface PromotionProps {
  beamGroup: THREE.Group;
  beamOuter: THREE.Mesh;
  beamCore: THREE.Mesh;
  rings: THREE.Mesh[];
  burstSphere: THREE.Mesh;
  heroHalo: THREE.Mesh;
}

export function createPromotionProps(THREE: ThreeNS): PromotionProps {
  const beamGroup = new THREE.Group();
  const h = 16;
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xffd866,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamOuter = addMesh(
    THREE,
    beamGroup,
    new THREE.CylinderGeometry(0.68, 0.78, h, 20, 1, true),
    outerMat,
    [0, h / 2, 0]
  );
  const beamCore = addMesh(
    THREE,
    beamGroup,
    new THREE.CylinderGeometry(0.24, 0.3, h, 14, 1, true),
    coreMat,
    [0, h / 2, 0]
  );
  beamGroup.visible = false;

  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xffe066 : 0xffffff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56 + i * 0.06, 0.026, 8, 28), rMat);
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    rings.push(ring);
  }

  const burstSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xfff8dd,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  burstSphere.visible = false;

  const heroHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.03, 8, 28),
    new THREE.MeshBasicMaterial({
      color: 0xffd755,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  heroHalo.rotation.x = Math.PI / 2;
  heroHalo.visible = false;

  return { beamGroup, beamOuter, beamCore, rings, burstSphere, heroHalo };
}

// ============================================================================
// 11. SHARED KNIGHT / IMPACT EFFECT PROPS
// ============================================================================
export function createFlameAura(
  THREE: ThreeNS,
  innerColor = 0xffee55,
  outerColor = 0xff4400
): THREE.Group {
  const g = new THREE.Group();
  const innerMat = new THREE.MeshBasicMaterial({
    color: innerColor,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerMat = new THREE.MeshBasicMaterial({
    color: outerColor,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(
      THREE,
      g,
      new THREE.ConeGeometry(0.18, 0.72, 6),
      i % 2 === 0 ? innerMat : outerMat,
      [Math.cos(a) * 0.28, 0.36, Math.sin(a) * 0.28],
      [Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2]
    );
  }
  addMesh(THREE, g, new THREE.ConeGeometry(0.42, 1.2, 8), outerMat, [0, 0.62, 0]);
  g.visible = false;
  return g;
}

export function createTornadoVortex(THREE: ThreeNS): THREE.Group {
  const g = new THREE.Group();
  const colors = [0xff5511, 0xffaa22, 0xffee88, 0xffffff];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: colors[i],
      transparent: true,
      opacity: 0.75 - i * 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    addMesh(
      THREE,
      g,
      new THREE.TorusGeometry(0.48 + i * 0.26, 0.045, 6, 24),
      mat,
      [0, 0.25 + i * 0.32, 0],
      [Math.PI / 2 + (i % 2 === 0 ? 0.22 : -0.22), 0, i * 0.8]
    );
  }
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xff7722,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, g, new THREE.ConeGeometry(1.15, 1.75, 14, 1, true), coneMat, [0, 0.88, 0], [Math.PI, 0, 0]);
  g.visible = false;
  return g;
}

export function createStarTwinkle(THREE: ThreeNS): THREE.Group {
  const g = new THREE.Group();
  const whiteMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const goldMat = new THREE.MeshBasicMaterial({
    color: 0xffe477,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, g, new THREE.OctahedronGeometry(0.24, 0), whiteMat);
  // Crisp 4-point star spikes in XY and YZ so visible from any camera angle
  addMesh(THREE, g, new THREE.PlaneGeometry(2.4, 0.14), whiteMat);
  addMesh(THREE, g, new THREE.PlaneGeometry(0.14, 2.4), whiteMat);
  addMesh(THREE, g, new THREE.PlaneGeometry(1.7, 0.11), goldMat, [0, 0, 0], [0, Math.PI / 2, 0]);
  addMesh(THREE, g, new THREE.PlaneGeometry(0.11, 1.7), goldMat, [0, 0, 0], [0, Math.PI / 2, 0]);
  addMesh(THREE, g, new THREE.PlaneGeometry(1.3, 0.08), goldMat, [0, 0, 0], [0, 0, Math.PI / 4]);
  addMesh(THREE, g, new THREE.PlaneGeometry(1.3, 0.08), goldMat, [0, 0, 0], [0, 0, -Math.PI / 4]);
  g.visible = false;
  return g;
}

export function createCrackDecal(THREE: ThreeNS, glowColor = 0xff6622): THREE.Group {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshBasicMaterial({
    color: 0x0b0c10,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: glowColor,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Impact crater disc
  addMesh(THREE, g, new THREE.CircleGeometry(0.46, 12), darkMat, [0, 0.014, 0], [-Math.PI / 2, 0, 0]);
  addMesh(THREE, g, new THREE.RingGeometry(0.42, 0.56, 16), glowMat, [0, 0.017, 0], [-Math.PI / 2, 0, 0]);

  // 8 jagged radiating fracture lines
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + (i % 2) * 0.14;
    const len = 0.72 + (i % 3) * 0.24;
    addMesh(
      THREE,
      g,
      new THREE.PlaneGeometry(len, 0.048),
      i % 2 === 0 ? glowMat : darkMat,
      [Math.cos(a) * (len * 0.5 + 0.15), 0.018, Math.sin(a) * (len * 0.5 + 0.15)],
      [-Math.PI / 2, 0, -a]
    );
  }
  g.visible = false;
  return g;
}
