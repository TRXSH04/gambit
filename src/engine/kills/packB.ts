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
    const elev = 0.28 + nextRand(s) * 1.05;
    const spd = power * (0.48 + nextRand(s) * 0.95);
    s.pos.set(
      center.x + (nextRand(s) - 0.5) * 0.55,
      center.y + 0.18 + nextRand(s) * 0.85,
      center.z + (nextRand(s) - 0.5) * 0.55
    );
    s.vel.set(Math.cos(a) * spd, elev * spd * 1.2, Math.sin(a) * spd);
    ctx.vfx.spawnShard(
      s.pos,
      s.vel,
      i % 3 === 0 ? accentColor : s.victimHex,
      1.05 + nextRand(s) * 1.15,
      1.15 + nextRand(s) * 0.95
    );
  }
  const sparkCount = Math.floor(shardCount * 0.85);
  for (let i = 0; i < sparkCount; i++) {
    const a = nextRand(s) * Math.PI * 2;
    const spd = power * (0.65 + nextRand(s) * 1.35);
    s.pos.set(center.x, center.y + 0.45, center.z);
    s.vel.set(Math.cos(a) * spd, (0.35 + nextRand(s) * 1.1) * spd, Math.sin(a) * spd);
    ctx.vfx.spawnSpark(
      s.pos,
      s.vel,
      i % 4 === 0 ? "#ffffff" : accentColor,
      1.35 + nextRand(s) * 1.15,
      0.5 + nextRand(s) * 0.55
    );
  }
}

function baseCleanup(ctx: KillAnimationContext): void {
  ctx.camera.setTimeScale(1);
  ctx.camera.setRoll?.(0);
  ctx.setMood?.("neutral", 0);
  ctx.emitHud({ type: "speed_lines", active: false });
  ctx.attackerMesh.visible = true;
  ctx.attackerMesh.scale.set(1, 1, 1);
  ctx.attackerMesh.rotation.set(0, 0, 0);
}

const JET_OFFSETS: readonly [number, number, number][] = [
  [0, 4.3, 0],
  [-1.85, 4.65, -1.35],
  [1.85, 4.65, -1.35],
];

const CARPET_BOMB_TIMES: readonly number[] = [0.0, 0.16, 0.32, 0.48, 0.64];

// ============================================================================
// 1. KNIGHT SUPLEX — Blazing drift -> sky-high 360° Dutch-tilt suplex -> SUPLEX CITY!
// ============================================================================
interface SuplexState extends BaseState {
  flames: THREE.Group;
  crack: THREE.Group;
}

