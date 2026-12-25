import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { PieceType } from "@/types/chess";

const RADIAL_SEGMENTS = 28;

export const PIECE_HEIGHTS: Record<PieceType, number> = {
  p: 0.78,
  r: 0.96,
  n: 1.08,
  b: 1.18,
  q: 1.34,
  k: 1.46,
};

const geometryCache = new Map<PieceType, THREE.BufferGeometry>();

/**
 * Normalizes a BufferGeometry so mergeGeometries never fails due to
 * mismatched index buffers or missing normal/uv attributes, while
 * PRESERVING smooth vertex normals computed while indexed (e.g. Lathe/Sphere).
 */
function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!raw.getAttribute("normal")) {
    raw.computeVertexNormals();
  }

  // Converting indexed -> non-indexed preserves the existing smooth vertex normals!
  const geom = raw.index ? raw.toNonIndexed() : raw.clone();
  geom.normalizeNormals();

  const posCount = geom.getAttribute("position").count;
  if (!geom.getAttribute("uv")) {
    geom.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }

  // Strip any extra attributes (e.g., color, tangent) so every part matches cleanly
  for (const key of Object.keys(geom.attributes)) {
    if (key !== "position" && key !== "normal" && key !== "uv") {
      geom.deleteAttribute(key);
    }
  }

  raw.dispose();
  return geom;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map(normalizeForMerge);
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) {
    g.dispose();
  }
  if (!merged) {
    throw new Error("Failed to merge procedural Staunton piece geometries");
  }

  // Ensure exact base contact at y = 0 without recomputing normals (which would flatten non-indexed curved lathes!)
  merged.computeBoundingBox();
  if (merged.boundingBox && Math.abs(merged.boundingBox.min.y) > 1e-5) {
    merged.translate(0, -merged.boundingBox.min.y, 0);
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  merged.userData.shared = true;
  return merged;
}

function latheFromProfile(points: Array<[number, number]>, segments = RADIAL_SEGMENTS): THREE.BufferGeometry {
  const vecs = points.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y));
  return new THREE.LatheGeometry(vecs, segments);
}

/**
 * Standard Staunton tiered pedestal points (from y=0 up to pedestal neck).
 */
function pedestalProfile(baseR: number, topY: number): Array<[number, number]> {
  return [
    [0.001, 0.0],
    [baseR * 0.96, 0.0],
    [baseR, 0.025],
    [baseR, 0.065],
    [baseR * 0.92, 0.095],
    [baseR * 0.96, 0.12],
    [baseR * 0.84, 0.155],
    [baseR * 0.68, topY],
  ];
}

function buildPawn(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Sculpted Staunton Pawn body (pedestal + concave tapered column + collar)
  const body = latheFromProfile([
    ...pedestalProfile(0.30, 0.21),
    [0.19, 0.28],
    [0.145, 0.40],
    [0.12, 0.49],
    [0.175, 0.525],
    [0.18, 0.545],
    [0.125, 0.565],
    [0.105, 0.59],
  ]);
  parts.push(body);

  // Spherical Pawn head orb
  const head = new THREE.SphereGeometry(0.152, RADIAL_SEGMENTS, 18);
  head.translate(0, 0.635, 0);
  parts.push(head);

  return mergeParts(parts);
}

function buildRook(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Sturdy tower column + flared parapet crown with recessed inner floor
  const body = latheFromProfile([
    ...pedestalProfile(0.33, 0.23),
    [0.225, 0.30],
    [0.195, 0.50],
    [0.185, 0.67],
    [0.23, 0.71],
    [0.255, 0.74],
    [0.265, 0.79],
    [0.265, 0.86],
    [0.195, 0.86],
    [0.195, 0.79],
    [0.001, 0.79],
  ]);
  parts.push(body);

  // 6 sculpted crenellations around the parapet rim
  const merlonCount = 6;
  const ringR = 0.23;
  for (let i = 0; i < merlonCount; i++) {
    const angle = (i / merlonCount) * Math.PI * 2;
    const merlon = new THREE.BoxGeometry(0.115, 0.105, 0.08);
    merlon.translate(0, 0.908, 0);
    merlon.rotateY(-angle);
    merlon.translate(Math.sin(angle) * ringR, 0, Math.cos(angle) * ringR);
    parts.push(merlon);
  }

  return mergeParts(parts);
}

