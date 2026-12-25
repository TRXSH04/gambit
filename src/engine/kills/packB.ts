import type * as THREE from "three";
import type {
  KillAnimationContext,
  KillAnimationModule,
  KillId,
} from "@/types/kill";
import {
  createAirstrikeProps,
  createBanHammerProps,
  createBlackHoleProps,
  createCheckmateProps,
  createCrackDecal,
  createFlameAura,
  createGoldenNukeProps,
  createKatanaSet,
  createOrbitalLaserProps,
  createPromotionProps,
  createShotgun,
  createSniperRifle,
  createStarTwinkle,
  createTornadoVortex,
  type AirstrikeProps,
  type BanHammerProps,
  type BlackHoleProps,
  type CheckmateProps,
  type GoldenNukeProps,
  type KatanaSetProp,
  type OrbitalLaserProps,
  type PromotionProps,
  type ShotgunProp,
  type SniperRifleProp,
} from "./propsB";

// ============================================================================
// MATH & ZERO-GC UTILITIES
// ============================================================================
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function seg(t: number, start: number, end: number): number {
  if (end <= start) return t >= end ? 1 : 0;
  return clamp01((t - start) / (end - start));
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  const inv = 1 - c;
  return 1 - inv * inv * inv;
}

function easeInCubic(t: number): number {
  const c = clamp01(t);
  return c * c * c;
}

function easeOutExpo(t: number): number {
  const c = clamp01(t);
  return c >= 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

function easeOutBack(t: number): number {
  const c = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

interface BaseState {
  dir: THREE.Vector3;
  right: THREE.Vector3;
  dist: number;
  yaw: number;
  approach: THREE.Vector3;
  mid: THREE.Vector3;
  victimHex: string;
  attackerHex: string;
  v1: THREE.Vector3;
  v2: THREE.Vector3;
  v3: THREE.Vector3;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  up: THREE.Vector3;
  fired: Record<string, boolean>;
  acc1: number;
  acc2: number;
  seed: number;
}

function createBaseState(ctx: KillAnimationContext): BaseState {
  const THREE = ctx.three;
  const dir = new THREE.Vector3().subVectors(ctx.victimStart, ctx.attackerStart);
  dir.y = 0;
  const dist = dir.length();
  if (dist < 0.001) {
    dir.set(0, 0, -1);
  } else {
    dir.divideScalar(dist);
  }
  const right = new THREE.Vector3(-dir.z, 0, dir.x);
  const yaw = Math.atan2(dir.x, dir.z);
  const approachDist = clamp(dist, 1.45, 2.9);
  const approach = new THREE.Vector3()
    .copy(ctx.victimStart)
    .addScaledVector(dir, -approachDist);
  approach.y = 0;
  const mid = new THREE.Vector3()
    .addVectors(ctx.attackerStart, ctx.victimStart)
    .multiplyScalar(0.5);
  mid.y = 0;

  return {
    dir,
    right,
    dist,
    yaw,
    approach,
    mid,
    victimHex: ctx.victimColor === "w" ? "#ebe7de" : "#343a46",
    attackerHex: ctx.attackerColor === "w" ? "#ebe7de" : "#343a46",
    v1: new THREE.Vector3(),
    v2: new THREE.Vector3(),
    v3: new THREE.Vector3(),
    camPos: new THREE.Vector3(),
    camLook: new THREE.Vector3(),
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    up: new THREE.Vector3(0, 1, 0),
    fired: Object.create(null) as Record<string, boolean>,
    acc1: 0,
    acc2: 0,
    seed: 1337,
  };
}

function nextRand(s: BaseState): number {
  // Fast deterministic LCG — zero allocation, smooth consistent scatter
  s.seed = (s.seed * 1664525 + 1013904223) >>> 0;
  return s.seed / 4294967296;
}

function fireOnce(s: BaseState, key: string, fn: () => void): void {
  if (!s.fired[key]) {
    s.fired[key] = true;
    fn();
  }
}

function setCam(
  ctx: KillAnimationContext,
  s: BaseState,
  px: number,
  py: number,
  pz: number,
  lx: number,
  ly: number,
  lz: number,
  fov = 42
): void {
  s.camPos.set(px, Math.max(0.32, py), pz);
  s.camLook.set(lx, ly, lz);
  ctx.camera.setCutscenePose(s.camPos, s.camLook, fov);
}

function shatterVictim(
  ctx: KillAnimationContext,
  s: BaseState,
  center: THREE.Vector3,
  shardCount: number,
  power: number,
  accentColor: string
): void {
  for (let i = 0; i < shardCount; i++) {
    const a = nextRand(s) * Math.PI * 2;
    const elev = 0.25 + nextRand(s) * 0.95;
    const spd = power * (0.45 + nextRand(s) * 0.85);
    s.pos.set(
      center.x + (nextRand(s) - 0.5) * 0.45,
      center.y + 0.2 + nextRand(s) * 0.75,
      center.z + (nextRand(s) - 0.5) * 0.45
    );
    s.vel.set(Math.cos(a) * spd, elev * spd * 1.15, Math.sin(a) * spd);
    ctx.vfx.spawnShard(
      s.pos,
      s.vel,
      i % 4 === 0 ? accentColor : s.victimHex,
      0.85 + nextRand(s) * 0.95,
      1.0 + nextRand(s) * 0.9
    );
  }
  for (let i = 0; i < Math.floor(shardCount * 0.6); i++) {
    const a = nextRand(s) * Math.PI * 2;
    const spd = power * (0.6 + nextRand(s) * 1.2);
    s.pos.set(center.x, center.y + 0.45, center.z);
    s.vel.set(Math.cos(a) * spd, (0.3 + nextRand(s)) * spd, Math.sin(a) * spd);
    ctx.vfx.spawnSpark(s.pos, s.vel, accentColor, 1.0 + nextRand(s) * 0.9, 0.45 + nextRand(s) * 0.45);
  }
}

function baseCleanup(ctx: KillAnimationContext): void {
  ctx.camera.setTimeScale(1);
  ctx.emitHud({ type: "speed_lines", active: false });
  ctx.attackerMesh.visible = true;
  ctx.attackerMesh.scale.set(1, 1, 1);
  ctx.attackerMesh.rotation.set(0, 0, 0);
}

const JET_OFFSETS: readonly [number, number, number][] = [
  [0, 4.4, 0],
  [-1.7, 4.7, -1.2],
  [1.7, 4.7, -1.2],
];

const CARPET_BOMB_TIMES: readonly number[] = [0.0, 0.18, 0.36, 0.54, 0.72];

// ============================================================================
// 1. KNIGHT SUPLEX — Flaming drift -> grab -> sky-high 360° suplex slam
// ============================================================================
interface SuplexState extends BaseState {
  flames: THREE.Group;
  crack: THREE.Group;
}

const knight_suplex: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const flames = createFlameAura(ctx.three, 0xffee55, 0xff4400);
    const crack = createCrackDecal(ctx.three, 0xff5511);
    crack.position.copy(ctx.victimStart);
    ctx.sceneGroup.add(flames, crack);
    ctx.state.s = { ...base, flames, crack } satisfies SuplexState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as SuplexState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;

    if (t < 0.24) {
      // Phase 1: Ignite flaming hooves & drift in a fiery arc around victim
      const u = seg(t, 0, 0.24);
      fireOnce(s, "ignite", () => {
        ctx.playSfx("whoosh", 0.9);
        ctx.vfx.flashLight(ctx.attackerStart, "#ff6611", 5, 6, 0.4);
      });
      ctx.camera.setTimeScale(1.0);
      const startAngle = Math.atan2(ctx.attackerStart.z - vs.z, ctx.attackerStart.x - vs.x);
      const angle = startAngle + easeOutCubic(u) * Math.PI * 1.15;
      const rad = lerp(Math.max(1.5, Math.min(s.dist, 2.8)), 1.35, u);
      atk.position.set(vs.x + Math.cos(angle) * rad, Math.sin(u * Math.PI * 4) * 0.08, vs.z + Math.sin(angle) * rad);
      atk.rotation.set(0, -angle + Math.PI, -0.28);

      s.flames.visible = true;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(0.85 + Math.sin(t * 48) * 0.14);

      s.acc1 += dt;
      if (s.acc1 > 0.025) {
        s.acc1 = 0;
        s.pos.set(atk.position.x, 0.12, atk.position.z);
        s.vel.set((nextRand(s) - 0.5) * 0.8, 0.9 + nextRand(s) * 1.2, (nextRand(s) - 0.5) * 0.8);
        ctx.vfx.spawnFire(s.pos, s.vel, 0.9, 0.45, "#ff5500");
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffdd44", 1.1, 0.35);
      }

      // Low dynamic tracking camera
      const camAng = angle - 0.9;
      setCam(ctx, s, vs.x + Math.cos(camAng) * 4.4, 1.35, vs.z + Math.sin(camAng) * 4.4, vs.x, 0.65, vs.z, 44);
    } else if (t < 0.38) {
      // Phase 2: Rush into clinch & grab victim
      const u = easeOutCubic(seg(t, 0.24, 0.38));
      fireOnce(s, "clinch", () => ctx.playSfx("whoosh", 0.8));
      const startAngle = Math.atan2(ctx.attackerStart.z - vs.z, ctx.attackerStart.x - vs.x) + Math.PI * 1.15;
      const sx = vs.x + Math.cos(startAngle) * 1.35;
      const sz = vs.z + Math.sin(startAngle) * 1.35;
      atk.position.set(lerp(sx, vs.x - s.dir.x * 0.38, u), 0, lerp(sz, vs.z - s.dir.z * 0.38, u));
      atk.rotation.set(0, s.yaw, 0);
      vic.position.set(vs.x, u * 0.15, vs.z);
      vic.rotation.set(-u * 0.25, 0, 0);

      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(1.0 + u * 0.3);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.4 - s.dir.x * 1.2,
        1.2 + u * 0.4,
        vs.z + s.right.z * 3.4 - s.dir.z * 1.2,
        vs.x,
        0.75,
        vs.z,
        38
      );
    } else if (t < 0.7) {
      // Phase 3: Sky-high spinning 360° pro-wrestling suplex!
      const u = seg(t, 0.38, 0.7);
      const isApex = u > 0.35 && u < 0.72;
      ctx.camera.setTimeScale(isApex ? 0.45 : 1.0);
      fireOnce(s, "leap", () => {
        ctx.playSfx("uppercut_flame", 0.85);
        ctx.vfx.spawnRing(vs, "#ff6622", 0.2, 2.0, 0.5);
      });

      const height = Math.sin(u * Math.PI) * 4.35;
      const spin = easeOutCubic(u) * Math.PI * 2;
      // Rotate attacker & victim locked together in an arching suplex back-flip
      const arcOffset = 0.42;
      const backSin = Math.sin(spin);
      const backCos = Math.cos(spin);

      atk.position.set(
        vs.x - s.dir.x * (0.28 * backCos),
        Math.max(0, height + 0.35),
        vs.z - s.dir.z * (0.28 * backCos)
      );
      atk.rotation.set(-spin, s.yaw, 0);

      vic.position.set(
        vs.x + s.dir.x * (arcOffset * backCos),
        Math.max(0.05, height + 0.35 + backSin * 0.48),
        vs.z + s.dir.z * (arcOffset * backCos)
      );
      vic.rotation.set(-spin + Math.PI * 0.25, s.yaw, Math.sin(spin) * 0.35);

      s.flames.position.copy(atk.position);
      s.flames.rotation.copy(atk.rotation);
      s.flames.scale.setScalar(1.25);

      s.acc1 += dt;
      if (s.acc1 > 0.022) {
        s.acc1 = 0;
        s.vel.set((nextRand(s) - 0.5) * 1.4, -1.2, (nextRand(s) - 0.5) * 1.4);
        ctx.vfx.spawnFire(atk.position, s.vel, 1.15, 0.42, "#ff6611");
        ctx.vfx.spawnSpark(vic.position, s.vel, "#ffee66", 1.2, 0.35);
      }

      // Dramatic crane camera orbiting upward to apex then plunging with them
      const orbitA = u * 1.1;
      const camR = lerp(3.4, 4.6, Math.sin(u * Math.PI));
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(orbitA) - s.dir.x * Math.sin(orbitA)) * camR,
        Math.max(1.1, height * 0.72 + 1.1),
        vs.z + (s.right.z * Math.cos(orbitA) - s.dir.z * Math.sin(orbitA)) * camR,
        vs.x,
        height + 0.4,
        vs.z,
        lerp(38, 48, Math.sin(u * Math.PI))
      );
    } else {
      // Phase 4: EARTH-SHATTERING SLAM & HERO RECOVERY
      const u = seg(t, 0.7, 1.0);
      ctx.camera.setTimeScale(u < 0.25 ? 0.55 : 1.0);

      fireOnce(s, "slam", () => {
        ctx.playSfx("suplex_slam", 1.0);
        ctx.playSfx("shatter", 0.9);
        ctx.camera.hitStop(0.11);
        ctx.camera.addShake(0.7);
        ctx.emitHud({ type: "screen_flash", color: "#ffbb66", opacity: 0.75, durationMs: 280 });
        ctx.vfx.flashLight(vs, "#ff6611", 12, 10, 0.55);
        ctx.vfx.spawnRing(vs, "#ff5511", 0.25, 3.8, 0.65);
        ctx.vfx.spawnRing(vs, "#ffdd66", 0.15, 2.4, 0.45);
        shatterVictim(ctx, s, vs, 34, 5.2, "#ff6622");
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          s.pos.set(vs.x + Math.cos(a) * 0.3, 0.2, vs.z + Math.sin(a) * 0.3);
          s.vel.set(Math.cos(a) * 3.5, 2.5 + nextRand(s) * 2.5, Math.sin(a) * 3.5);
          ctx.vfx.spawnFire(s.pos, s.vel, 1.6, 0.6, "#ff5500");
          ctx.vfx.spawnSmoke(s.pos, s.vel, 1.5, 0.95, "#443a36");
        }
        vic.visible = false;
        s.crack.visible = true;
      });

      s.crack.scale.setScalar(easeOutExpo(Math.min(1, u * 3.2)));
      s.flames.visible = u < 0.55;
      if (s.flames.visible) {
        s.flames.position.copy(atk.position);
        s.flames.scale.setScalar(Math.max(0.01, 1.0 - u * 1.8));
      }

      // Attacker pops up from slam and sticks a crisp landing on victimStart
      const hop = u < 0.55 ? Math.sin(seg(u, 0, 0.55) * Math.PI) * 0.95 : 0;
      const flip = u < 0.55 ? lerp(Math.PI * 0.35, 0, easeOutCubic(seg(u, 0, 0.55))) : 0;
      atk.position.set(vs.x, hop, vs.z);
      atk.rotation.set(-flip, lerp(s.yaw, 0, smoothstep(u)), 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.2,
        lerp(1.4, 2.4, smoothstep(u)),
        vs.z + s.right.z * 3.8 - s.dir.z * 2.2,
        vs.x,
        0.6,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 2. KNIGHT UPPERCUT — Blazing charge -> flaming uppercut -> orbit star twinkle
// ============================================================================
interface UppercutState extends BaseState {
  flames: THREE.Group;
  star: THREE.Group;
}

const knight_uppercut: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const flames = createFlameAura(ctx.three, 0xffff77, 0xff4400);
    const star = createStarTwinkle(ctx.three);
    ctx.sceneGroup.add(flames, star);
    ctx.state.s = { ...base, flames, star } satisfies UppercutState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as UppercutState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;

    if (t < 0.24) {
      // Phase 1: Wreathe in roaring flames & coil low
      const u = seg(t, 0, 0.24);
      fireOnce(s, "charge_start", () => {
        ctx.playSfx("whoosh", 0.85);
        ctx.vfx.flashLight(ctx.attackerStart, "#ff7711", 6, 6, 0.45);
      });
      atk.position.lerpVectors(ctx.attackerStart, s.approach, easeOutCubic(u));
      atk.scale.set(1 + u * 0.14, 1 - u * 0.22, 1 + u * 0.14);
      atk.rotation.set(u * 0.25, s.yaw, 0);

      s.flames.visible = true;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(0.5 + u * 0.85 + Math.sin(t * 50) * 0.12);

      s.acc1 += dt;
      if (s.acc1 > 0.03) {
        s.acc1 = 0;
        s.pos.set(atk.position.x + (nextRand(s) - 0.5) * 0.4, 0.2, atk.position.z + (nextRand(s) - 0.5) * 0.4);
        s.vel.set(0, 1.8 + nextRand(s) * 1.4, 0);
        ctx.vfx.spawnFire(s.pos, s.vel, 1.0, 0.42, "#ff6600");
      }

      setCam(
        ctx,
        s,
        atk.position.x + s.right.x * 2.5 + s.dir.x * 1.1,
        0.95,
        atk.position.z + s.right.z * 2.5 + s.dir.z * 1.1,
        atk.position.x,
        0.65,
        atk.position.z,
        38
      );
    } else if (t < 0.44) {
      // Phase 2: Low-angle slow-mo flaming dash toward victim
      const u = easeInCubic(seg(t, 0.24, 0.44));
      ctx.camera.setTimeScale(0.62);
      fireOnce(s, "dash", () => ctx.playSfx("whoosh", 1.0));

      s.v1.copy(vs).addScaledVector(s.dir, -0.55);
      atk.position.lerpVectors(s.approach, s.v1, u);
      atk.scale.set(1.06, 0.88, 1.06);
      atk.rotation.set(0.32, s.yaw, 0);

      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(1.3 + Math.sin(t * 60) * 0.15);

      s.acc1 += dt;
      if (s.acc1 > 0.02) {
        s.acc1 = 0;
        s.vel.set(-s.dir.x * 2.5, 1.0 + nextRand(s) * 1.5, -s.dir.z * 2.5);
        ctx.vfx.spawnFire(atk.position, s.vel, 1.25, 0.45, "#ff5500");
        ctx.vfx.spawnSpark(atk.position, s.vel, "#ffee55", 1.25, 0.35);
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.1 - s.dir.x * 0.5,
        0.82,
        vs.z + s.right.z * 3.1 - s.dir.z * 0.5,
        lerp(atk.position.x, vs.x, 0.5),
        0.72,
        lerp(atk.position.z, vs.z, 0.5),
        lerp(38, 30, u)
      );
    } else if (t < 0.58) {
      // Phase 3: RISING FLAMING UPPERCUT!
      const u = easeOutExpo(seg(t, 0.44, 0.58));
      ctx.camera.setTimeScale(u < 0.4 ? 0.35 : 0.85);

      fireOnce(s, "uppercut", () => {
        ctx.playSfx("uppercut_flame", 1.0);
        ctx.playSfx("explosion_big", 0.75);
        ctx.camera.hitStop(0.12);
        ctx.camera.addShake(0.6);
        ctx.emitHud({ type: "screen_flash", color: "#ffaa44", opacity: 0.72, durationMs: 260 });
        ctx.vfx.flashLight(vs, "#ff8822", 14, 10, 0.6);
        ctx.vfx.spawnRing(vs, "#ff6611", 0.2, 3.2, 0.55);
        ctx.vfx.spawnRing(vs, "#ffee66", 0.15, 2.0, 0.38);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          s.pos.set(vs.x + Math.cos(a) * 0.25, 0.35, vs.z + Math.sin(a) * 0.25);
          s.vel.set(Math.cos(a) * 1.4, 4.5 + nextRand(s) * 4.5, Math.sin(a) * 1.4);
          ctx.vfx.spawnFire(s.pos, s.vel, 1.4, 0.55, "#ff7711");
          ctx.vfx.spawnSpark(s.pos, s.vel, "#fff077", 1.35, 0.5);
        }
      });

      atk.position.set(vs.x - s.dir.x * (0.45 * (1 - u)), u * 2.35, vs.z - s.dir.z * (0.45 * (1 - u)));
      atk.scale.set(0.92, 1.18, 0.92);
      atk.rotation.set(-0.35, s.yaw + u * Math.PI * 2, 0);
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(1.45);

      // Victim rockets straight up into orbit
      const vy = u * 7.5;
      vic.position.set(vs.x + s.dir.x * u * 0.8, vy, vs.z + s.dir.z * u * 0.8);
      vic.rotation.set(u * 12, u * 9, u * 7);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.4 - s.dir.x * 1.1,
        0.95 + u * 0.8,
        vs.z + s.right.z * 3.4 - s.dir.z * 1.1,
        vs.x,
        1.1 + vy * 0.45,
        vs.z,
        lerp(28, 50, u)
      );
    } else if (t < 0.84) {
      // Phase 4: Victim launches straight into orbit while camera tilts skyward
      const u = seg(t, 0.58, 0.84);
      ctx.camera.setTimeScale(1.0);

      const vy = lerp(7.5, 23.0, easeOutCubic(u));
      const drift = lerp(0.8, 3.2, u);
      vic.position.set(vs.x + s.dir.x * drift, vy, vs.z + s.dir.z * drift);
      vic.rotation.set(12 + u * 24, 9 + u * 18, 7 + u * 15);
      const shrink = Math.max(0.08, 1 - u * 0.9);
      vic.scale.setScalar(shrink);

      // Knight lands smoothly back onto victimStart
      const landU = easeOutCubic(seg(t, 0.58, 0.78));
      atk.position.set(vs.x, lerp(2.35, 0, landU), vs.z);
      atk.scale.set(1, 1, 1);
      atk.rotation.set(0, lerp(s.yaw, 0, landU), 0);
      s.flames.visible = landU < 0.9;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(Math.max(0.01, 1.3 * (1 - landU)));

      s.acc1 += dt;
      if (s.acc1 > 0.024 && u < 0.92) {
        s.acc1 = 0;
        s.vel.set((nextRand(s) - 0.5) * 0.5, -2.0, (nextRand(s) - 0.5) * 0.5);
        ctx.vfx.spawnFire(vic.position, s.vel, 1.2 * shrink + 0.4, 0.4, "#ff9933");
        ctx.vfx.spawnSmoke(vic.position, s.vel, 1.25, 0.7, "#dddddd");
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.0,
        1.4,
        vs.z + s.right.z * 3.8 - s.dir.z * 2.0,
        vic.position.x,
        Math.min(vy, 19),
        vic.position.z,
        46
      );
    } else {
      // Phase 5: Crisp twinkling star flash vanish + camera sweep back to victorious Knight
      const u = seg(t, 0.84, 1.0);
      const starX = vs.x + s.dir.x * 3.2;
      const starY = 23.0;
      const starZ = vs.z + s.dir.z * 3.2;

      fireOnce(s, "twinkle", () => {
        vic.visible = false;
        ctx.playSfx("homerun_twinkle", 1.0);
        s.star.visible = true;
        s.star.position.set(starX, starY, starZ);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          s.pos.set(starX, starY, starZ);
          s.vel.set(Math.cos(a) * 3.2, Math.sin(a) * 3.2, (nextRand(s) - 0.5) * 2.5);
          ctx.vfx.spawnSpark(s.pos, s.vel, "#fff5aa", 2.4, 0.55);
        }
      });

      const starPulse = u < 0.35 ? easeOutBack(u / 0.35) * 1.45 : Math.max(0.001, (1 - (u - 0.35) / 0.65) * 1.45);
      s.star.scale.setScalar(starPulse);
      s.star.rotation.z = u * Math.PI * 2.5;
      s.star.visible = u < 0.95;

      atk.position.set(vs.x, 0, vs.z);
      atk.rotation.set(0, 0, 0);
      s.flames.visible = false;

      const lookBlend = smoothstep(seg(u, 0.35, 1.0));
      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.0,
        lerp(1.4, 2.3, lookBlend),
        vs.z + s.right.z * 3.8 - s.dir.z * 2.0,
        lerp(starX, vs.x, lookBlend),
        lerp(18.5, 0.75, lookBlend),
        lerp(starZ, vs.z, lookBlend),
        44
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 3. KNIGHT SHOTGUN — Sideways slow-mo vault -> mid-air pump -> buckshot blast
// ============================================================================
interface ShotgunState extends BaseState {
  shotgun: ShotgunProp;
}