const knight_suplex: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const flames = createFlameAura(ctx.three, 0xffff66, 0xff4400);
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

    if (t < 0.22) {
      // Phase 1: Inferno takeover + blazing flaming hoof drift around victim
      const u = seg(t, 0, 0.22);
      fireOnce(s, "ignite", () => {
        ctx.setMood?.("inferno", 0.92);
        ctx.playSfx("whoosh", 1.0);
        ctx.camera.punchFov?.(-6);
        ctx.vfx.flashLight(ctx.attackerStart, "#ff6611", 10, 9, 0.45);
      });
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(lerp(0.04, 0.18, u));

      const startAngle = Math.atan2(ctx.attackerStart.z - vs.z, ctx.attackerStart.x - vs.x);
      const angle = startAngle + easeOutCubic(u) * Math.PI * 1.15;
      const rad = lerp(Math.max(1.5, Math.min(s.dist, 2.8)), 1.32, u);
      atk.position.set(vs.x + Math.cos(angle) * rad, Math.sin(u * Math.PI * 5) * 0.12, vs.z + Math.sin(angle) * rad);
      atk.rotation.set(0, -angle + Math.PI, -0.34);

      s.flames.visible = true;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(1.05 + Math.sin(t * 54) * 0.18);

      s.acc1 += dt;
      if (s.acc1 > 0.016) {
        s.acc1 = 0;
        s.pos.set(atk.position.x, 0.14, atk.position.z);
        s.vel.set((nextRand(s) - 0.5) * 1.4, 1.4 + nextRand(s) * 1.8, (nextRand(s) - 0.5) * 1.4);
        ctx.vfx.spawnFire(s.pos, s.vel, 1.35, 0.5, "#ff5500");
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffee44", 1.5, 0.42);
      }

      const camAng = angle - 0.85;
      setCam(ctx, s, vs.x + Math.cos(camAng) * 4.1, 1.25, vs.z + Math.sin(camAng) * 4.1, vs.x, 0.65, vs.z, 44);
    } else if (t < 0.34) {
      // Phase 2: Violent clinch & grab victim
      const u = easeOutCubic(seg(t, 0.22, 0.34));
      fireOnce(s, "clinch", () => {
        ctx.playSfx("whoosh", 0.95);
        ctx.camera.punchFov?.(-9);
        ctx.camera.addShake(0.28);
      });
      ctx.camera.setRoll?.(lerp(0.18, -0.14, u));

      const startAngle = Math.atan2(ctx.attackerStart.z - vs.z, ctx.attackerStart.x - vs.x) + Math.PI * 1.15;
      const sx = vs.x + Math.cos(startAngle) * 1.32;
      const sz = vs.z + Math.sin(startAngle) * 1.32;
      atk.position.set(lerp(sx, vs.x - s.dir.x * 0.36, u), 0, lerp(sz, vs.z - s.dir.z * 0.36, u));
      atk.rotation.set(0, s.yaw, 0);
      vic.position.set(vs.x, u * 0.22, vs.z);
      vic.rotation.set(-u * 0.32, 0, 0);

      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(1.25 + u * 0.4);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.1 - s.dir.x * 1.1,
        1.1 + u * 0.4,
        vs.z + s.right.z * 3.1 - s.dir.z * 1.1,
        vs.x,
        0.75,
        vs.z,
        36
      );
    } else if (t < 0.68) {
      // Phase 3: SKY-HIGH 360° DUTCH-TILT SUPLEX + VINE BOOM AT APEX!
      const u = seg(t, 0.34, 0.68);
      const isApex = u > 0.36 && u < 0.68;
      ctx.camera.setTimeScale(isApex ? 0.38 : 1.0);
      ctx.camera.setRoll?.(Math.sin(u * Math.PI * 1.5) * 0.32);

      fireOnce(s, "leap", () => {
        ctx.playSfx("uppercut_flame", 0.95);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ff7722" });
        ctx.vfx.spawnRing(vs, "#ff6611", 0.25, 3.0, 0.55);
        ctx.vfx.flashLight(vs, "#ff8822", 14, 10, 0.45);
      });

      if (u > 0.44) {
        fireOnce(s, "apex_boom", () => {
          ctx.playSfx("vine_boom", 1.0);
          ctx.camera.punchFov?.(-12);
          ctx.camera.addShake(0.35);
          ctx.emitHud({ type: "chromatic_glitch", intensity: 0.72, durationMs: 220 });
          ctx.vfx.flashLight(atk.position, "#ffee66", 16, 12, 0.35);
        });
      }

      const height = Math.sin(u * Math.PI) * 4.85;
      const spin = easeOutCubic(u) * Math.PI * 2;
      const arcOffset = 0.44;
      const backSin = Math.sin(spin);
      const backCos = Math.cos(spin);

      atk.position.set(
        vs.x - s.dir.x * (0.3 * backCos),
        Math.max(0, height + 0.35),
        vs.z - s.dir.z * (0.3 * backCos)
      );
      atk.rotation.set(-spin, s.yaw, 0);

      vic.position.set(
        vs.x + s.dir.x * (arcOffset * backCos),
        Math.max(0.05, height + 0.35 + backSin * 0.52),
        vs.z + s.dir.z * (arcOffset * backCos)
      );
      vic.rotation.set(-spin + Math.PI * 0.25, s.yaw, Math.sin(spin) * 0.4);

      s.flames.position.copy(atk.position);
      s.flames.rotation.copy(atk.rotation);
      s.flames.scale.setScalar(1.55);

      s.acc1 += dt;
      if (s.acc1 > 0.015) {
        s.acc1 = 0;
        s.vel.set((nextRand(s) - 0.5) * 2.2, -1.8, (nextRand(s) - 0.5) * 2.2);
        ctx.vfx.spawnFire(atk.position, s.vel, 1.55, 0.48, "#ff5500");
        ctx.vfx.spawnSpark(vic.position, s.vel, "#ffee55", 1.65, 0.42);
      }

      const orbitA = u * 1.25;
      const camR = lerp(3.2, 4.5, Math.sin(u * Math.PI));
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(orbitA) - s.dir.x * Math.sin(orbitA)) * camR,
        Math.max(1.05, height * 0.74 + 1.0),
        vs.z + (s.right.z * Math.cos(orbitA) - s.dir.z * Math.sin(orbitA)) * camR,
        vs.x,
        height + 0.45,
        vs.z,
        lerp(36, 48, Math.sin(u * Math.PI))
      );
    } else {
      // Phase 4: EARTH-CRACKING HEADFIRST SLAM -> SUPLEX CITY!
      const u = seg(t, 0.68, 1.0);
      ctx.camera.setTimeScale(u < 0.24 ? 0.45 : 1.0);
      ctx.camera.setRoll?.(lerp(-0.22, 0, smoothstep(seg(u, 0.08, 0.65))));

      fireOnce(s, "slam", () => {
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.playSfx("suplex_slam", 1.0);
        ctx.playSfx("shatter", 1.0);
        ctx.camera.hitStop(0.12);
        ctx.camera.addShake(1.0);
        ctx.camera.punchFov?.(-18);
        ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 135 });
        ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 460 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.85, durationMs: 280 });
        ctx.emitHud({
          type: "impact_callout",
          text: "SUPLEX CITY!",
          subtext: "FLAMING K.O.",
          color: "#ff6622",
          durationMs: 1200,
        });
        ctx.emitHud({ type: "screen_flash", color: "#ffbb55", opacity: 0.85, durationMs: 300 });
        ctx.vfx.flashLight(vs, "#ff6611", 22, 16, 0.75);
        ctx.vfx.spawnRing(vs, "#ff4400", 0.3, 5.4, 0.75);
        ctx.vfx.spawnRing(vs, "#ffee55", 0.2, 3.6, 0.55);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.15, 2.2, 0.36);
        shatterVictim(ctx, s, vs, 56, 6.8, "#ff6611");
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          s.pos.set(vs.x + Math.cos(a) * 0.35, 0.2, vs.z + Math.sin(a) * 0.35);
          s.vel.set(Math.cos(a) * (3.2 + nextRand(s) * 3.5), 3.2 + nextRand(s) * 3.8, Math.sin(a) * (3.2 + nextRand(s) * 3.5));
          ctx.vfx.spawnFire(s.pos, s.vel, 2.1, 0.72, i % 2 === 0 ? "#ff5500" : "#ffbb22");
          ctx.vfx.spawnSmoke(s.pos, s.vel, 2.0, 1.05, "#3a2e2a");
        }
        vic.visible = false;
        s.crack.visible = true;
      });

      s.crack.scale.setScalar(easeOutExpo(Math.min(1, u * 3.6)));
      s.flames.visible = u < 0.55;
      if (s.flames.visible) {
        s.flames.position.copy(atk.position);
        s.flames.scale.setScalar(Math.max(0.01, 1.35 * (1 - u * 1.8)));
      }

      const hop = u < 0.52 ? Math.sin(seg(u, 0, 0.52) * Math.PI) * 1.05 : 0;
      const flip = u < 0.52 ? lerp(Math.PI * 0.38, 0, easeOutCubic(seg(u, 0, 0.52))) : 0;
      atk.position.set(vs.x, hop, vs.z);
      atk.rotation.set(-flip, lerp(s.yaw, 0, smoothstep(u)), 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.7 - s.dir.x * 2.1,
        lerp(1.25, 2.35, smoothstep(u)),
        vs.z + s.right.z * 3.7 - s.dir.z * 2.1,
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
// 2. KNIGHT UPPERCUT — Blazing charge -> SHORYUKEN! -> Orbit star flash + MLG AIRHORN!
// ============================================================================
interface UppercutState extends BaseState {
  flames: THREE.Group;
  star: THREE.Group;
}

const knight_uppercut: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const flames = createFlameAura(ctx.three, 0xffff66, 0xff4400);
    const star = createStarTwinkle(ctx.three);
    ctx.sceneGroup.add(flames, star);
    ctx.state.s = { ...base, flames, star } satisfies UppercutState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as UppercutState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;

    if (t < 0.2) {
      // Phase 1: Blazing crouch charge
      const u = seg(t, 0, 0.2);
      fireOnce(s, "charge_start", () => {
        ctx.setMood?.("inferno", 0.92);
        ctx.playSfx("whoosh", 0.95);
        ctx.vfx.flashLight(ctx.attackerStart, "#ff7711", 12, 9, 0.5);
      });
      ctx.camera.setRoll?.(lerp(0, -0.14, u));

      atk.position.lerpVectors(ctx.attackerStart, s.approach, easeOutCubic(u));
      atk.scale.set(1 + u * 0.18, 1 - u * 0.26, 1 + u * 0.18);
      atk.rotation.set(u * 0.28, s.yaw, 0);

      s.flames.visible = true;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(0.65 + u * 1.05 + Math.sin(t * 54) * 0.16);

      s.acc1 += dt;
      if (s.acc1 > 0.018) {
        s.acc1 = 0;
        s.pos.set(atk.position.x + (nextRand(s) - 0.5) * 0.5, 0.2, atk.position.z + (nextRand(s) - 0.5) * 0.5);
        s.vel.set(0, 2.4 + nextRand(s) * 2.2, 0);
        ctx.vfx.spawnFire(s.pos, s.vel, 1.45, 0.48, "#ff6600");
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffee55", 1.5, 0.4);
      }

      setCam(
        ctx,
        s,
        atk.position.x + s.right.x * 2.4 + s.dir.x * 1.05,
        0.9,
        atk.position.z + s.right.z * 2.4 + s.dir.z * 1.05,
        atk.position.x,
        0.65,
        atk.position.z,
        36
      );
    } else if (t < 0.39) {
      // Phase 2: Low-angle blistering flaming dash toward victim
      const u = easeInCubic(seg(t, 0.2, 0.39));
      ctx.camera.setTimeScale(0.6);
      ctx.camera.setRoll?.(lerp(-0.14, -0.22, u));
      fireOnce(s, "dash", () => {
        ctx.playSfx("whoosh", 1.0);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ff9922" });
      });

      s.v1.copy(vs).addScaledVector(s.dir, -0.52);
      atk.position.lerpVectors(s.approach, s.v1, u);
      atk.scale.set(1.08, 0.85, 1.08);
      atk.rotation.set(0.36, s.yaw, 0);

      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(1.6 + Math.sin(t * 64) * 0.2);

      s.acc1 += dt;
      if (s.acc1 > 0.015) {
        s.acc1 = 0;
        s.vel.set(-s.dir.x * 3.5, 1.5 + nextRand(s) * 2.2, -s.dir.z * 3.5);
        ctx.vfx.spawnFire(atk.position, s.vel, 1.6, 0.5, "#ff5500");
        ctx.vfx.spawnSpark(atk.position, s.vel, "#ffee55", 1.65, 0.42);
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 2.9 - s.dir.x * 0.5,
        0.78,
        vs.z + s.right.z * 2.9 - s.dir.z * 0.5,
        lerp(atk.position.x, vs.x, 0.5),
        0.72,
        lerp(atk.position.z, vs.z, 0.5),
        lerp(36, 28, u)
      );
    } else if (t < 0.55) {
      // Phase 3: BRUTAL RISING FLAMING UPPERCUT — SHORYUKEN!
      const u = easeOutExpo(seg(t, 0.39, 0.55));
      ctx.camera.setTimeScale(u < 0.38 ? 0.32 : 0.88);
      ctx.camera.setRoll?.(lerp(0.24, 0.12, u));

      fireOnce(s, "uppercut", () => {
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.playSfx("uppercut_flame", 1.0);
        ctx.playSfx("explosion_big", 0.85);
        ctx.camera.hitStop(0.13);
        ctx.camera.addShake(0.92);
        ctx.camera.punchFov?.(-16);
        ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 135 });
        ctx.emitHud({ type: "screen_shake", intensity: 0.95, durationMs: 420 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.78, durationMs: 240 });
        ctx.emitHud({
          type: "impact_callout",
          text: "SHORYUKEN!",
          subtext: "ORBIT LAUNCH",
          color: "#ffbb22",
          durationMs: 1150,
        });
        ctx.emitHud({ type: "screen_flash", color: "#ffcc44", opacity: 0.84, durationMs: 280 });
        ctx.vfx.flashLight(vs, "#ff9922", 24, 16, 0.75);
        ctx.vfx.spawnRing(vs, "#ff5500", 0.25, 4.8, 0.65);
        ctx.vfx.spawnRing(vs, "#ffee55", 0.18, 3.2, 0.46);
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * Math.PI * 2;
          s.pos.set(vs.x + Math.cos(a) * 0.3, 0.35, vs.z + Math.sin(a) * 0.3);
          s.vel.set(Math.cos(a) * (1.8 + nextRand(s) * 2.2), 5.8 + nextRand(s) * 6.2, Math.sin(a) * (1.8 + nextRand(s) * 2.2));
          ctx.vfx.spawnFire(s.pos, s.vel, 1.9, 0.65, i % 2 === 0 ? "#ff6600" : "#ffbb22");
          ctx.vfx.spawnSpark(s.pos, s.vel, "#fff577", 1.85, 0.6);
        }
      });

      atk.position.set(vs.x - s.dir.x * (0.45 * (1 - u)), u * 2.65, vs.z - s.dir.z * (0.45 * (1 - u)));
      atk.scale.set(0.9, 1.24, 0.9);
      atk.rotation.set(-0.38, s.yaw + u * Math.PI * 2, 0);
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(1.85);

      const vy = u * 8.4;
      vic.position.set(vs.x + s.dir.x * u * 0.9, vy, vs.z + s.dir.z * u * 0.9);
      vic.rotation.set(u * 15, u * 11, u * 9);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.3 - s.dir.x * 1.1,
        0.9 + u * 0.9,
        vs.z + s.right.z * 3.3 - s.dir.z * 1.1,
        vs.x,
        1.15 + vy * 0.45,
        vs.z,
        lerp(28, 52, u)
      );
    } else if (t < 0.8) {
      // Phase 4: Victim launches straight into orbit while camera tilts skyward
      const u = seg(t, 0.55, 0.8);
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(lerp(0.12, 0, u));

      const vy = lerp(8.4, 24.5, easeOutCubic(u));
      const drift = lerp(0.9, 3.4, u);
      vic.position.set(vs.x + s.dir.x * drift, vy, vs.z + s.dir.z * drift);
      vic.rotation.set(15 + u * 28, 11 + u * 20, 9 + u * 18);
      const shrink = Math.max(0.08, 1 - u * 0.9);
      vic.scale.setScalar(shrink);

      const landU = easeOutCubic(seg(t, 0.55, 0.74));
      atk.position.set(vs.x, lerp(2.65, 0, landU), vs.z);
      atk.scale.set(1, 1, 1);
      atk.rotation.set(0, lerp(s.yaw, 0, landU), 0);
      s.flames.visible = landU < 0.9;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(Math.max(0.01, 1.5 * (1 - landU)));

      s.acc1 += dt;
      if (s.acc1 > 0.018 && u < 0.92) {
        s.acc1 = 0;
        s.vel.set((nextRand(s) - 0.5) * 0.8, -2.5, (nextRand(s) - 0.5) * 0.8);
        ctx.vfx.spawnFire(vic.position, s.vel, 1.65 * shrink + 0.55, 0.45, "#ff8822");
        ctx.vfx.spawnSmoke(vic.position, s.vel, 1.65, 0.75, "#dddddd");
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.0,
        1.4,
        vs.z + s.right.z * 3.8 - s.dir.z * 2.0,
        vic.position.x,
        Math.min(vy, 20),
        vic.position.z,
        46
      );
    } else {
      // Phase 5: ORBIT STAR FLASH + MLG AIRHORN!
      const u = seg(t, 0.8, 1.0);
      ctx.camera.setRoll?.(0);
      const starX = vs.x + s.dir.x * 3.4;
      const starY = 24.5;
      const starZ = vs.z + s.dir.z * 3.4;

      fireOnce(s, "twinkle", () => {
        vic.visible = false;
        ctx.playSfx("homerun_twinkle", 1.0);
        ctx.playSfx("mlg_airhorn", 0.92);
        ctx.camera.punchFov?.(-10);
        ctx.emitHud({ type: "screen_flash", color: "#fff6aa", opacity: 0.55, durationMs: 220 });
        s.star.visible = true;
        s.star.position.set(starX, starY, starZ);
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          s.pos.set(starX, starY, starZ);
          s.vel.set(Math.cos(a) * 4.5, Math.sin(a) * 4.5, (nextRand(s) - 0.5) * 3.5);
          ctx.vfx.spawnSpark(s.pos, s.vel, i % 2 === 0 ? "#ffffff" : "#ffdd55", 2.8, 0.65);
        }
      });

      const starPulse = u < 0.35 ? easeOutBack(u / 0.35) * 1.95 : Math.max(0.001, (1 - (u - 0.35) / 0.65) * 1.95);
      s.star.scale.setScalar(starPulse);
      s.star.rotation.z = u * Math.PI * 3.0;
      s.star.visible = u < 0.95;

      atk.position.set(vs.x, 0, vs.z);
      atk.rotation.set(0, 0, 0);
      s.flames.visible = false;

      const lookBlend = smoothstep(seg(u, 0.32, 1.0));
      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.0,
        lerp(1.4, 2.3, lookBlend),
        vs.z + s.right.z * 3.8 - s.dir.z * 2.0,
        lerp(starX, vs.x, lookBlend),
        lerp(19.5, 0.75, lookBlend),
        lerp(starZ, vs.z, lookBlend),
        44
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 3. KNIGHT SHOTGUN — Bullet-time Dutch-tilt vault -> pump -> 20-pellet POINT BLANK!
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

    const vaultApexX = vs.x + s.right.x * 1.25 - s.dir.x * 0.28;
    const vaultApexZ = vs.z + s.right.z * 1.25 - s.dir.z * 0.28;

    if (t < 0.2) {
      // Phase 1: Tactical mood + sideways acrobatic vault with Dutch-tilt roll
      const u = easeOutCubic(seg(t, 0, 0.2));
      fireOnce(s, "vault", () => {
        ctx.setMood?.("tactical", 0.88);
        ctx.playSfx("whoosh", 1.0);
        ctx.camera.punchFov?.(-6);
      });
      ctx.camera.setRoll?.(lerp(0, -0.26, u));

      atk.position.set(lerp(ctx.attackerStart.x, vaultApexX, u), Math.sin(u * Math.PI * 0.5) * 2.45, lerp(ctx.attackerStart.z, vaultApexZ, u));
      atk.rotation.set(0, s.yaw, -u * 1.18);

      s.shotgun.group.visible = true;
      s.shotgun.group.position.set(atk.position.x, atk.position.y + 0.55, atk.position.z);
      s.shotgun.group.lookAt(vs.x, 0.55, vs.z);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.6 - s.dir.x * 2.1,
        1.35 + u * 0.9,
        vs.z + s.right.z * 3.6 - s.dir.z * 2.1,
        atk.position.x,
        atk.position.y + 0.35,
        atk.position.z,
        42
      );
    } else if (t < 0.46) {
      // Phase 2: Bullet-time sideways hover + crisp mid-air shotgun pump rack!
      const u = seg(t, 0.2, 0.46);
      ctx.camera.setTimeScale(0.28);
      ctx.camera.setRoll?.(lerp(-0.28, 0.22, smoothstep(u)));

      const driftX = lerp(vaultApexX, vs.x + s.right.x * 0.72 + s.dir.x * 0.25, u);
      const driftZ = lerp(vaultApexZ, vs.z + s.right.z * 0.72 + s.dir.z * 0.25, u);
      const driftY = 2.45 + Math.sin(u * Math.PI) * 0.28;
      atk.position.set(driftX, driftY, driftZ);
      atk.rotation.set(0.15, s.yaw - 0.5, -1.2);

      s.shotgun.group.position.set(driftX - s.right.x * 0.2, driftY + 0.2, driftZ - s.right.z * 0.2);
      s.shotgun.group.lookAt(vs.x, 0.55, vs.z);

      // Sliding pump forend rack!
      const pumpWave = Math.sin(seg(u, 0.18, 0.8) * Math.PI);
      s.shotgun.pump.position.z = 0.54 - pumpWave * 0.22;

      if (u > 0.2) {
        fireOnce(s, "pump", () => {
          ctx.playSfx("shotgun_pump", 1.0);
          ctx.camera.punchFov?.(-8);
          s.vel.set(s.right.x * 2.6, 2.7, s.right.z * 2.6);
          ctx.vfx.spawnCasing(s.shotgun.group.position, s.vel, 1.5);
        });
      }

      const orb = lerp(-0.55, 0.58, u);
      setCam(
        ctx,
        s,
        driftX + (s.right.x * Math.cos(orb) - s.dir.x * Math.sin(orb)) * 2.5,
        driftY + 0.12,
        driftZ + (s.right.z * Math.cos(orb) - s.dir.z * Math.sin(orb)) * 2.5,
        lerp(driftX, vs.x, 0.4),
        lerp(driftY + 0.1, 0.6, 0.4),
        lerp(driftZ, vs.z, 0.4),
        32
      );
    } else if (t < 0.84) {
      // Phase 3: MASSIVE 20-PELLET BUCKSHOT BLAST -> POINT BLANK!
      const u = seg(t, 0.46, 0.84);
      ctx.camera.setTimeScale(u < 0.2 ? 0.34 : 1.0);
      ctx.camera.setRoll?.(lerp(0.22, 0, smoothstep(seg(u, 0.1, 0.65))));

      fireOnce(s, "blast", () => {
        ctx.setMood?.("inferno", 0.96);
        ctx.playSfx("shotgun_blast", 1.0);
        ctx.playSfx("shatter", 0.95);
        ctx.camera.hitStop(0.12);
        ctx.camera.addShake(0.95);
        ctx.camera.punchFov?.(-16);
        ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 130 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.9, durationMs: 300 });
        ctx.emitHud({ type: "screen_shake", intensity: 0.95, durationMs: 420 });
        ctx.emitHud({
          type: "impact_callout",
          text: "POINT BLANK!",
          subtext: "20-PELLET BUCKSHOT",
          color: "#ff9922",
          durationMs: 1200,
        });
        ctx.emitHud({ type: "screen_flash", color: "#ffdd77", opacity: 0.82, durationMs: 250 });

        s.shotgun.muzzleTip.getWorldPosition(s.v1);
        ctx.vfx.flashLight(s.v1, "#ffaa22", 20, 14, 0.45);
        ctx.vfx.flashLight(vs, "#ff6611", 18, 12, 0.5);

        // Wide cone of 20 blistering buckshot pellets!
        for (let i = 0; i < 20; i++) {
          s.v2.set(
            vs.x + (nextRand(s) - 0.5) * 1.45,
            0.15 + nextRand(s) * 1.3,
            vs.z + (nextRand(s) - 0.5) * 1.45
          );
          ctx.vfx.spawnTracer(s.v1, s.v2, i % 3 === 0 ? "#ffffff" : "#ffbb33", 0.048, 0.32);
          s.vel.subVectors(s.v2, s.v1).normalize().multiplyScalar(6.5 + nextRand(s) * 5.0);
          ctx.vfx.spawnSpark(s.v2, s.vel, "#ffdd44", 1.65, 0.52);
          if (i % 2 === 0) {
            ctx.vfx.spawnFire(s.v2, s.vel, 1.35, 0.45, "#ff6611");
          }
        }
        ctx.vfx.spawnRing(vs, "#ff8822", 0.25, 4.0, 0.55);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.15, 2.4, 0.35);
        shatterVictim(ctx, s, vs, 38, 6.2, "#ff7722");
      });

      s.shotgun.muzzleFlash.visible = u < 0.16;
      if (s.shotgun.muzzleFlash.visible) {
        s.shotgun.muzzleFlash.rotation.z = t * 50;
      }

      const recoil = u < 0.22 ? Math.sin((u / 0.22) * Math.PI) * 0.65 : 0;
      const landU = easeOutCubic(seg(u, 0.2, 1.0));
      atk.position.set(
        lerp(vs.x + s.right.x * 0.72 + s.dir.x * 0.25, vs.x, landU) + s.right.x * recoil,
        lerp(2.45, 0, landU) + recoil * 0.55,
        lerp(vs.z + s.right.z * 0.72 + s.dir.z * 0.25, vs.z, landU) + s.right.z * recoil
      );
      atk.rotation.set(0, lerp(s.yaw, 0, landU), lerp(-1.2, 0, landU));
      s.shotgun.group.position.set(atk.position.x, atk.position.y + 0.55, atk.position.z);
      s.shotgun.group.visible = landU < 0.78;

      const blastDirX = -s.right.x * 0.85 + s.dir.x * 0.52;
      const blastDirZ = -s.right.z * 0.85 + s.dir.z * 0.52;
      const distOut = easeOutCubic(u) * 11.2;
      const bounceY = Math.abs(Math.sin(u * Math.PI * 2.5)) * (2.1 * (1 - u * 0.68)) + (u < 0.5 ? 0.55 : 0);
      vic.position.set(vs.x + blastDirX * distOut, bounceY, vs.z + blastDirZ * distOut);
      vic.rotation.set(u * 20, u * 12, u * 24);
      if (u > 0.88) vic.visible = false;

      s.acc1 += dt;
      if (s.acc1 > 0.022 && vic.visible) {
        s.acc1 = 0;
        s.vel.set(-blastDirX * 1.5, 1.4, -blastDirZ * 1.5);
        ctx.vfx.spawnSmoke(vic.position, s.vel, 1.45, 0.75, "#888888");
        ctx.vfx.spawnSpark(vic.position, s.vel, "#ffaa22", 1.45, 0.42);
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.1 - s.dir.x * 2.3,
        1.8,
        vs.z + s.right.z * 4.1 - s.dir.z * 2.3,
        lerp(vic.position.x, vs.x, seg(u, 0.55, 1.0)),
        0.85,
        lerp(vic.position.z, vs.z, seg(u, 0.55, 1.0)),
        44
      );
    } else {
      const u = seg(t, 0.84, 1.0);
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(0);
      s.shotgun.group.visible = false;
      s.shotgun.muzzleFlash.visible = false;
      vic.visible = false;
      atk.position.set(vs.x, 0, vs.z);
      atk.rotation.set(0, 0, 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.8 - s.dir.x * 2.4,
        lerp(1.8, 2.45, smoothstep(u)),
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
// 4. KNIGHT ROUNDHOUSE — Blazing tornado vortex -> violent roundhouse K.O.!
// ============================================================================
interface RoundhouseState extends BaseState {
  tornado: THREE.Group;
  flames: THREE.Group;
}

const knight_roundhouse: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const tornado = createTornadoVortex(ctx.three);
    const flames = createFlameAura(ctx.three, 0xffff66, 0xff4400);
    ctx.sceneGroup.add(tornado, flames);
    ctx.state.s = { ...base, tornado, flames } satisfies RoundhouseState;
  },
  update(ctx, t, dt) {
    const s = ctx.state.s as RoundhouseState;
    const atk = ctx.attackerMesh;
    const vic = ctx.victimMesh;
    const vs = ctx.victimStart;

    if (t < 0.48) {
      // Phase 1: Blazing tornado vortex wind-up
      const approachU = easeOutCubic(seg(t, 0, 0.22));
      const spinU = seg(t, 0.12, 0.48);
      ctx.camera.setTimeScale(t > 0.34 ? 0.46 : 1.0);
      ctx.camera.setRoll?.(spinU * 0.24);

      fireOnce(s, "windup", () => {
        ctx.setMood?.("inferno", 0.92);
        ctx.playSfx("roundhouse_whoosh", 1.0);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffaa22" });
        ctx.vfx.flashLight(vs, "#ff7711", 12, 9, 0.65);
      });

      s.v1.copy(vs).addScaledVector(s.dir, -0.78);
      atk.position.lerpVectors(ctx.attackerStart, s.v1, approachU);
      atk.position.y = Math.sin(spinU * Math.PI) * 0.85;

      const spinAngle = easeInCubic(spinU) * Math.PI * 7;
      atk.rotation.set(0.36 * spinU, s.yaw + spinAngle, 0.5 * Math.sin(spinU * Math.PI));

      s.tornado.visible = spinU > 0.02;
      s.tornado.position.copy(atk.position);
      s.tornado.rotation.y = spinAngle * 1.6;
      s.tornado.scale.setScalar(0.42 + spinU * 1.25);

      s.flames.visible = true;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(0.75 + spinU * 0.9);

      s.acc1 += dt;
      if (s.acc1 > 0.015) {
        s.acc1 = 0;
        const a = spinAngle + nextRand(s) * Math.PI * 2;
        const r = 0.55 + spinU * 0.78;
        s.pos.set(atk.position.x + Math.cos(a) * r, atk.position.y + 0.18 + nextRand(s) * 1.1, atk.position.z + Math.sin(a) * r);
        s.vel.set(-Math.sin(a) * 4.5, 2.4, Math.cos(a) * 4.5);
        ctx.vfx.spawnFire(s.pos, s.vel, 1.35, 0.44, "#ff5500");
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffee66", 1.55, 0.4);
      }

      const camOrb = spinU * 1.55;
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(camOrb) - s.dir.x * Math.sin(camOrb)) * 3.5,
        1.1 + spinU * 0.45,
        vs.z + (s.right.z * Math.cos(camOrb) - s.dir.z * Math.sin(camOrb)) * 3.5,
        vs.x,
        0.75,
        vs.z,
        lerp(42, 32, spinU)
      );
    } else {
      // Phase 2: VIOLENT ROUNDHOUSE CONNECT -> K.O.!
      const u = seg(t, 0.48, 1.0);
      ctx.camera.setTimeScale(u < 0.16 ? 0.3 : 1.0);
      ctx.camera.setRoll?.(lerp(-0.22, 0, smoothstep(seg(u, 0.08, 0.58))));

      fireOnce(s, "kick_connect", () => {
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.playSfx("roundhouse_whoosh", 1.0);
        ctx.playSfx("dropkick_impact", 1.0);
        ctx.playSfx("shatter", 0.9);
        ctx.camera.hitStop(0.12);
        ctx.camera.addShake(0.95);
        ctx.camera.punchFov?.(-15);
        ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 130 });
        ctx.emitHud({ type: "screen_shake", intensity: 0.95, durationMs: 400 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.76, durationMs: 240 });
        ctx.emitHud({
          type: "impact_callout",
          text: "K.O.!",
          subtext: "TORNADO KICK",
          color: "#ffdd33",
          durationMs: 1200,
        });
        ctx.emitHud({ type: "screen_flash", color: "#ffbb44", opacity: 0.82, durationMs: 260 });
        ctx.vfx.flashLight(vs, "#ff8811", 22, 14, 0.65);
        ctx.vfx.spawnRing(vs, "#ff5500", 0.3, 5.2, 0.68);
        ctx.vfx.spawnRing(vs, "#ffee55", 0.2, 3.4, 0.48);
        shatterVictim(ctx, s, vs, 38, 6.2, "#ff7711");
      });

      const flyU = easeOutCubic(seg(u, 0, 0.72));
      const puntX = vs.x + (s.dir.x * 0.8 + s.right.x * 0.35) * flyU * 14;
      const puntY = flyU * 18.5;
      const puntZ = vs.z + (s.dir.z * 0.8 + s.right.z * 0.35) * flyU * 14;
      vic.position.set(puntX, puntY, puntZ);
      vic.rotation.set(u * 30, u * 22, u * 26);
      vic.scale.setScalar(Math.max(0.08, 1 - flyU * 0.88));
      if (u > 0.74) vic.visible = false;

      s.acc1 += dt;
      if (s.acc1 > 0.018 && vic.visible) {
        s.acc1 = 0;
        s.vel.set(-s.dir.x * 2.0, -1.2, -s.dir.z * 2.0);
        ctx.vfx.spawnFire(vic.position, s.vel, 1.55, 0.45, "#ff7711");
        ctx.vfx.spawnSmoke(vic.position, s.vel, 1.55, 0.72, "#cccccc");
      }

      const settleU = easeOutCubic(seg(u, 0, 0.5));
      atk.position.set(lerp(vs.x - s.dir.x * 0.78, vs.x, settleU), lerp(0.6, 0, settleU), lerp(vs.z - s.dir.z * 0.78, vs.z, settleU));
      atk.rotation.set(0, lerp(s.yaw + Math.PI * 2, 0, settleU), 0);

      s.tornado.visible = u < 0.45;
      s.tornado.position.copy(atk.position);
      s.tornado.rotation.y += dt * 18;
      s.tornado.scale.setScalar(Math.max(0.01, (1 - u / 0.45) * 1.75));
      s.flames.visible = u < 0.35;
      s.flames.position.copy(atk.position);
      s.flames.scale.setScalar(Math.max(0.01, 1.3 * (1 - u / 0.35)));

      const lookBack = smoothstep(seg(u, 0.52, 1.0));
      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.1 - s.dir.x * 2.2,
        1.5 + lookBack * 0.9,
        vs.z + s.right.z * 4.1 - s.dir.z * 2.2,
        lerp(puntX, vs.x, lookBack),
        lerp(Math.min(puntY, 11), 0.7, lookBack),
        lerp(puntZ, vs.z, lookBack),
        46
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 5. BISHOP 360 NOSCOPE — ICONIC MLG SHOWSTOPPER! DOUBLE HITMARKER + AIRHORN!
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

    if (t < 0.2) {
      // Phase 1: Tactical mood + high leap & whip out chunky sniper rifle + blazing red laser
      const u = easeOutCubic(seg(t, 0, 0.2));
      fireOnce(s, "leap", () => {
        ctx.setMood?.("tactical", 0.95);
        ctx.playSfx("whoosh", 1.0);
        ctx.camera.punchFov?.(-6);
      });
      ctx.camera.setRoll?.(u * 0.14);

      atk.position.set(
        lerp(ctx.attackerStart.x, s.launchPos.x, u),
        Math.sin(u * Math.PI * 0.5) * 3.35,
        lerp(ctx.attackerStart.z, s.launchPos.z, u)
      );
      atk.rotation.set(0, s.yaw, 0);

      s.rifle.group.visible = true;
      s.rifle.group.position.set(atk.position.x, atk.position.y + 0.68, atk.position.z);
      s.rifle.group.lookAt(vs.x, 0.6, vs.z);
      s.rifle.laserBeam.visible = u > 0.45;
      if (s.rifle.laserBeam.visible) {
        fireOnce(s, "laser_beep", () => ctx.playSfx("scope_beep", 0.85));
        s.rifle.laserBeam.scale.z = s.rifle.group.position.distanceTo(vs) + 0.6;
      }

      setCam(
        ctx,
        s,
        atk.position.x - s.dir.x * 2.4 + s.right.x * 1.8,
        atk.position.y + 0.65,
        atk.position.z - s.dir.z * 2.4 + s.right.z * 1.8,
        vs.x,
        0.9,
        vs.z,
        42
      );
    } else if (t < 0.56) {
      // Phase 2: ICONIC MID-AIR 360° SLOW-MO DUTCH-TILT SPIN!
      const u = seg(t, 0.2, 0.56);
      ctx.camera.setTimeScale(0.34);
      ctx.camera.setRoll?.(Math.sin(u * Math.PI * 2) * 0.28);

      if (u > 0.62) {
        fireOnce(s, "spin_lines", () => {
          ctx.emitHud({ type: "speed_lines", active: true, color: "#33eeff" });
        });
      }

      const hangY = 3.35 + Math.sin(u * Math.PI) * 0.5;
      const spin = smoothstep(u) * Math.PI * 2;
      atk.position.set(s.launchPos.x, hangY, s.launchPos.z);
      atk.rotation.set(0.14 * Math.sin(u * Math.PI), s.yaw + spin, 0);

      s.rifle.group.position.set(atk.position.x, hangY + 0.68, atk.position.z);
      const pitchDown = Math.atan2(hangY + 0.1, Math.max(1.2, s.launchPos.distanceTo(vs)));
      s.rifle.group.rotation.order = "YXZ";
      s.rifle.group.rotation.set(pitchDown, s.yaw + spin, 0);
      s.rifle.laserBeam.visible = true;
      s.rifle.laserBeam.scale.z = 8.5;

      const camAng = s.yaw + spin * 0.45 + 0.55;
      setCam(
        ctx,
        s,
        atk.position.x - Math.sin(camAng) * 2.8,
        hangY + 0.85,
        atk.position.z - Math.cos(camAng) * 2.8,
        lerp(atk.position.x, vs.x, smoothstep(seg(u, 0.55, 1.0)) * 0.68),
        lerp(hangY + 0.4, 0.65, smoothstep(seg(u, 0.55, 1.0)) * 0.68),
        lerp(atk.position.z, vs.z, smoothstep(seg(u, 0.55, 1.0)) * 0.68),
        lerp(42, 32, u)
      );
    } else if (t < 0.86) {
      // Phase 3: DEAFENING NOSCOPE + DOUBLE HITMARKER + MLG AIRHORN + 360 NOSCOPE!
      const u = seg(t, 0.56, 0.86);
      ctx.camera.setTimeScale(u < 0.24 ? 0.28 : 1.0);
      ctx.camera.setRoll?.(lerp(-0.24, 0, smoothstep(seg(u, 0.1, 0.65))));

      const landU = easeOutCubic(seg(u, 0.22, 1.0));
      atk.position.set(
        lerp(s.launchPos.x, vs.x, landU),
        lerp(3.35, 0, landU),
        lerp(s.launchPos.z, vs.z, landU)
      );
      atk.rotation.set(0, lerp(s.yaw, 0, landU), 0);

      s.rifle.group.position.set(atk.position.x, atk.position.y + 0.68, atk.position.z);
      s.rifle.group.lookAt(vs.x, 0.58, vs.z);
      s.rifle.laserBeam.visible = u < 0.08;
      s.rifle.muzzleFlash.visible = u < 0.16;
      if (s.rifle.muzzleFlash.visible) {
        s.rifle.muzzleFlash.rotation.z = t * 55;
      }
      s.rifle.group.visible = landU < 0.82;

      fireOnce(s, "noscope_shot", () => {
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.playSfx("sniper_shot", 1.0);
        ctx.playSfx("hitmarker", 1.0);
        ctx.playSfx("mlg_airhorn", 1.0);
        ctx.playSfx("shatter", 1.0);
        ctx.emitHud({ type: "hitmarker", durationMs: 360, crit: true });
        ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 140 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.96, durationMs: 340 });
        ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 480 });
        ctx.emitHud({
          type: "impact_callout",
          text: "360 NOSCOPE!",
          subtext: "+420 CRITICAL",
          color: "#33eeff",
          durationMs: 1350,
        });
        ctx.emitHud({ type: "screen_flash", color: "#dff6ff", opacity: 0.85, durationMs: 260 });
        ctx.camera.hitStop(0.13);
        ctx.camera.addShake(1.0);
        ctx.camera.punchFov?.(-18);

        s.rifle.muzzleTip.getWorldPosition(s.v1);
        s.v2.set(vs.x, 0.6, vs.z);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#ffffff", 0.12, 0.48);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#33eeff", 0.24, 0.4);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#ff2255", 0.32, 0.28);
        ctx.vfx.flashLight(s.v1, "#aaffff", 16, 12, 0.35);
        ctx.vfx.flashLight(vs, "#33eeff", 24, 16, 0.6);

        s.vel.set(s.right.x * 2.8, 2.6, s.right.z * 2.8);
        ctx.vfx.spawnCasing(s.rifle.group.position, s.vel, 1.5);

        ctx.vfx.spawnRing(vs, "#33eeff", 0.25, 5.2, 0.68);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.18, 3.4, 0.46);
        ctx.vfx.spawnRing(vs, "#ff2255", 0.12, 2.4, 0.34);
        shatterVictim(ctx, s, vs, 58, 7.2, "#33eeff");
        vic.visible = false;
      });

      // DOUBLE CRISP HITMARKER!
      if (u > 0.09) {
        fireOnce(s, "hitmarker_2", () => {
          ctx.playSfx("hitmarker", 1.0);
          ctx.emitHud({ type: "hitmarker", durationMs: 420, crit: true });
        });
      }

      const whip = easeOutExpo(seg(u, 0, 0.34));
      setCam(
        ctx,
        s,
        lerp(s.launchPos.x + s.right.x * 2.5, vs.x + s.right.x * 3.5 - s.dir.x * 2.1, whip),
        lerp(3.5, 1.5, whip),
        lerp(s.launchPos.z + s.right.z * 2.5, vs.z + s.right.z * 3.5 - s.dir.z * 2.1, whip),
        vs.x,
        0.65,
        vs.z,
        lerp(28, 44, whip)
      );
    } else {
      const u = seg(t, 0.86, 1.0);
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(0);
      s.rifle.group.visible = false;
      s.rifle.muzzleFlash.visible = false;
      vic.visible = false;
      atk.position.set(vs.x, 0, vs.z);
      atk.rotation.set(0, 0, 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.5 - s.dir.x * 2.1,
        lerp(1.5, 2.35, smoothstep(u)),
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
// 6. BISHOP 720 QUICKSCOPE — Double-spin 720° -> scope flash -> DOUBLE HITMARKER + AIRHORN!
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

    if (t < 0.5) {
      // Phase 1: High-jump double-spin 720° (4*PI) Dutch-tilt trickshot!
      const u = seg(t, 0, 0.5);
      ctx.camera.setTimeScale(u > 0.44 ? 0.34 : 0.88);
      ctx.camera.setRoll?.(Math.sin(u * Math.PI * 4) * 0.26);

      fireOnce(s, "jump720", () => {
        ctx.setMood?.("tactical", 0.95);
        ctx.playSfx("whoosh", 1.0);
        ctx.camera.punchFov?.(-6);
      });
      if (u > 0.48) {
        fireOnce(s, "whoosh2", () => {
          ctx.playSfx("whoosh", 0.95);
          ctx.emitHud({ type: "speed_lines", active: true, color: "#00ffee" });
        });
      }

      const posU = easeOutCubic(Math.min(1, u * 1.9));
      const hangY = Math.sin(clamp01(u * 1.15) * Math.PI * 0.5) * 4.2 + Math.sin(u * Math.PI) * 0.4;
      const spin = easeOutCubic(u) * Math.PI * 4;

      atk.position.set(
        lerp(ctx.attackerStart.x, s.launchPos.x, posU),
        hangY,
        lerp(ctx.attackerStart.z, s.launchPos.z, posU)
      );
      atk.rotation.set(0.2 * Math.sin(u * Math.PI), s.yaw + spin, 0);

      s.rifle.group.visible = true;
      s.rifle.group.position.set(atk.position.x, hangY + 0.7, atk.position.z);
      const pitchDown = Math.atan2(hangY + 0.1, Math.max(1.4, s.launchPos.distanceTo(vs)));
      s.rifle.group.rotation.order = "YXZ";
      s.rifle.group.rotation.set(pitchDown, s.yaw + spin, 0);
      s.rifle.laserBeam.visible = u > 0.12;
      s.rifle.laserBeam.scale.z = 9.5;

      const camAng = s.yaw + u * 2.2;
      setCam(
        ctx,
        s,
        atk.position.x - Math.sin(camAng) * 3.0,
        hangY + 0.9,
        atk.position.z - Math.cos(camAng) * 3.0,
        atk.position.x,
        hangY + 0.4,
        atk.position.z,
        44
      );
    } else if (t < 0.6) {
      // Phase 2: RAZOR-TIGHT QUICKSCOPE RETICLE FLASH!
      const u = seg(t, 0.5, 0.6);
      ctx.camera.setTimeScale(0.2);
      ctx.camera.setRoll?.(0);

      fireOnce(s, "quickscope", () => {
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.playSfx("scope_beep", 1.0);
        ctx.camera.punchFov?.(-10);
        ctx.emitHud({ type: "scope_flash", durationMs: 280 });
      });

      atk.position.set(s.launchPos.x, 3.95, s.launchPos.z);
      atk.rotation.set(0, s.yaw, 0);
      s.rifle.group.position.set(atk.position.x, 4.65, atk.position.z);
      s.rifle.group.lookAt(vs.x, 0.78, vs.z);
      s.rifle.laserBeam.visible = true;
      s.rifle.laserBeam.scale.z = s.rifle.group.position.distanceTo(vs);

      setCam(
        ctx,
        s,
        s.rifle.group.position.x - s.dir.x * 0.42,
        s.rifle.group.position.y + 0.18,
        s.rifle.group.position.z - s.dir.z * 0.42,
        vs.x,
        0.78,
        vs.z,
        lerp(22, 14, u)
      );
    } else if (t < 0.9) {
      // Phase 3: HEADSHOT + DOUBLE HITMARKER + MLG AIRHORN + 720 QUICKSCOPE!
      const u = seg(t, 0.6, 0.9);
      ctx.camera.setTimeScale(u < 0.38 ? 0.34 : 1.0);
      ctx.camera.setRoll?.(lerp(0.22, 0, smoothstep(seg(u, 0.08, 0.6))));

      fireOnce(s, "headshot", () => {
        ctx.playSfx("sniper_shot", 1.0);
        ctx.playSfx("hitmarker", 1.0);
        ctx.playSfx("mlg_airhorn", 1.0);
        ctx.playSfx("shatter", 1.0);
        ctx.emitHud({ type: "hitmarker", durationMs: 360, crit: true });
        ctx.emitHud({ type: "impact_frame", style: "invert", durationMs: 145 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.96, durationMs: 350 });
        ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 460 });
        ctx.emitHud({
          type: "impact_callout",
          text: "720 QUICKSCOPE!",
          subtext: "HEADSHOT",
          color: "#ffee44",
          durationMs: 1350,
        });
        ctx.emitHud({ type: "screen_flash", color: "#fff6cc", opacity: 0.88, durationMs: 280 });
        ctx.camera.hitStop(0.14);
        ctx.camera.addShake(1.0);
        ctx.camera.punchFov?.(-18);

        s.rifle.muzzleTip.getWorldPosition(s.v1);
        s.v2.set(vs.x, 0.78, vs.z);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#ffffff", 0.13, 0.52);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#ffdd44", 0.25, 0.44);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#00ffee", 0.34, 0.32);
        ctx.vfx.flashLight(vs, "#ffdd44", 26, 18, 0.7);
        ctx.vfx.spawnRing(vs, "#ffdd44", 0.25, 5.6, 0.75);
        ctx.vfx.spawnRing(vs, "#00ffee", 0.18, 3.8, 0.55);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.12, 2.4, 0.38);
        shatterVictim(ctx, s, vs, 60, 6.2, "#ffdd44");
      });

      if (u > 0.08) {
        fireOnce(s, "hitmarker_2", () => {
          ctx.playSfx("hitmarker", 1.0);
          ctx.emitHud({ type: "hitmarker", durationMs: 440, crit: true });
        });
      }

      s.rifle.muzzleFlash.visible = u < 0.14;
      s.rifle.laserBeam.visible = false;

      if (u < 0.34) {
        const dis = u / 0.34;
        vic.position.set(vs.x, dis * 0.55, vs.z);
        vic.scale.set(1 + dis * 0.45, 1 - dis * 0.88, 1 + dis * 0.45);
        s.acc1 += dt;
        if (s.acc1 > 0.018) {
          s.acc1 = 0;
          s.pos.set(vs.x + (nextRand(s) - 0.5) * 0.7, 0.3 + nextRand(s) * 0.7, vs.z + (nextRand(s) - 0.5) * 0.7);
          s.vel.set((nextRand(s) - 0.5) * 2.2, 2.8 + nextRand(s) * 3.2, (nextRand(s) - 0.5) * 2.2);
          ctx.vfx.spawnSpark(s.pos, s.vel, "#ffee66", 1.85, 0.62);
        }
      } else {
        vic.visible = false;
      }

      const landU = easeOutCubic(seg(u, 0.2, 1.0));
      atk.position.set(lerp(s.launchPos.x, vs.x, landU), lerp(3.95, 0, landU), lerp(s.launchPos.z, vs.z, landU));
      atk.rotation.set(0, lerp(s.yaw, 0, landU), 0);
      s.rifle.group.position.set(atk.position.x, atk.position.y + 0.7, atk.position.z);
      s.rifle.group.visible = landU < 0.78;

      const orb = u * 0.95;
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(orb) - s.dir.x * Math.sin(orb)) * 3.6,
        1.5 + u * 0.6,
        vs.z + (s.right.z * Math.cos(orb) - s.dir.z * Math.sin(orb)) * 3.6,
        vs.x,
        0.75,
        vs.z,
        42
      );
    } else {
      const u = seg(t, 0.9, 1.0);
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(0);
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
// 7. QUEEN ANIME SLASH — Pitch-dark crimson anime -> JoJo time-stop -> 20 slashes -> OBLITERATED!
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

    const behindX = vs.x + s.dir.x * 0.94;
    const behindZ = vs.z + s.dir.z * 0.94;

    if (t < 0.14) {
      // Phase 1: Pitch-dark anime mood + speed-lines vanish!
      const u = seg(t, 0, 0.14);
      fireOnce(s, "teleport", () => {
        ctx.setMood?.("anime", 1.0);
        ctx.playSfx("anime_teleport", 1.0);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffffff" });
        ctx.camera.punchFov?.(-8);
        ctx.vfx.spawnRing(ctx.attackerStart, "#00f8ff", 0.2, 3.2, 0.38);
        ctx.vfx.flashLight(ctx.attackerStart, "#00f8ff", 14, 10, 0.3);
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          s.pos.set(ctx.attackerStart.x, 0.55, ctx.attackerStart.z);
          s.vel.set(Math.cos(a) * 4.5, 1.0 + nextRand(s) * 2.5, Math.sin(a) * 4.5);
          ctx.vfx.spawnSpark(s.pos, s.vel, i % 2 === 0 ? "#00f8ff" : "#ff1155", 1.65, 0.38);
        }
      });

      const stretch = 1 + u * 2.6;
      atk.position.copy(ctx.attackerStart);
      atk.scale.set(Math.max(0.05, 1 - u * 0.95), stretch, Math.max(0.05, 1 - u * 0.95));
      atk.visible = u < 0.78;
      ks.katana.visible = false;
      ks.scabbard.visible = false;

      setCam(
        ctx,
        s,
        ctx.attackerStart.x + s.right.x * 2.7 + s.dir.x * 1.35,
        1.2,
        ctx.attackerStart.z + s.right.z * 2.7 + s.dir.z * 1.35,
        ctx.attackerStart.x,
        0.7,
        ctx.attackerStart.z,
        40
      );
    } else if (t < 0.32) {
      // Phase 2: JOJO TIME-STOP DROP + PIERCING CRIMSON EYE GLINT -> "OMAE WA..."
      const u = seg(t, 0.14, 0.32);
      ctx.camera.setTimeScale(0.18);
      ctx.camera.setRoll?.(lerp(-0.24, -0.14, u));

      fireOnce(s, "glint", () => {
        ctx.playSfx("time_stop_drop", 1.0);
        ctx.playSfx("anime_glint", 1.0);
        ctx.playSfx("vine_boom", 1.0);
        ctx.camera.punchFov?.(-12);
        ctx.camera.addShake(0.35);
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.emitHud({ type: "vignette", color: "#ff0022", intensity: 0.85, durationMs: 1200 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.82, durationMs: 260 });
        ctx.emitHud({
          type: "impact_callout",
          text: "OMAE WA...",
          subtext: "MOU SHINDEIRU",
          color: "#ff1133",
          durationMs: 950,
        });
        ctx.vfx.flashLight(vs, "#ff0828", 16, 10, 0.55);
      });

      atk.visible = true;
      atk.scale.set(1, 1, 1);
      atk.position.set(behindX, 0, behindZ);
      atk.rotation.set(0, s.yaw + Math.PI, 0);

      ks.scabbard.visible = true;
      ks.katana.visible = true;
      ks.scabbard.position.set(behindX + s.right.x * 0.34, 0.62, behindZ + s.right.z * 0.34);
      ks.scabbard.rotation.set(0.2, s.yaw + Math.PI, 0);
      ks.katana.position.copy(ks.scabbard.position);
      ks.katana.rotation.copy(ks.scabbard.rotation);

      ks.eyeGlint.visible = true;
      ks.eyeGlint.position.set(behindX - s.dir.x * 0.16, 1.18, behindZ - s.dir.z * 0.16);
      const glintPulse = Math.sin(u * Math.PI);
      ks.eyeGlint.scale.set(0.6 + glintPulse * 1.65, 0.6 + glintPulse * 1.65, 1);

      setCam(
        ctx,
        s,
        vs.x - s.dir.x * 1.85 + s.right.x * 0.62,
        0.96,
        vs.z - s.dir.z * 1.85 + s.right.z * 0.62,
        behindX,
        1.08,
        behindZ,
        26
      );
      ks.eyeGlint.lookAt(s.camPos);
    } else if (t < 0.66) {
      // Phase 3: RAPID 20 NEON KATANA SLASHES WITH FLASHING IMPACT FRAMES!
      const u = seg(t, 0.32, 0.66);
      ctx.camera.setTimeScale(0.32);
      ctx.camera.setRoll?.(Math.sin(u * Math.PI * 6) * 0.24);
      ks.eyeGlint.visible = false;

      fireOnce(s, "flurry_start", () => {
        ctx.emitHud({ type: "speed_lines", active: true, color: "#00f8ff" });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.85, durationMs: 360 });
      });

      const dartAngle = u * Math.PI * 12;
      const rad = 1.08;
      atk.position.set(vs.x + Math.cos(dartAngle) * rad, 0.15 + Math.abs(Math.sin(dartAngle * 2)) * 0.52, vs.z + Math.sin(dartAngle) * rad);
      atk.rotation.set(0.28, -dartAngle, 0.42);

      ks.scabbard.visible = false;
      ks.katana.visible = true;
      ks.katana.position.set(atk.position.x, atk.position.y + 0.65, atk.position.z);
      ks.katana.rotation.set(Math.sin(dartAngle * 3) * 1.3, -dartAngle + Math.PI / 2, dartAngle * 2.2);

      for (let i = 0; i < ks.slashes.length; i++) {
        const sl = ks.slashes[i];
        if (t >= sl.startT) {
          sl.mesh.visible = true;
          const age = clamp01((t - sl.startT) / 0.035);
          sl.mesh.scale.set(easeOutExpo(age), 1 + (1 - age) * 2.2, 1);
          sl.mat.opacity = 0.95;
          if (i > s.lastSlashIdx) {
            s.lastSlashIdx = i;
            if (i % 2 === 0) {
              ctx.playSfx("katana_slash", 0.95);
              ctx.camera.addShake(0.24);
            }
            if (i === 4 || i === 12) {
              ctx.emitHud({ type: "impact_frame", style: "crimson", durationMs: 95 });
              ctx.camera.punchFov?.(-6);
            } else if (i === 8 || i === 17) {
              ctx.emitHud({ type: "impact_frame", style: "invert", durationMs: 95 });
              ctx.emitHud({ type: "chromatic_glitch", intensity: 0.88, durationMs: 220 });
            }
            s.pos.set(vs.x + sl.mesh.position.x, vs.y + sl.mesh.position.y, vs.z + sl.mesh.position.z);
            s.vel.set((nextRand(s) - 0.5) * 6.0, 2.0 + nextRand(s) * 3.2, (nextRand(s) - 0.5) * 6.0);
            ctx.vfx.spawnSpark(s.pos, s.vel, i % 2 === 0 ? "#00f8ff" : "#ff1177", 1.75, 0.42);
          }
        }
      }

      const orb = u * Math.PI * 1.45;
      setCam(
        ctx,
        s,
        vs.x + Math.cos(orb) * 3.0,
        1.15 + Math.sin(u * Math.PI) * 0.85,
        vs.z + Math.sin(orb) * 3.0,
        vs.x,
        0.72,
        vs.z,
        35
      );
    } else if (t < 0.78) {
      // Phase 4: Slow metallic katana sheathe glide...
      const u = seg(t, 0.66, 0.78);
      ctx.camera.setTimeScale(0.45);
      ctx.camera.setRoll?.(lerp(0.1, 0, u));
      fireOnce(s, "sheathe_start", () => {
        ctx.emitHud({ type: "speed_lines", active: false });
      });

      atk.position.set(behindX, 0, behindZ);
      atk.rotation.set(0, s.yaw, 0);

      ks.scabbard.visible = true;
      ks.katana.visible = true;
      ks.scabbard.position.set(behindX + s.right.x * 0.36, 0.62, behindZ + s.right.z * 0.36);
      ks.scabbard.rotation.set(0.15, s.yaw, 0);

      const slideBack = lerp(-1.1, 0, easeInCubic(u));
      ks.katana.position.copy(ks.scabbard.position);
      ks.katana.position.x += Math.sin(s.yaw) * slideBack;
      ks.katana.position.z += Math.cos(s.yaw) * slideBack;
      ks.katana.rotation.copy(ks.scabbard.rotation);

      for (let i = 0; i < ks.slashes.length; i++) {
        ks.slashes[i].mat.opacity = 0.82 + Math.sin(t * 50 + i) * 0.18;
      }

      setCam(
        ctx,
        s,
        behindX + s.right.x * 2.1 + s.dir.x * 1.25,
        0.94,
        behindZ + s.right.z * 2.1 + s.dir.z * 1.25,
        lerp(behindX, vs.x, 0.45),
        0.72,
        lerp(behindZ, vs.z, 0.45),
        32
      );
    } else if (t < 0.825) {
      // Phase 4b: Crisp metallic CLICK -> brief razor-sharp silence!
      ctx.camera.setTimeScale(0.3);
      ctx.camera.setRoll?.(0);
      fireOnce(s, "sheathe_click_sfx", () => {
        ctx.playSfx("katana_sheathe", 1.0);
        ctx.vfx.flashLight(ks.scabbard.position, "#ffffff", 12, 8, 0.16);
      });
      atk.position.set(behindX, 0, behindZ);
      ks.katana.position.copy(ks.scabbard.position);
      for (let i = 0; i < ks.slashes.length; i++) {
        ks.slashes[i].mat.opacity = 1.0;
      }
      setCam(
        ctx,
        s,
        behindX + s.right.x * 2.1 + s.dir.x * 1.25,
        0.94,
        behindZ + s.right.z * 2.1 + s.dir.z * 1.25,
        vs.x,
        0.72,
        vs.z,
        32
      );
    } else {
      // Phase 5: OBLITERATED — 60-SHARD NEON EXPLOSION!
      const u = seg(t, 0.825, 1.0);
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(0);

      fireOnce(s, "sheathe_shatter", () => {
        ctx.playSfx("shatter", 1.0);
        ctx.playSfx("explosion_big", 0.9);
        ctx.camera.hitStop(0.12);
        ctx.camera.addShake(1.0);
        ctx.camera.punchFov?.(-18);
        ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 150 });
        ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 480 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.94, durationMs: 320 });
        ctx.emitHud({
          type: "impact_callout",
          text: "OBLITERATED",
          subtext: "20-HIT JUDGEMENT CUT",
          color: "#00f8ff",
          durationMs: 1350,
        });
        ctx.emitHud({ type: "screen_flash", color: "#ccffff", opacity: 0.88, durationMs: 280 });
        ctx.vfx.flashLight(vs, "#00f8ff", 26, 16, 0.65);
        ctx.vfx.spawnRing(vs, "#00f8ff", 0.25, 5.4, 0.65);
        ctx.vfx.spawnRing(vs, "#ff1177", 0.18, 3.8, 0.5);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.12, 2.5, 0.35);
        shatterVictim(ctx, s, vs, 60, 6.8, "#00f8ff");
        vic.visible = false;
      });

      const fade = Math.max(0, 1 - u * 4.5);
      for (let i = 0; i < ks.slashes.length; i++) {
        ks.slashes[i].mat.opacity = fade;
        ks.slashes[i].mesh.visible = fade > 0.01;
      }

      const settle = easeOutCubic(seg(u, 0.18, 1.0));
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
// 8. QUEEN ORBITAL LASER — Void -> Royal blinding sky-to-ground ORBITAL STRIKE!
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

    if (t < 0.2) {
      // Phase 1: Void mood + Queen levitates regally with spinning crown halo
      const u = easeOutCubic(seg(t, 0, 0.2));
      fireOnce(s, "levitate", () => {
        ctx.setMood?.("void", 0.95);
        ctx.playSfx("whoosh", 0.95);
        ctx.vfx.flashLight(ctx.attackerStart, "#44eeff", 10, 8, 0.5);
      });
      ctx.camera.setRoll?.(u * 0.12);

      atk.position.set(ctx.attackerStart.x, u * 1.95, ctx.attackerStart.z);
      atk.rotation.set(0, s.yaw, 0);

      p.crownHalo.visible = true;
      p.crownHalo.position.set(atk.position.x, atk.position.y + 1.52, atk.position.z);
      p.crownHalo.rotation.y = t * 5.0;
      p.crownHalo.scale.setScalar(0.25 + u * 0.95);

      setCam(
        ctx,
        s,
        atk.position.x + s.right.x * 2.7 + s.dir.x * 1.45,
        0.85 + u * 0.9,
        atk.position.z + s.right.z * 2.7 + s.dir.z * 1.45,
        atk.position.x,
        atk.position.y + 0.9,
        atk.position.z,
        38
      );
    } else if (t < 0.44) {
      // Phase 2: Spinning targeting lock rings clamp onto victim square!
      const u = seg(t, 0.2, 0.44);
      ctx.camera.setRoll?.(lerp(0.12, -0.14, u));
      fireOnce(s, "charge", () => {
        ctx.playSfx("laser_charge", 1.0);
        ctx.emitHud({ type: "vignette", color: "#00ccff", intensity: 0.65, durationMs: 1400 });
        ctx.vfx.flashLight(vs, "#00f4ff", 14, 10, 1.0);
      });

      if (u > 0.72) {
        fireOnce(s, "lock_snap", () => {
          ctx.playSfx("scope_beep", 1.0);
          ctx.camera.punchFov?.(-8);
        });
      }

      atk.position.set(ctx.attackerStart.x, 1.95 + Math.sin(t * 8) * 0.12, ctx.attackerStart.z);
      p.crownHalo.position.set(atk.position.x, atk.position.y + 1.52, atk.position.z);
      p.crownHalo.rotation.y = t * 9.0;

      p.targetGroup.visible = true;
      const lockScale = lerp(2.3, 0.96, easeOutCubic(u));
      p.targetGroup.scale.setScalar(lockScale);
      p.targetRings[0].rotation.z = t * 10;
      p.targetRings[1].rotation.z = -t * 7.5;
      p.targetRings[2].rotation.z = t * 5.5;

      s.acc1 += dt;
      if (s.acc1 > 0.016) {
        s.acc1 = 0;
        const a = nextRand(s) * Math.PI * 2;
        const r = 0.4 + nextRand(s) * 0.75;
        s.pos.set(vs.x + Math.cos(a) * r, 0.08, vs.z + Math.sin(a) * r);
        s.vel.set(-Math.cos(a) * 0.8, 4.2 + nextRand(s) * 3.5, -Math.sin(a) * 0.8);
        ctx.vfx.spawnSpark(s.pos, s.vel, nextRand(s) > 0.3 ? "#33f4ff" : "#ffe066", 1.65, 0.5);
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.2 - s.dir.x * 2.6,
        lerp(2.2, 3.7, u),
        vs.z + s.right.z * 4.2 - s.dir.z * 2.6,
        vs.x,
        0.65,
        vs.z,
        44
      );
    } else if (t < 0.78) {
      // Phase 3: BLINDING SKY-TO-GROUND ORBITAL ION BEAM -> ORBITAL STRIKE!
      const u = seg(t, 0.44, 0.78);
      ctx.camera.setTimeScale(u < 0.14 ? 0.45 : 1.0);
      ctx.camera.setRoll?.(Math.sin(u * Math.PI * 3) * 0.12 * (1 - u));

      fireOnce(s, "beam_fire", () => {
        ctx.setMood?.("royal", 1.0);
        ctx.playSfx("laser_beam", 1.0);
        ctx.playSfx("explosion_big", 0.95);
        ctx.camera.hitStop(0.11);
        ctx.camera.punchFov?.(-16);
        ctx.emitHud({ type: "impact_frame", style: "invert", durationMs: 150 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.92, durationMs: 360 });
        ctx.emitHud({ type: "screen_shake", intensity: 0.96, durationMs: 500 });
        ctx.emitHud({
          type: "impact_callout",
          text: "ORBITAL STRIKE",
          subtext: "ION CANNON LOCKED",
          color: "#33f4ff",
          durationMs: 1350,
        });
        ctx.emitHud({ type: "screen_flash", color: "#ccffff", opacity: 0.9, durationMs: 380 });
        ctx.vfx.flashLight(vs, "#44f4ff", 28, 18, 1.45);
        ctx.vfx.spawnRing(vs, "#00f4ff", 0.35, 6.2, 0.82);
        ctx.vfx.spawnRing(vs, "#ffe066", 0.25, 4.4, 0.62);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.18, 3.0, 0.42);
        p.scorchGroup.visible = true;
      });

      if (u < 0.84) {
        ctx.camera.addShake(0.42 * (1 - u * 0.45));
      }

      p.beamGroup.visible = true;
      const beamWidth = u < 0.12 ? easeOutExpo(u / 0.12) * 1.58 : u > 0.76 ? Math.max(0.02, (1 - (u - 0.76) / 0.24) * 1.3) : 1.28 + Math.sin(t * 60) * 0.22;
      p.beamCore.scale.set(beamWidth, 1, beamWidth);
      p.beamOuter.scale.set(beamWidth * 1.28, 1, beamWidth * 1.28);
      p.beamFlare.scale.setScalar(beamWidth * 1.28);
      p.targetGroup.visible = u < 0.76;
      p.targetGroup.rotation.y += dt * 12;

      if (u < 0.45) {
        const vap = u / 0.45;
        vic.position.set(vs.x + (nextRand(s) - 0.5) * 0.16, vap * 0.45, vs.z + (nextRand(s) - 0.5) * 0.16);
        vic.scale.set(Math.max(0.08, 1 - vap * 0.75), 1 + vap * 0.75, Math.max(0.08, 1 - vap * 0.75));
      } else {
        fireOnce(s, "vaporized", () => {
          ctx.playSfx("shatter", 1.0);
          shatterVictim(ctx, s, vs, 52, 6.0, "#33f4ff");
          vic.visible = false;
        });
      }

      s.acc1 += dt;
      if (s.acc1 > 0.016) {
        s.acc1 = 0;
        const a = t * 20 + nextRand(s) * Math.PI * 2;
        const r = 0.6 + nextRand(s) * 0.65;
        s.pos.set(vs.x + Math.cos(a) * r, 0.15 + nextRand(s) * 1.5, vs.z + Math.sin(a) * r);
        s.vel.set(Math.cos(a) * 2.2, 6.5 + nextRand(s) * 5.5, Math.sin(a) * 2.2);
        ctx.vfx.spawnSpark(s.pos, s.vel, nextRand(s) > 0.35 ? "#55f4ff" : "#ffdd44", 1.9, 0.6);
        ctx.vfx.spawnFire(s.pos, s.vel, 1.35, 0.48, "#ff7711");
      }
      s.acc2 += dt;
      if (s.acc2 > 0.18 && u < 0.74) {
        s.acc2 = 0;
        ctx.vfx.spawnRing(vs, "#33eeff", 0.35, 4.8, 0.58);
      }

      p.crownHalo.position.set(atk.position.x, atk.position.y + 1.52, atk.position.z);
      p.crownHalo.rotation.y = t * 12;

      const orb = u * 0.9;
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(orb) - s.dir.x * Math.sin(orb)) * 4.8,
        2.5 + Math.sin(u * Math.PI) * 1.3,
        vs.z + (s.right.z * Math.cos(orb) - s.dir.z * Math.sin(orb)) * 4.8,
        vs.x,
        1.65,
        vs.z,
        48
      );
    } else {
      // Phase 4: Molten crater smolders, Queen glides onto tile
      const u = seg(t, 0.78, 1.0);
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(0);
      p.beamGroup.visible = false;
      p.targetGroup.visible = false;
      vic.visible = false;

      p.scorchGroup.visible = true;
      p.scorchRingMat.opacity = lerp(0.96, 0.45, u);

      const glide = easeOutCubic(u);
      atk.position.set(
        lerp(ctx.attackerStart.x, vs.x, glide),
        lerp(1.95, 0, glide),
        lerp(ctx.attackerStart.z, vs.z, glide)
      );
      atk.rotation.set(0, lerp(s.yaw, 0, glide), 0);
      p.crownHalo.position.set(atk.position.x, atk.position.y + 1.52, atk.position.z);
      p.crownHalo.scale.setScalar(Math.max(0.01, 1 - u));
      p.crownHalo.visible = u < 0.92;

      s.acc1 += dt;
      if (s.acc1 > 0.036) {
        s.acc1 = 0;
        s.pos.set(vs.x + (nextRand(s) - 0.5) * 0.85, 0.08, vs.z + (nextRand(s) - 0.5) * 0.85);
        s.vel.set(0, 1.5 + nextRand(s) * 1.1, 0);
        ctx.vfx.spawnSmoke(s.pos, s.vel, 1.55, 0.85, "#4c5260");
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
// 9. QUEEN AIRSTRIKE — Dual SMG spin-fire -> 3 supersonic jets -> 5-blast AIRSTRIKE!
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

    if (t < 0.26) {
      // Phase 1: Tactical mood + Dual SMG spin-fire + red flare toss!
      const u = seg(t, 0, 0.26);
      fireOnce(s, "smg1", () => {
        ctx.setMood?.("tactical", 0.9);
        ctx.playSfx("smg_burst", 1.0);
        ctx.camera.punchFov?.(-6);
      });
      if (u > 0.48) fireOnce(s, "smg2", () => ctx.playSfx("smg_burst", 0.95));
      ctx.camera.setRoll?.(lerp(0, -0.15, Math.sin(u * Math.PI)));

      atk.position.lerpVectors(ctx.attackerStart, s.approach, easeOutCubic(Math.min(1, u * 2.2)));
      const spin = u < 0.62 ? Math.sin(u * Math.PI * 3.5) * 0.65 : 0;
      atk.rotation.set(0, s.yaw + spin, 0);

      p.smgLeft.group.visible = true;
      p.smgRight.group.visible = true;
      p.smgLeft.group.position.set(atk.position.x - s.right.x * 0.45, 0.72, atk.position.z - s.right.z * 0.45);
      p.smgRight.group.position.set(atk.position.x + s.right.x * 0.45, 0.72, atk.position.z + s.right.z * 0.45);
      p.smgLeft.group.lookAt(vs.x, 0.55, vs.z);
      p.smgRight.group.lookAt(vs.x, 0.55, vs.z);

      const flashOn = Math.floor(t * 54) % 2 === 0;
      p.smgLeft.muzzleFlash.visible = flashOn;
      p.smgRight.muzzleFlash.visible = !flashOn;

      s.acc1 += dt;
      if (s.acc1 > 0.03) {
        s.acc1 = 0;
        const gun = nextRand(s) > 0.5 ? p.smgLeft : p.smgRight;
        gun.muzzleTip.getWorldPosition(s.v1);
        s.v2.set(vs.x + (nextRand(s) - 0.5) * 1.05, 0.18 + nextRand(s) * 0.9, vs.z + (nextRand(s) - 0.5) * 1.05);
        ctx.vfx.spawnTracer(s.v1, s.v2, "#ffdd55", 0.045, 0.16);
        s.vel.set((nextRand(s) - 0.5) * 3.8, 2.5 + nextRand(s) * 1.8, (nextRand(s) - 0.5) * 3.8);
        ctx.vfx.spawnSpark(s.v2, s.vel, "#ffbb33", 1.4, 0.34);
        s.vel.set(s.right.x * (nextRand(s) > 0.5 ? 2.2 : -2.2), 2.5, s.right.z * 1.8);
        ctx.vfx.spawnCasing(gun.group.position, s.vel, 1.15);
      }

      const flareU = seg(u, 0.3, 1.0);
      if (flareU > 0) {
        p.flare.visible = true;
        p.flare.position.set(
          lerp(atk.position.x, vs.x + s.right.x * 0.45, flareU),
          0.14 + Math.sin(flareU * Math.PI) * 2.35,
          lerp(atk.position.z, vs.z + s.right.z * 0.45, flareU)
        );
        p.flare.rotation.set(flareU * 11, 0, flareU * 9);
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
    } else if (t < 0.58) {
      // Phase 2: Crimson flare smoke billows -> 3 supersonic jets streak overhead dropping 5 bombs!
      const u = seg(t, 0.26, 0.58);
      p.smgLeft.group.visible = false;
      p.smgRight.group.visible = false;
      p.smgLeft.muzzleFlash.visible = false;
      p.smgRight.muzzleFlash.visible = false;

      p.flare.visible = true;
      p.flare.position.set(vs.x + s.right.x * 0.45, 0.14, vs.z + s.right.z * 0.45);
      ctx.camera.setRoll?.(lerp(0, 0.16, Math.sin(u * Math.PI)));

      s.acc1 += dt;
      if (s.acc1 > 0.022) {
        s.acc1 = 0;
        s.pos.set(p.flare.position.x, 0.28, p.flare.position.z);
        s.vel.set((nextRand(s) - 0.5) * 1.1, 3.0 + nextRand(s) * 2.0, (nextRand(s) - 0.5) * 1.1);
        ctx.vfx.spawnSmoke(s.pos, s.vel, 1.9, 1.05, "#ee1828");
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ff4455", 1.55, 0.4);
      }

      const jetU = seg(u, 0.26, 1.0);
      if (jetU > 0) {
        fireOnce(s, "jets", () => {
          ctx.playSfx("jet_flyby", 1.0);
          ctx.camera.punchFov?.(-10);
          ctx.camera.addShake(0.32);
        });
        for (let i = 0; i < 3; i++) {
          const j = p.jets[i];
          j.visible = true;
          const along = lerp(-13, 14, jetU) + JET_OFFSETS[i][2];
          j.position.set(
            vs.x + s.dir.x * along + s.right.x * JET_OFFSETS[i][0],
            JET_OFFSETS[i][1],
            vs.z + s.dir.z * along + s.right.z * JET_OFFSETS[i][0]
          );
          j.rotation.set(0, s.yaw, 0);
        }

        // Release 5 bombs plunging diagonally toward target zone!
        for (let i = 0; i < 5; i++) {
          const bU = seg(jetU, 0.3 + i * 0.08, 0.78 + i * 0.05);
          const bomb = p.bombs[i];
          if (bU > 0 && bU < 1) {
            bomb.visible = true;
            const spread = (i - 2) * 0.62;
            bomb.position.set(
              vs.x + s.dir.x * (spread - (1 - bU) * 2.4),
              lerp(4.2, 0.12, easeInCubic(bU)),
              vs.z + s.dir.z * (spread - (1 - bU) * 2.4)
            );
            bomb.rotation.set(0.38, s.yaw, 0);
          } else {
            bomb.visible = false;
          }
        }
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 5.6 - s.dir.x * 2.8,
        lerp(2.1, 3.8, smoothstep(u)),
        vs.z + s.right.z * 5.6 - s.dir.z * 2.8,
        vs.x,
        lerp(0.8, 2.6, Math.sin(u * Math.PI)),
        vs.z,
        48
      );
    } else if (t < 0.88) {
      // Phase 3: ROARING 5-BLAST CARPET-BOMBING CHAIN -> AIRSTRIKE!
      const u = seg(t, 0.58, 0.88);
      for (const j of p.jets) j.visible = false;
      for (const b of p.bombs) b.visible = false;
      p.flare.visible = false;
      ctx.camera.setRoll?.(Math.sin(u * Math.PI * 5) * 0.14 * (1 - u));

      fireOnce(s, "chain_sfx", () => {
        ctx.setMood?.("inferno", 1.0);
        ctx.playSfx("explosion_chain", 1.0);
        ctx.camera.hitStop(0.08);
        ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 480 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.85, durationMs: 320 });
        ctx.emitHud({
          type: "impact_callout",
          text: "AIRSTRIKE!",
          subtext: "DANGER CLOSE",
          color: "#ff6622",
          durationMs: 1300,
        });
      });

      for (let i = 0; i < CARPET_BOMB_TIMES.length; i++) {
        if (u >= CARPET_BOMB_TIMES[i] && s.bombedCount <= i) {
          s.bombedCount = i + 1;
          const along = (i - 2) * 0.68;
          const side = (i % 2 === 0 ? 1 : -1) * 0.28;
          s.v1.set(vs.x + s.dir.x * along + s.right.x * side, 0.15, vs.z + s.dir.z * along + s.right.z * side);

          ctx.camera.addShake(0.68);
          ctx.camera.punchFov?.(i === 2 ? -14 : -8);
          ctx.vfx.flashLight(s.v1, "#ff7711", 20, 14, 0.45);
          ctx.vfx.spawnRing(s.v1, "#ff5500", 0.25, 4.4, 0.6);

          if (i === 0 || i === 2) {
            ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: i === 2 ? 130 : 95 });
          }

          if (i === 2) {
            ctx.playSfx("explosion_big", 1.0);
            ctx.playSfx("shatter", 1.0);
            ctx.emitHud({ type: "screen_flash", color: "#ffbb44", opacity: 0.85, durationMs: 280 });
            ctx.vfx.spawnRing(vs, "#ffee55", 0.2, 5.2, 0.68);
            shatterVictim(ctx, s, vs, 54, 6.8, "#ff6611");
            vic.visible = false;
          }

          for (let k = 0; k < 14; k++) {
            const a = (k / 14) * Math.PI * 2;
            s.vel.set(Math.cos(a) * (2.4 + nextRand(s) * 3.4), 3.8 + nextRand(s) * 4.8, Math.sin(a) * (2.4 + nextRand(s) * 3.4));
            ctx.vfx.spawnFire(s.v1, s.vel, 2.35, 0.72, k % 2 === 0 ? "#ff5500" : "#ffbb22");
            ctx.vfx.spawnSmoke(s.v1, s.vel, 2.35, 1.15, "#2b2626");
          }
        }
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 5.2 - s.dir.x * 3.0,
        2.85,
        vs.z + s.right.z * 5.2 - s.dir.z * 3.0,
        vs.x,
        1.1,
        vs.z,
        46
      );
    } else {
      const u = easeOutCubic(seg(t, 0.88, 1.0));
      ctx.camera.setRoll?.(0);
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
// 10. QUEEN BLACK HOLE — Abyssal Void -> Golden Snap + VINE BOOM -> Singularity -> ERASED!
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
    const holeY = 2.45;

    if (t < 0.17) {
      // Phase 1: Void abyssal mood + Golden Thanos-Snap!
      const u = seg(t, 0, 0.17);
      fireOnce(s, "void_mood", () => {
        ctx.setMood?.("void", 1.0);
      });
      atk.position.set(ctx.attackerStart.x, easeOutCubic(u) * 0.72, ctx.attackerStart.z);
      atk.rotation.set(0, s.yaw, 0);

      if (u > 0.42) {
        fireOnce(s, "snap", () => {
          ctx.playSfx("blackhole_snap", 1.0);
          ctx.playSfx("vine_boom", 1.0);
          ctx.camera.hitStop(0.09);
          ctx.camera.punchFov?.(-12);
          ctx.camera.addShake(0.45);
          ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 120 });
          ctx.emitHud({ type: "screen_flash", color: "#ffe577", opacity: 0.85, durationMs: 280 });
          ctx.vfx.flashLight(atk.position, "#ffdd44", 18, 12, 0.5);
          ctx.vfx.spawnRing(atk.position, "#ffdd44", 0.2, 3.8, 0.52);
        });
        const snapU = seg(u, 0.42, 1.0);
        p.snapStar.visible = true;
        p.snapStar.position.set(atk.position.x + s.dir.x * 0.48, atk.position.y + 0.98, atk.position.z + s.dir.z * 0.48);
        p.snapStar.scale.setScalar(Math.sin(snapU * Math.PI) * 1.75 + 0.01);
        p.snapStar.rotation.z = snapU * Math.PI;
      }

      setCam(
        ctx,
        s,
        atk.position.x + s.right.x * 2.3 + s.dir.x * 1.55,
        1.15,
        atk.position.z + s.right.z * 2.3 + s.dir.z * 1.55,
        atk.position.x,
        0.95,
        atk.position.z,
        36
      );
      p.snapStar.lookAt(s.camPos);
    } else if (t < 0.74) {
      // Phase 2: Swirling dark accretion singularity + SPAGHETTIFY + chromatic warp!
      const u = seg(t, 0.17, 0.74);
      ctx.camera.setTimeScale(u > 0.35 ? 0.65 : 1.0);
      ctx.camera.setRoll?.(Math.sin(u * Math.PI * 1.5) * 0.28);
      p.snapStar.visible = false;

      fireOnce(s, "warp", () => {
        ctx.playSfx("blackhole_warp", 1.0);
        ctx.emitHud({ type: "vignette", color: "#5500cc", intensity: 0.78, durationMs: 2600 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.85, durationMs: 360 });
        ctx.vfx.flashLight(vs, "#aa44ff", 18, 12, 1.4);
      });

      if (u > 0.58) {
        fireOnce(s, "warp_pulse", () => {
          ctx.emitHud({ type: "chromatic_glitch", intensity: 0.92, durationMs: 320 });
          ctx.camera.addShake(0.32);
        });
      }

      p.singularity.visible = true;
      p.singularity.position.set(vs.x, holeY, vs.z);
      const grow = easeOutBack(Math.min(1, u * 3.0));
      p.singularity.scale.setScalar(grow * (1 + Math.sin(t * 28) * 0.05));
      p.diskInner.rotation.z = t * 11.5;
      p.diskOuter.rotation.z = -t * 7.5;
      p.lensRing.rotation.y = t * 6.0;

      const pull = easeInCubic(seg(u, 0.15, 0.96));
      const spiralAng = pull * Math.PI * 6;
      const spiralR = (1 - pull) * 0.48 * Math.sin(pull * Math.PI);
      vic.position.set(
        vs.x + Math.cos(spiralAng) * spiralR,
        lerp(0, holeY, pull),
        vs.z + Math.sin(spiralAng) * spiralR
      );
      const pinch = Math.max(0.05, 1 - pull * 0.9);
      const stretchY = pull < 0.78 ? 1 + pull * 3.8 : Math.max(0.04, (1 - (pull - 0.78) / 0.22) * 4.0);
      vic.scale.set(pinch, stretchY, pinch);
      vic.rotation.set(pull * 1.6, spiralAng * 1.8, Math.sin(spiralAng) * 0.45);
      if (u > 0.96) vic.visible = false;

      // Dense swirling vortex particles pulled violently into singularity!
      s.acc1 += dt;
      if (s.acc1 > 0.012) {
        s.acc1 = 0;
        const a = nextRand(s) * Math.PI * 2;
        const r = 1.8 + nextRand(s) * 2.0;
        const py = 0.15 + nextRand(s) * 3.8;
        s.pos.set(vs.x + Math.cos(a) * r, py, vs.z + Math.sin(a) * r);
        s.vel.set(vs.x - s.pos.x, holeY - py, vs.z - s.pos.z).normalize().multiplyScalar(6.2);
        s.vel.x += -Math.sin(a) * 2.8;
        s.vel.z += Math.cos(a) * 2.8;
        ctx.vfx.spawnSpark(s.pos, s.vel, nextRand(s) > 0.42 ? "#cc55ff" : "#ffaa33", 1.75, 0.54);
      }

      const orb = u * 2.5;
      setCam(
        ctx,
        s,
        vs.x + Math.cos(orb) * 4.4,
        1.5 + Math.sin(u * Math.PI) * 1.4,
        vs.z + Math.sin(orb) * 4.4,
        vs.x,
        holeY * 0.72,
        vs.z,
        lerp(42, 52, Math.sin(u * Math.PI))
      );
    } else if (t < 0.88) {
      // Phase 3: VIOLENT BLINDING SINGULARITY COLLAPSE -> ERASED!
      const u = seg(t, 0.74, 0.88);
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(lerp(-0.2, 0, u));
      vic.visible = false;

      if (u < 0.3) {
        const pinchScale = Math.max(0.04, 1 - (u / 0.3) * 0.94);
        p.singularity.scale.setScalar(pinchScale);
      } else {
        p.singularity.visible = false;
        fireOnce(s, "collapse", () => {
          ctx.playSfx("blackhole_collapse", 1.0);
          ctx.playSfx("shatter", 1.0);
          ctx.camera.hitStop(0.13);
          ctx.camera.addShake(1.0);
          ctx.camera.punchFov?.(-18);
          ctx.emitHud({ type: "impact_frame", style: "invert", durationMs: 155 });
          ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 500 });
          ctx.emitHud({ type: "chromatic_glitch", intensity: 1.0, durationMs: 360 });
          ctx.emitHud({
            type: "impact_callout",
            text: "ERASED",
            subtext: "EVENT HORIZON",
            color: "#cc66ff",
            durationMs: 1350,
          });
          ctx.emitHud({ type: "screen_flash", color: "#e6ccff", opacity: 0.92, durationMs: 360 });
          s.v1.set(vs.x, holeY, vs.z);
          ctx.vfx.flashLight(s.v1, "#cc66ff", 28, 18, 0.85);
          ctx.vfx.spawnRing(s.v1, "#cc55ff", 0.3, 6.8, 0.78);
          ctx.vfx.spawnRing(vs, "#ffaa22", 0.25, 5.6, 0.68);
          ctx.vfx.spawnRing(s.v1, "#ffffff", 0.18, 3.8, 0.45);
          shatterVictim(ctx, s, s.v1, 60, 7.6, "#cc55ff");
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
      const u = easeOutCubic(seg(t, 0.88, 1.0));
      ctx.camera.setRoll?.(0);
      p.singularity.visible = false;
      vic.visible = false;
      atk.position.set(
        lerp(ctx.attackerStart.x, vs.x, u),
        lerp(0.72, 0, u),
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
// 11. KING GOLDEN NUKE — Nuclear Amber -> Briefcase + VINE BOOM -> Siren -> MUSHROOM CLOUD!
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

    if (t < 0.22) {
      // Phase 1: Nuclear mood + Hinged golden briefcase + launch codes + VINE BOOM!
      const u = seg(t, 0, 0.22);
      fireOnce(s, "nuke_mood", () => {
        ctx.setMood?.("nuclear", 1.0);
      });
      atk.position.copy(ctx.attackerStart);
      atk.rotation.set(0, s.yaw, 0);

      p.briefcase.visible = true;
      p.briefcase.position.set(
        ctx.attackerStart.x + s.dir.x * 0.72,
        0.54,
        ctx.attackerStart.z + s.dir.z * 0.72
      );
      p.briefcase.rotation.set(0, s.yaw + Math.PI, 0);
      p.lidPivot.rotation.x = -easeOutBack(Math.min(1, u * 2.5)) * 1.65;

      if (u > 0.34) {
        fireOnce(s, "beep1", () => {
          ctx.playSfx("briefcase_beep", 0.95);
          ctx.vfx.flashLight(p.briefcase.position, "#ffdd44", 10, 8, 0.25);
        });
      }
      if (u > 0.56) {
        fireOnce(s, "beep2", () => ctx.playSfx("briefcase_beep", 1.0));
      }
      if (u > 0.78) {
        fireOnce(s, "beep3", () => {
          ctx.playSfx("briefcase_beep", 1.0);
          ctx.playSfx("vine_boom", 1.0);
          ctx.camera.punchFov?.(-10);
          ctx.camera.addShake(0.32);
          p.keypadMat.color.setHex(0xff1822);
          ctx.vfx.flashLight(p.briefcase.position, "#ff2211", 14, 9, 0.35);
        });
      }

      setCam(
        ctx,
        s,
        ctx.attackerStart.x + s.right.x * 1.95 + s.dir.x * 1.4,
        1.25,
        ctx.attackerStart.z + s.right.z * 1.95 + s.dir.z * 1.4,
        p.briefcase.position.x,
        0.68,
        p.briefcase.position.z,
        35
      );
    } else if (t < 0.38) {
      // Phase 2: Crimson/gold warning strobes + NUKE SIREN + "TACTICAL NUKE" callout!
      const u = seg(t, 0.22, 0.38);
      p.briefcase.visible = u < 0.22;
      ctx.camera.setRoll?.(lerp(0, -0.16, u));

      fireOnce(s, "siren", () => {
        ctx.playSfx("nuke_siren", 1.0);
        ctx.emitHud({ type: "vignette", color: "#ff2200", intensity: 0.78, durationMs: 1400 });
        ctx.emitHud({
          type: "impact_callout",
          text: "TACTICAL NUKE",
          subtext: "INCOMING!",
          color: "#ffaa00",
          durationMs: 1150,
        });
      });

      p.strobeGroup.visible = true;
      const pulse = 0.5 + 0.5 * Math.sin(t * 48);
      p.strobeMat.color.setHex(pulse > 0.5 ? 0xff1818 : 0xffcc11);
      p.strobeMat.opacity = 0.55 + pulse * 0.45;
      p.strobeGroup.scale.setScalar(0.95 + pulse * 0.32);
      p.strobeGroup.rotation.y = t * 6.5;

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.8 - s.dir.x * 3.0,
        lerp(2.1, 3.6, u),
        vs.z + s.right.z * 4.8 - s.dir.z * 3.0,
        vs.x,
        lerp(0.6, 6.2, u),
        vs.z,
        48
      );
    } else if (t < 0.52) {
      // Phase 3: ORBITAL GOLDEN WARHEAD PLUNGE!
      const u = easeInCubic(seg(t, 0.38, 0.52));
      ctx.camera.setRoll?.(lerp(-0.16, 0.14, u));
      fireOnce(s, "drop_whoosh", () => {
        ctx.playSfx("whoosh", 1.0);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffbb22" });
      });

      p.strobeGroup.visible = true;
      p.warhead.visible = true;
      const wy = lerp(22.5, 0.48, u);
      p.warhead.position.set(vs.x, wy, vs.z);
      p.warhead.rotation.y = t * 10;

      s.acc1 += dt;
      if (s.acc1 > 0.014) {
        s.acc1 = 0;
        s.pos.set(vs.x, wy + 1.1, vs.z);
        s.vel.set((nextRand(s) - 0.5) * 1.8, 4.2, (nextRand(s) - 0.5) * 1.8);
        ctx.vfx.spawnFire(s.pos, s.vel, 2.2, 0.5, "#ffbb11");
        ctx.vfx.spawnSmoke(s.pos, s.vel, 2.3, 0.92, "#e0d8cc");
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 5.6 - s.dir.x * 3.4,
        3.2,
        vs.z + s.right.z * 5.6 - s.dir.z * 3.4,
        vs.x,
        Math.min(wy, 11),
        vs.z,
        lerp(48, 36, u)
      );
    } else if (t < 0.9) {
      // Phase 4: NUCLEAR DETONATION -> BW->GOLD IMPACT FRAMES -> TOWERING MUSHROOM CLOUD!
      const u = seg(t, 0.52, 0.9);
      p.warhead.visible = false;
      p.strobeGroup.visible = false;
      ctx.camera.setRoll?.(Math.sin(u * Math.PI * 4) * 0.12 * (1 - u));

      fireOnce(s, "detonate", () => {
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.playSfx("nuke_detonate", 1.0);
        ctx.playSfx("shatter", 1.0);
        ctx.camera.hitStop(0.15);
        ctx.camera.addShake(1.0);
        ctx.camera.punchFov?.(-20);
        ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 140 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 1.0, durationMs: 380 });
        ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 500 });
        ctx.emitHud({ type: "screen_flash", color: "#fff8dc", opacity: 0.98, durationMs: 720 });
        ctx.vfx.flashLight(vs, "#ffe466", 30, 24, 2.0);
        // Double/Triple colossal expanding golden shockwave rings across the ENTIRE board!
        ctx.vfx.spawnRing(vs, "#ffdd33", 0.4, 11.8, 1.35);
        ctx.vfx.spawnRing(vs, "#ff6600", 0.3, 8.8, 1.05);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.25, 6.4, 0.72);
        shatterVictim(ctx, s, vs, 64, 8.2, "#ffdd33");
        vic.visible = false;
      });

      // Second golden impact flash + follow-up shockwave ring!
      if (u > 0.08) {
        fireOnce(s, "detonate_gold_frame", () => {
          ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 150 });
          ctx.vfx.spawnRing(vs, "#ffee66", 0.5, 10.6, 1.15);
        });
      }

      if (u < 0.52) {
        ctx.camera.addShake(0.42 * (1 - u / 0.52));
      }

      // Towering volumetric mushroom cloud blooms across the entire arena!
      p.mushroom.visible = true;
      const bloom = easeOutExpo(Math.min(1, u * 2.0));
      const fadeOut = u > 0.8 ? Math.max(0.05, 1 - (u - 0.8) / 0.2) : 1;
      p.mushroom.scale.set(
        (0.4 + bloom * 1.28) * fadeOut,
        (0.24 + bloom * 1.52) * fadeOut,
        (0.4 + bloom * 1.28) * fadeOut
      );
      p.mushroomCap.rotation.y = u * 1.5;
      p.mushroomStem.rotation.y = -u * 1.0;

      const condU = clamp01(u * 1.45);
      p.condensationRing.position.y = lerp(1.4, 3.6, condU);
      p.condensationRing.scale.setScalar(0.7 + condU * 1.55);

      s.acc1 += dt;
      if (s.acc1 > 0.02 && u < 0.82) {
        s.acc1 = 0;
        const a = nextRand(s) * Math.PI * 2;
        const r = 0.75 + nextRand(s) * 2.2;
        s.pos.set(vs.x + Math.cos(a) * r, 0.3, vs.z + Math.sin(a) * r);
        s.vel.set(Math.cos(a) * 2.8, 3.8 + nextRand(s) * 4.0, Math.sin(a) * 2.8);
        ctx.vfx.spawnFire(s.pos, s.vel, 2.45, 0.75, nextRand(s) > 0.35 ? "#ff7700" : "#ffdd33");
        ctx.vfx.spawnSmoke(s.pos, s.vel, 2.6, 1.25, "#3a2c24");
      }

      const orb = u * 1.2;
      setCam(
        ctx,
        s,
        vs.x + (s.right.x * Math.cos(orb) - s.dir.x * Math.sin(orb)) * 8.8,
        4.1 + Math.sin(u * Math.PI) * 1.8,
        vs.z + (s.right.z * Math.cos(orb) - s.dir.z * Math.sin(orb)) * 8.8,
        vs.x,
        2.6,
        vs.z,
        52
      );
    } else {
      const u = easeOutCubic(seg(t, 0.9, 1.0));
      ctx.camera.setRoll?.(0);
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
// 12. KING BANHAMMER — Royal obsidian-gold -> Heavenly hammer + VINE BOOM -> BANNED!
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

    // Stand exact striking distance for the colossal 2.48-unit Ban-Hammer head!
    const strikeX = vs.x - s.dir.x * 2.45;
    const strikeZ = vs.z - s.dir.z * 2.45;

    if (t < 0.26) {
      // Phase 1: Royal mood + Colossal gilded Ban-Hammer descends from heaven + VINE BOOM!
      const u = easeOutCubic(seg(t, 0, 0.26));
      fireOnce(s, "summon", () => {
        ctx.setMood?.("royal", 1.0);
        ctx.playSfx("promotion_beam", 0.95);
        ctx.vfx.flashLight(ctx.attackerStart, "#ffdd44", 16, 12, 0.8);
      });

      if (u > 0.78) {
        fireOnce(s, "catch_boom", () => {
          ctx.playSfx("vine_boom", 1.0);
          ctx.camera.punchFov?.(-10);
          ctx.camera.addShake(0.38);
          ctx.vfx.spawnRing(atk.position, "#ffdd44", 0.2, 3.2, 0.45);
        });
      }

      atk.position.set(lerp(ctx.attackerStart.x, strikeX, u), 0, lerp(ctx.attackerStart.z, strikeZ, u));
      atk.rotation.set(0, s.yaw, 0);

      p.hammer.visible = true;
      p.hammer.position.set(atk.position.x + s.right.x * 0.35, lerp(9.2, 0.65, u), atk.position.z + s.right.z * 0.35);
      p.hammer.rotation.set(0, s.yaw + (1 - u) * Math.PI * 2, 0);
      p.hammer.scale.setScalar(0.75 + u * 0.45);

      s.acc1 += dt;
      if (s.acc1 > 0.02) {
        s.acc1 = 0;
        s.pos.set(p.hammer.position.x, p.hammer.position.y + 1.5, p.hammer.position.z);
        s.vel.set((nextRand(s) - 0.5) * 2.8, -1.8, (nextRand(s) - 0.5) * 2.8);
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffe055", 1.85, 0.52);
      }

      setCam(
        ctx,
        s,
        atk.position.x + s.right.x * 3.5 + s.dir.x * 1.4,
        1.25,
        atk.position.z + s.right.z * 3.5 + s.dir.z * 1.4,
        atk.position.x,
        1.65,
        atk.position.z,
        44
      );
    } else if (t < 0.46) {
      // Phase 2: Huge overhead slow-mo wind-up with Dutch-tilt!
      const u = smoothstep(seg(t, 0.26, 0.46));
      ctx.camera.setTimeScale(0.5);
      ctx.camera.setRoll?.(lerp(0, -0.22, u));
      fireOnce(s, "windup", () => ctx.playSfx("whoosh", 1.0));

      atk.position.set(strikeX, 0, strikeZ);
      atk.rotation.set(-u * 0.32, s.yaw, 0);

      p.hammer.position.set(strikeX, 0.45, strikeZ);
      p.hammer.rotation.order = "YXZ";
      p.hammer.rotation.set(-u * 1.32, s.yaw, 0);
      p.hammer.scale.setScalar(1.2);

      s.acc1 += dt;
      if (s.acc1 > 0.018) {
        s.acc1 = 0;
        s.pos.set(strikeX - s.dir.x * 1.8, 2.6, strikeZ - s.dir.z * 1.8);
        s.vel.set((nextRand(s) - 0.5) * 2.2, 2.0, (nextRand(s) - 0.5) * 2.2);
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffee66", 1.85, 0.48);
      }

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.3 - s.dir.x * 0.8,
        1.65 + u * 0.7,
        vs.z + s.right.z * 4.3 - s.dir.z * 0.8,
        lerp(strikeX, vs.x, 0.45),
        1.5,
        lerp(strikeZ, vs.z, 0.45),
        44
      );
    } else if (t < 0.55) {
      // Phase 3: Blazing downward arc slam!
      const u = easeInCubic(seg(t, 0.46, 0.55));
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(lerp(-0.22, 0.18, u));

      atk.rotation.set(lerp(-0.32, 0.38, u), s.yaw, 0);
      p.hammer.position.set(strikeX, 0.45, strikeZ);
      p.hammer.rotation.order = "YXZ";
      p.hammer.rotation.set(lerp(-1.32, Math.PI * 0.49, u), s.yaw, 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.1 - s.dir.x * 0.9,
        lerp(2.35, 1.12, u),
        vs.z + s.right.z * 4.1 - s.dir.z * 0.9,
        vs.x,
        0.75,
        vs.z,
        lerp(44, 36, u)
      );
    } else if (t < 0.86) {
      // Phase 4: EARTH-SHATTERING BAN-SLAM -> BANNED!
      const u = seg(t, 0.55, 0.86);
      ctx.camera.setRoll?.(lerp(0.18, 0, smoothstep(seg(u, 0.08, 0.55))));

      fireOnce(s, "ban_slam", () => {
        ctx.playSfx("banhammer_slam", 1.0);
        ctx.playSfx("explosion_big", 0.95);
        ctx.camera.hitStop(0.14);
        ctx.camera.addShake(1.0);
        ctx.camera.punchFov?.(-18);
        ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 150 });
        ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 480 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.86, durationMs: 280 });
        ctx.emitHud({
          type: "impact_callout",
          text: "BANNED!",
          subtext: "PERMANENTLY REMOVED",
          color: "#ffdd33",
          durationMs: 1350,
        });
        ctx.emitHud({ type: "screen_flash", color: "#ffe566", opacity: 0.9, durationMs: 340 });
        ctx.vfx.flashLight(vs, "#ffdd33", 26, 18, 0.95);
        ctx.vfx.spawnRing(vs, "#ffdd33", 0.35, 6.4, 0.82);
        ctx.vfx.spawnRing(vs, "#ff2233", 0.25, 4.4, 0.62);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.18, 2.8, 0.42);
        shatterVictim(ctx, s, vs, 52, 6.6, "#ffdd44");
        p.seal.visible = true;
      });

      if (u < 0.5) {
        vic.position.set(vs.x, 0.01, vs.z);
        vic.scale.set(2.15, 0.035, 2.15);
      } else {
        fireOnce(s, "ban_vanish", () => {
          ctx.playSfx("shatter", 0.95);
          vic.visible = false;
        });
      }

      p.seal.scale.setScalar(easeOutExpo(Math.min(1, u * 3.8)) * 1.25);
      p.seal.rotation.y = u * 0.4;
      p.sealMat.opacity = lerp(0.98, 0.55, u);

      const lift = seg(u, 0.45, 1.0);
      p.hammer.rotation.set(lerp(Math.PI * 0.49, -0.15, easeOutCubic(lift)), s.yaw, 0);
      p.hammer.scale.setScalar(Math.max(0.01, 1.2 * (1 - seg(u, 0.7, 1.0))));

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 4.3 - s.dir.x * 1.5,
        1.25 + u * 1.0,
        vs.z + s.right.z * 4.3 - s.dir.z * 1.5,
        vs.x,
        0.6,
        vs.z,
        44
      );
    } else {
      const u = easeOutCubic(seg(t, 0.86, 1.0));
      ctx.camera.setRoll?.(0);
      p.hammer.visible = false;
      vic.visible = false;
      atk.position.set(lerp(strikeX, vs.x, u), 0, lerp(strikeZ, vs.z, u));
      atk.rotation.set(0, lerp(s.yaw, 0, u), 0);
      p.sealMat.opacity = Math.max(0, 0.55 * (1 - u));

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
// 13. SPECIAL CHECKMATE — 270° Dutch-tilt orbit -> CHECKMATE -> Jeweled crown pops!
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

    if (t < 0.32) {
      // Phase 1: Royal mood + Intense 270° Dutch-tilt slow-mo orbit around doomed King!
      const u = seg(t, 0, 0.32);
      ctx.camera.setTimeScale(0.42);
      ctx.camera.setRoll?.(Math.sin(u * Math.PI) * 0.22);

      fireOnce(s, "omen", () => {
        ctx.setMood?.("royal", 0.96);
        ctx.emitHud({ type: "vignette", color: "#aa0822", intensity: 0.68, durationMs: 2500 });
        ctx.vfx.flashLight(vs, "#ffaa22", 12, 10, 1.3);
      });

      const orbitAng = s.yaw + Math.PI * 0.3 + u * Math.PI * 1.5; // full 270° sweep!
      const rad = lerp(3.4, 2.65, u);
      setCam(
        ctx,
        s,
        vs.x + Math.cos(orbitAng) * rad,
        1.12 + Math.sin(u * Math.PI) * 0.55,
        vs.z + Math.sin(orbitAng) * rad,
        vs.x,
        0.88,
        vs.z,
        35
      );

      s.acc1 += dt;
      if (s.acc1 > 0.025) {
        s.acc1 = 0;
        const a = nextRand(s) * Math.PI * 2;
        s.pos.set(vs.x + Math.cos(a) * 0.72, 0.1, vs.z + Math.sin(a) * 0.72);
        s.vel.set(0, 1.9 + nextRand(s) * 1.8, 0);
        ctx.vfx.spawnSpark(s.pos, s.vel, "#ffbb33", 1.5, 0.72);
      }
    } else if (t < 0.48) {
      // Phase 2: Decisive attacker lunge toward doomed King!
      const u = easeInCubic(seg(t, 0.32, 0.48));
      ctx.camera.setTimeScale(0.72);
      ctx.camera.setRoll?.(lerp(0.12, -0.2, u));
      fireOnce(s, "lunge", () => {
        ctx.playSfx("whoosh", 1.0);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffdd66" });
      });

      atk.position.set(
        lerp(ctx.attackerStart.x, vs.x - s.dir.x * 0.55, u),
        Math.sin(u * Math.PI) * 1.25,
        lerp(ctx.attackerStart.z, vs.z - s.dir.z * 0.55, u)
      );
      atk.rotation.set(0.36, s.yaw, 0);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.4 - s.dir.x * 1.2,
        1.22,
        vs.z + s.right.z * 3.4 - s.dir.z * 1.2,
        lerp(atk.position.x, vs.x, 0.5),
        0.85,
        lerp(atk.position.z, vs.z, 0.5),
        36
      );
    } else {
      // Phase 3 & 4: DEVASTATING FINAL BLOW -> CHECKMATE -> CROWN POPS & CLATTERS!
      const u = seg(t, 0.48, 1.0);
      ctx.camera.setTimeScale(u < 0.72 ? 0.5 : 1.0);
      ctx.camera.setRoll?.(lerp(-0.2, 0, smoothstep(seg(u, 0.06, 0.45))));

      fireOnce(s, "final_blow", () => {
        ctx.setMood?.("inferno", 1.0);
        ctx.emitHud({ type: "speed_lines", active: false });
        ctx.playSfx("explosion_big", 1.0);
        ctx.playSfx("vine_boom", 1.0);
        ctx.playSfx("shatter", 1.0);
        ctx.playSfx("crown_pop", 1.0);
        ctx.camera.hitStop(0.15);
        ctx.camera.addShake(1.0);
        ctx.camera.punchFov?.(-18);
        ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 150 });
        ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 500 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.9, durationMs: 320 });
        ctx.emitHud({
          type: "impact_callout",
          text: "CHECKMATE",
          subtext: "THE KING HAS FALLEN",
          color: "#ffdd44",
          durationMs: 1400,
        });
        ctx.emitHud({ type: "screen_flash", color: "#fff2cc", opacity: 0.9, durationMs: 380 });
        ctx.vfx.flashLight(vs, "#ffdd44", 26, 18, 1.0);
        ctx.vfx.spawnRing(vs, "#ffdd44", 0.3, 6.2, 0.85);
        ctx.vfx.spawnRing(vs, "#ff5511", 0.22, 4.4, 0.65);
        ctx.vfx.spawnRing(vs, "#ffffff", 0.16, 3.0, 0.45);
        shatterVictim(ctx, s, vs, 60, 6.6, "#ffdd44");

        // Launch jeweled King's crown popping off the King's head!
        p.crown.visible = true;
        s.crownPos.set(vs.x, 1.42, vs.z);
        const toCenterX = -vs.x * 0.35 + s.dir.x * 1.7 + s.right.x * 0.78;
        const toCenterZ = -vs.z * 0.35 + s.dir.z * 1.7 + s.right.z * 0.78;
        s.crownVel.set(toCenterX, 4.9, toCenterZ);
        s.crownRot.set(0, 0, 0);
        s.crownRotVel.set(7.8, 5.5, 6.8);
        vic.visible = false;
      });

      if (u > 0.34) {
        fireOnce(s, "victory", () => ctx.playSfx("victory_chord", 1.0));
      }

      p.strikeBurst.visible = u < 0.2;
      if (p.strikeBurst.visible) {
        const bu = u / 0.2;
        p.strikeBurst.position.set(vs.x, 0.78, vs.z);
        p.strikeBurst.scale.setScalar(0.6 + easeOutExpo(bu) * 2.1);
        p.strikeBurst.rotation.y = bu * 2.8;
      }

      const settle = easeOutCubic(seg(u, 0, 0.3));
      atk.position.set(lerp(vs.x - s.dir.x * 0.55, vs.x, settle), 0, lerp(vs.z - s.dir.z * 0.55, vs.z, settle));
      atk.rotation.set(0, lerp(s.yaw, 0, settle), 0);

      // Zero-allocation bouncing crown physics
      const stepDt = Math.min(dt, 0.05);
      s.crownVel.y -= 11.8 * stepDt;
      s.crownPos.addScaledVector(s.crownVel, stepDt);
      s.crownRot.addScaledVector(s.crownRotVel, stepDt);

      if (s.crownPos.y <= 0.16) {
        s.crownPos.y = 0.16;
        if (Math.abs(s.crownVel.y) > 0.65) {
          s.crownVel.y = -s.crownVel.y * 0.48;
          s.crownVel.x *= 0.68;
          s.crownVel.z *= 0.68;
          s.crownRotVel.multiplyScalar(0.62);
          s.bounces++;
          if (s.bounces <= 3) {
            ctx.playSfx("crown_pop", Math.max(0.35, 0.8 - s.bounces * 0.18));
            ctx.vfx.spawnRing(s.crownPos, "#ffdd55", 0.1, 0.85, 0.36);
            for (let i = 0; i < 10; i++) {
              const a = (i / 10) * Math.PI * 2;
              s.vel.set(Math.cos(a) * 1.8, 1.5 + nextRand(s) * 1.1, Math.sin(a) * 1.8);
              ctx.vfx.spawnSpark(s.crownPos, s.vel, "#ffe466", 1.35, 0.42);
            }
          }
        } else {
          s.crownVel.set(0, 0, 0);
          s.crownRotVel.multiplyScalar(0.82);
          s.crownRot.x = lerp(s.crownRot.x, 1.12, stepDt * 6);
        }
      }

      p.crown.position.copy(s.crownPos);
      p.crown.rotation.set(s.crownRot.x, s.crownRot.y, s.crownRot.z);

      const trackBlend = smoothstep(seg(u, 0.08, 0.65));
      const lookX = lerp(vs.x, s.crownPos.x, trackBlend * 0.8);
      const lookY = lerp(0.8, Math.max(0.26, s.crownPos.y), trackBlend);
      const lookZ = lerp(vs.z, s.crownPos.z, trackBlend * 0.8);

      setCam(
        ctx,
        s,
        lookX + s.right.x * 2.4 - s.dir.x * 1.85,
        lerp(1.4, 0.78, trackBlend),
        lookZ + s.right.z * 2.4 - s.dir.z * 1.85,
        lookX,
        lookY,
        lookZ,
        lerp(40, 33, trackBlend)
      );
    }
  },
  cleanup: baseCleanup,
};