function buildKnight(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Sculpted pedestal + short transition plinth
  const base = latheFromProfile([
    ...pedestalProfile(0.33, 0.22),
    [0.24, 0.25],
    [0.21, 0.28],
    [0.001, 0.28],
  ]);
  parts.push(base);

  // Classic Staunton carved horse profile in the YZ plane, extruded along X.
  // Local forward is -Z so White (rotation.y = 0) faces Black (-Z) and Black (rotation.y = PI) faces White (+Z).
  const shape = new THREE.Shape();
  // In Shape coordinates: shapeX maps to -Z (forward = positive shapeX), shapeY maps to Y (up).
  shape.moveTo(-0.18, 0.24);
  // Sweeping arched back & sculpted mane crest
  shape.bezierCurveTo(-0.24, 0.42, -0.25, 0.68, -0.14, 0.89);
  // Crown & pointed ears
  shape.lineTo(-0.08, 1.03);
  shape.lineTo(-0.02, 0.94);
  shape.lineTo(0.03, 1.04);
  shape.lineTo(0.08, 0.91);
  // Forehead & sculpted bridge of nose
  shape.bezierCurveTo(0.16, 0.86, 0.25, 0.77, 0.31, 0.67);
  // Tapered muzzle tip & nostrils
  shape.bezierCurveTo(0.34, 0.62, 0.31, 0.56, 0.25, 0.55);
  // Under-jaw & throat tuck
  shape.lineTo(0.11, 0.60);
  shape.bezierCurveTo(0.07, 0.58, 0.10, 0.50, 0.16, 0.42);
  // Proud curved chest down to pedestal
  shape.bezierCurveTo(0.22, 0.34, 0.21, 0.28, 0.17, 0.24);
  shape.closePath();

  const extrudeDepth = 0.17;
  const horse = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: 0.052,
    bevelSize: 0.038,
    bevelSegments: 3,
    curveSegments: 14,
  });

  // Center extrusion depth around X=0, then rotate so +shapeX becomes -Z (forward)
  horse.translate(0, 0, -extrudeDepth * 0.5);
  horse.rotateY(Math.PI * 0.5);
  parts.push(horse);

  // Subtle carved mane ridge along the back spine for unmistakable 3D silhouette
  const maneRidge = new THREE.BoxGeometry(0.052, 0.44, 0.085);
  maneRidge.rotateX(-0.2);
  maneRidge.translate(0, 0.60, 0.175);
  parts.push(maneRidge);

  return mergeParts(parts);
}

function buildBishop(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Tall slender Staunton column + double collar
  const column = latheFromProfile([
    ...pedestalProfile(0.325, 0.23),
    [0.20, 0.31],
    [0.155, 0.50],
    [0.135, 0.65],
    [0.215, 0.695],
    [0.215, 0.725],
    [0.155, 0.75],
    [0.185, 0.775],
    [0.135, 0.80],
    [0.001, 0.80],
  ]);
  parts.push(column);

  // Sculpted miter dome with an authentic geometric diagonal notch cleft
  const miter = latheFromProfile(
    [
      [0.001, 0.78],
      [0.145, 0.80],
      [0.188, 0.87],
      [0.192, 0.94],
      [0.162, 1.01],
      [0.108, 1.075],
      [0.048, 1.115],
      [0.001, 1.13],
    ],
    32
  );

  // Carve the iconic diagonal Staunton miter slot into the upper-front flank
  const pos = miter.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    // Diagonal plane passing through upper miter on the +x / -z quadrant
    const planeDist = (y - 0.975) - (x * 0.75 - z * 0.35);
    if (x > 0.01 && y > 0.85 && y < 1.09 && Math.abs(planeDist) < 0.042) {
      const depth = 1.0 - Math.abs(planeDist) / 0.042;
      const pull = 1.0 - depth * 0.44;
      pos.setXYZ(i, x * pull, y - depth * 0.014, z * pull);
    }
  }
  pos.needsUpdate = true;
  miter.computeVertexNormals();
  parts.push(miter);

  // Delicate finial orb at apex
  const finial = new THREE.SphereGeometry(0.056, 16, 12);
  finial.translate(0, 1.148, 0);
  parts.push(finial);

  return mergeParts(parts);
}

