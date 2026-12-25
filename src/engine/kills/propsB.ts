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
  const s = scale * 1.32;
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Chunky forward plasma blast cone
  addMesh(
    THREE,
    g,
    new THREE.ConeGeometry(0.15 * s, 0.56 * s, 6),
    outerMat,
    [0, 0, 0.26 * s],
    [Math.PI / 2, 0, 0]
  );
  // Inner incandescent core
  addMesh(
    THREE,
    g,
    new THREE.SphereGeometry(0.12 * s, 8, 6),
    coreMat,
    [0, 0, 0.05 * s]
  );
  // 4-ray blazing muzzle star petals
  for (let i = 0; i < 4; i++) {
    addMesh(
      THREE,
      g,
      new THREE.PlaneGeometry(0.46 * s, 0.095 * s),
      i % 2 === 0 ? outerMat : coreMat,
      [0, 0, 0.06 * s],
      [0, 0, (i * Math.PI) / 4]
    );
  }
  g.visible = false;
  return g;
}

// ============================================================================
// 1. PUMP-ACTION SHOTGUN (knight_shotgun) — +28% chunkier tactical street-sweeper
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
    color: 0x242832,
    metalness: 0.85,
    roughness: 0.24,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: 0x525a68,
    metalness: 0.92,
    roughness: 0.18,
  });
  const wood = new THREE.MeshStandardMaterial({
    color: 0x7c4422,
    metalness: 0.12,
    roughness: 0.58,
  });
  const shellRed = new THREE.MeshStandardMaterial({
    color: 0xff2a22,
    emissive: 0xaa1100,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });
  const accent = new THREE.MeshBasicMaterial({
    color: 0xff6622,
  });

  // Beefy receiver + top tactical rail
  addMesh(THREE, group, new THREE.BoxGeometry(0.145, 0.18, 0.44), gunmetal, [0, 0, 0]);
  addMesh(THREE, group, new THREE.BoxGeometry(0.08, 0.035, 0.42), steel, [0, 0.105, 0.02]);
  // Heavy vented barrel (+Z)
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.038, 0.042, 0.82, 10),
    steel,
    [0, 0.048, 0.61],
    [Math.PI / 2, 0, 0]
  );
  // Chunky muzzle choke ring
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.048, 0.048, 0.08, 10),
    gunmetal,
    [0, 0.048, 1.02],
    [Math.PI / 2, 0, 0]
  );
  // Under-barrel magazine tube
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.032, 0.032, 0.72, 10),
    gunmetal,
    [0, -0.028, 0.56],
    [Math.PI / 2, 0, 0]
  );
  // Sliding chunky ribbed pump forend
  const pump = addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.056, 0.056, 0.28, 10),
    wood,
    [0, -0.028, 0.54],
    [Math.PI / 2, 0, 0]
  );
  // Side saddle red 12-gauge shells on receiver
  for (let i = 0; i < 4; i++) {
    addMesh(
      THREE,
      group,
      new THREE.CylinderGeometry(0.016, 0.016, 0.095, 8),
      shellRed,
      [0.085, 0.01, -0.09 + i * 0.06]
    );
  }
  // Stock & angled tactical grip
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.11, 0.165, 0.44),
    wood,
    [0, -0.065, -0.39],
    [0.18, 0, 0]
  );
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.09, 0.19, 0.11),
    gunmetal,
    [0, -0.125, -0.18],
    [0.35, 0, 0]
  );
  // Blazing glowing front tritium sight
  addMesh(THREE, group, new THREE.SphereGeometry(0.026, 8, 8), accent, [0, 0.098, 0.99]);

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.048, 1.08);
  group.add(muzzleTip);

  const muzzleFlash = createMuzzleFlash(THREE, 0xffaa22, 1.75);
  muzzleFlash.position.copy(muzzleTip.position);
  group.add(muzzleFlash);

  return { group, pump, muzzleFlash, muzzleTip };
}

// ============================================================================
// 2. TACTICAL SNIPER RIFLE (bishop_360_noscope, bishop_720_quickscope)
//    +30% chunkier iconic MLG Intervention-style anti-materiel sniper!
// ============================================================================
export interface SniperRifleProp {
  group: THREE.Group;
  laserBeam: THREE.Group;
  muzzleFlash: THREE.Group;
  muzzleTip: THREE.Object3D;
  scopeGlint: THREE.Mesh;
}