// ============================================================================
// 14. SPECIAL PROMOTION — Radiant golden sky pillar -> 5 energy rings -> PROMOTED!
// ============================================================================
interface PromotionState extends BaseState {
  props: PromotionProps;
}

const special_promotion: KillAnimationModule = {
  setup(ctx) {
    const base = createBaseState(ctx);
    const props = createPromotionProps(ctx.three);
    props.beamGroup.position.copy(ctx.victimStart);
    props.burstSphere.position.set(ctx.victimStart.x, 2.45, ctx.victimStart.z);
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

    const distinctVictim = vic !== atk;

    if (t < 0.2) {
      // Phase 1: Royal mood + Radiant golden sky pillar descends!
      const u = easeOutCubic(seg(t, 0, 0.2));
      fireOnce(s, "beam_drop", () => {
        ctx.setMood?.("royal", 1.0);
        ctx.playSfx("promotion_beam", 1.0);
        ctx.camera.punchFov?.(-8);
        ctx.vfx.flashLight(vs, "#ffe055", 16, 12, 1.3);
        ctx.vfx.spawnRing(vs, "#ffdd44", 0.25, 3.8, 0.65);
        if (distinctVictim) {
          shatterVictim(ctx, s, vs, 28, 4.6, "#ffdd44");
          vic.visible = false;
        }
      });

      atk.position.lerpVectors(ctx.attackerStart, vs, u);
      atk.rotation.set(0, 0, 0);

      p.beamGroup.visible = true;
      p.beamOuter.scale.set(u * 1.18, 1, u * 1.18);
      p.beamCore.scale.set(u * 1.18, 1, u * 1.18);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.3 - s.dir.x * 2.1,
        1.12,
        vs.z + s.right.z * 3.3 - s.dir.z * 2.1,
        vs.x,
        0.95,
        vs.z,
        42
      );
    } else if (t < 0.58) {
      // Phase 2: Rapid ascending spin inside 5 blazing energy rings!
      const u = seg(t, 0.2, 0.58);
      if (distinctVictim) vic.visible = false;
      ctx.camera.setRoll?.(Math.sin(u * Math.PI) * 0.16);

      const liftY = easeOutCubic(u) * 2.45;
      const spin = easeInCubic(u) * Math.PI * 14;
      atk.position.set(vs.x, liftY, vs.z);
      atk.rotation.set(0, spin, 0);
      atk.scale.setScalar(1 + u * 0.2);

      p.beamGroup.visible = true;
      const pulse = 1.08 + Math.sin(t * 32) * 0.16;
      p.beamOuter.scale.set(pulse, 1, pulse);
      p.beamCore.scale.set(pulse * 1.25, 1, pulse * 1.25);

      for (let i = 0; i < p.rings.length; i++) {
        const ring = p.rings[i];
        ring.visible = true;
        const phase = (u * 2.6 + i / p.rings.length) % 1;
        ring.position.set(vs.x, phase * 3.8, vs.z);
        const rScale = 0.8 + Math.sin(phase * Math.PI) * 0.72;
        ring.scale.setScalar(rScale);
      }

      s.acc1 += dt;
      if (s.acc1 > 0.015) {
        s.acc1 = 0;
        const a = t * 16 + nextRand(s) * Math.PI * 2;
        s.pos.set(vs.x + Math.cos(a) * 0.72, 0.15 + nextRand(s) * 1.4, vs.z + Math.sin(a) * 0.72);
        s.vel.set(-Math.sin(a) * 1.6, 4.4 + nextRand(s) * 2.8, Math.cos(a) * 1.6);
        ctx.vfx.spawnSpark(s.pos, s.vel, nextRand(s) > 0.35 ? "#ffdd44" : "#ffffff", 1.75, 0.62);
      }

      const orb = u * Math.PI * 1.35;
      setCam(
        ctx,
        s,
        vs.x + Math.cos(orb) * 3.5,
        1.05 + liftY * 0.45,
        vs.z + Math.sin(orb) * 3.5,
        vs.x,
        liftY + 0.45,
        vs.z,
        lerp(42, 34, u)
      );
    } else if (t < 0.72) {
      // Phase 3: RADIANT TRANSFORMATION BURST!
      const u = seg(t, 0.58, 0.72);
      ctx.camera.setTimeScale(u < 0.48 ? 0.4 : 1.0);
      ctx.camera.setRoll?.(0);

      fireOnce(s, "promo_burst", () => {
        ctx.playSfx("promotion_burst", 1.0);
        ctx.camera.hitStop(0.11);
        ctx.camera.addShake(0.68);
        ctx.camera.punchFov?.(-14);
        ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 135 });
        ctx.emitHud({ type: "screen_shake", intensity: 0.78, durationMs: 340 });
        ctx.emitHud({ type: "screen_flash", color: "#fff8dd", opacity: 0.92, durationMs: 420 });
        s.v1.set(vs.x, 2.45, vs.z);
        ctx.vfx.flashLight(s.v1, "#ffee66", 26, 16, 0.85);
        ctx.vfx.spawnRing(s.v1, "#ffdd44", 0.25, 5.4, 0.68);
        ctx.vfx.spawnRing(s.v1, "#ffffff", 0.18, 3.6, 0.46);
        for (let i = 0; i < 48; i++) {
          const a = nextRand(s) * Math.PI * 2;
          const elev = (nextRand(s) - 0.35) * 5.8;
          s.vel.set(Math.cos(a) * (4.2 + nextRand(s) * 2.8), elev, Math.sin(a) * (4.2 + nextRand(s) * 2.8));
          ctx.vfx.spawnSpark(s.v1, s.vel, i % 2 === 0 ? "#ffe044" : "#ffffff", 2.0, 0.72);
        }
      });

      for (const r of p.rings) r.visible = false;
      p.burstSphere.visible = true;
      p.burstSphere.scale.setScalar(0.35 + Math.sin(u * Math.PI) * 3.8);

      atk.position.set(vs.x, 2.45, vs.z);
      atk.rotation.set(0, 0, 0);
      atk.scale.setScalar(1.26);

      p.heroHalo.visible = true;
      p.heroHalo.position.set(vs.x, 3.75, vs.z);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.7 - s.dir.x * 2.0,
        2.1,
        vs.z + s.right.z * 3.7 - s.dir.z * 2.0,
        vs.x,
        2.3,
        vs.z,
        44
      );
    } else {
      // Phase 4: EXPLOSIVE SUPERHERO LANDING -> PROMOTED!
      const u = seg(t, 0.72, 1.0);
      ctx.camera.setTimeScale(1.0);
      ctx.camera.setRoll?.(0);
      p.burstSphere.visible = false;

      const dropU = easeInCubic(seg(u, 0, 0.28));
      const postLand = seg(u, 0.28, 1.0);

      if (u < 0.28) {
        atk.position.set(vs.x, lerp(2.45, 0, dropU), vs.z);
        atk.scale.set(0.9, 1.28, 0.9);
      } else {
        fireOnce(s, "hero_land", () => {
          ctx.playSfx("suplex_slam", 0.82);
          ctx.playSfx("victory_chord", 0.9);
          ctx.camera.hitStop(0.08);
          ctx.camera.addShake(0.75);
          ctx.camera.punchFov?.(-14);
          ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 115 });
          ctx.emitHud({ type: "screen_shake", intensity: 0.85, durationMs: 360 });
          ctx.emitHud({
            type: "impact_callout",
            text: "PROMOTED!",
            subtext: "ASCENDED",
            color: "#ffe055",
            durationMs: 1250,
          });
          ctx.vfx.flashLight(vs, "#ffdd44", 22, 14, 0.7);
          ctx.vfx.spawnRing(vs, "#ffdd44", 0.3, 5.8, 0.72);
          ctx.vfx.spawnRing(vs, "#ffffff", 0.2, 3.6, 0.48);
          for (let i = 0; i < 36; i++) {
            const a = (i / 36) * Math.PI * 2;
            s.pos.set(vs.x + Math.cos(a) * 0.38, 0.14, vs.z + Math.sin(a) * 0.38);
            s.vel.set(Math.cos(a) * (4.5 + nextRand(s) * 2.4), 1.8 + nextRand(s) * 2.6, Math.sin(a) * (4.5 + nextRand(s) * 2.4));
            ctx.vfx.spawnSpark(s.pos, s.vel, i % 3 === 0 ? "#ffffff" : "#ffe044", 1.75, 0.58);
          }
        });

        atk.position.set(vs.x, 0, vs.z);
        const bounce = Math.sin(Math.min(1, postLand * 2.2) * Math.PI) * 0.2;
        atk.scale.set(1 + bounce, 1 - bounce, 1 + bounce);
      }

      atk.rotation.set(0, 0, 0);

      const fade = Math.max(0.01, 1 - postLand * 1.35);
      p.beamGroup.visible = postLand < 0.74;
      p.beamOuter.scale.set(fade, 1, fade);
      p.beamCore.scale.set(fade, 1, fade);
      p.heroHalo.visible = postLand < 0.82;
      p.heroHalo.position.set(vs.x, atk.position.y + 1.38, vs.z);
      p.heroHalo.scale.setScalar(1 + postLand * 0.7);

      setCam(
        ctx,
        s,
        vs.x + s.right.x * 3.4 - s.dir.x * 2.2,
        lerp(1.42, 2.15, smoothstep(postLand)),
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