function buildQueen(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Regal elongated column + collar + flared coronet cup
  const body = latheFromProfile([
    ...pedestalProfile(0.35, 0.25),
    [0.215, 0.34],
    [0.165, 0.58],
    [0.145, 0.78],
    [0.235, 0.835],
    [0.235, 0.865],
    [0.165, 0.895],
    [0.20, 0.925],
    [0.155, 0.96],
    [0.185, 1.04],
    [0.245, 1.155],
    [0.215, 1.18],
    [0.165, 1.155],
    [0.125, 1.22],
    [0.065, 1.255],
    [0.001, 1.265],
  ]);
  parts.push(body);

  // 8 sculpted coronet crown points + pearl tips around the rim
  const pointCount = 8;
  const crownR = 0.225;
  for (let i = 0; i < pointCount; i++) {
    const angle = (i / pointCount) * Math.PI * 2;
    const x = Math.sin(angle) * crownR;
    const z = Math.cos(angle) * crownR;

    const spike = new THREE.ConeGeometry(0.036, 0.105, 8);
    spike.translate(x, 1.21, z);
    parts.push(spike);

    const pearl = new THREE.SphereGeometry(0.025, 10, 8);
    pearl.translate(x, 1.262, z);
    parts.push(pearl);
  }

  // Central regal finial orb
  const orb = new THREE.SphereGeometry(0.068, 16, 12);
  orb.translate(0, 1.30, 0);
  parts.push(orb);

  return mergeParts(parts);
}

function buildKing(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Tallest commanding pedestal + column + double collar + imperial bell crown
  const body = latheFromProfile([
    ...pedestalProfile(0.365, 0.26),
    [0.23, 0.36],
    [0.175, 0.62],
    [0.158, 0.84],
    [0.25, 0.895],
    [0.25, 0.93],
    [0.178, 0.96],
    [0.215, 0.995],
    [0.168, 1.03],
    [0.205, 1.11],
    [0.255, 1.20],
    [0.235, 1.235],
    [0.155, 1.275],
    [0.065, 1.295],
    [0.001, 1.30],
  ]);
  parts.push(body);

  // Crisp 3D Staunton cross finial
  const crossV = new THREE.BoxGeometry(0.066, 0.20, 0.066);
  crossV.translate(0, 1.365, 0);
  parts.push(crossV);

  const crossH = new THREE.BoxGeometry(0.185, 0.062, 0.062);
  crossH.translate(0, 1.39, 0);
  parts.push(crossH);

  // Subtle top bevel cap on cross
  const crossCap = new THREE.BoxGeometry(0.082, 0.024, 0.082);
  crossCap.translate(0, 1.462, 0);
  parts.push(crossCap);

  return mergeParts(parts);
}

/**
 * Returns the singleton cached procedural Staunton BufferGeometry for the given piece type.
 * Marked with userData.shared = true so CutsceneDirector never disposes it.
 */
export function getPieceGeometry(type: PieceType): THREE.BufferGeometry {
  const cached = geometryCache.get(type);
  if (cached) return cached;

  let geom: THREE.BufferGeometry;
  switch (type) {
    case "p":
      geom = buildPawn();
      break;
    case "r":
      geom = buildRook();
      break;
    case "n":
      geom = buildKnight();
      break;
    case "b":
      geom = buildBishop();
      break;
    case "q":
      geom = buildQueen();
      break;
    case "k":
      geom = buildKing();
      break;
  }

  geometryCache.set(type, geom);
  return geom;
}

/**
 * Pre-warms all 6 piece geometries once so first frame renders with zero hiccups.
 */
export function warmPieceGeometries(): void {
  const types: PieceType[] = ["p", "r", "n", "b", "q", "k"];
  for (const t of types) {
    getPieceGeometry(t);
  }
}
