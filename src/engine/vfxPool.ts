import * as THREE from "three";
import type { VfxPoolAPI } from "@/types/kill";

const MAX_SPARKS = 640;
const MAX_FIRE = 420;
const MAX_SMOKE = 320;
const MAX_SHARDS = 440;
const MAX_TRACERS = 200;
const MAX_RINGS = 72;
const MAX_CASINGS = 240;

const FLASH_INTENSITY_MULTIPLIER = 3.5;
const FLASH_DEFAULT_DISTANCE = 22;
const FLASH_DECAY = 1.6;

interface MovingParticle {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  size: number;
  age: number;
  life: number;
}

interface TracerParticle {
  active: boolean;
  mx: number;
  my: number;
  mz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  length: number;
  thickness: number;
  age: number;
  life: number;
}

interface RingParticle {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  startRadius: number;
  endRadius: number;
  age: number;
  life: number;
}

function createMovingPool(count: number): MovingParticle[] {
  const arr: MovingParticle[] = new Array(count);
  for (let i = 0; i < count; i++) {
    arr[i] = {
      active: false,
      px: 0,
      py: -100,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      size: 1,
      age: 0,
      life: 1,
    };
  }
  return arr;
}

function createTracerPool(count: number): TracerParticle[] {
  const arr: TracerParticle[] = new Array(count);
  for (let i = 0; i < count; i++) {
    arr[i] = {
      active: false,
      mx: 0,
      my: -100,
      mz: 0,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      length: 1,
      thickness: 0.05,
      age: 0,
      life: 0.1,
    };
  }
  return arr;
}

function createRingPool(count: number): RingParticle[] {
  const arr: RingParticle[] = new Array(count);
  for (let i = 0; i < count; i++) {
    arr[i] = {
      active: false,
      px: 0,
      py: -100,
      pz: 0,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      startRadius: 0.2,
      endRadius: 2.0,
      age: 0,
      life: 0.5,
    };
  }
  return arr;
}

/**
 * Zero-allocation pooled InstancedMesh VFX manager implementing VfxPoolAPI.
 * All geometries, materials, matrices, and scratch vectors are allocated ONCE at construction.
 */
export class VfxPoolManager {
  public readonly root: THREE.Group;
  public readonly api: VfxPoolAPI;

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly fireMesh: THREE.InstancedMesh;
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly tracerMesh: THREE.InstancedMesh;
  private readonly ringMesh: THREE.InstancedMesh;
  private readonly casingMesh: THREE.InstancedMesh;

  private readonly pointLight: THREE.PointLight;
  private lightAge = 0;
  private lightLife = 0;
  private lightPeakIntensity = 0;

  private readonly sparks: MovingParticle[];
  private readonly fires: MovingParticle[];
  private readonly smokes: MovingParticle[];
  private readonly shards: MovingParticle[];
  private readonly tracers: TracerParticle[];
  private readonly rings: RingParticle[];
  private readonly casings: MovingParticle[];

  private sparkCursor = 0;
  private fireCursor = 0;
  private smokeCursor = 0;
  private shardCursor = 0;
  private tracerCursor = 0;
  private ringCursor = 0;
  private casingCursor = 0;

  private activeSparks = 0;
  private activeFires = 0;
  private activeSmokes = 0;
  private activeShards = 0;
  private activeTracers = 0;
  private activeRings = 0;
  private activeCasings = 0;

  // Pre-allocated scratch objects (zero per-frame allocations!)
  private readonly _zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  private readonly _mat = new THREE.Matrix4();
  private readonly _pos = new THREE.Vector3();
  private readonly _scale = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _upY = new THREE.Vector3(0, 1, 0);
  private readonly _axisZ = new THREE.Vector3(0, 0, 1);
  private readonly _quat = new THREE.Quaternion();
  private readonly _euler = new THREE.Euler();
  private readonly _color = new THREE.Color();