export function createSniperRifle(THREE: ThreeNS, laserColor = 0xff1133): SniperRifleProp {
  const group = new THREE.Group();

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x1c202a,
    metalness: 0.78,
    roughness: 0.28,
  });
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x454d5c,
    metalness: 0.94,
    roughness: 0.16,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x6c7688,
    metalness: 0.85,
    roughness: 0.24,
  });
  const neonTrimMat = new THREE.MeshBasicMaterial({
    color: laserColor,
  });
  const lensMat = new THREE.MeshBasicMaterial({
    color: 0x66ffff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Heavy chassis & glowing accent rail
  addMesh(THREE, group, new THREE.BoxGeometry(0.13, 0.17, 0.6), chassisMat, [0, 0, 0.05]);
  addMesh(THREE, group, new THREE.BoxGeometry(0.136, 0.025, 0.52), neonTrimMat, [0, 0.03, 0.06]);
  // Extended heavy fluted precision barrel (+Z)
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.03, 0.038, 1.18, 10),
    barrelMat,
    [0, 0.04, 0.92],
    [Math.PI / 2, 0, 0]
  );
  // Iconic massive Intervention-style rectangular muzzle brake
  addMesh(THREE, group, new THREE.BoxGeometry(0.105, 0.09, 0.2), trimMat, [0, 0.04, 1.54]);
  // Oversized magazine & pistol grip
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.088, 0.24, 0.17),
    trimMat,
    [0, -0.18, 0.18],
    [-0.1, 0, 0]
  );
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.08, 0.2, 0.1),
    chassisMat,
    [0, -0.15, -0.15],
    [0.28, 0, 0]
  );
  // Heavy skeleton stock + cheek riser
  addMesh(THREE, group, new THREE.BoxGeometry(0.1, 0.145, 0.54), chassisMat, [0, -0.025, -0.46]);
  addMesh(THREE, group, new THREE.BoxGeometry(0.11, 0.06, 0.24), trimMat, [0, 0.072, -0.41]);
  // Chunky bolt handle
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.018, 0.018, 0.15, 6),
    trimMat,
    [0.095, 0.025, -0.05],
    [0, 0, Math.PI / 2]
  );
  // Heavy bipod legs
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.015, 0.015, 0.36, 6),
    trimMat,
    [-0.08, -0.12, 0.72],
    [0.4, 0, 0.28]
  );
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.015, 0.015, 0.36, 6),
    trimMat,
    [0.08, -0.12, 0.72],
    [0.4, 0, -0.28]
  );
  // Oversized tactical high-mount scope
  addMesh(THREE, group, new THREE.BoxGeometry(0.055, 0.095, 0.055), trimMat, [0, 0.12, 0.02]);
  addMesh(THREE, group, new THREE.BoxGeometry(0.055, 0.095, 0.055), trimMat, [0, 0.12, 0.26]);
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.062, 0.048, 0.56, 12),
    chassisMat,
    [0, 0.195, 0.16],
    [Math.PI / 2, 0, 0]
  );
  const scopeGlint = addMesh(
    THREE,
    group,
    new THREE.CircleGeometry(0.058, 12),
    lensMat,
    [0, 0.195, 0.445]
  );

  // Dual-layer blazing additive laser beam (hot white core + thick colored glow sheath)
  const laserBeam = new THREE.Group();
  laserBeam.position.set(0.06, 0.03, 0.68);
  const laserCoreGeo = new THREE.CylinderGeometry(0.01, 0.01, 1.0, 6);
  laserCoreGeo.rotateX(Math.PI / 2);
  laserCoreGeo.translate(0, 0, 0.5);
  const laserHaloGeo = new THREE.CylinderGeometry(0.028, 0.028, 1.0, 6);
  laserHaloGeo.rotateX(Math.PI / 2);
  laserHaloGeo.translate(0, 0, 0.5);

  addMesh(
    THREE,
    laserBeam,
    laserCoreGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  addMesh(
    THREE,
    laserBeam,
    laserHaloGeo,
    new THREE.MeshBasicMaterial({
      color: laserColor,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  laserBeam.visible = false;
  group.add(laserBeam);

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.04, 1.66);
  group.add(muzzleTip);

  const muzzleFlash = createMuzzleFlash(THREE, 0x88f4ff, 2.05);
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
  // Katana (+30% longer & brighter blazing neon cyber-odachi!)
  const katana = new THREE.Group();
  const handleMat = new THREE.MeshStandardMaterial({
    color: 0x16121e,
    roughness: 0.65,
    metalness: 0.25,
  });
  const crimsonWrapMat = new THREE.MeshBasicMaterial({
    color: 0xff1144,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd244,
    emissive: 0xaa7700,
    emissiveIntensity: 0.55,
    metalness: 0.92,
    roughness: 0.16,
  });
  const bladeCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });
  const bladeAuraMat = new THREE.MeshBasicMaterial({
    color: 0x00f8ff,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Handle (tsuka) + crimson grip accents
  addMesh(
    THREE,
    katana,
    new THREE.CylinderGeometry(0.03, 0.034, 0.44, 8),
    handleMat,
    [0, 0, -0.22],
    [Math.PI / 2, 0, 0]
  );
  addMesh(
    THREE,
    katana,
    new THREE.CylinderGeometry(0.034, 0.034, 0.1, 8),
    crimsonWrapMat,
    [0, 0, -0.22],
    [Math.PI / 2, 0, 0]
  );
  // Ornate golden handguard (tsuba)
  addMesh(
    THREE,
    katana,
    new THREE.CylinderGeometry(0.105, 0.105, 0.026, 12),
    goldMat,
    [0, 0, 0],
    [Math.PI / 2, 0, 0]
  );
  // Razor blade core + bright neon plasma sheath
  addMesh(THREE, katana, new THREE.BoxGeometry(0.018, 0.062, 1.54), bladeCoreMat, [0, 0, 0.78]);
  addMesh(THREE, katana, new THREE.BoxGeometry(0.056, 0.125, 1.62), bladeAuraMat, [0, 0, 0.79]);

  // Scabbard (saya)
  const scabbard = new THREE.Group();
  const sayaMat = new THREE.MeshStandardMaterial({
    color: 0x10121c,
    metalness: 0.6,
    roughness: 0.22,
  });
  addMesh(THREE, scabbard, new THREE.BoxGeometry(0.058, 0.098, 1.58), sayaMat, [0, 0, 0.79]);
  addMesh(THREE, scabbard, new THREE.BoxGeometry(0.066, 0.022, 1.48), crimsonWrapMat, [0, 0, 0.79]);
  addMesh(THREE, scabbard, new THREE.BoxGeometry(0.072, 0.11, 0.08), goldMat, [0, 0, 0.04]);
  addMesh(THREE, scabbard, new THREE.BoxGeometry(0.068, 0.108, 0.1), goldMat, [0, 0, 1.54]);

  // Piercing Crimson Anime Eye Glint (blazing 6-point cross flare!)
  const eyeGlint = new THREE.Group();
  const glintRedMat = new THREE.MeshBasicMaterial({
    color: 0xff0828,
    transparent: true,
    opacity: 0.98,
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
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(2.35, 0.095), glintRedMat);
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(0.095, 1.45), glintRedMat);
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(1.15, 0.055), glintRedMat, [0, 0, 0], [0, 0, Math.PI / 4]);
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(1.15, 0.055), glintRedMat, [0, 0, 0], [0, 0, -Math.PI / 4]);
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(1.4, 0.05), glintWhiteMat);
  addMesh(THREE, eyeGlint, new THREE.PlaneGeometry(0.05, 0.75), glintWhiteMat);
  addMesh(THREE, eyeGlint, new THREE.SphereGeometry(0.12, 10, 10), glintWhiteMat);
  eyeGlint.visible = false;

  // 20 Crisscrossing Blazing Neon Slash Beams (+35% longer & thicker!)
  const slashGroup = new THREE.Group();
  const slashes: SlashBeamEntry[] = [];
  const palette = [0x00f8ff, 0xff1177, 0xffffff, 0xff2244, 0x55eeff];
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
    const length = 2.25 + ((i * 37) % 10) * 0.16;
    const thickness = i % 3 === 0 ? 0.082 : 0.052;
    const geo = new THREE.PlaneGeometry(length, thickness);
    const mesh = new THREE.Mesh(geo, mat);

    const angleA = ((i * 137.5) % 360) * (Math.PI / 180);
    const angleB = (((i * 61) % 140) - 70) * (Math.PI / 180);
    const angleC = (((i * 97) % 180) - 90) * (Math.PI / 180);
    const yOff = 0.16 + ((i * 29) % 100) * 0.013;
    const rOff = ((i % 5) - 2) * 0.13;

    mesh.position.set(Math.cos(angleA) * rOff, yOff, Math.sin(angleA) * rOff);
    mesh.rotation.set(angleB, angleA, angleC);
    mesh.visible = false;
    slashGroup.add(mesh);

    slashes.push({
      mesh,
      mat,
      startT: 0.33 + (i / 20) * 0.3,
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
  // Queen levitating celestial crown halo (+28% chunkier & brighter!)
  const crownHalo = new THREE.Group();
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x44f8ff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const goldHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffe055,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  addMesh(THREE, crownHalo, new THREE.TorusGeometry(0.55, 0.036, 8, 28), haloMat, [0, 0, 0], [Math.PI / 2, 0, 0]);
  addMesh(THREE, crownHalo, new THREE.TorusGeometry(0.36, 0.022, 8, 24), goldHaloMat, [0, 0.08, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addMesh(
      THREE,
      crownHalo,
      new THREE.OctahedronGeometry(0.088, 0),
      i % 2 === 0 ? goldHaloMat : haloMat,
      [Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6]
    );
  }
  crownHalo.visible = false;

  // Concentric rotating targeting lock rings (+30% bolder)
  const targetGroup = new THREE.Group();
  const targetRings: THREE.Mesh[] = [];
  const radii = [0.46, 0.78, 1.12];
  const colors = [0xffffff, 0x00f4ff, 0x4488ff];
  for (let i = 0; i < 3; i++) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: colors[i],
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = addMesh(
      THREE,
      targetGroup,
      new THREE.TorusGeometry(radii[i], 0.034, 8, 32),
      ringMat,
      [0, 0.05 + i * 0.04, 0],
      [Math.PI / 2, 0, 0]
    );
    targetRings.push(ring);
  }
  const tickMat = new THREE.MeshBasicMaterial({
    color: 0x00ffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    addMesh(
      THREE,
      targetGroup,
      new THREE.PlaneGeometry(0.38, 0.065),
      tickMat,
      [Math.cos(a) * 1.22, 0.06, Math.sin(a) * 1.22],
      [-Math.PI / 2, 0, -a]
    );
  }
  targetGroup.visible = false;

  // Blinding colossal sky-to-ground orbital ion beam (+32% thicker & brighter)
  const beamGroup = new THREE.Group();
  const beamHeight = 24;
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0x11e4ff,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const goldRibbonMat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const flareMat = new THREE.MeshBasicMaterial({
    color: 0xccf8ff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const beamCore = addMesh(
    THREE,
    beamGroup,
    new THREE.CylinderGeometry(0.32, 0.38, beamHeight, 16, 1, true),
    coreMat,
    [0, beamHeight / 2, 0]
  );
  const beamOuter = addMesh(
    THREE,
    beamGroup,
    new THREE.CylinderGeometry(0.76, 0.94, beamHeight, 18, 1, true),
    outerMat,
    [0, beamHeight / 2, 0]
  );
  // Secondary golden-royal outer containment ring streaks
  for (let i = 0; i < 4; i++) {
    addMesh(
      THREE,
      beamGroup,
      new THREE.TorusGeometry(0.88 + i * 0.14, 0.055, 8, 28),
      goldRibbonMat,
      [0, 0.6 + i * 2.2, 0],
      [Math.PI / 2, 0, 0]
    );
  }
  const beamFlare = addMesh(
    THREE,
    beamGroup,
    new THREE.SphereGeometry(1.22, 16, 12),
    flareMat,
    [0, 0.35, 0]
  );
  beamGroup.visible = false;

  // Blazing molten scorch crater ring on tile
  const scorchGroup = new THREE.Group();
  const charMat = new THREE.MeshBasicMaterial({
    color: 0x08090e,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const scorchRingMat = new THREE.MeshBasicMaterial({
    color: 0xff6611,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  addMesh(
    THREE,
    scorchGroup,
    new THREE.CircleGeometry(0.68, 24),
    charMat,
    [0, 0.015, 0],
    [-Math.PI / 2, 0, 0]
  );
  addMesh(
    THREE,
    scorchGroup,
    new THREE.RingGeometry(0.54, 0.78, 28),
    scorchRingMat,
    [0, 0.02, 0],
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
// 5. AIRSTRIKE PROPS (queen_airstrike) — +28% chunkier SMGs, jets, 5 bombs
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
    color: 0x202530,
    metalness: 0.84,
    roughness: 0.26,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x5c6578,
    metalness: 0.9,
    roughness: 0.2,
  });
  const sightMat = new THREE.MeshBasicMaterial({ color: 0xff3344 });

  addMesh(THREE, group, new THREE.BoxGeometry(0.105, 0.145, 0.44), bodyMat, [0, 0, 0.06]);
  addMesh(
    THREE,
    group,
    new THREE.CylinderGeometry(0.028, 0.03, 0.22, 8),
    trimMat,
    [0, 0.02, 0.36],
    [Math.PI / 2, 0, 0]
  );
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.06, 0.3, 0.085),
    trimMat,
    [0, -0.18, 0.15],
    [0.18, 0, 0]
  );
  addMesh(
    THREE,
    group,
    new THREE.BoxGeometry(0.065, 0.165, 0.085),
    bodyMat,
    [0, -0.125, -0.06],
    [0.25, 0, 0]
  );
  addMesh(THREE, group, new THREE.BoxGeometry(0.04, 0.04, 0.08), sightMat, [0, 0.095, 0.08]);

  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0.02, 0.49);
  group.add(muzzleTip);
  const muzzleFlash = createMuzzleFlash(THREE, 0xffcc33, 1.18);
  muzzleFlash.position.copy(muzzleTip.position);
  group.add(muzzleFlash);
  return { group, muzzleFlash, muzzleTip };
}

function createFighterJet(THREE: ThreeNS): THREE.Group {
  const jet = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x1a1f2a,
    metalness: 0.78,
    roughness: 0.26,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x4a5264,
    metalness: 0.85,
    roughness: 0.22,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffbb33,
    emissive: 0xcc6600,
    emissiveIntensity: 0.9,
    metalness: 0.92,
    roughness: 0.12,
  });
  const burnerCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const burnerMat = new THREE.MeshBasicMaterial({
    color: 0x33ddff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const strobeRed = new THREE.MeshBasicMaterial({ color: 0xff2233 });
  const strobeCyan = new THREE.MeshBasicMaterial({ color: 0x33eeff });

  // Chunkier stealth fuselage pointing +Z
  addMesh(
    THREE,
    jet,
    new THREE.ConeGeometry(0.22, 1.75, 6),
    hullMat,
    [0, 0, 0.46],
    [Math.PI / 2, 0, 0]
  );
  addMesh(THREE, jet, new THREE.BoxGeometry(0.42, 0.16, 1.12), hullMat, [0, -0.01, -0.45]);
  // Swept wide delta wings
  addMesh(THREE, jet, new THREE.BoxGeometry(2.05, 0.048, 0.58), trimMat, [0, -0.02, -0.42]);
  // Wingtip navigation strobes
  addMesh(THREE, jet, new THREE.SphereGeometry(0.055, 6, 6), strobeRed, [-1.03, -0.02, -0.58]);
  addMesh(THREE, jet, new THREE.SphereGeometry(0.055, 6, 6), strobeCyan, [1.03, -0.02, -0.58]);
  // Twin angled vertical tail fins
  addMesh(THREE, jet, new THREE.BoxGeometry(0.042, 0.38, 0.4), hullMat, [-0.24, 0.19, -0.82], [0, 0, 0.3]);
  addMesh(THREE, jet, new THREE.BoxGeometry(0.042, 0.38, 0.4), hullMat, [0.24, 0.19, -0.82], [0, 0, -0.3]);
  // Glowing golden cockpit canopy
  addMesh(THREE, jet, new THREE.SphereGeometry(0.135, 8, 6), canopyMat, [0, 0.11, 0.24], [0, 0, 0], [0.7, 0.65, 2.0]);
  // Roaring twin glowing afterburners + hot cores
  addMesh(
    THREE,
    jet,
    new THREE.ConeGeometry(0.095, 0.85, 8),
    burnerMat,
    [-0.12, -0.01, -1.42],
    [-Math.PI / 2, 0, 0]
  );
  addMesh(
    THREE,
    jet,
    new THREE.ConeGeometry(0.095, 0.85, 8),
    burnerMat,
    [0.12, -0.01, -1.42],
    [-Math.PI / 2, 0, 0]
  );
  addMesh(
    THREE,
    jet,
    new THREE.ConeGeometry(0.05, 0.52, 8),
    burnerCoreMat,
    [-0.12, -0.01, -1.26],
    [-Math.PI / 2, 0, 0]
  );
  addMesh(
    THREE,
    jet,
    new THREE.ConeGeometry(0.05, 0.52, 8),
    burnerCoreMat,
    [0.12, -0.01, -1.26],
    [-Math.PI / 2, 0, 0]
  );
  jet.visible = false;
  return jet;
}

export function createAirstrikeProps(THREE: ThreeNS): AirstrikeProps {
  const smgLeft = createSingleSmg(THREE);
  const smgRight = createSingleSmg(THREE);

  // Blazing Smoking Red Signal Flare
  const flare = new THREE.Group();
  const canisterMat = new THREE.MeshStandardMaterial({
    color: 0xdd1822,
    emissive: 0x880011,
    emissiveIntensity: 0.6,
    metalness: 0.4,
    roughness: 0.35,
  });
  const flareGlowMat = new THREE.MeshBasicMaterial({
    color: 0xff2244,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flareCoreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  addMesh(THREE, flare, new THREE.CylinderGeometry(0.06, 0.06, 0.28, 10), canisterMat);
  addMesh(THREE, flare, new THREE.SphereGeometry(0.15, 10, 10), flareGlowMat, [0, 0.16, 0]);
  addMesh(THREE, flare, new THREE.SphereGeometry(0.07, 8, 8), flareCoreMat, [0, 0.16, 0]);
  flare.visible = false;

  const jets = [createFighterJet(THREE), createFighterJet(THREE), createFighterJet(THREE)];

  // 5 Chunkier ordnance bombs for 5-blast carpet bombing!
  const bombs: THREE.Group[] = [];
  const bombMat = new THREE.MeshStandardMaterial({
    color: 0x222630,
    metalness: 0.82,
    roughness: 0.26,
  });
  const finMat = new THREE.MeshBasicMaterial({ color: 0xff5511 });
  const noseMat = new THREE.MeshBasicMaterial({ color: 0xffcc22 });
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Group();
    addMesh(THREE, b, new THREE.CylinderGeometry(0.082, 0.105, 0.46, 8), bombMat);
    addMesh(THREE, b, new THREE.ConeGeometry(0.105, 0.22, 8), noseMat, [0, -0.34, 0], [Math.PI, 0, 0]);
    addMesh(THREE, b, new THREE.BoxGeometry(0.3, 0.13, 0.035), finMat, [0, 0.23, 0]);
    addMesh(THREE, b, new THREE.BoxGeometry(0.035, 0.13, 0.3), finMat, [0, 0.23, 0]);
    b.visible = false;
    bombs.push(b);
  }

  return { smgLeft, smgRight, flare, jets, bombs };
}

// ============================================================================
// 6. BLACK HOLE PROPS (queen_blackhole) — +30% colossal abyssal singularity
// ============================================================================
export interface BlackHoleProps {
  snapStar: THREE.Group;
  singularity: THREE.Group;
  diskInner: THREE.Mesh;
  diskOuter: THREE.Mesh;
  lensRing: THREE.Mesh;
}

export function createBlackHoleProps(THREE: ThreeNS): BlackHoleProps {
  // Blazing Golden Thanos-Snap Star
  const snapStar = new THREE.Group();
  const goldMat = new THREE.MeshBasicMaterial({
    color: 0xffdd44,
    transparent: true,
    opacity: 0.96,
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
  addMesh(THREE, snapStar, new THREE.SphereGeometry(0.24, 10, 10), coreMat);
  for (let i = 0; i < 4; i++) {
    addMesh(THREE, snapStar, new THREE.PlaneGeometry(2.05, 0.125), goldMat, [0, 0, 0], [0, 0, (i * Math.PI) / 4]);
  }
  snapStar.visible = false;

  // Colossal Event Horizon & Relativistic Accretion Singularity
  const singularity = new THREE.Group();
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const photonRingMat = new THREE.MeshBasicMaterial({
    color: 0xffe4aa,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const diskInnerMat = new THREE.MeshBasicMaterial({
    color: 0xff8811,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const diskOuterMat = new THREE.MeshBasicMaterial({
    color: 0xaa22ff,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const lensMat = new THREE.MeshBasicMaterial({
    color: 0xdd88ff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Pitch-black event horizon core
  addMesh(THREE, singularity, new THREE.SphereGeometry(0.62, 22, 18), voidMat);
  // Incandescent photon halo
  const lensRing = addMesh(THREE, singularity, new THREE.TorusGeometry(0.68, 0.048, 8, 36), photonRingMat);
  // Tilted swirling accretion disks (molten gold inner + electric violet outer)
  const diskInner = addMesh(
    THREE,
    singularity,
    new THREE.RingGeometry(0.72, 1.42, 36),
    diskInnerMat,
    [0, 0, 0],
    [Math.PI / 2 - 0.38, 0.15, 0]
  );
  const diskOuter = addMesh(
    THREE,
    singularity,
    new THREE.RingGeometry(1.26, 2.25, 36),
    diskOuterMat,
    [0, 0, 0],
    [Math.PI / 2 - 0.38, 0.15, 0]
  );
  // Vertical warped Einstein halo + relativistic polar jets
  addMesh(THREE, singularity, new THREE.TorusGeometry(0.92, 0.036, 8, 32), lensMat, [0, 0, 0], [0.25, 0, 0]);
  addMesh(THREE, singularity, new THREE.ConeGeometry(0.18, 2.1, 8, 1, true), lensMat, [0, 1.35, 0]);
  addMesh(THREE, singularity, new THREE.ConeGeometry(0.18, 2.1, 8, 1, true), lensMat, [0, -1.35, 0], [Math.PI, 0, 0]);
  singularity.visible = false;

  return { snapStar, singularity, diskInner, diskOuter, lensRing };
}

// ============================================================================
// 7. GOLDEN NUKE PROPS (king_golden_nuke) — +30% towering volumetric mushroom!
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
  // Chunkier gleaming solid-gold tactical nuclear football briefcase
  const briefcase = new THREE.Group();
  const goldMetal = new THREE.MeshStandardMaterial({
    color: 0xffd433,
    metalness: 0.94,
    roughness: 0.14,
    emissive: 0x885500,
    emissiveIntensity: 0.55,
  });
  const darkTrim = new THREE.MeshStandardMaterial({
    color: 0x181a22,
    metalness: 0.65,
    roughness: 0.35,
  });
  const keypadMat = new THREE.MeshBasicMaterial({
    color: 0x00ffaa,
  });

  // Base half
  addMesh(THREE, briefcase, new THREE.BoxGeometry(0.72, 0.11, 0.52), goldMetal, [0, 0.055, 0]);
  addMesh(THREE, briefcase, new THREE.BoxGeometry(0.6, 0.025, 0.39), darkTrim, [0, 0.115, 0]);
  // Glowing keypad & oversized red launch button
  addMesh(THREE, briefcase, new THREE.BoxGeometry(0.24, 0.024, 0.21), keypadMat, [-0.13, 0.132, 0.02]);
  addMesh(
    THREE,
    briefcase,
    new THREE.CylinderGeometry(0.075, 0.075, 0.045, 12),
    new THREE.MeshBasicMaterial({ color: 0xff1822 }),
    [0.16, 0.142, 0.02]
  );

  // Hinged lid with glowing tactical target screen
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.11, -0.26);
  addMesh(THREE, lidPivot, new THREE.BoxGeometry(0.72, 0.09, 0.52), goldMetal, [0, 0.045, 0.26]);
  addMesh(
    THREE,
    lidPivot,
    new THREE.PlaneGeometry(0.56, 0.32),
    new THREE.MeshBasicMaterial({ color: 0xffbb22, side: THREE.DoubleSide }),
    [0, -0.004, 0.26],
    [Math.PI / 2, 0, 0]
  );
  briefcase.add(lidPivot);
  briefcase.visible = false;

  // Blazing multi-ring warning strobe reticle on victim square
  const strobeGroup = new THREE.Group();
  const strobeMat = new THREE.MeshBasicMaterial({
    color: 0xff2211,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, strobeGroup, new THREE.RingGeometry(0.65, 0.88, 28), strobeMat, [0, 0.026, 0], [-Math.PI / 2, 0, 0]);
  addMesh(THREE, strobeGroup, new THREE.RingGeometry(1.1, 1.28, 28), strobeMat, [0, 0.026, 0], [-Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    addMesh(
      THREE,
      strobeGroup,
      new THREE.PlaneGeometry(0.52, 0.1),
      strobeMat,
      [Math.cos(a) * 1.48, 0.028, Math.sin(a) * 1.48],
      [-Math.PI / 2, 0, -a]
    );
  }
  strobeGroup.visible = false;

  // Colossal gleaming golden nuclear warhead (nose pointing -Y)
  const warhead = new THREE.Group();
  const warheadGold = new THREE.MeshStandardMaterial({
    color: 0xffdc44,
    metalness: 0.96,
    roughness: 0.12,
    emissive: 0xaa6600,
    emissiveIntensity: 0.65,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0x161820,
    metalness: 0.65,
    roughness: 0.3,
  });
  const flameConeMat = new THREE.MeshBasicMaterial({
    color: 0xffbb22,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  addMesh(THREE, warhead, new THREE.CylinderGeometry(0.32, 0.35, 1.25, 14), warheadGold, [0, 0.38, 0]);
  addMesh(THREE, warhead, new THREE.ConeGeometry(0.35, 0.88, 14), warheadGold, [0, -0.66, 0], [Math.PI, 0, 0]);
  addMesh(THREE, warhead, new THREE.CylinderGeometry(0.34, 0.34, 0.18, 14), bandMat, [0, 0.14, 0]);
  addMesh(THREE, warhead, new THREE.CylinderGeometry(0.335, 0.335, 0.14, 14), bandMat, [0, 0.56, 0]);
  // 4 bold tail fins
  addMesh(THREE, warhead, new THREE.BoxGeometry(1.12, 0.48, 0.06), warheadGold, [0, 0.95, 0]);
  addMesh(THREE, warhead, new THREE.BoxGeometry(0.06, 0.48, 1.12), warheadGold, [0, 0.95, 0]);
  // Roaring re-entry plasma shock cone
  addMesh(THREE, warhead, new THREE.ConeGeometry(0.62, 1.95, 12), flameConeMat, [0, 1.9, 0]);
  warhead.visible = false;

  // Towering colossal 3D volumetric procedural mushroom cloud (+32% bigger & hotter!)
  const mushroom = new THREE.Group();
  const mushroomStem = new THREE.Group();
  const mushroomCap = new THREE.Group();

  const incandescentMat = new THREE.MeshBasicMaterial({
    color: 0xffaa11,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const hotCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfff8cc,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const darkCloudMat = new THREE.MeshStandardMaterial({
    color: 0x382820,
    emissive: 0xff5500,
    emissiveIntensity: 0.82,
    roughness: 0.9,
    transparent: true,
    opacity: 0.92,
  });
  const condMat = new THREE.MeshBasicMaterial({
    color: 0xfff8e6,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Glowing inner stem + 8 billowing outer stem lobes
  addMesh(THREE, mushroomStem, new THREE.CylinderGeometry(0.44, 0.78, 4.2, 16), hotCoreMat, [0, 2.1, 0]);
  for (let i = 0; i < 8; i++) {
    const r = 0.72 - i * 0.032;
    addMesh(
      THREE,
      mushroomStem,
      new THREE.IcosahedronGeometry(r, 1),
      i < 3 ? incandescentMat : darkCloudMat,
      [Math.cos(i * 1.9) * 0.18, 0.42 + i * 0.52, Math.sin(i * 1.9) * 0.18]
    );
  }
  // Blazing ground fire skirt torus
  addMesh(
    THREE,
    mushroomStem,
    new THREE.TorusGeometry(1.32, 0.44, 10, 24),
    incandescentMat,
    [0, 0.28, 0],
    [Math.PI / 2, 0, 0]
  );

  // Volumetric multi-lobed colossal mushroom cap
  addMesh(THREE, mushroomCap, new THREE.SphereGeometry(1.92, 16, 12), incandescentMat, [0, 0, 0], [0, 0, 0], [1.24, 0.64, 1.24]);
  addMesh(THREE, mushroomCap, new THREE.SphereGeometry(1.56, 14, 10), darkCloudMat, [0, 0.52, 0], [0, 0, 0], [1.26, 0.6, 1.26]);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    addMesh(
      THREE,
      mushroomCap,
      new THREE.IcosahedronGeometry(0.86, 1),
      i % 2 === 0 ? incandescentMat : darkCloudMat,
      [Math.cos(a) * 1.56, 0.1 + (i % 2) * 0.22, Math.sin(a) * 1.56]
    );
  }
  mushroomCap.position.set(0, 4.35, 0);

  // Double Wilson condensation torus ring
  const condensationRing = addMesh(
    THREE,
    mushroom,
    new THREE.TorusGeometry(1.68, 0.2, 10, 28),
    condMat,
    [0, 2.5, 0],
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
// 8. ROYAL BAN-HAMMER + GOLDEN SEAL (king_banhammer) — +30% colossal gavel!
// ============================================================================
export interface BanHammerProps {
  hammer: THREE.Group;
  seal: THREE.Group;
  sealMat: THREE.MeshBasicMaterial;
}

export function createBanHammerProps(THREE: ThreeNS): BanHammerProps {
  const hammer = new THREE.Group();
  const royalGold = new THREE.MeshStandardMaterial({
    color: 0xffd633,
    metalness: 0.94,
    roughness: 0.14,
    emissive: 0xaa6c00,
    emissiveIntensity: 0.68,
  });
  const obsidian = new THREE.MeshStandardMaterial({
    color: 0x141720,
    metalness: 0.72,
    roughness: 0.26,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xfff088,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const crimsonMat = new THREE.MeshBasicMaterial({
    color: 0xff2233,
  });

  // Chunky gilded handle extending upward along +Y
  addMesh(THREE, hammer, new THREE.CylinderGeometry(0.088, 0.1, 2.45, 10), obsidian, [0, 1.22, 0]);
  addMesh(THREE, hammer, new THREE.CylinderGeometry(0.145, 0.11, 0.24, 10), royalGold, [0, 0.1, 0]);
  addMesh(THREE, hammer, new THREE.CylinderGeometry(0.145, 0.145, 0.22, 10), royalGold, [0, 1.98, 0]);

  // Colossal double-headed gilded warhammer block (at y = 2.48)
  addMesh(THREE, hammer, new THREE.BoxGeometry(1.04, 0.94, 1.92), royalGold, [0, 2.48, 0]);
  // Massive beveled striking face plates
  addMesh(THREE, hammer, new THREE.BoxGeometry(1.14, 1.04, 0.24), royalGold, [0, 2.48, 0.96]);
  addMesh(THREE, hammer, new THREE.BoxGeometry(1.14, 1.04, 0.24), royalGold, [0, 2.48, -0.96]);
  // Blazing crimson royal BAN emblem bands + incandescent golden aura core
  addMesh(THREE, hammer, new THREE.BoxGeometry(1.08, 0.2, 1.28), crimsonMat, [0, 2.48, 0]);
  addMesh(THREE, hammer, new THREE.BoxGeometry(1.08, 0.74, 0.24), glowMat, [0, 2.48, 0]);
  // Gleaming royal crown spike finial
  addMesh(THREE, hammer, new THREE.ConeGeometry(0.32, 0.56, 6), royalGold, [0, 3.22, 0]);
  hammer.visible = false;

  // Blazing golden royal ban-seal flat on tile (+30% larger!)
  const seal = new THREE.Group();
  const sealMat = new THREE.MeshBasicMaterial({
    color: 0xffe044,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sealRedMat = new THREE.MeshBasicMaterial({
    color: 0xff3344,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, seal, new THREE.RingGeometry(0.95, 1.18, 8), sealMat, [0, 0.018, 0], [-Math.PI / 2, 0, 0]);
  addMesh(THREE, seal, new THREE.RingGeometry(0.5, 0.65, 32), sealMat, [0, 0.02, 0], [-Math.PI / 2, 0, 0]);
  // Bold crimson ban X-slash inside seal
  addMesh(THREE, seal, new THREE.PlaneGeometry(1.95, 0.14), sealRedMat, [0, 0.022, 0], [-Math.PI / 2, 0, Math.PI / 4]);
  addMesh(THREE, seal, new THREE.PlaneGeometry(1.95, 0.14), sealRedMat, [0, 0.022, 0], [-Math.PI / 2, 0, -Math.PI / 4]);
  for (let i = 0; i < 4; i++) {
    addMesh(
      THREE,
      seal,
      new THREE.PlaneGeometry(2.1, 0.075),
      sealMat,
      [0, 0.021, 0],
      [-Math.PI / 2, 0, (i * Math.PI) / 4]
    );
  }
  seal.visible = false;

  return { hammer, seal, sealMat };
}

// ============================================================================
// 9. ROYAL CHECKMATE CROWN (special_checkmate) — +30% chunkier jeweled crown
// ============================================================================
export interface CheckmateProps {
  crown: THREE.Group;
  strikeBurst: THREE.Group;
}

export function createCheckmateProps(THREE: ThreeNS): CheckmateProps {
  const crown = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffd844,
    metalness: 0.96,
    roughness: 0.12,
    emissive: 0x996600,
    emissiveIntensity: 0.55,
  });
  const velvet = new THREE.MeshStandardMaterial({
    color: 0xaa1128,
    emissive: 0x440008,
    emissiveIntensity: 0.4,
    roughness: 0.75,
    metalness: 0.12,
  });
  const rubyMat = new THREE.MeshBasicMaterial({ color: 0xff2255 });
  const sapphireMat = new THREE.MeshBasicMaterial({ color: 0x33ccff });

  // Chunkier circlet ring
  addMesh(THREE, crown, new THREE.CylinderGeometry(0.32, 0.27, 0.19, 16, 1, true), gold, [0, 0.095, 0]);
  addMesh(THREE, crown, new THREE.TorusGeometry(0.28, 0.034, 8, 22), gold, [0, 0.015, 0], [Math.PI / 2, 0, 0]);
  // Inner crimson royal velvet cushion
  addMesh(THREE, crown, new THREE.SphereGeometry(0.24, 12, 8), velvet, [0, 0.14, 0], [0, 0, 0], [1, 0.72, 1]);
  // 8 gleaming spikes + alternating ruby & sapphire studs
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addMesh(
      THREE,
      crown,
      new THREE.ConeGeometry(0.068, 0.24, 5),
      gold,
      [Math.cos(a) * 0.28, 0.26, Math.sin(a) * 0.28]
    );
    addMesh(
      THREE,
      crown,
      new THREE.OctahedronGeometry(0.036, 0),
      i % 2 === 0 ? rubyMat : sapphireMat,
      [Math.cos(a) * 0.31, 0.1, Math.sin(a) * 0.31]
    );
  }
  // Ornate glowing royal cross finial
  addMesh(THREE, crown, new THREE.BoxGeometry(0.044, 0.22, 0.044), gold, [0, 0.38, 0]);
  addMesh(THREE, crown, new THREE.BoxGeometry(0.15, 0.044, 0.044), gold, [0, 0.42, 0]);
  crown.visible = false;

  // Massive radiant final strike starburst
  const strikeBurst = new THREE.Group();
  const burstMat = new THREE.MeshBasicMaterial({
    color: 0xffee88,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, strikeBurst, new THREE.SphereGeometry(0.62, 12, 10), burstMat);
  for (let i = 0; i < 4; i++) {
    addMesh(THREE, strikeBurst, new THREE.PlaneGeometry(3.6, 0.2), burstMat, [0, 0, 0], [0, (i * Math.PI) / 4, Math.PI / 6]);
  }
  strikeBurst.visible = false;

  return { crown, strikeBurst };
}

// ============================================================================
// 10. PROMOTION LIGHT PILLAR & RINGS (special_promotion) — +30% heavenly pillar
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
  const h = 20;
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xffdd55,
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamOuter = addMesh(
    THREE,
    beamGroup,
    new THREE.CylinderGeometry(0.92, 1.06, h, 20, 1, true),
    outerMat,
    [0, h / 2, 0]
  );
  const beamCore = addMesh(
    THREE,
    beamGroup,
    new THREE.CylinderGeometry(0.34, 0.42, h, 14, 1, true),
    coreMat,
    [0, h / 2, 0]
  );
  beamGroup.visible = false;

  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xffe455 : 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.74 + i * 0.08, 0.038, 8, 28), rMat);
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    rings.push(ring);
  }

  const burstSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xfff8dd,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  burstSphere.visible = false;

  const heroHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.045, 8, 28),
    new THREE.MeshBasicMaterial({
      color: 0xffe044,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  heroHalo.rotation.x = Math.PI / 2;
  heroHalo.visible = false;

  return { beamGroup, beamOuter, beamCore, rings, burstSphere, heroHalo };
}

// ============================================================================
// 11. SHARED KNIGHT / IMPACT EFFECT PROPS — +30% hotter, chunkier, brighter!
// ============================================================================
export function createFlameAura(
  THREE: ThreeNS,
  innerColor = 0xffff66,
  outerColor = 0xff4400
): THREE.Group {
  const g = new THREE.Group();
  const innerMat = new THREE.MeshBasicMaterial({
    color: innerColor,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const outerMat = new THREE.MeshBasicMaterial({
    color: outerColor,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addMesh(
      THREE,
      g,
      new THREE.ConeGeometry(0.24, 0.98, 6),
      i % 2 === 0 ? innerMat : outerMat,
      [Math.cos(a) * 0.36, 0.48, Math.sin(a) * 0.36],
      [Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22]
    );
  }
  addMesh(THREE, g, new THREE.ConeGeometry(0.56, 1.6, 8), outerMat, [0, 0.8, 0]);
  g.visible = false;
  return g;
}

export function createTornadoVortex(THREE: ThreeNS): THREE.Group {
  const g = new THREE.Group();
  const colors = [0xff4400, 0xff9911, 0xffee66, 0xffffff];
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: colors[i % colors.length],
      transparent: true,
      opacity: 0.88 - i * 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    addMesh(
      THREE,
      g,
      new THREE.TorusGeometry(0.62 + i * 0.3, 0.064, 8, 26),
      mat,
      [0, 0.24 + i * 0.34, 0],
      [Math.PI / 2 + (i % 2 === 0 ? 0.24 : -0.24), 0, i * 0.8]
    );
  }
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xff6611,
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, g, new THREE.ConeGeometry(1.52, 2.25, 16, 1, true), coneMat, [0, 1.12, 0], [Math.PI, 0, 0]);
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
    color: 0xffe455,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  addMesh(THREE, g, new THREE.OctahedronGeometry(0.34, 0), whiteMat);
  addMesh(THREE, g, new THREE.PlaneGeometry(3.4, 0.2), whiteMat);
  addMesh(THREE, g, new THREE.PlaneGeometry(0.2, 3.4), whiteMat);
  addMesh(THREE, g, new THREE.PlaneGeometry(2.4, 0.16), goldMat, [0, 0, 0], [0, Math.PI / 2, 0]);
  addMesh(THREE, g, new THREE.PlaneGeometry(0.16, 2.4), goldMat, [0, 0, 0], [0, Math.PI / 2, 0]);
  addMesh(THREE, g, new THREE.PlaneGeometry(1.9, 0.12), goldMat, [0, 0, 0], [0, 0, Math.PI / 4]);
  addMesh(THREE, g, new THREE.PlaneGeometry(1.9, 0.12), goldMat, [0, 0, 0], [0, 0, -Math.PI / 4]);
  g.visible = false;
  return g;
}

export function createCrackDecal(THREE: ThreeNS, glowColor = 0xff5511): THREE.Group {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshBasicMaterial({
    color: 0x090a0e,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: glowColor,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Impact crater disc + blazing molten outer lip
  addMesh(THREE, g, new THREE.CircleGeometry(0.62, 14), darkMat, [0, 0.015, 0], [-Math.PI / 2, 0, 0]);
  addMesh(THREE, g, new THREE.RingGeometry(0.56, 0.78, 18), glowMat, [0, 0.018, 0], [-Math.PI / 2, 0, 0]);

  // 10 jagged radiating fracture lines
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + (i % 2) * 0.14;
    const len = 0.98 + (i % 3) * 0.34;
    addMesh(
      THREE,
      g,
      new THREE.PlaneGeometry(len, 0.072),
      i % 2 === 0 ? glowMat : darkMat,
      [Math.cos(a) * (len * 0.5 + 0.2), 0.02, Math.sin(a) * (len * 0.5 + 0.2)],
      [-Math.PI / 2, 0, -a]
    );
  }
  g.visible = false;
  return g;
}
