import * as THREE from "three";

export interface StudioEnvironmentAsset {
  envMap: THREE.Texture;
  dispose: () => void;
}

export interface MicroGrainTextureAsset {
  texture: THREE.CanvasTexture | null;
  dispose: () => void;
}

/**
 * Generates a lightweight, high-contrast Studio Softbox PMREM environment map
 * from a small virtual studio scene (crisp overhead softbox + warm/cool side rim cards).
 *
 * - Marked `userData.shared = true` so cutscene cleanup never disposes it.
 * - Immediately disposes all temporary studio meshes/geometries/materials and the PMREMGenerator
 *   so zero stray WebGL resources remain in `gl.info.memory`.
 * - Call `dispose()` on Canvas unmount to release the PMREM render target cleanly.
 */
export function createStudioEnvironmentMap(
  gl: THREE.WebGLRenderer
): StudioEnvironmentAsset {
  const pmrem = new THREE.PMREMGenerator(gl);

  const studioScene = new THREE.Scene();
  studioScene.background = new THREE.Color(0x0d1017);

  const tempGeoms: THREE.BufferGeometry[] = [];
  const tempMats: THREE.Material[] = [];

  const addCard = (
    width: number,
    height: number,
    position: [number, number, number],
    lookTarget: [number, number, number],
    colorRgb: [number, number, number]
  ) => {
    const geom = new THREE.PlaneGeometry(width, height);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorRgb[0], colorRgb[1], colorRgb[2]),
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.lookAt(lookTarget[0], lookTarget[1], lookTarget[2]);
    studioScene.add(mesh);
    tempGeoms.push(geom);
    tempMats.push(mat);
  };

  // Dark matte studio dome shell for clean specular contrast gaps
  const roomGeom = new THREE.BoxGeometry(24, 18, 24);
  const roomMat = new THREE.MeshBasicMaterial({
    color: 0x11141c,
    side: THREE.BackSide,
    toneMapped: false,
  });
  studioScene.add(new THREE.Mesh(roomGeom, roomMat));
  tempGeoms.push(roomGeom);
  tempMats.push(roomMat);

  // Primary overhead studio softbox (crisp architectural reflection across clearcoat crowns & board)
  addCard(9.5, 6.2, [0.4, 8.2, 1.4], [0, 0, 0], [2.45, 2.42, 2.38]);

  // Narrow zenith kicker strip for razor-sharp Staunton lathe vertical highlights
  addCard(10.5, 1.4, [-1.5, 7.6, -4.6], [0, 0, 0], [1.9, 1.96, 2.12]);

  // Warm key-side fill card (subtle ivory/champagne warmth)
  addCard(6.0, 5.2, [9.2, 3.8, 5.2], [0, 0.5, 0], [1.75, 1.62, 1.42]);

  // Cool rim-side studio card (crisp ice-slate separation for obsidian silhouettes)
  addCard(6.8, 5.4, [-9.4, 4.2, -5.0], [0, 0.5, 0], [1.22, 1.46, 1.92]);

  // Subtle rear grazing card for polished front bevel sheen
  addCard(7.4, 2.4, [0.0, 2.6, 10.2], [0, 0.3, 0], [0.95, 0.98, 1.06]);

  // Soft low floor bounce card so underside curves never clip to pure black
  addCard(14.0, 14.0, [0, -6.5, 0], [0, 0, 0], [0.22, 0.24, 0.29]);

  const renderTarget = pmrem.fromScene(studioScene, 0.032);
  renderTarget.texture.userData.shared = true;

  // Immediately dispose temporary studio scene assets & PMREM generator
  for (let i = 0; i < tempGeoms.length; i++) {
    tempGeoms[i].dispose();
  }
  for (let i = 0; i < tempMats.length; i++) {
    tempMats[i].dispose();
  }
  pmrem.dispose();

  return {
    envMap: renderTarget.texture,
    dispose: () => {
      renderTarget.dispose();
    },
  };
}

/**
 * Deterministic periodic hash for seamless tileable 128x128 micro-grain synthesis.
 */
function tileHash(ix: number, iy: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  let n = (wx * 374761393 + wy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

/**
 * Seamless tileable 2D value noise over [0, 1) x [0, 1) with integer frequency `period`.
 */
function periodicValueNoise(
  u: number,
  v: number,
  period: number,
  seed: number
): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  // Quintic smoothstep for zero grid artifacts
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const n00 = tileHash(x0, y0, period, seed);
  const n10 = tileHash(x0 + 1, y0, period, seed);
  const n01 = tileHash(x0, y0 + 1, period, seed);
  const n11 = tileHash(x0 + 1, y0 + 1, period, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Creates a singleton-style 128x128 seamless marble/satin micro-grain CanvasTexture
 * (`userData.shared = true`) tuned for dual use as both a refined `roughnessMap` and
 * subtle `bumpMap` on the 2 instanced chessboard meshes and beveled architectural frame.
 */
export function createBoardMicroGrainTexture(): MicroGrainTextureAsset {
  if (typeof document === "undefined") {
    return { texture: null, dispose: () => {} };
  }

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { texture: null, dispose: () => {} };
  }

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const TWO_PI = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Multi-octave seamless fBM for subtle stone / satin sheen clouds
      const n1 = periodicValueNoise(u, v, 4, 11);
      const n2 = periodicValueNoise(u, v, 8, 29);
      const n3 = periodicValueNoise(u, v, 16, 53);
      const n4 = periodicValueNoise(u, v, 32, 97);
      const fbm = n1 * 0.48 + n2 * 0.28 + n3 * 0.16 + n4 * 0.08;

      // Subtle periodic marble veining warped by fBM
      const veinWave = Math.sin((u * 1.0 + v * 1.0) * TWO_PI + fbm * 4.2);
      const vein = Math.pow(Math.abs(veinWave), 0.65); // smooth veins, soft troughs

      // Fine satin micro-grain
      const micro = tileHash(x, y, size, 173);

      // Value sits in [0.70 .. 0.96] -> ideal roughness multiplier & crisp subtle bump relief
      const combined = 0.72 + fbm * 0.13 + vein * 0.075 + (micro - 0.5) * 0.045;
      const byteVal = Math.max(0, Math.min(255, Math.round(combined * 255)));

      const idx = (y * size + x) * 4;
      data[idx] = byteVal;
      data[idx + 1] = byteVal;
      data[idx + 2] = byteVal;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1.5, 1.5);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  texture.userData.shared = true;

  return {
    texture,
    dispose: () => {
      texture.dispose();
    },
  };
}