  constructor() {
    this.root = new THREE.Group();
    this.root.name = "gambit-vfx-pool";

    // 1. Sparks / Hot Embers (high-luminance additive bloom feel)
    const sparkGeom = new THREE.OctahedronGeometry(0.072, 0);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.sparkMesh = this.initInstancedMesh(sparkGeom, sparkMat, MAX_SPARKS);

    // 2. Fireballs / Explosions (vivid overbright additive core)
    const fireGeom = new THREE.IcosahedronGeometry(0.32, 1);
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.fireMesh = this.initInstancedMesh(fireGeom, fireMat, MAX_FIRE);

    // 3. Smoke Puffs
    const smokeGeom = new THREE.IcosahedronGeometry(0.35, 1);
    const smokeMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.smokeMesh = this.initInstancedMesh(smokeGeom, smokeMat, MAX_SMOKE);

    // 4. Shatter Debris Shards (catches studio PMREM reflections & impact flashLight)
    const shardGeom = new THREE.TetrahedronGeometry(0.12, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.22,
    });
    this.shardMesh = this.initInstancedMesh(shardGeom, shardMat, MAX_SHARDS);

    // 5. Bullet Tracers / Beams (unit cylinder along Y, razor-bright additive glow)
    const tracerGeom = new THREE.CylinderGeometry(0.58, 0.58, 1.0, 6, 1);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.tracerMesh = this.initInstancedMesh(tracerGeom, tracerMat, MAX_TRACERS);

    // 6. Shockwave Rings (unit torus in XY plane; thick luminous additive band)
    const ringGeom = new THREE.TorusGeometry(1.0, 0.082, 8, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.ringMesh = this.initInstancedMesh(ringGeom, ringMat, MAX_RINGS);

    // 7. Spinning Brass Casings
    const casingGeom = new THREE.CylinderGeometry(0.019, 0.019, 0.068, 6);
    const casingMat = new THREE.MeshStandardMaterial({
      color: 0xf7d36a,
      metalness: 0.92,
      roughness: 0.18,
    });
    this.casingMesh = this.initInstancedMesh(casingGeom, casingMat, MAX_CASINGS);

    // Single pooled non-shadow-casting PointLight scaled to physically illuminate the full 8x8 board
    this.pointLight = new THREE.PointLight(
      0xffffff,
      0,
      FLASH_DEFAULT_DISTANCE,
      FLASH_DECAY
    );
    this.pointLight.castShadow = false;
    this.pointLight.position.set(0, -100, 0);

    this.root.add(
      this.sparkMesh,
      this.fireMesh,
      this.smokeMesh,
      this.shardMesh,
      this.tracerMesh,
      this.ringMesh,
      this.casingMesh,
      this.pointLight
    );

    this.sparks = createMovingPool(MAX_SPARKS);
    this.fires = createMovingPool(MAX_FIRE);
    this.smokes = createMovingPool(MAX_SMOKE);
    this.shards = createMovingPool(MAX_SHARDS);
    this.tracers = createTracerPool(MAX_TRACERS);
    this.rings = createRingPool(MAX_RINGS);
    this.casings = createMovingPool(MAX_CASINGS);

    this.api = {
      spawnSpark: this.spawnSpark.bind(this),
      spawnFire: this.spawnFire.bind(this),
      spawnSmoke: this.spawnSmoke.bind(this),
      spawnShard: this.spawnShard.bind(this),
      spawnTracer: this.spawnTracer.bind(this),
      spawnRing: this.spawnRing.bind(this),
      spawnCasing: this.spawnCasing.bind(this),
      flashLight: this.flashLight.bind(this),
      reset: this.reset.bind(this),
    };
  }