const knight_shotgun: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const shotgun = createShotgun(ctx.three);
    ctx.sceneGroup.add(shotgun.group);
    ctx.state.s = { ...base, shotgun } satisfies ShotgunState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as ShotgunState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;

    // Vault trajectory passes diagonally right over/beside victim
    const vaultApexX = vs.x + s.right.x * 1.25 - s.dir.x * 0.3;
    const vaultApexZ = vs.z + s.right.z * 1.25 - s.dir.z * 0.3;

    if (t < 0.22) {
      // Phase 1: Launch sideways into mid-air vault
      const u = easeOutCubic(seg(t, 0, 0.22));
      fireOnce(s, "vault", () => ctx.playSfx("whoosh", 0.9));
      atk.position.set(lerp(ctx.attackerStart.x, vaultApexX, u), Math.sin(u * Math.PI * 0.5) * 2.35, lerp(ctx.attackerStart.z, vaultApexZ, u));
      atk.rotation.set(0, s.yaw, -u * 1.15);

      s.shotgun.group.visible = true;
      s.shotgun.group.position.set(atk.position.x, atk.position.y + 0.55, atk.position.z);
      s.shotgun.group.lookAt(vs.x, 0.55, vs.z);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.2,
        1.4 + u * 0.9,
        vs.z + s.right.z * 3.8 - s.dir.z * 2.2,
        atk.position.x,
        atk.position.y + 0.35,
        atk.position.z,
        42
      );
    } else if (t < 0.48) {
      // Phase 2: Mid-air slow-mo bullet time + crisp pump-action rack!
      const u = seg(t, 0.22, 0.48);
      ctx.camera.setTimeScale(0.32);

      const driftX = lerp(vaultApexX, vs.x + s.right.x * 0.75 + s.dir.x * 0.25, u);
      const driftZ = lerp(vaultApexZ, vs.z + s.right.z * 0.75 + s.dir.z * 0.25, u);
      const driftY = 2.35 + Math.sin(u * Math.PI) * 0.28;
      atk.position.set(driftX, driftY, driftZ);
      atk.rotation.set(0.15, s.yaw - 0.5, -1.18);

      s.shotgun.group.position.set(driftX - s.right.x * 0.2, driftY + 0.2, driftZ - s.right.z * 0.2);
      s.shotgun.group.lookAt(vs.x, 0.55, vs.z);

      // Pump slide back and forward cleanly!
      const pumpWave = Math.sin(seg(u, 0.2, 0.8) * Math.PI);
      s.shotgun.pump.position.z = 0.42 - pumpWave * 0.18;

      if (u > 0.22) {
        fireOnce(s, "pump", () => {
          ctx.playSfx("shotgun_pump", 1.0);
          // Eject spent shell casing sideways in slow-mo
          s.vel.set(s.right.x * 2.2, 2.4, s.right.z * 2.2);
          ctx.vfx.spawnCasing(s.shotgun.group.position, s.vel, 1.4);
        });
      }

      // Dramatic tight orbit camera framing the mid-air shotgun pump
      const orb = lerp(-0.5, 0.55, u);
      setCam(
        ctx,
        s,
        driftX + (s.right.x * Math.cos(orb) - s.dir.x * Math.sin(orb)) * 2.6,
        driftY + 0.15,
        driftZ + (s.right.z * Math.cos(orb) - s.dir.z * Math.sin(orb)) * 2.6,
        lerp(driftX, vs.x, 0.38),
        lerp(driftY + 0.1, 0.6, 0.38),
        lerp(driftZ, vs.z, 0.38),
        34
      );
    } else if (t < 0.84) {
      // Phase 3: BUCKSHOT BLAST + VICTIM CARTWHEELS VIOLENTLY OFF BOARD!
      const u = seg(t, 0.48, 0.84);
      ctx.camera.setTimeScale(u < 0.2 ? 0.4 : 1.0);

      fireOnce(s, "blast", () => {
        ctx.playSfx("shotgun_blast", 1.0);
        ctx.playSfx("shatter", 0.8);
        ctx.camera.hitStop(0.11);
        ctx.camera.addShake(0.68);
        ctx.emitHud({ type: "screen_flash", color: "#ffdd88", opacity: 0.72, durationMs: 220 });
        s.shotgun.muzzleTip.getWorldPosition(s.v1);
        ctx.vfx.flashLight(s.v1, "#ffaa33", 12, 9, 0.35);

        // Wide cone of 14 glowing buckshot tracers
        for (let i = 0; i < 14; i++) {
          s.v2.set(
            vs.x + (nextRand(s) - 0.5) * 1.15,
            0.2 + nextRand(s) * 1.15,
            vs.z + (nextRand(s) - 0.5) * 1.15
          );
          ctx.vfx.spawnTracer(s.v1, s.v2, i % 3 === 0 ? "#ffffff" : "#ffbb44", 0.032, 0.28);
          s.vel.subVectors(s.v2, s.v1).normalize().multiplyScalar(5.5 + nextRand(s) * 4);
          ctx.vfx.spawnSpark(s.v2, s.vel, "#ffcc55", 1.25, 0.45);
        }
        ctx.vfx.spawnRing(vs, "#ff9933", 0.2, 2.5, 0.45);
        shatterVictim(ctx, s, vs, 18, 4.4, "#ff8833");
      });

      s.shotgun.muzzleFlash.visible = u < 0.14;
      if (s.shotgun.muzzleFlash.visible) {
        s.shotgun.muzzleFlash.rotation.z = t * 40;
      }

      // Recoil kick then land back onto victimStart
      const recoil = u < 0.22 ? Math.sin((u / 0.22) * Math.PI) * 0.55 : 0;
      const landU = easeOutCubic(seg(u, 0.2, 1.0));
      atk.position.set(
        lerp(vs.x + s.right.x * 0.75 + s.dir.x * 0.25, vs.x, landU) + s.right.x * recoil,
        lerp(2.35, 0, landU) + recoil * 0.5,
        lerp(vs.z + s.right.z * 0.75 + s.dir.z * 0.25, vs.z, landU) + s.right.z * recoil
      );
      atk.rotation.set(0, lerp(s.yaw, 0, landU), lerp(-1.18, 0, landU));
      s.shotgun.group.position.set(atk.position.x, atk.position.y + 0.55, atk.position.z);
      s.shotgun.group.visible = landU < 0.78;

      // Victim blasted violently sideways & cartwheeling off the board!
      const blastDirX = -s.right.x * 0.85 + s.dir.x * 0.52;
      const blastDirZ = -s.right.z * 0.85 + s.dir.z * 0.52;
      const distOut = easeOutCubic(u) * 9.5;
      const bounceY = Math.abs(Math.sin(u * Math.PI * 2.5)) * (1.8 * (1 - u * 0.7)) + (u < 0.5 ? 0.5 : 0);
      vic.position.set(vs.x + blastDirX * distOut, bounceY, vs.z + blastDirZ * distOut);
      vic.rotation.set(u * 16, u * 9, u * 19);
      if (u > 0.88) vic.visible = false;

      s.acc1 += dt;
      if (s.acc1 > 0.03 && vic.visible) {
        s.acc1 = 0;
        s.vel.set(-blastDirX * 1.2, 1.1, -blastDirZ * 1.2);
        ctx.vfx.spawnSmoke(vic.position, s.vel, 1.1, 0.65, "#999999");
        ctx.vfx.spawnSpark(vic.position, s.vel, "#ffaa33", 1.1, 0.35);
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.2 - s.dir.x * 2.4,
        1.85,
        vs.z + s.right.z * 4.2 - s.dir.z * 2.4,
        lerp(vic.position.x, vs.x, seg(u, 0.55, 1.0)),
        0.85,
        lerp(vic.position.z, vs.z, seg(u, 0.55, 1.0)),
        44
      );
    } else {
      // Phase 4: Clean settle
      const u = seg(t, 0.84, 1.0);
      ctx.camera.setTimeScale(1.0);
      s.shotgun.group.visible = false;
      s.shotgun.muzzleFlash.visible = false;
      vic.visible = false;
      atk.position.set(vs.x, 0, vs.z);
      atk.rotation.set(0, 0, 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.4,
        lerp(1.85, 2.5, smoothstep(u)),
        vs.z + s.right.z * 3.8 - s.dir.z * 2.4,
        vs.x,
        0.65,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 4. KNIGHT ROUNDHOUSE — Blazing 360° tornado roundhouse kick into stratosphere
// ============================================================================
interface RoundhouseState extends BaseState {
  tornado: THREE.Group;
  flames: THREE.Group;
}

const knight_roundhouse: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const tornado = createTornadoVortex(ctx.three);
    const flames = createFlameAura(ctx.three, 0xffee66, 0xff5500);
    ctx.sceneGroup.add(tornado, flames);
    ctx.state.s = { ...base, tornado, flames } satisfies RoundhouseState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as RoundhouseState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;

    if (t < 0.52) {
      // Phase 1 & 2: Dash in & wind up blazing 360° tornado spin!
      const approachU = easeOutCubic(seg(t, 0, 0.24));
      const spinU = seg(t, 0.16, 0.52);
      ctx.camera.setTimeScale(t > 0.36 ? 0.52 : 1.0);

      fireOnce(s, "windup", () => {
        ctx.playSfx("roundhouse_whoosh", 0.95);
        ctx.vfx.flashLight(vs, "#ff7722", 6, 7, 0.5);
      });

      s.v1.copy(vs).addScaledVector(s.dir, -0.78);
      atk.position.lerpVectors(ctx.attackerStart, s.v1, approachU);
      atk.position.y = Math.sin(spinU * Math.PI) * 0.72;

      const spinAngle = easeInCubic(spinU) * Math.PI * 6;
      atk.rotation.set(0.32 * spinU, s.yaw + spinAngle, 0.45 * Math.sin(spinU * Math.PI));

      s.tornado.visible = spinU > 0.02;
      s.tornado.position.copy(atk.position);
      s.tornado.rotation.y = spinAngle * 1.4;
      s.tornado.scale.setScalar(0.35 + spinU * 1.05);

      s.flames.visible = true;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(0.6 + spinU * 0.7);

      s.acc1 += dt;
      if (s.acc1 > 0.022) {
        s.acc1 = 0;
        const a = spinAngle + nextRand(s) * Math.PI * 2;
        const r = 0.5 + spinU * 0.65;
        s.pos.set(atk.position.x + Math.cos(a) * r, atk.position.y + 0.2 + nextRand(s) * 0.9, atk.position.z + Math.sin(a) * r);
        s.vel.set(-Math.sin(a) * 3.5, 1.8, Math.cos(a) * 3.5);
        ctx.vfx.spawnFire(s.pos, s.vel, 0.95, 0.38, "#ff6611");
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffee88", 1.15, 0.35);
      }

      const camOrb = spinU * 1.45;
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(camOrb) - s.dir.x * Math.sin(camOrb)) * 3.6,
        1.15 + spinU * 0.45,
        vs.z + (s.right.z * Math.cos(camOrb) - s.dir.z * Math.sin(camOrb)) * 3.6,
        vs.x,
        0.75,
        vs.z,
        lerp(42, 34, spinU)
      );
    } else {
      // Phase 3: BLAZING ROUNDHOUSE CONNECT -> VICTIM PUNTED INTO STRATOSPHERE!
      const u = seg(t, 0.52, 1.0);
      ctx.camera.setTimeScale(u < 0.18 ? 0.35 : 1.0);

      fireOnce(s, "kick_connect", () => {
        ctx.playSfx("roundhouse_whoosh", 1.0);
        ctx.playSfx("suplex_slam", 0.95);
        ctx.playSfx("shatter", 0.75);
        ctx.camera.hitStop(0.11);
        ctx.camera.addShake(0.62);
        ctx.emitHud({ type: "screen_flash", color: "#ffbb55", opacity: 0.7, durationMs: 240 });
        ctx.vfx.flashLight(vs, "#ff8822", 14, 10, 0.5);
        ctx.vfx.spawnRing(vs, "#ff6611", 0.25, 3.8, 0.6);
        ctx.vfx.spawnRing(vs, "#ffee77", 0.15, 2.5, 0.42);
        shatterVictim(ctx, s, vs, 20, 4.8, "#ff7722");
      });

      // Victim punted diagonally skyward into the stratosphere
      const flyU = easeOutCubic(seg(u, 0, 0.72));
      const puntX = vs.x + (s.dir.x * 0.8 + s.right.x * 0.35) * flyU * 12;
      const puntY = flyU * 16.5;
      const puntZ = vs.z + (s.dir.z * 0.8 + s.right.z * 0.35) * flyU * 12;
      vic.position.set(puntX, puntY, puntZ);
      vic.rotation.set(u * 26, u * 18, u * 22);
      vic.scale.setScalar(Math.max(0.08, 1 - flyU * 0.88));
      if (u > 0.74) vic.visible = false;

      s.acc1 += dt;
      if (s.acc1 > 0.024 && vic.visible) {
        s.acc1 = 0;
        s.vel.set(-s.dir.x * 1.5, -1.0, -s.dir.z * 1.5);
        ctx.vfx.spawnFire(vic.position, s.vel, 1.1, 0.38, "#ff7722");
        ctx.vfx.spawnSmoke(vic.position, s.vel, 1.15, 0.65, "#cccccc");
      }

      // Knight decelerates spin & plants firmly on victimStart
      const settleU = easeOutCubic(seg(u, 0, 0.55));
      atk.position.set(lerp(vs.x - s.dir.x * 0.78, vs.x, settleU), lerp(0.55, 0, settleU), lerp(vs.z - s.dir.z * 0.78, vs.z, settleU));
      atk.rotation.set(0, lerp(s.yaw + Math.PI * 2, 0, settleU), 0);

      s.tornado.visible = u < 0.45;
      s.tornado.position.copy(atk.position);
      s.tornado.rotation.y += dt * 16;
      s.tornado.scale.setScalar(Math.max(0.01, (1 - u / 0.45) * 1.5));
      s.flames.visible = u < 0.35;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(Math.max(0.01, 1 - u / 0.35));

      const lookBack = smoothstep(seg(u, 0.55, 1.0));
      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.1 - s.dir.x * 2.2,
        1.5 + lookBack * 0.9,
        vs.z + s.right.z * 4.1 - s.dir.z * 2.2,
        lerp(puntX, vs.x, lookBack),
        lerp(Math.min(puntY, 10), 0.7, lookBack),
        lerp(puntZ, vs.z, lookBack),
        46
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 5. BISHOP 360 NOSCOPE — Jump -> laser sight -> 360° slow-mo -> MLG X-hitmarker!
// ============================================================================
interface SniperState extends BaseState {
  rifle: SniperRifleProp;
  launchPos: THREE.Vector3;
}

const bishop_360_noscope: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const rifle = createSniperRifle(ctx.three, 0xff1133);
    const launchPos = new ctx.three.Vector3()
      .copy(ctx.victimStart)
      .addScaledVector(base.dir, -clamp(base.dist, 2.2, 4.2));
    launchPos.y = 0;
    ctx.sceneGroup.add(rifle.group);
    ctx.state.s = { ...base, rifle, launchPos } satisfies SniperState;
  },
  update(ctx, t) {
    const s = ctx.state.s as SniperState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;

    if (t < 0.22) {
      // Phase 1: High leap & whip out tactical sniper rifle
      const u = easeOutCubic(seg(t, 0, 0.22));
      fireOnce(s, "leap", () => ctx.playSfx("whoosh", 0.95));

      atk.position.set(
        lerp(ctx.attackerStart.x, s.launchPos.x, u),
        Math.sin(u * Math.PI * 0.5) * 3.15,
        lerp(ctx.attackerStart.z, s.launchPos.z, u)
      );
      atk.rotation.set(0, s.yaw, 0);

      s.rifle.group.visible = true;
      s.rifle.group.position.set(atk.position.x, atk.position.y + 0.68, atk.position.z);
      s.rifle.group.lookAt(vs.x, 0.6, vs.z);
      s.rifle.laserBeam.visible = u > 0.55;
      if (s.rifle.laserBeam.visible) {
        fireOnce(s, "laser_beep", () => ctx.playSfx("scope_beep", 0.7));
        s.rifle.laserBeam.scale.z = s.rifle.group.position.distanceTo(vs) + 0.5;
      }

      setCam(
        ctx,
        s,
        atk.position.x - s.dir.x * 2.5 + s.right.x * 1.9,
        atk.position.y + 0.7,
        atk.position.z - s.dir.z * 2.5 + s.right.z * 1.9,
        vs.x,
        0.9,
        vs.z,
        42
      );
    } else if (t < 0.6) {
      // Phase 2: ICONIC MID-AIR 360° SLOW-MO SPIN!
      const u = seg(t, 0.22, 0.6);
      ctx.camera.setTimeScale(0.36);

      const hangY = 3.15 + Math.sin(u * Math.PI) * 0.45;
      const spin = smoothstep(u) * Math.PI * 2;
      atk.position.set(s.launchPos.x, hangY, s.launchPos.z);
      atk.rotation.set(0.12 * Math.sin(u * Math.PI), s.yaw + spin, 0);

      s.rifle.group.position.set(atk.position.x, hangY + 0.68, atk.position.z);
      // Aim downward angle toward victim while spinning 360° in yaw!
      const pitchDown = Math.atan2(hangY + 0.1, Math.max(1.2, s.launchPos.distanceTo(vs)));
      s.rifle.group.rotation.order = "YXZ";
      s.rifle.group.rotation.set(pitchDown, s.yaw + spin, 0);
      s.rifle.laserBeam.visible = true;
      s.rifle.laserBeam.scale.z = 7.5;

      // Sweeping tight camera behind/around airborne Bishop
      const camAng = s.yaw + spin * 0.45 + 0.55;
      setCam(
        ctx,
        s,
        atk.position.x - Math.sin(camAng) * 2.9,
        hangY + 0.85,
        atk.position.z - Math.cos(camAng) * 2.9,
        lerp(atk.position.x, vs.x, smoothstep(seg(u, 0.55, 1.0)) * 0.65),
        lerp(hangY + 0.4, 0.65, smoothstep(seg(u, 0.55, 1.0)) * 0.65),
        lerp(atk.position.z, vs.z, smoothstep(seg(u, 0.55, 1.0)) * 0.65),
        lerp(42, 34, u)
      );
    } else if (t < 0.86) {
      // Phase 3: NOSCOPE SHOT -> MLG X-HITMARKER -> EXPLOSIVE SHATTER!
      const u = seg(t, 0.6, 0.86);
      ctx.camera.setTimeScale(u < 0.25 ? 0.3 : 1.0);

      const landU = easeOutCubic(seg(u, 0.22, 1.0));
      atk.position.set(
        lerp(s.launchPos.x, vs.x, landU),
        lerp(3.15, 0, landU),
        lerp(s.launchPos.z, vs.z, landU)
      );
      atk.rotation.set(0, lerp(s.yaw, 0, landU), 0);

      s.rifle.group.position.set(atk.position.x, atk.position.y + 0.68, atk.position.z);
      s.rifle.group.lookAt(vs.x, 0.58, vs.z);
      s.rifle.laserBeam.visible = u < 0.08;
      s.rifle.muzzleFlash.visible = u < 0.14;
      if (s.rifle.muzzleFlash.visible) {
        s.rifle.muzzleFlash.rotation.z = t * 50;
      }
      s.rifle.group.visible = landU < 0.82;

      fireOnce(s, "noscope_shot", () => {
        ctx.playSfx("sniper_shot", 1.0);
        ctx.playSfx("hitmarker", 1.0);
        ctx.playSfx("shatter", 0.95);
        ctx.emitHud({ type: "hitmarker", durationMs: 420, crit: true });
        ctx.emitHud({ type: "screen_flash", color: "#dff6ff", opacity: 0.72, durationMs: 220 });
        ctx.camera.hitStop(0.13);
        ctx.camera.addShake(0.68);

        s.rifle.muzzleTip.getWorldPosition(s.v1);
        s.v2.set(vs.x, 0.6, vs.z);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#ffffff", 0.085, 0.42);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#33eeff", 0.16, 0.35);
        ctx.vfx.flashLight(s.v1, "#aaffff", 10, 8, 0.25);
        ctx.vfx.flashLight(vs, "#ff5533", 12, 9, 0.45);
        // Brass casing eject
        s.vel.set(s.right.x * 2.4, 2.2, s.right.z * 2.4);
        ctx.vfx.spawnCasing(s.rifle.group.position, s.vel, 1.4);

        // Explosive victim shatter
        ctx.vfx.spawnRing(vs, "#33eeff", 0.2, 3.6, 0.58);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.12, 2.2, 0.38);
        shatterVictim(ctx, s, vs, 38, 5.8, "#55eeff");
        vic.visible = false;
      });

      // Whip camera right onto the shattered target!
      const whip = easeOutExpo(seg(u, 0, 0.35));
      setCam(
        ctx,
        s,
        lerp(s.launchPos.x + s.right.x * 2.6, vs.x + s.right.x * 3.5 - s.dir.x * 2.1, whip),
        lerp(3.4, 1.55, whip),
        lerp(s.launchPos.z + s.right.z * 2.6, vs.z + s.right.z * 3.5 - s.dir.z * 2.1, whip),
        vs.x,
        0.65,
        vs.z,
        lerp(30, 44, whip)
      );
    } else {
      const u = seg(t, 0.86, 1.0);
      ctx.camera.setTimeScale(1.0);
      s.rifle.group.visible = false;
      s.rifle.muzzleFlash.visible = false;
      vic.visible = false;
      atk.position.set(vs.x, 0, vs.z);
      atk.rotation.set(0, 0, 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.5 - s.dir.x * 2.1,
        lerp(1.55, 2.35, smoothstep(u)),
        vs.z + s.right.z * 3.5 - s.dir.z * 2.1,
        vs.x,
        0.65,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 6. BISHOP 720 QUICKSCOPE — Double-spin 720° -> scope flash -> headshot shatter
// ============================================================================
const bishop_720_quickscope: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const rifle = createSniperRifle(ctx.three, 0x00ffee);
    const launchPos = new ctx.three.Vector3()
      .copy(ctx.victimStart)
      .addScaledVector(base.dir, -clamp(base.dist, 2.5, 4.6));
    launchPos.y = 0;
    ctx.sceneGroup.add(rifle.group);
    ctx.state.s = { ...base, rifle, launchPos } satisfies SniperState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as SniperState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;

    if (t < 0.54) {
      // Phase 1 & 2: High jump & double-spin 720° (4*PI) trickshot!
      const u = seg(t, 0, 0.54);
      ctx.camera.setTimeScale(u > 0.45 ? 0.36 : 0.85);
      fireOnce(s, "jump720", () => ctx.playSfx("whoosh", 1.0));
      if (u > 0.5) {
        fireOnce(s, "whoosh2", () => ctx.playSfx("whoosh", 0.8));
      }

      const posU = easeOutCubic(Math.min(1, u * 1.9));
      const hangY = Math.sin(clamp01(u * 1.15) * Math.PI * 0.5) * 4.05 + Math.sin(u * Math.PI) * 0.35;
      const spin = easeOutCubic(u) * Math.PI * 4; // full 720 degrees!

      atk.position.set(
        lerp(ctx.attackerStart.x, s.launchPos.x, posU),
        hangY,
        lerp(ctx.attackerStart.z, s.launchPos.z, posU)
      );
      atk.rotation.set(0.18 * Math.sin(u * Math.PI), s.yaw + spin, 0);

      s.rifle.group.visible = true;
      s.rifle.group.position.set(atk.position.x, hangY + 0.7, atk.position.z);
      const pitchDown = Math.atan2(hangY + 0.1, Math.max(1.4, s.launchPos.distanceTo(vs)));
      s.rifle.group.rotation.order = "YXZ";
      s.rifle.group.rotation.set(pitchDown, s.yaw + spin, 0);
      s.rifle.laserBeam.visible = u > 0.15;
      s.rifle.laserBeam.scale.z = 8.5;

      const camAng = s.yaw + u * 2.1;
      setCam(
        ctx,
        s,
        atk.position.x - Math.sin(camAng) * 3.1,
        hangY + 0.9,
        atk.position.z - Math.cos(camAng) * 3.1,
        atk.position.x,
        hangY + 0.4,
        atk.position.z,
        44
      );
    } else if (t < 0.64) {
      // Phase 3: CRISP QUICKSCOPE RETICLE FLASH!
      const u = seg(t, 0.54, 0.64);
      ctx.camera.setTimeScale(0.22);

      fireOnce(s, "quickscope", () => {
        ctx.playSfx("scope_beep", 1.0);
        ctx.emitHud({ type: "scope_flash", durationMs: 280 });
      });

      atk.position.set(s.launchPos.x, 3.85, s.launchPos.z);
      atk.rotation.set(0, s.yaw, 0);
      s.rifle.group.position.set(atk.position.x, 4.55, atk.position.z);
      s.rifle.group.lookAt(vs.x, 0.78, vs.z);
      s.rifle.laserBeam.visible = true;
      s.rifle.laserBeam.scale.z = s.rifle.group.position.distanceTo(vs);

      // Snap tight over scope barrel looking dead-center at victim's crown!
      setCam(
        ctx,
        s,
        s.rifle.group.position.x - s.dir.x * 0.45,
        s.rifle.group.position.y + 0.18,
        s.rifle.group.position.z - s.dir.z * 0.45,
        vs.x,
        0.78,
        vs.z,
        lerp(24, 16, u)
      );
    } else if (t < 0.92) {
      // Phase 4: HEADSHOT HITMARKER + SLOW-MO VICTIM DISINTEGRATION!
      const u = seg(t, 0.64, 0.92);
      ctx.camera.setTimeScale(u < 0.42 ? 0.38 : 1.0);

      fireOnce(s, "headshot", () => {
        ctx.playSfx("sniper_shot", 1.0);
        ctx.playSfx("hitmarker", 1.0);
        ctx.playSfx("shatter", 1.0);
        ctx.emitHud({ type: "hitmarker", durationMs: 460, crit: true });
        ctx.emitHud({ type: "screen_flash", color: "#fff6d6", opacity: 0.8, durationMs: 260 });
        ctx.camera.hitStop(0.13);
        ctx.camera.addShake(0.75);

        s.rifle.muzzleTip.getWorldPosition(s.v1);
        s.v2.set(vs.x, 0.78, vs.z);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#ffffff", 0.09, 0.48);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#ffdd55", 0.18, 0.4);
        ctx.vfx.flashLight(vs, "#ffdd66", 14, 10, 0.6);
        ctx.vfx.spawnRing(vs, "#ffdd55", 0.2, 4.0, 0.68);
        ctx.vfx.spawnRing(vs, "#44ffee", 0.15, 2.8, 0.5);
        shatterVictim(ctx, s, vs, 42, 4.6, "#ffdd66");
      });

      s.rifle.muzzleFlash.visible = u < 0.12;
      s.rifle.laserBeam.visible = false;

      // Victim disintegrates upward in glowing slow-mo before vanishing
      if (u < 0.36) {
        const dis = u / 0.36;
        vic.position.set(vs.x, dis * 0.45, vs.z);
        vic.scale.set(1 + dis * 0.4, 1 - dis * 0.85, 1 + dis * 0.4);
        s.acc1 += dt;
        if (s.acc1 > 0.025) {
          s.acc1 = 0;
          s.pos.set(vs.x + (nextRand(s) - 0.5) * 0.6, 0.3 + nextRand(s) * 0.6, vs.z + (nextRand(s) - 0.5) * 0.6);
          s.vel.set((nextRand(s) - 0.5) * 1.5, 2.2 + nextRand(s) * 2.5, (nextRand(s) - 0.5) * 1.5);
          ctx.vfx.spawnSpark(s.pos, s.vel, "#ffee88", 1.45, 0.55);
        }
      } else {
        vic.visible = false;
      }

      const landU = easeOutCubic(seg(u, 0.2, 1.0));
      atk.position.set(lerp(s.launchPos.x, vs.x, landU), lerp(3.85, 0, landU), lerp(s.launchPos.z, vs.z, landU));
      atk.rotation.set(0, lerp(s.yaw, 0, landU), 0);
      s.rifle.group.position.set(atk.position.x, atk.position.y + 0.7, atk.position.z);
      s.rifle.group.visible = landU < 0.78;

      const orb = u * 0.9;
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(orb) - s.dir.x * Math.sin(orb)) * 3.7,
        1.55 + u * 0.6,
        vs.z + (s.right.z * Math.cos(orb) - s.dir.z * Math.sin(orb)) * 3.7,
        vs.x,
        0.75,
        vs.z,
        42
      );
    } else {
      const u = seg(t, 0.92, 1.0);
      ctx.camera.setTimeScale(1.0);
      s.rifle.group.visible = false;
      s.rifle.muzzleFlash.visible = false;
      vic.visible = false;
      atk.position.set(vs.x, 0, vs.z);
      atk.rotation.set(0, 0, 0);
      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.5 - s.dir.x * 2.0,
        lerp(2.1, 2.4, smoothstep(u)),
        vs.z + s.right.z * 3.5 - s.dir.z * 2.0,
        vs.x,
        0.65,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 7. QUEEN ANIME SLASH — Teleport -> red eye glint -> 20 neon slashes -> sheathe shatter!
// ============================================================================
interface AnimeSlashState extends BaseState {
  katanaSet: KatanaSetProp;
  lastSlashIdx: number;
}

const queen_anime_slash: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const katanaSet = createKatanaSet(ctx.three);
    katanaSet.slashGroup.position.copy(ctx.victimStart);
    ctx.sceneGroup.add(
      katanaSet.katana,
      katanaSet.scabbard,
      katanaSet.eyeGlint,
      katanaSet.slashGroup
    );
    ctx.state.s = { ...base, katanaSet, lastSlashIdx: -1 } satisfies AnimeSlashState;
  },
  update(ctx, t) {
    const s = ctx.state.s as AnimeSlashState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;
    const ks = s.katanaSet;

    // Behind victim position (past victim along dir)
    const behindX = vs.x + s.dir.x * 0.92;
    const behindZ = vs.z + s.dir.z * 0.92;

    if (t < 0.16) {
      // Phase 1: Vanish in white anime speed-lines!
      const u = seg(t, 0, 0.16);
      fireOnce(s, "teleport", () => {
        ctx.playSfx("anime_teleport", 1.0);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffffff" });
        ctx.vfx.spawnRing(ctx.attackerStart, "#ffffff", 0.15, 2.2, 0.35);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          s.pos.set(ctx.attackerStart.x, 0.55, ctx.attackerStart.z);
          s.vel.set(Math.cos(a) * 3.5, 0.8 + nextRand(s) * 2.0, Math.sin(a) * 3.5);
          ctx.vfx.spawnSpark(s.pos, s.vel, "#88eeff", 1.3, 0.35);
        }
      });

      const stretch = 1 + u * 2.2;
      atk.position.copy(ctx.attackerStart);
      atk.scale.set(Math.max(0.05, 1 - u * 0.95), stretch, Math.max(0.05, 1 - u * 0.95));
      atk.visible = u < 0.78;
      ks.katana.visible = false;
      ks.scabbard.visible = false;

      setCam(
        ctx,
        s,
        ctx.attackerStart.x + s.right.x * 2.8 + s.dir.x * 1.4,
        1.25,
        ctx.attackerStart.z + s.right.z * 2.8 + s.dir.z * 1.4,
        ctx.attackerStart.x,
        0.7,
        ctx.attackerStart.z,
        40
      );
    } else if (t < 0.34) {
      // Phase 2: "OMAE WA" — Teleport behind victim with piercing RED EYE GLINT + freeze!
      const u = seg(t, 0.16, 0.34);
      ctx.camera.setTimeScale(0.2);

      fireOnce(s, "glint", () => {
        ctx.playSfx("anime_glint", 1.0);
        ctx.emitHud({ type: "vignette", color: "#ff0033", intensity: 0.7, durationMs: 950 });
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.vfx.flashLight(vs, "#ff1133", 8, 6, 0.45);
      });

      atk.visible = true;
      atk.scale.set(1, 1, 1);
      atk.position.set(behindX, 0, behindZ);
      atk.rotation.set(0, s.yaw + Math.PI, 0);

      // Scabbard & katana held ready at hip
      ks.scabbard.visible = true;
      ks.katana.visible = true;
      ks.scabbard.position.set(behindX + s.right.x * 0.32, 0.62, behindZ + s.right.z * 0.32);
      ks.scabbard.rotation.set(0.2, s.yaw + Math.PI, 0);
      ks.katana.position.copy(ks.scabbard.position);
      ks.katana.rotation.copy(ks.scabbard.rotation);

      // Piercing red eye glint pulsing near Queen's head
      ks.eyeGlint.visible = true;
      ks.eyeGlint.position.set(behindX - s.dir.x * 0.15, 1.15, behindZ - s.dir.z * 0.15);
      const glintPulse = Math.sin(u * Math.PI);
      ks.eyeGlint.scale.set(0.5 + glintPulse * 1.3, 0.5 + glintPulse * 1.3, 1);

      // Dramatic tight over-victim-shoulder shot looking straight at Queen's red glint
      setCam(
        ctx,
        s,
        vs.x - s.dir.x * 1.9 + s.right.x * 0.65,
        0.98,
        vs.z - s.dir.z * 1.9 + s.right.z * 0.65,
        behindX,
        1.05,
        behindZ,
        28
      );
      ks.eyeGlint.lookAt(s.camPos);
    } else if (t < 0.66) {
      // Phase 3: TIME STOP — 20 CRISSCROSSING NEON KATANA SLASH BEAMS!
      const u = seg(t, 0.34, 0.66);
      ctx.camera.setTimeScale(0.35);
      ks.eyeGlint.visible = false;

      fireOnce(s, "flurry_start", () => {
        ctx.emitHud({ type: "speed_lines", active: true, color: "#00f5ff" });
      });

      // Queen darts rapidly in an afterimage circle slashing around victim!
      const dartAngle = u * Math.PI * 10;
      const rad = 1.05;
      atk.position.set(vs.x + Math.cos(dartAngle) * rad, 0.15 + Math.abs(Math.sin(dartAngle * 2)) * 0.45, vs.z + Math.sin(dartAngle) * rad);
      atk.rotation.set(0.25, -dartAngle, 0.35);

      ks.scabbard.visible = false;
      ks.katana.visible = true;
      ks.katana.position.set(atk.position.x, atk.position.y + 0.65, atk.position.z);
      ks.katana.rotation.set(Math.sin(dartAngle * 3) * 1.2, -dartAngle + Math.PI / 2, dartAngle * 2);

      // Reveal 20 crisscrossing neon slash beams sequentially!
      for (let i = 0; i < ks.slashes.length; i++) {
        const sl = ks.slashes[i];
        if (t >= sl.startT) {
          sl.mesh.visible = true;
          const age = clamp01((t - sl.startT) / 0.04);
          sl.mesh.scale.set(easeOutExpo(age), 1 + (1 - age) * 1.8, 1);
          sl.mat.opacity = 0.88;
          if (i > s.lastSlashIdx) {
            s.lastSlashIdx = i;
            if (i % 2 === 0) {
              ctx.playSfx("katana_slash", 0.82);
              ctx.camera.addShake(0.14);
            }
            s.pos.set(vs.x + sl.mesh.position.x, vs.y + sl.mesh.position.y, vs.z + sl.mesh.position.z);
            s.vel.set((nextRand(s) - 0.5) * 4.5, 1.5 + nextRand(s) * 2.5, (nextRand(s) - 0.5) * 4.5);
            ctx.vfx.spawnSpark(s.pos, s.vel, i % 2 === 0 ? "#00f5ff" : "#ff33aa", 1.35, 0.35);
          }
        }
      }

      // Dynamic sharp-orbiting anime camera around the frozen slash cage
      const orb = u * Math.PI * 1.35;
      setCam(
        ctx,
        s,
        vs.x + Math.cos(orb) * 3.1,
        1.15 + Math.sin(u * Math.PI) * 0.8,
        vs.z + Math.sin(orb) * 3.1,
        vs.x,
        0.72,
        vs.z,
        36
      );
    } else if (t < 0.8) {
      // Phase 4: Eerie calm silence -> slow dramatic KATANA SHEATHE!
      const u = seg(t, 0.66, 0.8);
      ctx.camera.setTimeScale(0.5);
      fireOnce(s, "sheathe_start", () => {
        ctx.emitHud({ type: "speed_lines", active: false });
      });

      atk.position.set(behindX, 0, behindZ);
      atk.rotation.set(0, s.yaw, 0); // Coolly facing away from victim!

      ks.scabbard.visible = true;
      ks.katana.visible = true;
      ks.scabbard.position.set(behindX + s.right.x * 0.34, 0.62, behindZ + s.right.z * 0.34);
      ks.scabbard.rotation.set(0.15, s.yaw, 0);

      // Blade slowly glides back into scabbard until the final CLICK!
      const slideBack = lerp(-0.85, 0, easeInCubic(u));
      ks.katana.position.copy(ks.scabbard.position);
      ks.katana.position.x += Math.sin(s.yaw) * slideBack;
      ks.katana.position.z += Math.cos(s.yaw) * slideBack;
      ks.katana.rotation.copy(ks.scabbard.rotation);

      // Slashes glow tensely frozen around victim
      for (let i = 0; i < ks.slashes.length; i++) {
        ks.slashes[i].mat.opacity = 0.72 + Math.sin(t * 45 + i) * 0.2;
      }

      setCam(
        ctx,
        s,
        behindX + s.right.x * 2.2 + s.dir.x * 1.3,
        0.95,
        behindZ + s.right.z * 2.2 + s.dir.z * 1.3,
        lerp(behindX, vs.x, 0.45),
        0.72,
        lerp(behindZ, vs.z, 0.45),
        34
      );
    } else {
      // Phase 5: METALLIC CLICK -> VICTIM BURSTS INTO DOZENS OF SLICED SHARDS!
      const u = seg(t, 0.8, 1.0);
      ctx.camera.setTimeScale(1.0);

      fireOnce(s, "sheathe_click", () => {
        ctx.playSfx("katana_sheathe", 1.0);
        ctx.playSfx("shatter", 1.0);
        ctx.camera.hitStop(0.09);
        ctx.camera.addShake(0.6);
        ctx.emitHud({ type: "screen_flash", color: "#ccffff", opacity: 0.78, durationMs: 240 });
        ctx.vfx.flashLight(vs, "#00f5ff", 14, 10, 0.5);
        ctx.vfx.spawnRing(vs, "#00f5ff", 0.2, 3.8, 0.55);
        ctx.vfx.spawnRing(vs, "#ff22aa", 0.15, 2.6, 0.42);
        shatterVictim(ctx, s, vs, 44, 5.4, "#00f5ff");
        vic.visible = false;
      });

      // Slashes flare white then fade out cleanly
      const fade = Math.max(0, 1 - u * 4.5);
      for (let i = 0; i < ks.slashes.length; i++) {
        ks.slashes[i].mat.opacity = fade;
        ks.slashes[i].mesh.visible = fade > 0.01;
      }

      const settle = easeOutCubic(seg(u, 0.2, 1.0));
      atk.position.set(lerp(behindX, vs.x, settle), 0, lerp(behindZ, vs.z, settle));
      atk.rotation.set(0, lerp(s.yaw, 0, settle), 0);
      ks.katana.visible = u < 0.45;
      ks.scabbard.visible = u < 0.45;

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.6 - s.dir.x * 2.2,
        lerp(1.2, 2.35, smoothstep(u)),
        vs.z + s.right.z * 3.6 - s.dir.z * 2.2,
        vs.x,
        0.65,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 8. QUEEN ORBITAL LASER — Levitate crown -> lock rings -> sky-to-ground ion beam!
// ============================================================================
interface OrbitalLaserState extends BaseState {
  props: OrbitalLaserProps;
}

const queen_orbital_laser: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const props = createOrbitalLaserProps(ctx.three);
    props.targetGroup.position.copy(ctx.victimStart);
    props.beamGroup.position.copy(ctx.victimStart);
    props.scorchGroup.position.copy(ctx.victimStart);
    ctx.sceneGroup.add(props.crownHalo, props.targetGroup, props.beamGroup, props.scorchGroup);
    ctx.state.s = { ...base, props } satisfies OrbitalLaserState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as OrbitalLaserState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;
    const p = s.props;

    if (t < 0.22) {
      // Phase 1: Queen levitates gracefully with glowing crown halo
      const u = easeOutCubic(seg(t, 0, 0.22));
      fireOnce(s, "levitate", () => ctx.playSfx("whoosh", 0.85));

      atk.position.set(ctx.attackerStart.x, u * 1.85, ctx.attackerStart.z);
      atk.rotation.set(0, s.yaw, 0);

      p.crownHalo.visible = true;
      p.crownHalo.position.set(atk.position.x, atk.position.y + 1.48, atk.position.z);
      p.crownHalo.rotation.y = t * 4.0;
      p.crownHalo.scale.setScalar(0.2 + u * 0.9);

      setCam(
        ctx,
        s,
        atk.position.x + s.right.x * 2.8 + s.dir.x * 1.5,
        0.85 + u * 0.85,
        atk.position.z + s.right.z * 2.8 + s.dir.z * 1.5,
        atk.position.x,
        atk.position.y + 0.9,
        atk.position.z,
        38
      );
    } else if (t < 0.46) {
      // Phase 2: Rotating concentric targeting rings lock onto victim's square!
      const u = seg(t, 0.22, 0.46);
      fireOnce(s, "charge", () => {
        ctx.playSfx("laser_charge", 1.0);
        ctx.emitHud({ type: "vignette", color: "#00ccff", intensity: 0.5, durationMs: 1400 });
        ctx.vfx.flashLight(vs, "#00eeff", 7, 7, 0.9);
      });

      atk.position.set(ctx.attackerStart.x, 1.85 + Math.sin(t * 7) * 0.12, ctx.attackerStart.z);
      p.crownHalo.position.set(atk.position.x, atk.position.y + 1.48, atk.position.z);
      p.crownHalo.rotation.y = t * 7.5;

      p.targetGroup.visible = true;
      const lockScale = lerp(2.1, 0.95, easeOutCubic(u));
      p.targetGroup.scale.setScalar(lockScale);
      p.targetRings[0].rotation.z = t * 8;
      p.targetRings[1].rotation.z = -t * 6;
      p.targetRings[2].rotation.z = t * 4.5;

      // Rising plasma sparks around target lock
      s.acc1 += dt;
      if (s.acc1 > 0.025) {
        s.acc1 = 0;
        const a = nextRand(s) * Math.PI * 2;
        const r = 0.35 + nextRand(s) * 0.6;
        s.pos.set(vs.x + Math.cos(a) * r, 0.08, vs.z + Math.sin(a) * r);
        s.vel.set(-Math.cos(a) * 0.6, 3.2 + nextRand(s) * 2.5, -Math.sin(a) * 0.6);
        ctx.vfx.spawnSpark(s.pos, s.vel, "#33eeff", 1.25, 0.45);
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.2 - s.dir.x * 2.6,
        lerp(2.2, 3.6, u),
        vs.z + s.right.z * 4.2 - s.dir.z * 2.6,
        vs.x,
        0.65,
        vs.z,
        44
      );
    } else if (t < 0.78) {
      // Phase 3: BLINDING SKY-TO-GROUND ORBITAL ION BEAM!
      const u = seg(t, 0.46, 0.78);
      ctx.camera.setTimeScale(u < 0.16 ? 0.5 : 1.0);

      fireOnce(s, "beam_fire", () => {
        ctx.playSfx("laser_beam", 1.0);
        ctx.playSfx("explosion_big", 0.8);
        ctx.camera.hitStop(0.09);
        ctx.emitHud({ type: "screen_flash", color: "#ccffff", opacity: 0.85, durationMs: 360 });
        ctx.vfx.flashLight(vs, "#44eeff", 18, 12, 1.3);
        ctx.vfx.spawnRing(vs, "#00eeff", 0.3, 4.6, 0.75);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.2, 3.2, 0.5);
        p.scorchGroup.visible = true;
      });

      if (u < 0.82) {
        ctx.camera.addShake(0.28 * (1 - u * 0.5));
      }

      p.beamGroup.visible = true;
      const beamWidth = u < 0.12 ? easeOutExpo(u / 0.12) * 1.45 : u > 0.75 ? Math.max(0.02, (1 - (u - 0.75) / 0.25) * 1.2) : 1.15 + Math.sin(t * 55) * 0.18;
      p.beamCore.scale.set(beamWidth, 1, beamWidth);
      p.beamOuter.scale.set(beamWidth * 1.25, 1, beamWidth * 1.25);
      p.beamFlare.scale.setScalar(beamWidth * 1.15);
      p.targetGroup.visible = u < 0.75;
      p.targetGroup.rotation.y += dt * 10;

      // Victim trembles & vaporizes inside the beam
      if (u < 0.48) {
        const vap = u / 0.48;
        vic.position.set(vs.x + (nextRand(s) - 0.5) * 0.12, vap * 0.35, vs.z + (nextRand(s) - 0.5) * 0.12);
        vic.scale.set(Math.max(0.1, 1 - vap * 0.7), 1 + vap * 0.6, Math.max(0.1, 1 - vap * 0.7));
      } else {
        fireOnce(s, "vaporized", () => {
          ctx.playSfx("shatter", 0.9);
          shatterVictim(ctx, s, vs, 30, 4.5, "#33eeff");
          vic.visible = false;
        });
      }

      // Spiraling fiery embers & shockwaves
      s.acc1 += dt;
      if (s.acc1 > 0.024) {
        s.acc1 = 0;
        const a = t * 18 + nextRand(s) * Math.PI * 2;
        const r = 0.55 + nextRand(s) * 0.45;
        s.pos.set(vs.x + Math.cos(a) * r, 0.15 + nextRand(s) * 1.2, vs.z + Math.sin(a) * r);
        s.vel.set(Math.cos(a) * 1.6, 5.5 + nextRand(s) * 4.5, Math.sin(a) * 1.6);
        ctx.vfx.spawnSpark(s.pos, s.vel, nextRand(s) > 0.4 ? "#55eeff" : "#ff8833", 1.5, 0.55);
        ctx.vfx.spawnFire(s.pos, s.vel, 0.95, 0.4, "#ff7722");
      }
      s.acc2 += dt;
      if (s.acc2 > 0.24 && u < 0.72) {
        s.acc2 = 0;
        ctx.vfx.spawnRing(vs, "#33ddff", 0.3, 3.6, 0.55);
      }

      p.crownHalo.position.set(atk.position.x, atk.position.y + 1.48, atk.position.z);
      p.crownHalo.rotation.y = t * 10;

      const orb = u * 0.85;
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(orb) - s.dir.x * Math.sin(orb)) * 4.9,
        2.6 + Math.sin(u * Math.PI) * 1.2,
        vs.z + (s.right.z * Math.cos(orb) - s.dir.z * Math.sin(orb)) * 4.9,
        vs.x,
        1.6,
        vs.z,
        48
      );
    } else {
      // Phase 4: Beam fades, scorched glowing ring smolders, Queen glides onto tile
      const u = seg(t, 0.78, 1.0);
      ctx.camera.setTimeScale(1.0);
      p.beamGroup.visible = false;
      p.targetGroup.visible = false;
      vic.visible = false;

      p.scorchGroup.visible = true;
      p.scorchRingMat.opacity = lerp(0.92, 0.45, u);

      const glide = easeOutCubic(u);
      atk.position.set(
        lerp(ctx.attackerStart.x, vs.x, glide),
        lerp(1.85, 0, glide),
        lerp(ctx.attackerStart.z, vs.z, glide)
      );
      atk.rotation.set(0, lerp(s.yaw, 0, glide), 0);
      p.crownHalo.position.set(atk.position.x, atk.position.y + 1.48, atk.position.z);
      p.crownHalo.scale.setScalar(Math.max(0.01, 1 - u));
      p.crownHalo.visible = u < 0.92;

      s.acc1 += dt;
      if (s.acc1 > 0.05) {
        s.acc1 = 0;
        s.pos.set(vs.x + (nextRand(s) - 0.5) * 0.7, 0.08, vs.z + (nextRand(s) - 0.5) * 0.7);
        s.vel.set(0, 1.2 + nextRand(s) * 0.8, 0);
        ctx.vfx.spawnSmoke(s.pos, s.vel, 1.15, 0.8, "#555a66");
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.2,
        2.2,
        vs.z + s.right.z * 3.8 - s.dir.z * 2.2,
        vs.x,
        0.65,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 9. QUEEN AIRSTRIKE — Dual SMGs + red smoke flare -> supersonic jets carpet-bomb!
// ============================================================================
interface AirstrikeState extends BaseState {
  props: AirstrikeProps;
  bombedCount: number;
}

const queen_airstrike: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const props = createAirstrikeProps(ctx.three);
    ctx.sceneGroup.add(props.smgLeft.group, props.smgRight.group, props.flare);
    for (const j of props.jets) ctx.sceneGroup.add(j);
    for (const b of props.bombs) ctx.sceneGroup.add(b);
    ctx.state.s = { ...base, props, bombedCount: 0 } satisfies AirstrikeState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as AirstrikeState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;
    const p = s.props;

    // Queen holds vantage point at s.approach
    if (t < 0.28) {
      // Phase 1: Spins firing dual 3D SMGs + tosses red signal flare!
      const u = seg(t, 0, 0.28);
      fireOnce(s, "smg1", () => ctx.playSfx("smg_burst", 0.95));
      if (u > 0.48) fireOnce(s, "smg2", () => ctx.playSfx("smg_burst", 0.9));

      atk.position.lerpVectors(ctx.attackerStart, s.approach, easeOutCubic(Math.min(1, u * 2.2)));
      const spin = u < 0.6 ? Math.sin(u * Math.PI * 3.2) * 0.55 : 0;
      atk.rotation.set(0, s.yaw + spin, 0);

      // Position dual SMGs at Queen's flanks
      p.smgLeft.group.visible = true;
      p.smgRight.group.visible = true;
      p.smgLeft.group.position.set(atk.position.x - s.right.x * 0.42, 0.72, atk.position.z - s.right.z * 0.42);
      p.smgRight.group.position.set(atk.position.x + s.right.x * 0.42, 0.72, atk.position.z + s.right.z * 0.42);
      p.smgLeft.group.lookAt(vs.x, 0.55, vs.z);
      p.smgRight.group.lookAt(vs.x, 0.55, vs.z);

      const flashOn = Math.floor(t * 48) % 2 === 0;
      p.smgLeft.muzzleFlash.visible = flashOn;
      p.smgRight.muzzleFlash.visible = !flashOn;

      // Rapid SMG tracers + raining brass casings
      s.acc1 += dt;
      if (s.acc1 > 0.042) {
        s.acc1 = 0;
        const gun = nextRand(s) > 0.5 ? p.smgLeft : p.smgRight;
        gun.muzzleTip.getWorldPosition(s.v1);
        s.v2.set(vs.x + (nextRand(s) - 0.5) * 0.95, 0.2 + nextRand(s) * 0.85, vs.z + (nextRand(s) - 0.5) * 0.95);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#ffdd66", 0.032, 0.14);
        s.vel.set((nextRand(s) - 0.5) * 3, 2.2 + nextRand(s) * 1.4, (nextRand(s) - 0.5) * 3);
        ctx.vfx.spawnSpark(s.v2, s.vel, "#ffbb44", 1.05, 0.28);
        s.vel.set(s.right.x * (nextRand(s) > 0.5 ? 1.8 : -1.8), 2.1, s.right.z * 1.5);
        ctx.vfx.spawnCasing(gun.group.position, s.vel, 1.0);
      }

      // Parabolic red signal flare toss onto victim square!
      const flareU = seg(u, 0.32, 1.0);
      if (flareU > 0) {
        p.flare.visible = true;
        p.flare.position.set(
          lerp(atk.position.x, vs.x + s.right.x * 0.45, flareU),
          0.11 + Math.sin(flareU * Math.PI) * 2.2,
          lerp(atk.position.z, vs.z + s.right.z * 0.45, flareU)
        );
        p.flare.rotation.set(flareU * 10, 0, flareU * 8);
      }

      setCam(
        ctx,
        s,
        atk.position.x + s.right.x * 2.6 - s.dir.x * 1.6,
        1.35,
        atk.position.z + s.right.z * 2.6 - s.dir.z * 1.6,
        lerp(atk.position.x, vs.x, 0.55),
        0.75,
        lerp(atk.position.z, vs.z, 0.55),
        42
      );
    } else if (t < 0.64) {
      // Phase 2: Red flare billows thick smoke -> 3 supersonic fighter jets roar overhead & drop bombs!
      const u = seg(t, 0.28, 0.64);
      p.smgLeft.group.visible = false;
      p.smgRight.group.visible = false;
      p.smgLeft.muzzleFlash.visible = false;
      p.smgRight.muzzleFlash.visible = false;

      p.flare.visible = true;
      p.flare.position.set(vs.x + s.right.x * 0.45, 0.11, vs.z + s.right.z * 0.45);

      s.acc1 += dt;
      if (s.acc1 > 0.032) {
        s.acc1 = 0;
        s.pos.set(p.flare.position.x, 0.25, p.flare.position.z);
        s.vel.set((nextRand(s) - 0.5) * 0.8, 2.4 + nextRand(s) * 1.6, (nextRand(s) - 0.5) * 0.8);
        ctx.vfx.spawnSmoke(s.pos, s.vel, 1.45, 0.95, "#dd2233");
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ff4455", 1.2, 0.35);
      }

      // 3 sleek fighter jets streak overhead in V-formation along s.dir
      const jetU = seg(u, 0.3, 1.0);
      if (jetU > 0) {
        fireOnce(s, "jets", () => ctx.playSfx("jet_flyby", 1.0));
        for (let i = 0; i < 3; i++) {
          const j = p.jets[i];
          j.visible = true;
          const along = lerp(-12, 13, jetU) + JET_OFFSETS[i][2];
          j.position.set(
            vs.x + s.dir.x * along + s.right.x * JET_OFFSETS[i][0],
            JET_OFFSETS[i][1],
            vs.z + s.dir.z * along + s.right.z * JET_OFFSETS[i][0]
          );
          j.rotation.set(0, s.yaw, 0);
        }

        // Release 4 bombs dropping diagonally down toward target zone!
        for (let i = 0; i < 4; i++) {
          const bU = seg(jetU, 0.38 + i * 0.09, 0.84 + i * 0.06);
          const bomb = p.bombs[i];
          if (bU > 0 && bU < 1) {
            bomb.visible = true;
            const spread = (i - 1.5) * 0.55;
            bomb.position.set(
              vs.x + s.dir.x * (spread - (1 - bU) * 2.2),
              lerp(4.2, 0.1, easeInCubic(bU)),
              vs.z + s.dir.z * (spread - (1 - bU) * 2.2)
            );
            bomb.rotation.set(0.35, s.yaw, 0);
          } else {
            bomb.visible = false;
          }
        }
      }

      // Camera pulls wide & cranes up to catch the supersonic flyby
      setCam(
        ctx,
        s,
        vs.x + s.right.x * 5.6 - s.dir.x * 2.8,
        lerp(2.2, 3.8, smoothstep(u)),
        vs.z + s.right.z * 5.6 - s.dir.z * 2.8,
        vs.x,
        lerp(0.8, 2.5, Math.sin(u * Math.PI)),
        vs.z,
        48
      );
    } else if (t < 0.88) {
      // Phase 3: ROARING CARPET-BOMBING EXPLOSION CHAIN!
      const u = seg(t, 0.64, 0.88);
      for (const j of p.jets) j.visible = false;
      for (const b of p.bombs) b.visible = false;
      p.flare.visible = false;

      fireOnce(s, "chain_sfx", () => {
        ctx.playSfx("explosion_chain", 1.0);
        ctx.camera.hitStop(0.08);
      });

      for (let i = 0; i < CARPET_BOMB_TIMES.length; i++) {
        if (u >= CARPET_BOMB_TIMES[i] && s.bombedCount <= i) {
          s.bombedCount = i + 1;
          const along = (i - 2) * 0.65;
          const side = (i % 2 === 0 ? 1 : -1) * 0.25;
          s.v1.set(vs.x + s.dir.x * along + s.right.x * side, 0.15, vs.z + s.dir.z * along + s.right.z * side);

          ctx.camera.addShake(0.45);
          ctx.vfx.flashLight(s.v1, "#ff7722", 12, 10, 0.4);
          ctx.vfx.spawnRing(s.v1, "#ff6611", 0.2, 3.0, 0.52);

          if (i === 2) {
            ctx.playSfx("explosion_big", 0.95);
            ctx.playSfx("shatter", 0.9);
            ctx.emitHud({ type: "screen_flash", color: "#ffbb55", opacity: 0.75, durationMs: 260 });
            shatterVictim(ctx, s, vs, 32, 5.5, "#ff7722");
            vic.visible = false;
          }

          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2;
            s.vel.set(Math.cos(a) * (1.8 + nextRand(s) * 2.5), 3.0 + nextRand(s) * 3.8, Math.sin(a) * (1.8 + nextRand(s) * 2.5));
            ctx.vfx.spawnFire(s.v1, s.vel, 1.85, 0.62, k % 2 === 0 ? "#ff6611" : "#ffbb22");
            ctx.vfx.spawnSmoke(s.v1, s.vel, 1.9, 1.05, "#2d2a2a");
          }
        }
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 5.2 - s.dir.x * 3.0,
        2.9,
        vs.z + s.right.z * 5.2 - s.dir.z * 3.0,
        vs.x,
        1.1,
        vs.z,
        46
      );
    } else {
      // Phase 4: Queen glides cleanly through embers onto victimStart
      const u = easeOutCubic(seg(t, 0.88, 1.0));
      vic.visible = false;
      atk.position.lerpVectors(s.approach, vs, u);
      atk.rotation.set(0, lerp(s.yaw, 0, u), 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.0 - s.dir.x * 2.4,
        2.3,
        vs.z + s.right.z * 4.0 - s.dir.z * 2.4,
        vs.x,
        0.65,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 10. QUEEN BLACK HOLE — Golden snap -> accretion singularity -> spaghettify -> collapse!
// ============================================================================
interface BlackHoleState extends BaseState {
  props: BlackHoleProps;
}

const queen_blackhole: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const props = createBlackHoleProps(ctx.three);
    ctx.sceneGroup.add(props.snapStar, props.singularity);
    ctx.state.s = { ...base, props } satisfies BlackHoleState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as BlackHoleState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;
    const p = s.props;
    const holeY = 2.35;

    if (t < 0.18) {
      // Phase 1: Golden Thanos-Snap flash!
      const u = seg(t, 0, 0.18);
      atk.position.set(ctx.attackerStart.x, easeOutCubic(u) * 0.65, ctx.attackerStart.z);
      atk.rotation.set(0, s.yaw, 0);

      if (u > 0.45) {
        fireOnce(s, "snap", () => {
          ctx.playSfx("blackhole_snap", 1.0);
          ctx.emitHud({ type: "screen_flash", color: "#ffe588", opacity: 0.82, durationMs: 280 });
          ctx.camera.hitStop(0.07);
          ctx.vfx.flashLight(atk.position, "#ffdd55", 12, 9, 0.4);
          ctx.vfx.spawnRing(atk.position, "#ffdd55", 0.15, 2.8, 0.45);
        });
        const snapU = seg(u, 0.45, 1.0);
        p.snapStar.visible = true;
        p.snapStar.position.set(atk.position.x + s.dir.x * 0.45, atk.position.y + 0.95, atk.position.z + s.dir.z * 0.45);
        p.snapStar.scale.setScalar(Math.sin(snapU * Math.PI) * 1.45 + 0.01);
        p.snapStar.rotation.z = snapU * Math.PI;
      }

      setCam(
        ctx,
        s,
        atk.position.x + s.right.x * 2.4 + s.dir.x * 1.6,
        1.15,
        atk.position.z + s.right.z * 2.4 + s.dir.z * 1.6,
        atk.position.x,
        0.95,
        atk.position.z,
        38
      );
      p.snapStar.lookAt(s.camPos);
    } else if (t < 0.76) {
      // Phase 2 & 3: Event horizon + swirling accretion disk -> SPAGHETTIFY victim into singularity!
      const u = seg(t, 0.18, 0.76);
      ctx.camera.setTimeScale(u > 0.35 ? 0.68 : 1.0);
      p.snapStar.visible = false;

      fireOnce(s, "warp", () => {
        ctx.playSfx("blackhole_warp", 1.0);
        ctx.emitHud({ type: "vignette", color: "#5511aa", intensity: 0.68, durationMs: 2600 });
        ctx.vfx.flashLight(vs, "#9944ff", 10, 9, 1.2);
      });

      p.singularity.visible = true;
      p.singularity.position.set(vs.x, holeY, vs.z);
      const grow = easeOutBack(Math.min(1, u * 3.0));
      p.singularity.scale.setScalar(grow * (1 + Math.sin(t * 24) * 0.04));
      p.diskInner.rotation.z = t * 9.5;
      p.diskOuter.rotation.z = -t * 6.0;
      p.lensRing.rotation.y = t * 5.0;

      // Victim lifts, stretches/spaghettifies vertically, and spirals into the black hole!
      const pull = easeInCubic(seg(u, 0.18, 0.96));
      const spiralAng = pull * Math.PI * 5;
      const spiralR = (1 - pull) * 0.45 * Math.sin(pull * Math.PI);
      vic.position.set(
        vs.x + Math.cos(spiralAng) * spiralR,
        lerp(0, holeY, pull),
        vs.z + Math.sin(spiralAng) * spiralR
      );
      const pinch = Math.max(0.06, 1 - pull * 0.88);
      const stretchY = pull < 0.78 ? 1 + pull * 3.1 : Math.max(0.05, (1 - (pull - 0.78) / 0.22) * 3.4);
      vic.scale.set(pinch, stretchY, pinch);
      vic.rotation.set(pull * 1.4, spiralAng * 1.6, Math.sin(spiralAng) * 0.4);
      if (u > 0.96) vic.visible = false;

      // Particles violently sucked inward from around the square!
      s.acc1 += dt;
      if (s.acc1 > 0.02) {
        s.acc1 = 0;
        const a = nextRand(s) * Math.PI * 2;
        const r = 1.6 + nextRand(s) * 1.6;
        const py = 0.15 + nextRand(s) * 3.4;
        s.pos.set(vs.x + Math.cos(a) * r, py, vs.z + Math.sin(a) * r);
        s.vel.set(vs.x - s.pos.x, holeY - py, vs.z - s.pos.z).normalize().multiplyScalar(4.8);
        // Add tangential swirl velocity
        s.vel.x += -Math.sin(a) * 2.2;
        s.vel.z += Math.cos(a) * 2.2;
        ctx.vfx.spawnSpark(s.pos, s.vel, nextRand(s) > 0.45 ? "#bb66ff" : "#ffaa44", 1.4, 0.48);
      }

      const orb = u * 2.3;
      setCam(
        ctx,
        s,
        vs.x + Math.cos(orb) * 4.4,
        1.55 + Math.sin(u * Math.PI) * 1.35,
        vs.z + Math.sin(orb) * 4.4,
        vs.x,
        holeY * 0.72,
        vs.z,
        lerp(42, 50, Math.sin(u * Math.PI))
      );
    } else if (t < 0.88) {
      // Phase 4: SINGULARITY PINCH & COLLAPSE SHOCKWAVE!
      const u = seg(t, 0.76, 0.88);
      ctx.camera.setTimeScale(1.0);
      vic.visible = false;

      if (u < 0.35) {
        const pinchScale = Math.max(0.05, 1 - (u / 0.35) * 0.92);
        p.singularity.scale.setScalar(pinchScale);
      } else {
        p.singularity.visible = false;
        fireOnce(s, "collapse", () => {
          ctx.playSfx("blackhole_collapse", 1.0);
          ctx.playSfx("shatter", 0.9);
          ctx.camera.hitStop(0.11);
          ctx.camera.addShake(0.72);
          ctx.emitHud({ type: "screen_flash", color: "#e6ccff", opacity: 0.86, durationMs: 320 });
          s.v1.set(vs.x, holeY, vs.z);
          ctx.vfx.flashLight(s.v1, "#bb66ff", 16, 12, 0.65);
          ctx.vfx.spawnRing(s.v1, "#cc77ff", 0.25, 5.2, 0.68);
          ctx.vfx.spawnRing(vs, "#ffaa44", 0.2, 4.4, 0.6);
          shatterVictim(ctx, s, s.v1, 36, 6.0, "#cc66ff");
        });
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.5 - s.dir.x * 2.2,
        2.3,
        vs.z + s.right.z * 4.5 - s.dir.z * 2.2,
        vs.x,
        1.5,
        vs.z,
        46
      );
    } else {
      // Phase 5: Queen descends smoothly onto victimStart
      const u = easeOutCubic(seg(t, 0.88, 1.0));
      p.singularity.visible = false;
      vic.visible = false;
      atk.position.set(
        lerp(ctx.attackerStart.x, vs.x, u),
        lerp(0.65, 0, u),
        lerp(ctx.attackerStart.z, vs.z, u)
      );
      atk.rotation.set(0, lerp(s.yaw, 0, u), 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.2,
        2.25,
        vs.z + s.right.z * 3.8 - s.dir.z * 2.2,
        vs.x,
        0.65,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 11. KING GOLDEN NUKE — Briefcase codes -> siren -> warhead -> MUSHROOM CLOUD!
// ============================================================================
interface GoldenNukeState extends BaseState {
  props: GoldenNukeProps;
}

const king_golden_nuke: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const props = createGoldenNukeProps(ctx.three);
    props.strobeGroup.position.copy(ctx.victimStart);
    props.mushroom.position.copy(ctx.victimStart);
    ctx.sceneGroup.add(
      props.briefcase,
      props.strobeGroup,
      props.warhead,
      props.mushroom
    );
    ctx.state.s = { ...base, props } satisfies GoldenNukeState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as GoldenNukeState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;
    const p = s.props;

    if (t < 0.24) {
      // Phase 1: King opens gleaming golden tactical briefcase & punches launch codes!
      const u = seg(t, 0, 0.24);
      atk.position.copy(ctx.attackerStart);
      atk.rotation.set(0, s.yaw, 0);

      p.briefcase.visible = true;
      p.briefcase.position.set(
        ctx.attackerStart.x + s.dir.x * 0.68,
        0.52,
        ctx.attackerStart.z + s.dir.z * 0.68
      );
      p.briefcase.rotation.set(0, s.yaw + Math.PI, 0);
      // Flip lid open cleanly
      p.lidPivot.rotation.x = -easeOutBack(Math.min(1, u * 2.4)) * 1.65;

      // 3 crisp launch-code beeps + keypad flash
      if (u > 0.36) {
        fireOnce(s, "beep1", () => {
          ctx.playSfx("briefcase_beep", 0.9);
          ctx.vfx.flashLight(p.briefcase.position, "#ffdd44", 5, 5, 0.2);
        });
      }
      if (u > 0.58) {
        fireOnce(s, "beep2", () => ctx.playSfx("briefcase_beep", 0.95));
      }
      if (u > 0.8) {
        fireOnce(s, "beep3", () => {
          ctx.playSfx("briefcase_beep", 1.0);
          p.keypadMat.color.setHex(0xff2222);
        });
      }

      setCam(
        ctx,
        s,
        ctx.attackerStart.x + s.right.x * 2.0 + s.dir.x * 1.45,
        1.25,
        ctx.attackerStart.z + s.right.z * 2.0 + s.dir.z * 1.45,
        p.briefcase.position.x,
        0.65,
        p.briefcase.position.z,
        36
      );
    } else if (t < 0.4) {
      // Phase 2: Warning siren & pulsing red/gold strobes on victim square!
      const u = seg(t, 0.24, 0.4);
      p.briefcase.visible = u < 0.25;

      fireOnce(s, "siren", () => {
        ctx.playSfx("nuke_siren", 1.0);
        ctx.emitHud({ type: "vignette", color: "#ff2200", intensity: 0.65, durationMs: 1200 });
      });

      p.strobeGroup.visible = true;
      const pulse = 0.5 + 0.5 * Math.sin(t * 42);
      p.strobeMat.color.setHex(pulse > 0.5 ? 0xff2222 : 0xffcc22);
      p.strobeMat.opacity = 0.45 + pulse * 0.55;
      p.strobeGroup.scale.setScalar(0.95 + pulse * 0.25);
      p.strobeGroup.rotation.y = t * 5;

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.8 - s.dir.x * 3.0,
        lerp(2.2, 3.6, u),
        vs.z + s.right.z * 4.8 - s.dir.z * 3.0,
        vs.x,
        lerp(0.6, 5.5, u),
        vs.z,
        48
      );
    } else if (t < 0.55) {
      // Phase 3: GLEAMING GOLDEN WARHEAD PLUNGES FROM ORBIT!
      const u = easeInCubic(seg(t, 0.4, 0.55));
      fireOnce(s, "drop_whoosh", () => ctx.playSfx("whoosh", 1.0));

      p.strobeGroup.visible = true;
      p.warhead.visible = true;
      const wy = lerp(21.0, 0.45, u);
      p.warhead.position.set(vs.x, wy, vs.z);
      p.warhead.rotation.y = t * 8;

      s.acc1 += dt;
      if (s.acc1 > 0.018) {
        s.acc1 = 0;
        s.pos.set(vs.x, wy + 0.9, vs.z);
        s.vel.set((nextRand(s) - 0.5) * 1.2, 3.5, (nextRand(s) - 0.5) * 1.2);
        ctx.vfx.spawnFire(s.pos, s.vel, 1.65, 0.42, "#ffbb22");
        ctx.vfx.spawnSmoke(s.pos, s.vel, 1.8, 0.85, "#dddddd");
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 5.6 - s.dir.x * 3.4,
        3.2,
        vs.z + s.right.z * 5.6 - s.dir.z * 3.4,
        vs.x,
        Math.min(wy, 10),
        vs.z,
        lerp(48, 38, u)
      );
    } else if (t < 0.91) {
      // Phase 4: NUCLEAR DETONATION + TOWERING 3D MUSHROOM CLOUD + BOARD-WIDE GOLDEN SHOCKWAVE!
      const u = seg(t, 0.55, 0.91);
      p.warhead.visible = false;
      p.strobeGroup.visible = false;

      fireOnce(s, "detonate", () => {
        ctx.playSfx("nuke_detonate", 1.0);
        ctx.playSfx("shatter", 0.95);
        ctx.camera.hitStop(0.14);
        ctx.camera.addShake(0.95);
        ctx.emitHud({ type: "screen_flash", color: "#fff8dc", opacity: 0.96, durationMs: 680 });
        ctx.vfx.flashLight(vs, "#ffe488", 24, 18, 1.8);
        // Colossal board-wide expanding golden shockwave rings!
        ctx.vfx.spawnRing(vs, "#ffdd44", 0.35, 9.6, 1.25);
        ctx.vfx.spawnRing(vs, "#ff7711", 0.25, 7.2, 0.95);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.2, 5.4, 0.65);
        shatterVictim(ctx, s, vs, 40, 6.8, "#ffdd44");
        vic.visible = false;
      });

      if (u < 0.45) {
        ctx.camera.addShake(0.32 * (1 - u / 0.45));
      }

      // Towering procedural 3D volumetric mushroom cloud blooms skyward!
      p.mushroom.visible = true;
      const bloom = easeOutExpo(Math.min(1, u * 2.1));
      const fadeOut = u > 0.78 ? Math.max(0.05, 1 - (u - 0.78) / 0.22) : 1;
      p.mushroom.scale.set(
        (0.35 + bloom * 1.15) * fadeOut,
        (0.2 + bloom * 1.38) * fadeOut,
        (0.35 + bloom * 1.15) * fadeOut
      );
      p.mushroomCap.rotation.y = u * 1.4;
      p.mushroomStem.rotation.y = -u * 0.9;

      // Wilson condensation ring rises & expands mid-stem
      const condU = clamp01(u * 1.4);
      p.condensationRing.position.y = lerp(1.2, 2.8, condU);
      p.condensationRing.scale.setScalar(0.6 + condU * 1.35);

      // Continuous roaring embers & smoke around base + cap
      s.acc1 += dt;
      if (s.acc1 > 0.032 && u < 0.8) {
        s.acc1 = 0;
        const a = nextRand(s) * Math.PI * 2;
        const r = 0.6 + nextRand(s) * 1.6;
        s.pos.set(vs.x + Math.cos(a) * r, 0.3, vs.z + Math.sin(a) * r);
        s.vel.set(Math.cos(a) * 2.2, 3.2 + nextRand(s) * 3.0, Math.sin(a) * 2.2);
        ctx.vfx.spawnFire(s.pos, s.vel, 1.9, 0.65, "#ff8811");
        ctx.vfx.spawnSmoke(s.pos, s.vel, 2.2, 1.15, "#3e322c");
      }

      // Grand wide orbital camera showcasing the towering mushroom cloud across the entire 8x8 board!
      const orb = u * 1.15;
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(orb) - s.dir.x * Math.sin(orb)) * 8.4,
        3.9 + Math.sin(u * Math.PI) * 1.6,
        vs.z + (s.right.z * Math.cos(orb) - s.dir.z * Math.sin(orb)) * 8.4,
        vs.x,
        2.3,
        vs.z,
        50
      );
    } else {
      // Phase 5: Cloud clears as King steps regally onto victimStart
      const u = easeOutCubic(seg(t, 0.91, 1.0));
      p.mushroom.visible = false;
      vic.visible = false;
      atk.position.lerpVectors(ctx.attackerStart, vs, u);
      atk.rotation.set(0, lerp(s.yaw, 0, u), 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.4 - s.dir.x * 2.6,
        2.5,
        vs.z + s.right.z * 4.4 - s.dir.z * 2.6,
        vs.x,
        0.75,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 12. KING BANHAMMER — Heavenly golden hammer -> wind-up -> SLAM + golden seal!
// ============================================================================
interface BanHammerState extends BaseState {
  props: BanHammerProps;
}

const king_banhammer: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const props = createBanHammerProps(ctx.three);
    props.seal.position.copy(ctx.victimStart);
    ctx.sceneGroup.add(props.hammer, props.seal);
    ctx.state.s = { ...base, props } satisfies BanHammerState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as BanHammerState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;
    const p = s.props;

    // Stand striking distance so the 2.28-unit Ban-Hammer head lands dead-center on victim!
    const strikeX = vs.x - s.dir.x * 2.25;
    const strikeZ = vs.z - s.dir.z * 2.25;

    if (t < 0.28) {
      // Phase 1: Colossal golden Ban-Hammer descends from the heavens into King's grasp!
      const u = easeOutCubic(seg(t, 0, 0.28));
      fireOnce(s, "summon", () => {
        ctx.playSfx("promotion_beam", 0.9);
        ctx.vfx.flashLight(ctx.attackerStart, "#ffdd55", 9, 8, 0.7);
      });

      atk.position.set(lerp(ctx.attackerStart.x, strikeX, u), 0, lerp(ctx.attackerStart.z, strikeZ, u));
      atk.rotation.set(0, s.yaw, 0);

      p.hammer.visible = true;
      p.hammer.position.set(atk.position.x + s.right.x * 0.35, lerp(8.5, 0.65, u), atk.position.z + s.right.z * 0.35);
      p.hammer.rotation.set(0, s.yaw + (1 - u) * Math.PI * 2, 0);
      p.hammer.scale.setScalar(0.7 + u * 0.42);

      s.acc1 += dt;
      if (s.acc1 > 0.03) {
        s.acc1 = 0;
        s.pos.set(p.hammer.position.x, p.hammer.position.y + 1.4, p.hammer.position.z);
        s.vel.set((nextRand(s) - 0.5) * 2.0, -1.5, (nextRand(s) - 0.5) * 2.0);
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffe066", 1.5, 0.45);
      }

      setCam(
        ctx,
        s,
        atk.position.x + s.right.x * 3.4 + s.dir.x * 1.4,
        1.25,
        atk.position.z + s.right.z * 3.4 + s.dir.z * 1.4,
        atk.position.x,
        1.55,
        atk.position.z,
        44
      );
    } else if (t < 0.48) {
      // Phase 2: Dramatic slow-mo wind-up tilting colossal Ban-Hammer far back!
      const u = smoothstep(seg(t, 0.28, 0.48));
      ctx.camera.setTimeScale(0.55);
      fireOnce(s, "windup", () => ctx.playSfx("whoosh", 0.9));

      atk.position.set(strikeX, 0, strikeZ);
      atk.rotation.set(-u * 0.28, s.yaw, 0);

      p.hammer.position.set(strikeX, 0.45, strikeZ);
      p.hammer.rotation.order = "YXZ";
      p.hammer.rotation.set(-u * 1.25, s.yaw, 0); // tilted far back
      p.hammer.scale.setScalar(1.12);

      s.acc1 += dt;
      if (s.acc1 > 0.025) {
        s.acc1 = 0;
        s.pos.set(strikeX - s.dir.x * 1.6, 2.4, strikeZ - s.dir.z * 1.6);
        s.vel.set((nextRand(s) - 0.5) * 1.6, 1.5, (nextRand(s) - 0.5) * 1.6);
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffee77", 1.5, 0.4);
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.2 - s.dir.x * 0.8,
        1.65 + u * 0.65,
        vs.z + s.right.z * 4.2 - s.dir.z * 0.8,
        lerp(strikeX, vs.x, 0.45),
        1.45,
        lerp(strikeZ, vs.z, 0.45),
        44
      );
    } else if (t < 0.57) {
      // Phase 3: BLAZING DOWNWARD SLAM!
      const u = easeInCubic(seg(t, 0.48, 0.57));
      ctx.camera.setTimeScale(1.0);

      atk.rotation.set(lerp(-0.28, 0.35, u), s.yaw, 0);
      p.hammer.position.set(strikeX, 0.45, strikeZ);
      p.hammer.rotation.order = "YXZ";
      p.hammer.rotation.set(lerp(-1.25, Math.PI * 0.49, u), s.yaw, 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.0 - s.dir.x * 0.9,
        lerp(2.3, 1.15, u),
        vs.z + s.right.z * 4.0 - s.dir.z * 0.9,
        vs.x,
        0.75,
        vs.z,
        lerp(44, 38, u)
      );
    } else if (t < 0.86) {
      // Phase 4: EARTH-SHATTERING BAN-SLAM + PAPER-THIN FLATTEN + GOLDEN ROYAL SEAL!
      const u = seg(t, 0.57, 0.86);

      fireOnce(s, "ban_slam", () => {
        ctx.playSfx("banhammer_slam", 1.0);
        ctx.playSfx("explosion_big", 0.85);
        ctx.camera.hitStop(0.13);
        ctx.camera.addShake(0.88);
        ctx.emitHud({ type: "screen_flash", color: "#ffe577", opacity: 0.84, durationMs: 320 });
        ctx.vfx.flashLight(vs, "#ffdd44", 16, 12, 0.8);
        ctx.vfx.spawnRing(vs, "#ffdd44", 0.3, 5.2, 0.72);
        ctx.vfx.spawnRing(vs, "#ff4433", 0.2, 3.4, 0.52);
        shatterVictim(ctx, s, vs, 28, 5.2, "#ffdd55");
        p.seal.visible = true;
      });

      // Victim pancaked paper-thin right under the hammer head, then obliterated
      if (u < 0.52) {
        vic.position.set(vs.x, 0.01, vs.z);
        vic.scale.set(1.95, 0.04, 1.95);
      } else {
        fireOnce(s, "ban_vanish", () => {
          ctx.playSfx("shatter", 0.85);
          vic.visible = false;
        });
      }

      // Golden royal seal stamps crisp & glowing onto board tile
      p.seal.scale.setScalar(easeOutExpo(Math.min(1, u * 3.5)) * 1.15);
      p.seal.rotation.y = u * 0.35;
      p.sealMat.opacity = lerp(0.95, 0.5, u);

      // Hammer lifts cleanly after resting on impact
      const lift = seg(u, 0.45, 1.0);
      p.hammer.rotation.set(lerp(Math.PI * 0.49, -0.15, easeOutCubic(lift)), s.yaw, 0);
      p.hammer.scale.setScalar(Math.max(0.01, 1.12 * (1 - seg(u, 0.7, 1.0))));

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.2 - s.dir.x * 1.5,
        1.25 + u * 1.0,
        vs.z + s.right.z * 4.2 - s.dir.z * 1.5,
        vs.x,
        0.6,
        vs.z,
        44
      );
    } else {
      const u = easeOutCubic(seg(t, 0.86, 1.0));
      p.hammer.visible = false;
      vic.visible = false;
      atk.position.set(lerp(strikeX, vs.x, u), 0, lerp(strikeZ, vs.z, u));
      atk.rotation.set(0, lerp(s.yaw, 0, u), 0);
      p.sealMat.opacity = Math.max(0, 0.5 * (1 - u));

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.1,
        2.3,
        vs.z + s.right.z * 3.8 - s.dir.z * 2.1,
        vs.x,
        0.65,
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 13. SPECIAL CHECKMATE — 270° slow-mo orbit -> final strike -> Crown pops & bounces!
// ============================================================================
interface CheckmateState extends BaseState {
  props: CheckmateProps;
  crownPos: THREE.Vector3;
  crownVel: THREE.Vector3;
  crownRot: THREE.Vector3;
  crownRotVel: THREE.Vector3;
  bounces: number;
}

const special_checkmate: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const props = createCheckmateProps(ctx.three);
    ctx.sceneGroup.add(props.crown, props.strikeBurst);
    ctx.state.s = {
      ...base,
      props,
      crownPos: new ctx.three.Vector3(),
      crownVel: new ctx.three.Vector3(),
      crownRot: new ctx.three.Vector3(),
      crownRotVel: new ctx.three.Vector3(),
      bounces: 0,
    } satisfies CheckmateState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as CheckmateState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;
    const p = s.props;

    if (t < 0.34) {
      // Phase 1: Dramatic slow-mo 270° orbit around the doomed King!
      const u = seg(t, 0, 0.34);
      ctx.camera.setTimeScale(0.45);
      fireOnce(s, "omen", () => {
        ctx.emitHud({ type: "vignette", color: "#aa1122", intensity: 0.55, durationMs: 2400 });
        ctx.vfx.flashLight(vs, "#ffaa33", 6, 7, 1.2);
      });

      const orbitAng = s.yaw + Math.PI * 0.3 + u * Math.PI * 1.5; // full 270° sweep!
      const rad = lerp(3.4, 2.75, u);
      setCam(
        ctx,
        s,
        vs.x + Math.cos(orbitAng) * rad,
        1.15 + Math.sin(u * Math.PI) * 0.55,
        vs.z + Math.sin(orbitAng) * rad,
        vs.x,
        0.85,
        vs.z,
        36
      );

      // Ominous golden embers drifting up around doomed King
      s.acc1 += dt;
      if (s.acc1 > 0.04) {
        s.acc1 = 0;
        const a = nextRand(s) * Math.PI * 2;
        s.pos.set(vs.x + Math.cos(a) * 0.65, 0.1, vs.z + Math.sin(a) * 0.65);
        s.vel.set(0, 1.4 + nextRand(s) * 1.2, 0);
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffbb44", 1.15, 0.65);
      }
    } else if (t < 0.5) {
      // Phase 2: Decisive attacker lunge toward doomed King!
      const u = easeInCubic(seg(t, 0.34, 0.5));
      ctx.camera.setTimeScale(0.75);
      fireOnce(s, "lunge", () => {
        ctx.playSfx("whoosh", 1.0);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffdd77" });
      });

      atk.position.set(
        lerp(ctx.attackerStart.x, vs.x - s.dir.x * 0.55, u),
        Math.sin(u * Math.PI) * 1.15,
        lerp(ctx.attackerStart.z, vs.z - s.dir.z * 0.55, u)
      );
      atk.rotation.set(0.32, s.yaw, 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.5 - s.dir.x * 1.2,
        1.25,
        vs.z + s.right.z * 3.5 - s.dir.z * 1.2,
        lerp(atk.position.x, vs.x, 0.5),
        0.85,
        lerp(atk.position.z, vs.z, 0.5),
        38
      );
    } else {
      // Phase 3 & 4: DEVASTATING FINAL STRIKE -> KING'S CROWN POPS OFF & CLATTERS ACROSS TILES!
      const u = seg(t, 0.5, 1.0);
      ctx.camera.setTimeScale(u < 0.72 ? 0.52 : 1.0);

      fireOnce(s, "final_blow", () => {
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.playSfx("explosion_big", 1.0);
        ctx.playSfx("shatter", 1.0);
        ctx.playSfx("crown_pop", 1.0);
        ctx.camera.hitStop(0.14);
        ctx.camera.addShake(0.78);
        ctx.emitHud({ type: "screen_flash", color: "#fff2cc", opacity: 0.85, durationMs: 360 });
        ctx.vfx.flashLight(vs, "#ffdd55", 16, 12, 0.85);
        ctx.vfx.spawnRing(vs, "#ffdd55", 0.25, 4.8, 0.75);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.15, 3.0, 0.48);
        shatterVictim(ctx, s, vs, 40, 5.4, "#ffdd55");

        // Launch 3D King's crown popping off the King's head!
        p.crown.visible = true;
        s.crownPos.set(vs.x, 1.38, vs.z);
        // Aim crown bounce toward board center so it clatters dramatically across visible tiles
        const toCenterX = -vs.x * 0.35 + s.dir.x * 1.65 + s.right.x * 0.75;
        const toCenterZ = -vs.z * 0.35 + s.dir.z * 1.65 + s.right.z * 0.75;
        s.crownVel.set(toCenterX, 4.6, toCenterZ);
        s.crownRot.set(0, 0, 0);
        s.crownRotVel.set(7.5, 5.2, 6.4);
        vic.visible = false;
      });

      if (u > 0.35) {
        fireOnce(s, "victory", () => ctx.playSfx("victory_chord", 0.95));
      }

      // Radiant strike burst fades quickly
      p.strikeBurst.visible = u < 0.18;
      if (p.strikeBurst.visible) {
        const bu = u / 0.18;
        p.strikeBurst.position.set(vs.x, 0.75, vs.z);
        p.strikeBurst.scale.setScalar(0.5 + easeOutExpo(bu) * 1.8);
        p.strikeBurst.rotation.y = bu * 2.5;
      }

      // Attacker settles victoriously on victimStart
      const settle = easeOutCubic(seg(u, 0, 0.3));
      atk.position.set(lerp(vs.x - s.dir.x * 0.55, vs.x, settle), 0, lerp(vs.z - s.dir.z * 0.55, vs.z, settle));
      atk.rotation.set(0, lerp(s.yaw, 0, settle), 0);

      // Physics simulation for bouncing/clattering King's Crown (zero allocations!)
      const stepDt = Math.min(dt, 0.05);
      s.crownVel.y -= 11.8 * stepDt;
      s.crownPos.addScaledVector(s.crownVel, stepDt);
      s.crownRot.addScaledVector(s.crownRotVel, stepDt);

      if (s.crownPos.y <= 0.14) {
        s.crownPos.y = 0.14;
        if (Math.abs(s.crownVel.y) > 0.65) {
          s.crownVel.y = -s.crownVel.y * 0.48;
          s.crownVel.x *= 0.68;
          s.crownVel.z *= 0.68;
          s.crownRotVel.multiplyScalar(0.62);
          s.bounces++;
          if (s.bounces <= 3) {
            ctx.playSfx("crown_pop", Math.max(0.3, 0.72 - s.bounces * 0.18));
            ctx.vfx.spawnRing(s.crownPos, "#ffdd66", 0.08, 0.65, 0.32);
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2;
              s.vel.set(Math.cos(a) * 1.4, 1.2 + nextRand(s) * 0.8, Math.sin(a) * 1.4);
              ctx.vfx.spawnSpark(s.crownPos, s.vel, "#ffe477", 1.0, 0.35);
            }
          }
        } else {
          // Crown settles tilted poignantly on the board
          s.crownVel.set(0, 0, 0);
          s.crownRotVel.multiplyScalar(0.82);
          s.crownRot.x = lerp(s.crownRot.x, 1.12, stepDt * 6);
        }
      }

      p.crown.position.copy(s.crownPos);
      p.crown.rotation.set(s.crownRot.x, s.crownRot.y, s.crownRot.z);

      // Low poignant camera tracking the bouncing crown across the board tiles!
      const trackBlend = smoothstep(seg(u, 0.08, 0.65));
      const lookX = lerp(vs.x, s.crownPos.x, trackBlend * 0.8);
      const lookY = lerp(0.8, Math.max(0.24, s.crownPos.y), trackBlend);
      const lookZ = lerp(vs.z, s.crownPos.z, trackBlend * 0.8);

      setCam(
        ctx,
        s,
        lookX + s.right.x * 2.5 - s.dir.x * 1.9,
        lerp(1.4, 0.78, trackBlend),
        lookZ + s.right.z * 2.5 - s.dir.z * 1.9,
        lookX,
        lookY,
        lookZ,
        lerp(40, 34, trackBlend)
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 14. SPECIAL PROMOTION — Light pillar -> levitate & spin -> radiant burst -> hero landing!
// ============================================================================
interface PromotionState extends BaseState {
  props: PromotionProps;
}

const special_promotion: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const props = createPromotionProps(ctx.three);
    props.beamGroup.position.copy(ctx.victimStart);
    props.burstSphere.position.set(ctx.victimStart.x, 2.35, ctx.victimStart.z);
    ctx.sceneGroup.add(props.beamGroup, props.burstSphere, props.heroHalo);
    for (const r of props.rings) ctx.sceneGroup.add(r);
    ctx.state.s = { ...base, props } satisfies PromotionState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as PromotionState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;
    const p = s.props;

    // If promotion also captured a piece on victimStart, clear victimMesh cleanly
    const distinctVictim = vic !== atk;

    if (t < 0.22) {
      // Phase 1: Glide onto promotion square + vertical golden beam descends from heaven!
      const u = easeOutCubic(seg(t, 0, 0.22));
      fireOnce(s, "beam_drop", () => {
        ctx.playSfx("promotion_beam", 1.0);
        ctx.vfx.flashLight(vs, "#ffe077", 10, 9, 1.2);
        ctx.vfx.spawnRing(vs, "#ffdd55", 0.2, 2.8, 0.6);
        if (distinctVictim) {
          shatterVictim(ctx, s, vs, 16, 3.8, "#ffdd55");
          vic.visible = false;
        }
      });

      atk.position.lerpVectors(ctx.attackerStart, vs, u);
      atk.rotation.set(0, 0, 0);

      p.beamGroup.visible = true;
      p.beamOuter.scale.set(u * 1.1, 1, u * 1.1);
      p.beamCore.scale.set(u * 1.1, 1, u * 1.1);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.4 - s.dir.x * 2.2,
        1.15,
        vs.z + s.right.z * 3.4 - s.dir.z * 2.2,
        vs.x,
        0.95,
        vs.z,
        42
      );
    } else if (t < 0.62) {
      // Phase 2: Pawn levitates & spins rapidly inside rising concentric energy rings!
      const u = seg(t, 0.22, 0.62);
      if (distinctVictim) vic.visible = false;

      const liftY = easeOutCubic(u) * 2.35;
      const spin = easeInCubic(u) * Math.PI * 12;
      atk.position.set(vs.x, liftY, vs.z);
      atk.rotation.set(0, spin, 0);
      atk.scale.setScalar(1 + u * 0.16);

      p.beamGroup.visible = true;
      const pulse = 1 + Math.sin(t * 28) * 0.12;
      p.beamOuter.scale.set(pulse, 1, pulse);
      p.beamCore.scale.set(pulse * 1.2, 1, pulse * 1.2);

      // 5 rising concentric energy rings spiraling up around the pawn
      for (let i = 0; i < p.rings.length; i++) {
        const ring = p.rings[i];
        ring.visible = true;
        const phase = (u * 2.4 + i / p.rings.length) % 1;
        ring.position.set(vs.x, phase * 3.4, vs.z);
        const rScale = 0.75 + Math.sin(phase * Math.PI) * 0.65;
        ring.scale.setScalar(rScale);
      }

      // Spiraling golden ascension sparks
      s.acc1 += dt;
      if (s.acc1 > 0.024) {
        s.acc1 = 0;
        const a = t * 14 + nextRand(s) * Math.PI * 2;
        s.pos.set(vs.x + Math.cos(a) * 0.62, 0.15 + nextRand(s) * 1.2, vs.z + Math.sin(a) * 0.62);
        s.vel.set(-Math.sin(a) * 1.2, 3.6 + nextRand(s) * 2.2, Math.cos(a) * 1.2);
        ctx.vfx.spawnSpark(s.pos, s.vel, nextRand(s) > 0.35 ? "#ffdd55" : "#ffffff", 1.4, 0.55);
      }

      const orb = u * Math.PI * 1.25;
      setCam(
        ctx,
        s,
        vs.x + Math.cos(orb) * 3.5,
        1.05 + liftY * 0.45,
        vs.z + Math.sin(orb) * 3.5,
        vs.x,
        liftY + 0.45,
        vs.z,
        lerp(42, 36, u)
      );
    } else if (t < 0.74) {
      // Phase 3: RADIANT TRANSFORMATION BURST!
      const u = seg(t, 0.62, 0.74);
      ctx.camera.setTimeScale(u < 0.5 ? 0.45 : 1.0);

      fireOnce(s, "promo_burst", () => {
        ctx.playSfx("promotion_burst", 1.0);
        ctx.camera.hitStop(0.1);
        ctx.camera.addShake(0.45);
        ctx.emitHud({ type: "screen_flash", color: "#fff8dd", opacity: 0.9, durationMs: 420 });
        s.v1.set(vs.x, 2.35, vs.z);
        ctx.vfx.flashLight(s.v1, "#ffee88", 18, 12, 0.75);
        ctx.vfx.spawnRing(s.v1, "#ffdd55", 0.2, 4.2, 0.62);
        ctx.vfx.spawnRing(s.v1, "#ffffff", 0.15, 2.8, 0.42);
        for (let i = 0; i < 32; i++) {
          const a = nextRand(s) * Math.PI * 2;
          const elev = (nextRand(s) - 0.35) * 4.5;
          s.vel.set(Math.cos(a) * 4.8, elev, Math.sin(a) * 4.8);
          ctx.vfx.spawnSpark(s.v1, s.vel, i % 2 === 0 ? "#ffe466" : "#ffffff", 1.65, 0.65);
        }
      });

      for (const r of p.rings) r.visible = false;
      p.burstSphere.visible = true;
      p.burstSphere.scale.setScalar(0.3 + Math.sin(u * Math.PI) * 3.2);

      atk.position.set(vs.x, 2.35, vs.z);
      atk.rotation.set(0, 0, 0);
      atk.scale.setScalar(1.22);

      p.heroHalo.visible = true;
      p.heroHalo.position.set(vs.x, 3.65, vs.z);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.0,
        2.1,
        vs.z + s.right.z * 3.8 - s.dir.z * 2.0,
        vs.x,
        2.25,
        vs.z,
        44
      );
    } else {
      // Phase 4: SUPERHERO LANDING IMPACT + RADIANT SETTLE!
      const u = seg(t, 0.74, 1.0);
      ctx.camera.setTimeScale(1.0);
      p.burstSphere.visible = false;

      const dropU = easeInCubic(seg(u, 0, 0.32));
      const postLand = seg(u, 0.32, 1.0);

      if (u < 0.32) {
        atk.position.set(vs.x, lerp(2.35, 0, dropU), vs.z);
        atk.scale.set(0.92, 1.24, 0.92);
      } else {
        fireOnce(s, "hero_land", () => {
          ctx.playSfx("suplex_slam", 0.72);
          ctx.playSfx("victory_chord", 0.75);
          ctx.camera.addShake(0.42);
          ctx.vfx.flashLight(vs, "#ffdd55", 12, 10, 0.55);
          ctx.vfx.spawnRing(vs, "#ffdd55", 0.25, 4.4, 0.65);
          ctx.vfx.spawnRing(vs, "#ffffff", 0.15, 2.6, 0.42);
          for (let i = 0; i < 20; i++) {
            const a = (i / 20) * Math.PI * 2;
            s.pos.set(vs.x + Math.cos(a) * 0.35, 0.12, vs.z + Math.sin(a) * 0.35);
            s.vel.set(Math.cos(a) * 4.2, 1.4 + nextRand(s) * 1.8, Math.sin(a) * 4.2);
            ctx.vfx.spawnSpark(s.pos, s.vel, "#ffe466", 1.4, 0.5);
          }
        });

        atk.position.set(vs.x, 0, vs.z);
        // Subtle heroic squash-and-stretch settle
        const bounce = Math.sin(Math.min(1, postLand * 2.2) * Math.PI) * 0.16;
        atk.scale.set(1 + bounce, 1 - bounce, 1 + bounce);
      }

      atk.rotation.set(0, 0, 0);

      // Beam & halo gracefully fade away
      const fade = Math.max(0.01, 1 - postLand * 1.4);
      p.beamGroup.visible = postLand < 0.72;
      p.beamOuter.scale.set(fade, 1, fade);
      p.beamCore.scale.set(fade, 1, fade);
      p.heroHalo.visible = postLand < 0.8;
      p.heroHalo.position.set(vs.x, atk.position.y + 1.32, vs.z);
      p.heroHalo.scale.setScalar(1 + postLand * 0.6);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.4 - s.dir.x * 2.2,
        lerp(1.45, 2.15, smoothstep(postLand)),
        vs.z + s.right.z * 3.4 - s.dir.z * 2.2,
        vs.x,
        lerp(1.2, 0.75, smoothstep(u)),
        vs.z,
        42
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// EXPORT PACK B REGISTRY (ALL 14 ANIMATIONS)
// ============================================================================
export const PACK_B_ANIMATIONS: Partial<Record<KillId, KillAnimationModule>> = {
  knight_suplex,
  knight_uppercut,
  knight_shotgun,
  knight_roundhouse,
  bishop_360_noscope,
  bishop_720_quickscope,
  queen_anime_slash,
  queen_orbital_laser,
  queen_airstrike,
  queen_blackhole,
  king_golden_nuke,
  king_banhammer,
  special_checkmate,
  special_promotion,
};