  private initInstancedMesh(
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geom, mat, count);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this._color.setHex(0xffffff);
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, this._zeroMat);
      mesh.setColorAt(i, this._color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return mesh;
  }

  private spawnSpark(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: string,
    size = 1,
    life = 0.48
  ): void {
    const idx = this.sparkCursor;
    this.sparkCursor = (idx + 1) % MAX_SPARKS;
    const p = this.sparks[idx];
    if (!p.active) this.activeSparks++;
    p.active = true;
    p.px = pos.x;
    p.py = pos.y;
    p.pz = pos.z;
    p.vx = vel.x;
    p.vy = vel.y;
    p.vz = vel.z;
    p.rx = Math.random() * Math.PI * 2;
    p.ry = Math.random() * Math.PI * 2;
    p.rz = Math.random() * Math.PI * 2;
    p.avx = (Math.random() - 0.5) * 14;
    p.avy = (Math.random() - 0.5) * 14;
    p.avz = (Math.random() - 0.5) * 14;
    p.size = size;
    p.age = 0;
    p.life = Math.max(0.04, life);

    this._color.set(color).multiplyScalar(1.65);
    this.sparkMesh.setColorAt(idx, this._color);
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  private spawnFire(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    size = 1,
    life = 0.58,
    color = "#ff7b24"
  ): void {
    const idx = this.fireCursor;
    this.fireCursor = (idx + 1) % MAX_FIRE;
    const p = this.fires[idx];
    if (!p.active) this.activeFires++;
    p.active = true;
    p.px = pos.x;
    p.py = pos.y;
    p.pz = pos.z;
    p.vx = vel.x;
    p.vy = vel.y;
    p.vz = vel.z;
    p.rx = Math.random() * Math.PI * 2;
    p.ry = Math.random() * Math.PI * 2;
    p.rz = Math.random() * Math.PI * 2;
    p.avx = (Math.random() - 0.5) * 5.5;
    p.avy = (Math.random() - 0.5) * 5.5;
    p.avz = (Math.random() - 0.5) * 5.5;
    p.size = size;
    p.age = 0;
    p.life = Math.max(0.05, life);

    this._color.set(color).multiplyScalar(1.5);
    this.fireMesh.setColorAt(idx, this._color);
    if (this.fireMesh.instanceColor) this.fireMesh.instanceColor.needsUpdate = true;
  }

  private spawnSmoke(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    size = 1,
    life = 0.95,
    color = "#6e737d"
  ): void {
    const idx = this.smokeCursor;
    this.smokeCursor = (idx + 1) % MAX_SMOKE;
    const p = this.smokes[idx];
    if (!p.active) this.activeSmokes++;
    p.active = true;
    p.px = pos.x;
    p.py = pos.y;
    p.pz = pos.z;
    p.vx = vel.x;
    p.vy = vel.y;
    p.vz = vel.z;
    p.rx = Math.random() * Math.PI * 2;
    p.ry = Math.random() * Math.PI * 2;
    p.rz = Math.random() * Math.PI * 2;
    p.avx = (Math.random() - 0.5) * 2.5;
    p.avy = (Math.random() - 0.5) * 2.5;
    p.avz = (Math.random() - 0.5) * 2.5;
    p.size = size;
    p.age = 0;
    p.life = Math.max(0.08, life);

    this._color.set(color);
    this.smokeMesh.setColorAt(idx, this._color);
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  private spawnShard(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: string,
    size = 1,
    life = 1.45
  ): void {
    const idx = this.shardCursor;
    this.shardCursor = (idx + 1) % MAX_SHARDS;
    const p = this.shards[idx];
    if (!p.active) this.activeShards++;
    p.active = true;
    p.px = pos.x;
    p.py = Math.max(0.04, pos.y);
    p.pz = pos.z;
    p.vx = vel.x;
    p.vy = vel.y;
    p.vz = vel.z;
    p.rx = Math.random() * Math.PI * 2;
    p.ry = Math.random() * Math.PI * 2;
    p.rz = Math.random() * Math.PI * 2;
    p.avx = (Math.random() - 0.5) * 16;
    p.avy = (Math.random() - 0.5) * 16;
    p.avz = (Math.random() - 0.5) * 16;
    p.size = size;
    p.age = 0;
    p.life = Math.max(0.1, life);

    this._color.set(color);
    this.shardMesh.setColorAt(idx, this._color);
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
  }

  private spawnTracer(
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: string,
    thickness = 0.048,
    life = 0.15
  ): void {
    const idx = this.tracerCursor;
    this.tracerCursor = (idx + 1) % MAX_TRACERS;
    const tr = this.tracers[idx];
    if (!tr.active) this.activeTracers++;
    tr.active = true;
    tr.mx = (from.x + to.x) * 0.5;
    tr.my = (from.y + to.y) * 0.5;
    tr.mz = (from.z + to.z) * 0.5;

    this._dir.subVectors(to, from);
    const len = this._dir.length();
    tr.length = Math.max(0.01, len);
    tr.thickness = thickness;
    tr.age = 0;
    tr.life = Math.max(0.03, life);

    if (len > 1e-5) {
      this._dir.multiplyScalar(1 / len);
      this._quat.setFromUnitVectors(this._upY, this._dir);
    } else {
      this._quat.identity();
    }
    tr.qx = this._quat.x;
    tr.qy = this._quat.y;
    tr.qz = this._quat.z;
    tr.qw = this._quat.w;

    this._color.set(color).multiplyScalar(1.85);
    this.tracerMesh.setColorAt(idx, this._color);
    if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;
  }

  private spawnRing(
    pos: THREE.Vector3,
    color: string,
    startRadius = 0.2,
    endRadius = 2.2,
    life = 0.58,
    normal?: THREE.Vector3
  ): void {
    const idx = this.ringCursor;
    this.ringCursor = (idx + 1) % MAX_RINGS;
    const r = this.rings[idx];
    if (!r.active) this.activeRings++;
    r.active = true;
    r.px = pos.x;
    r.py = pos.y;
    r.pz = pos.z;
    r.startRadius = Math.max(0.02, startRadius);
    r.endRadius = Math.max(r.startRadius, endRadius);
    r.age = 0;
    r.life = Math.max(0.05, life);

    if (normal && normal.lengthSq() > 1e-5) {
      this._dir.copy(normal).normalize();
    } else {
      this._dir.set(0, 1, 0);
    }
    this._quat.setFromUnitVectors(this._axisZ, this._dir);
    r.qx = this._quat.x;
    r.qy = this._quat.y;
    r.qz = this._quat.z;
    r.qw = this._quat.w;

    this._color.set(color).multiplyScalar(1.7);
    this.ringMesh.setColorAt(idx, this._color);
    if (this.ringMesh.instanceColor) this.ringMesh.instanceColor.needsUpdate = true;
  }

  private spawnCasing(pos: THREE.Vector3, vel: THREE.Vector3, life = 1.25): void {
    const idx = this.casingCursor;
    this.casingCursor = (idx + 1) % MAX_CASINGS;
    const c = this.casings[idx];
    if (!c.active) this.activeCasings++;
    c.active = true;
    c.px = pos.x;
    c.py = Math.max(0.03, pos.y);
    c.pz = pos.z;
    c.vx = vel.x;
    c.vy = vel.y;
    c.vz = vel.z;
    c.rx = Math.random() * Math.PI * 2;
    c.ry = Math.random() * Math.PI * 2;
    c.rz = Math.random() * Math.PI * 2;
    c.avx = (Math.random() - 0.5) * 28;
    c.avy = (Math.random() - 0.5) * 28;
    c.avz = (Math.random() - 0.5) * 28;
    c.size = 1;
    c.age = 0;
    c.life = Math.max(0.15, life);
  }

  private flashLight(
    pos: THREE.Vector3,
    color: string,
    intensity: number,
    distance = FLASH_DEFAULT_DISTANCE,
    life = 0.28
  ): void {
    const boostedPeak = Math.max(0, intensity) * FLASH_INTENSITY_MULTIPLIER;
    this.pointLight.position.copy(pos);
    this.pointLight.color.set(color);
    this.pointLight.distance = Math.max(FLASH_DEFAULT_DISTANCE, distance);
    this.pointLight.decay = FLASH_DECAY;
    this.pointLight.intensity = boostedPeak;
    this.lightPeakIntensity = boostedPeak;
    this.lightAge = 0;
    this.lightLife = Math.max(0.03, life);
  }

  public update(dt: number): void {
    if (dt <= 0) return;

    // Pooled flash PointLight decay (broad board illumination envelope)
    if (this.lightLife > 0) {
      this.lightAge += dt;
      if (this.lightAge >= this.lightLife) {
        this.pointLight.intensity = 0;
        this.lightLife = 0;
      } else {
        const k = 1 - this.lightAge / this.lightLife;
        this.pointLight.intensity = this.lightPeakIntensity * k * Math.sqrt(k);
      }
    }

    // 1. Sparks (velocity-aligned hot streaks for intense impact energy)
    if (this.activeSparks > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_SPARKS; i++) {
        const p = this.sparks[i];
        if (!p.active) continue;
        dirty = true;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          this.activeSparks--;
          this.sparkMesh.setMatrixAt(i, this._zeroMat);
          continue;
        }
        p.vy -= 12.0 * dt;
        const drag = Math.max(0, 1 - 1.35 * dt);
        p.vx *= drag;
        p.vz *= drag;
        p.px += p.vx * dt;
        p.py += p.vy * dt;
        p.pz += p.vz * dt;
        if (p.py < 0.02) {
          p.py = 0.02;
          p.vy = Math.abs(p.vy) * 0.38;
          p.vx *= 0.74;
          p.vz *= 0.74;
        }
        p.rx += p.avx * dt;
        p.ry += p.avy * dt;
        p.rz += p.avz * dt;

        const fade = 1 - p.age / p.life;
        const s = p.size * (0.28 + fade * 1.02);
        this._pos.set(p.px, p.py, p.pz);

        const speedSq = p.vx * p.vx + p.vy * p.vy + p.vz * p.vz;
        if (speedSq > 0.16) {
          const invSpeed = 1 / Math.sqrt(speedSq);
          this._dir.set(p.vx * invSpeed, p.vy * invSpeed, p.vz * invSpeed);
          this._quat.setFromUnitVectors(this._upY, this._dir);
          const stretch = Math.min(3.4, 1.5 + Math.sqrt(speedSq) * 0.22);
          this._scale.set(s * 0.85, s * stretch, s * 0.85);
        } else {
          this._euler.set(p.rx, p.ry, p.rz);
          this._quat.setFromEuler(this._euler);
          this._scale.set(s, s * 1.4, s);
        }
        this._mat.compose(this._pos, this._quat, this._scale);
        this.sparkMesh.setMatrixAt(i, this._mat);
      }
      if (dirty) this.sparkMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Fireballs
    if (this.activeFires > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_FIRE; i++) {
        const p = this.fires[i];
        if (!p.active) continue;
        dirty = true;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          this.activeFires--;
          this.fireMesh.setMatrixAt(i, this._zeroMat);
          continue;
        }
        p.vy += 1.9 * dt;
        const drag = Math.max(0, 1 - 1.55 * dt);
        p.vx *= drag;
        p.vz *= drag;
        p.px += p.vx * dt;
        p.py += p.vy * dt;
        p.pz += p.vz * dt;
        p.rx += p.avx * dt;
        p.ry += p.avy * dt;
        p.rz += p.avz * dt;

        const u = p.age / p.life;
        const envelope = Math.sin(u * Math.PI);
        const s = p.size * (0.4 + envelope * 1.28);
        this._pos.set(p.px, p.py, p.pz);
        this._euler.set(p.rx, p.ry, p.rz);
        this._quat.setFromEuler(this._euler);
        this._scale.set(s, s, s);
        this._mat.compose(this._pos, this._quat, this._scale);
        this.fireMesh.setMatrixAt(i, this._mat);
      }
      if (dirty) this.fireMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Smoke Puffs
    if (this.activeSmokes > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_SMOKE; i++) {
        const p = this.smokes[i];
        if (!p.active) continue;
        dirty = true;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          this.activeSmokes--;
          this.smokeMesh.setMatrixAt(i, this._zeroMat);
          continue;
        }
        p.vy += 0.92 * dt;
        const drag = Math.max(0, 1 - 1.75 * dt);
        p.vx *= drag;
        p.vz *= drag;
        p.px += p.vx * dt;
        p.py += p.vy * dt;
        p.pz += p.vz * dt;
        p.rx += p.avx * dt;
        p.ry += p.avy * dt;
        p.rz += p.avz * dt;

        const u = p.age / p.life;
        const grow = u < 0.7 ? 0.45 + (u / 0.7) * 1.32 : 1.77 * (1 - (u - 0.7) / 0.3);
        const s = Math.max(0.001, p.size * grow);
        this._pos.set(p.px, p.py, p.pz);
        this._euler.set(p.rx, p.ry, p.rz);
        this._quat.setFromEuler(this._euler);
        this._scale.set(s, s * 0.9, s);
        this._mat.compose(this._pos, this._quat, this._scale);
        this.smokeMesh.setMatrixAt(i, this._mat);
      }
      if (dirty) this.smokeMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. Shatter Debris Shards (gravity + floor bounce at y = 0.04 + spin)
    if (this.activeShards > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_SHARDS; i++) {
        const p = this.shards[i];
        if (!p.active) continue;
        dirty = true;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          this.activeShards--;
          this.shardMesh.setMatrixAt(i, this._zeroMat);
          continue;
        }
        p.vy -= 16.5 * dt;
        p.px += p.vx * dt;
        p.py += p.vy * dt;
        p.pz += p.vz * dt;
        if (p.py < 0.04) {
          p.py = 0.04;
          if (Math.abs(p.vy) > 0.6) {
            p.vy = -p.vy * 0.44;
          } else {
            p.vy = 0;
          }
          p.vx *= 0.78;
          p.vz *= 0.78;
          p.avx *= 0.78;
          p.avy *= 0.78;
          p.avz *= 0.78;
        }
        p.rx += p.avx * dt;
        p.ry += p.avy * dt;
        p.rz += p.avz * dt;

        const u = p.age / p.life;
        const shrink = u > 0.75 ? 1 - (u - 0.75) / 0.25 : 1;
        const s = Math.max(0.001, p.size * shrink);
        this._pos.set(p.px, p.py, p.pz);
        this._euler.set(p.rx, p.ry, p.rz);
        this._quat.setFromEuler(this._euler);
        this._scale.set(s * 1.15, s * 0.85, s);
        this._mat.compose(this._pos, this._quat, this._scale);
        this.shardMesh.setMatrixAt(i, this._mat);
      }
      if (dirty) this.shardMesh.instanceMatrix.needsUpdate = true;
    }

    // 5. Bullet Tracers / Beams
    if (this.activeTracers > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_TRACERS; i++) {
        const tr = this.tracers[i];
        if (!tr.active) continue;
        dirty = true;
        tr.age += dt;
        if (tr.age >= tr.life) {
          tr.active = false;
          this.activeTracers--;
          this.tracerMesh.setMatrixAt(i, this._zeroMat);
          continue;
        }
        const fade = 1 - tr.age / tr.life;
        const w = Math.max(0.001, tr.thickness * (0.25 + fade * 0.9));
        this._pos.set(tr.mx, tr.my, tr.mz);
        this._quat.set(tr.qx, tr.qy, tr.qz, tr.qw);
        this._scale.set(w, tr.length, w);
        this._mat.compose(this._pos, this._quat, this._scale);
        this.tracerMesh.setMatrixAt(i, this._mat);
      }
      if (dirty) this.tracerMesh.instanceMatrix.needsUpdate = true;
    }

    // 6. Shockwave Rings
    if (this.activeRings > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_RINGS; i++) {
        const r = this.rings[i];
        if (!r.active) continue;
        dirty = true;
        r.age += dt;
        if (r.age >= r.life) {
          r.active = false;
          this.activeRings--;
          this.ringMesh.setMatrixAt(i, this._zeroMat);
          continue;
        }
        const u = r.age / r.life;
        const eased = 1 - Math.pow(1 - u, 3);
        const radius = r.startRadius + (r.endRadius - r.startRadius) * eased;
        const fade = Math.max(0.001, 1 - u);
        this._pos.set(r.px, r.py, r.pz);
        this._quat.set(r.qx, r.qy, r.qz, r.qw);
        this._scale.set(radius, radius, Math.max(0.025, radius * 0.42 * fade));
        this._mat.compose(this._pos, this._quat, this._scale);
        this.ringMesh.setMatrixAt(i, this._mat);
      }
      if (dirty) this.ringMesh.instanceMatrix.needsUpdate = true;
    }

    // 7. Spinning Brass Casings (gravity + floor bounce)
    if (this.activeCasings > 0) {
      let dirty = false;
      for (let i = 0; i < MAX_CASINGS; i++) {
        const c = this.casings[i];
        if (!c.active) continue;
        dirty = true;
        c.age += dt;
        if (c.age >= c.life) {
          c.active = false;
          this.activeCasings--;
          this.casingMesh.setMatrixAt(i, this._zeroMat);
          continue;
        }
        c.vy -= 15.5 * dt;
        c.px += c.vx * dt;
        c.py += c.vy * dt;
        c.pz += c.vz * dt;
        if (c.py < 0.02) {
          c.py = 0.02;
          if (Math.abs(c.vy) > 0.5) {
            c.vy = -c.vy * 0.48;
          } else {
            c.vy = 0;
          }
          c.vx *= 0.8;
          c.vz *= 0.8;
          c.avx *= 0.72;
          c.avy *= 0.72;
          c.avz *= 0.72;
        }
        c.rx += c.avx * dt;
        c.ry += c.avy * dt;
        c.rz += c.avz * dt;

        const u = c.age / c.life;
        const shrink = u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1;
        const s = Math.max(0.001, c.size * shrink);
        this._pos.set(c.px, c.py, c.pz);
        this._euler.set(c.rx, c.ry, c.rz);
        this._quat.setFromEuler(this._euler);
        this._scale.set(s, s, s);
        this._mat.compose(this._pos, this._quat, this._scale);
        this.casingMesh.setMatrixAt(i, this._mat);
      }
      if (dirty) this.casingMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public reset(): void {
    this.pointLight.intensity = 0;
    this.pointLight.position.set(0, -100, 0);
    this.lightLife = 0;
    this.lightAge = 0;

    this.resetPool(this.sparks, this.sparkMesh);
    this.activeSparks = 0;
    this.resetPool(this.fires, this.fireMesh);
    this.activeFires = 0;
    this.resetPool(this.smokes, this.smokeMesh);
    this.activeSmokes = 0;
    this.resetPool(this.shards, this.shardMesh);
    this.activeShards = 0;
    this.resetPool(this.tracers, this.tracerMesh);
    this.activeTracers = 0;
    this.resetPool(this.rings, this.ringMesh);
    this.activeRings = 0;
    this.resetPool(this.casings, this.casingMesh);
    this.activeCasings = 0;
  }

  private resetPool<T extends { active: boolean }>(
    pool: T[],
    mesh: THREE.InstancedMesh
  ): void {
    for (let i = 0; i < pool.length; i++) {
      pool[i].active = false;
      mesh.setMatrixAt(i, this._zeroMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    const meshes = [
      this.sparkMesh,
      this.fireMesh,
      this.smokeMesh,
      this.shardMesh,
      this.tracerMesh,
      this.ringMesh,
      this.casingMesh,
    ];
    for (const m of meshes) {
      m.geometry.dispose();
      if (Array.isArray(m.material)) {
        for (const mat of m.material) mat.dispose();
      } else {
        m.material.dispose();
      }
    }
  }
}
