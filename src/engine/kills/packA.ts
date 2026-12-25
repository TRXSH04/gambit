import * as THREE from "three";
import type { PieceColor, PieceType } from "@/types/chess";
import type {
  KillAnimationContext,
  KillAnimationModule,
  KillId,
} from "@/types/kill";
import {
  createAnvilProps,
  createBaseballBatProps,
  createBonkMalletProps,
  createDropkickProps,
  createEnPassantProps,
  createGlockProps,
  createGrenadeProps,
  createRookMinigunProps,
  createRookMissileProps,
  createRookTankProps,
  type AnvilProps,
  type BaseballBatProps,
  type BonkMalletProps,
  type DropkickProps,
  type EnPassantProps,
  type GlockProps,
  type GrenadeProps,
  type RookMinigunProps,
  type RookMissileProps,
  type RookTankProps,
} from "./propsA";

// ============================================================================
// Shared Math, Easing & Zero-Allocation Helpers (OOMPH v2)
// ============================================================================

const WORLD_UP = new THREE.Vector3(0, 1, 0);

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function remap(v: number, a: number, b: number): number {
  if (b <= a) return v >= b ? 1 : 0;
  return clamp01((v - a) / (b - a));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp01(t);
  return 1 - inv * inv * inv;
}

function easeInCubic(t: number): number {
  const c = clamp01(t);
  return c * c * c;
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutQuad(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c);
}

function easeOutBack(t: number): number {
  const c = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function pieceHeight(type: PieceType): number {
  switch (type) {
    case "p":
      return 0.78;
    case "r":
      return 0.96;
    case "n":
      return 1.04;
    case "b":
      return 1.12;
    case "q":
      return 1.32;
    case "k":
      return 1.45;
  }
}

function victimShardPalette(color: PieceColor): [string, string] {
  return color === "w" ? ["#f7f3e8", "#ded8c8"] : ["#323744", "#555e72"];
}

interface BaseState {
  dir: THREE.Vector3;
  right: THREE.Vector3;
  mid: THREE.Vector3;
  dist: number;
  yaw: number;
  attackerH: number;
  victimH: number;
  // Reusable zero-GC scratch vectors
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  v1: THREE.Vector3;
  v2: THREE.Vector3;
  v3: THREE.Vector3;
  vel: THREE.Vector3;
  n1: THREE.Vector3;
  flags: Record<string, boolean>;
}

function initBaseState(ctx: KillAnimationContext): BaseState {
  const dir = new THREE.Vector3()
    .subVectors(ctx.victimStart, ctx.attackerStart)
    .setY(0);
  let dist = dir.length();
  if (dist < 0.001) {
    dir.set(0, 0, -1);
    dist = 1.0;
  } else {
    dir.divideScalar(dist);
  }
  // right = dir x UP (attacker's right when facing along dir)
  const right = new THREE.Vector3().crossVectors(dir, WORLD_UP).normalize();
  const mid = new THREE.Vector3()
    .addVectors(ctx.attackerStart, ctx.victimStart)
    .multiplyScalar(0.5);
  const yaw = Math.atan2(dir.x, dir.z);

  ctx.attackerMesh.visible = true;
  ctx.attackerMesh.position.copy(ctx.attackerStart);
  ctx.attackerMesh.rotation.set(0, 0, 0);
  ctx.attackerMesh.scale.set(1, 1, 1);

  ctx.victimMesh.visible = true;
  ctx.victimMesh.position.copy(ctx.victimStart);
  ctx.victimMesh.rotation.set(0, 0, 0);
  ctx.victimMesh.scale.set(1, 1, 1);

  return {
    dir,
    right,
    mid,
    dist,
    yaw,
    attackerH: pieceHeight(ctx.attackerType),
    victimH: pieceHeight(ctx.victimType),
    camPos: new THREE.Vector3(),
    camLook: new THREE.Vector3(),
    v1: new THREE.Vector3(),
    v2: new THREE.Vector3(),
    v3: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    n1: new THREE.Vector3(),
    flags: {},
  };
}

function once(s: BaseState, key: string): boolean {
  if (s.flags[key]) return false;
  s.flags[key] = true;
  return true;
}

function setPoseClamped(
  ctx: KillAnimationContext,
  pos: THREE.Vector3,
  look: THREE.Vector3,
  fov: number
): void {
  if (pos.y < 0.36) pos.y = 0.36;
  ctx.camera.setCutscenePose(pos, look, fov);
}

/**
 * Chunky, high-velocity shatter burst (properly scaled to VfxPool shardGeom=0.11).
 */
function burstShatter(
  ctx: KillAnimationContext,
  s: BaseState,
  origin: THREE.Vector3,
  count: number,
  speedMin: number,
  speedMax: number,
  upBoost: number
): void {
  const [c1, c2] = victimShardPalette(ctx.victimColor);
  for (let i = 0; i < count; i++) {
    const theta = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const elev = 0.14 + Math.random() * 0.86;
    const spd = lerp(speedMin, speedMax, Math.random());
    s.v1.set(
      origin.x + (Math.random() - 0.5) * 0.36,
      origin.y + 0.08 + Math.random() * s.victimH * 0.88,
      origin.z + (Math.random() - 0.5) * 0.36
    );
    s.vel.set(
      Math.cos(theta) * Math.cos(elev) * spd,
      Math.sin(elev) * spd + upBoost,
      Math.sin(theta) * Math.cos(elev) * spd
    );
    ctx.vfx.spawnShard(
      s.v1,
      s.vel,
      i % 2 === 0 ? c1 : c2,
      0.7 + Math.random() * 0.85,
      1.35 + Math.random() * 0.9
    );
  }
}

/**
 * Colossal OOMPH v2 detonation with blazing fireballs, billowing smoke,
 * high-velocity sparks, triple shockwave rings & hot flashLight pulse.
 */
function burstExplosion(
  ctx: KillAnimationContext,
  s: BaseState,
  origin: THREE.Vector3,
  scale = 1.0
): void {
  const fireCount = Math.min(64, Math.round(34 * scale));
  const smokeCount = Math.min(48, Math.round(26 * scale));
  const sparkCount = Math.min(72, Math.round(42 * scale));

  for (let i = 0; i < fireCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.42 * scale;
    const spd = (1.9 + Math.random() * 4.4) * scale;
    s.v1.set(
      origin.x + Math.cos(a) * r,
      origin.y + 0.14 + Math.random() * 0.48,
      origin.z + Math.sin(a) * r
    );
    s.vel.set(
      Math.cos(a) * spd,
      (2.2 + Math.random() * 4.8) * scale,
      Math.sin(a) * spd
    );
    ctx.vfx.spawnFire(
      s.v1,
      s.vel,
      (0.75 + Math.random() * 0.95) * scale,
      0.58 + Math.random() * 0.46,
      i % 4 === 0
        ? "#fff7c8"
        : i % 3 === 0
          ? "#ffaa22"
          : i % 2 === 0
            ? "#ff5514"
            : "#ff2614"
    );
  }

  for (let i = 0; i < smokeCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = (1.1 + Math.random() * 3.0) * scale;
    s.v1.set(
      origin.x + (Math.random() - 0.5) * 0.55,
      origin.y + 0.28 + Math.random() * 0.5,
      origin.z + (Math.random() - 0.5) * 0.55
    );
    s.vel.set(
      Math.cos(a) * spd,
      (1.9 + Math.random() * 3.4) * scale,
      Math.sin(a) * spd
    );
    ctx.vfx.spawnSmoke(
      s.v1,
      s.vel,
      (0.78 + Math.random() * 0.95) * scale,
      1.2 + Math.random() * 0.8,
      i % 2 === 0 ? "#252830" : "#444954"
    );
  }

  for (let i = 0; i < sparkCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = (5.0 + Math.random() * 8.5) * scale;
    s.v1.set(origin.x, origin.y + 0.36, origin.z);
    s.vel.set(
      Math.cos(a) * spd,
      (3.0 + Math.random() * 6.5) * scale,
      Math.sin(a) * spd
    );
    ctx.vfx.spawnSpark(
      s.v1,
      s.vel,
      i % 3 === 0 ? "#ffffff" : i % 2 === 0 ? "#ffe066" : "#ff6a1a",
      (0.95 + Math.random() * 0.9) * Math.min(1.4, scale),
      0.58 + Math.random() * 0.42
    );
  }

  // Triple dramatic shockwave rings (ground wide blast, mid golden flare, angled shock dome)
  s.v1.set(origin.x, 0.08, origin.z);
  ctx.vfx.spawnRing(s.v1, "#ff6b1a", 0.3, 3.8 * scale, 0.6);
  s.v1.set(origin.x, 0.2, origin.z);
  ctx.vfx.spawnRing(s.v1, "#fff5bd", 0.2, 2.85 * scale, 0.44);
  s.v1.set(origin.x, 0.42, origin.z);
  s.n1.set(0.35, 0.88, -0.32).normalize();
  ctx.vfx.spawnRing(s.v1, "#ff3318", 0.18, 2.35 * scale, 0.36, s.n1);

  s.v1.set(origin.x, 0.85, origin.z);
  ctx.vfx.flashLight(s.v1, "#ff7a1a", 28 * scale, 15, 0.55);
}

function commonCleanup(ctx: KillAnimationContext): void {
  ctx.camera.setTimeScale(1);
  ctx.camera.setRoll?.(0);
  ctx.setMood?.("neutral", 0);
  ctx.emitHud({ type: "speed_lines", active: false });
  ctx.attackerMesh.rotation.set(0, 0, 0);
  ctx.attackerMesh.scale.set(1, 1, 1);
  ctx.attackerMesh.visible = true;
}

// ============================================================================
// 1. PAWN DROPKICK — Whip-Pan Sprint, Dutch-Tilt Mid-Air Freeze & Void Blast
// ============================================================================

interface DropkickState extends BaseState {
  props: DropkickProps;
  runStart: THREE.Vector3;
  leapStart: THREE.Vector3;
  contactPos: THREE.Vector3;
  trailAccum: number;
}

const pawnDropkick: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createDropkickProps();
    ctx.sceneGroup.add(props.bootGroup);
    ctx.sceneGroup.add(props.speedCone);

    ctx.setMood?.("inferno", 0.85);

    const runway = Math.max(base.dist, 2.15);
    const runStart = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -runway);
    const leapStart = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -Math.min(1.7, runway * 0.72));
    const contactPos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -0.36);

    ctx.attackerMesh.rotation.order = "YXZ";
    ctx.victimMesh.rotation.order = "YXZ";

    const st: DropkickState = {
      ...base,
      props,
      runStart,
      leapStart,
      contactPos,
      trailAccum: 0,
    };
    ctx.state.dk = st;
  },

  update(ctx, t, dt) {
    const s = ctx.state.dk as DropkickState;
    const { attackerMesh, victimMesh } = ctx;
    const { bootGroup, speedCone, speedConeMat } = s.props;

    // Stage 1 (0.00 - 0.19): Snappy whip-pan crouch & blistering sprint into launch!
    if (t < 0.19) {
      ctx.camera.setTimeScale(1);
      if (t < 0.07) {
        const p = easeOutCubic(remap(t, 0, 0.07));
        attackerMesh.position.lerpVectors(ctx.attackerStart, s.runStart, p);
        attackerMesh.rotation.set(0.32 * p, s.yaw, 0);
        attackerMesh.scale.set(1 + 0.18 * p, 1 - 0.26 * p, 1 + 0.18 * p);
      } else {
        const p = easeInCubic(remap(t, 0.07, 0.19));
        attackerMesh.position.lerpVectors(s.runStart, s.leapStart, p);
        attackerMesh.position.y = Math.abs(Math.sin(p * Math.PI * 3.5)) * 0.18;
        attackerMesh.rotation.set(0.36, s.yaw, 0);
        attackerMesh.scale.set(0.92, 1.12, 0.92);

        s.trailAccum += dt;
        if (s.trailAccum > 0.028) {
          s.trailAccum = 0;
          s.v1.copy(attackerMesh.position).setY(0.08);
          s.vel
            .copy(s.dir)
            .multiplyScalar(-2.4)
            .addScaledVector(WORLD_UP, 1.1);
          ctx.vfx.spawnSmoke(s.v1, s.vel, 0.52, 0.42, "#d8dce6");
          ctx.vfx.spawnSpark(s.v1, s.vel, "#ffbb44", 0.75, 0.25);
        }
      }
      bootGroup.visible = false;
      speedCone.visible = false;

      const cp = easeInOutCubic(remap(t, 0, 0.19));
      ctx.camera.setRoll?.(lerp(0, -0.15, cp));
      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.right, lerp(2.2, 2.0, cp))
        .addScaledVector(s.dir, lerp(-1.45, 0.45, cp))
        .addScaledVector(WORLD_UP, lerp(1.15, 0.58, cp));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.58)
        .addScaledVector(WORLD_UP, 0.45);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(44, 36, cp));
      return;
    }

    // Stage 2 (0.19 - 0.42): Aggressive Dutch-tilt Mach-1 horizontal dropkick freeze!
    if (t < 0.42) {
      if (once(s, "launch")) {
        ctx.playSfx("vine_boom", 0.95);
        ctx.playSfx("whoosh", 1.0);
        ctx.camera.punchFov?.(-8);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffdd66" });
        s.v1.copy(s.leapStart).setY(0.1);
        ctx.vfx.spawnRing(s.v1, "#ffaa33", 0.2, 1.8, 0.36);
        ctx.vfx.flashLight(s.v1, "#ffaa33", 18, 10, 0.25);
      }

      const p = remap(t, 0.19, 0.42);
      // Aggressive mid-air bullet-time freeze right as chunky boots close in!
      ctx.camera.setTimeScale(t > 0.3 ? 0.3 : 0.75);
      ctx.camera.setRoll?.(lerp(-0.15, 0.28, easeOutCubic(Math.min(1, p * 1.4))));

      const flyEased = easeOutQuad(p);
      attackerMesh.position.lerpVectors(s.leapStart, s.contactPos, flyEased);
      attackerMesh.position.y = 0.5 + Math.sin(p * Math.PI) * 0.48;

      const pitch = lerp(0.36, -Math.PI * 0.48, easeOutCubic(Math.min(1, p * 1.5)));
      attackerMesh.rotation.set(pitch, s.yaw, 0);
      attackerMesh.scale.set(0.9, 1.18, 0.9);

      bootGroup.visible = true;
      bootGroup.position
        .copy(attackerMesh.position)
        .addScaledVector(s.dir, 0.18);
      bootGroup.rotation.order = "YXZ";
      bootGroup.rotation.set(pitch, s.yaw, 0);

      speedCone.visible = true;
      speedCone.position
        .copy(attackerMesh.position)
        .addScaledVector(s.dir, -0.4);
      speedCone.rotation.order = "YXZ";
      speedCone.rotation.set(0, s.yaw, 0);
      speedConeMat.opacity = 0.4 + 0.45 * p;

      const dread = remap(t, 0.3, 0.42);
      victimMesh.rotation.set(
        -0.24 * dread,
        Math.sin(t * 110) * 0.16 * dread,
        Math.sin(t * 90) * 0.08 * dread
      );

      s.trailAccum += dt;
      if (s.trailAccum > 0.022) {
        s.trailAccum = 0;
        s.v1.copy(attackerMesh.position);
        s.vel
          .copy(s.dir)
          .multiplyScalar(-3.5)
          .addScaledVector(WORLD_UP, (Math.random() - 0.5) * 1.2);
        ctx.vfx.spawnSpark(s.v1, s.vel, "#ffe066", 0.95, 0.3);
        ctx.vfx.spawnFire(s.v1, s.vel, 0.45, 0.22, "#ff7722");
      }

      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.right, lerp(2.05, 1.6, p))
        .addScaledVector(s.dir, lerp(0.5, 1.0, p))
        .addScaledVector(WORLD_UP, lerp(0.58, 0.44, p));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.54)
        .addScaledVector(WORLD_UP, 0.46);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(36, 31, p));
      return;
    }

    // Stage 3 (0.42 - 1.00): IMPACT FRAME + FOV SLAM + VOID LAUNCH + HEROIC BACKFLIP!
    if (once(s, "impact")) {
      ctx.setMood?.("inferno", 1.0);
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.13);
      ctx.camera.addShake(1.2);
      ctx.camera.punchFov?.(-14);
      ctx.playSfx("dropkick_impact", 1.0);
      ctx.playSfx("shatter", 0.85);
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 120 });
      ctx.emitHud({ type: "screen_shake", intensity: 0.92, durationMs: 360 });
      ctx.emitHud({ type: "chromatic_glitch", intensity: 0.82, durationMs: 220 });
      ctx.emitHud({
        type: "impact_callout",
        text: "DROPKICKED!",
        subtext: "TWO FEET TO THE FACE",
        color: "#ff6b35",
        durationMs: 1100,
      });
      ctx.emitHud({ type: "hitmarker", durationMs: 300, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffffff",
        opacity: 0.54,
        durationMs: 185,
      });

      s.v1.copy(ctx.victimStart).addScaledVector(WORLD_UP, s.victimH * 0.55);
      ctx.vfx.spawnRing(s.v1, "#ffffff", 0.22, 3.2, 0.46, s.dir);
      ctx.vfx.spawnRing(s.v1, "#ff8822", 0.16, 2.4, 0.36, s.dir);
      ctx.vfx.spawnRing(s.v1, "#ff3311", 0.12, 1.75, 0.28, WORLD_UP);
      ctx.vfx.flashLight(s.v1, "#ffaa33", 28, 13, 0.45);

      for (let i = 0; i < 46; i++) {
        const spreadA = Math.random() * Math.PI * 2;
        const spd = 5.2 + Math.random() * 8.5;
        s.vel
          .copy(s.dir)
          .multiplyScalar(spd * 0.75)
          .addScaledVector(s.right, Math.cos(spreadA) * spd * 0.65)
          .addScaledVector(WORLD_UP, Math.abs(Math.sin(spreadA)) * spd * 0.72 + 1.6);
        ctx.vfx.spawnSpark(
          s.v1,
          s.vel,
          i % 3 === 0 ? "#ffffff" : i % 2 === 0 ? "#ffdd55" : "#ff5518",
          0.95 + Math.random() * 0.8,
          0.5 + Math.random() * 0.35
        );
      }
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * Math.PI * 2;
        s.vel
          .copy(s.dir)
          .multiplyScalar(2.4 + Math.random() * 3.5)
          .addScaledVector(s.right, Math.cos(a) * 2.5)
          .addScaledVector(WORLD_UP, 1.2 + Math.random() * 2.6);
        ctx.vfx.spawnFire(s.v1, s.vel, 0.72 + Math.random() * 0.55, 0.45, "#ff7722");
      }
      burstShatter(ctx, s, ctx.victimStart, 22, 3.5, 7.6, 2.4);
    }

    speedCone.visible = false;
    const pImpact = remap(t, 0.42, 0.86);

    // Whip roll from +0.28 -> -0.22 on impact, then ease cleanly back to 0!
    if (t < 0.72) {
      const pRoll = remap(t, 0.42, 0.72);
      ctx.camera.setRoll?.(lerp(-0.22, -0.04, easeOutCubic(pRoll)));
    } else {
      ctx.camera.setRoll?.(lerp(-0.04, 0, easeOutCubic(remap(t, 0.72, 0.9))));
    }

    // Victim blasts violently off the board into the abyss!
    if (t < 0.88) {
      const flightDist = pImpact * 16.5;
      let vy = 0;
      if (pImpact < 0.36) {
        const sub = pImpact / 0.36;
        vy = 0.55 + Math.sin(sub * Math.PI) * 1.5;
      } else {
        const sub = (pImpact - 0.36) / 0.64;
        vy = 0.55 + 2.4 * sub - 13.5 * sub * sub;
      }
      if (pImpact > 0.35 && once(s, "edgeBounce")) {
        s.v1.copy(victimMesh.position).setY(0.14);
        ctx.vfx.spawnRing(s.v1, "#ff9933", 0.16, 1.85, 0.35);
        ctx.playSfx("whoosh", 0.75);
      }

      victimMesh.position
        .copy(ctx.victimStart)
        .addScaledVector(s.dir, flightDist)
        .addScaledVector(s.right, Math.sin(pImpact * 3.4) * 0.5);
      victimMesh.position.y = vy;
      victimMesh.rotation.set(
        pImpact * 21.0,
        s.yaw + pImpact * 13.5,
        pImpact * 16.2
      );
      victimMesh.scale.setScalar(Math.max(0.08, 1 - Math.max(0, pImpact - 0.66) * 2.5));

      s.trailAccum += dt;
      if (s.trailAccum > 0.025 && pImpact < 0.74) {
        s.trailAccum = 0;
        s.vel.set(0, 0.65, 0);
        ctx.vfx.spawnSmoke(victimMesh.position, s.vel, 0.68, 0.5, "#b8bec9");
        ctx.vfx.spawnFire(victimMesh.position, s.vel, 0.45, 0.25, "#ff7722");
      }
    } else {
      victimMesh.visible = false;
    }

    // Attacker slick backflip landing heroically onto victimStart
    const pFlip = remap(t, 0.44, 0.74);
    if (pFlip < 1) {
      bootGroup.visible = pFlip < 0.25;
      if (bootGroup.visible) {
        bootGroup.position.copy(attackerMesh.position);
        bootGroup.rotation.copy(attackerMesh.rotation);
      }
      attackerMesh.position.lerpVectors(s.contactPos, ctx.victimStart, easeOutCubic(pFlip));
      attackerMesh.position.y =
        Math.sin(pFlip * Math.PI) * 1.25 + (1 - pFlip) * 0.38;
      attackerMesh.rotation.set(
        lerp(-Math.PI * 0.48, -Math.PI * 2, easeInOutCubic(pFlip)),
        s.yaw,
        0
      );
      attackerMesh.scale.set(1, 1, 1);
    } else {
      bootGroup.visible = false;
      if (once(s, "land")) {
        s.v1.copy(ctx.victimStart).setY(0.06);
        ctx.vfx.spawnRing(s.v1, "#ffdd99", 0.16, 1.35, 0.34);
      }
      const pSettle = remap(t, 0.74, 0.87);
      const squash = Math.sin(pSettle * Math.PI) * 0.18;
      attackerMesh.position.copy(ctx.victimStart);
      attackerMesh.rotation.set(0, lerp(s.yaw, 0, easeOutCubic(remap(t, 0.84, 1))), 0);
      attackerMesh.scale.set(1 + squash, 1 - squash, 1 + squash);
    }

    const pPost = remap(t, 0.42, 1.0);
    const fovBase = lerp(52, 42, easeOutCubic(pPost));

    if (t < 0.74) {
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, lerp(2.1, 3.2, pImpact))
        .addScaledVector(s.dir, lerp(-0.85, -1.65, pImpact))
        .addScaledVector(WORLD_UP, lerp(0.85, 1.9, pImpact));
      s.camLook
        .lerpVectors(ctx.victimStart, victimMesh.position, 0.46)
        .addScaledVector(WORLD_UP, 0.45);
    } else {
      const pEnd = easeInOutCubic(remap(t, 0.74, 1.0));
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, lerp(3.2, 2.0, pEnd))
        .addScaledVector(s.dir, lerp(-1.65, 1.9, pEnd))
        .addScaledVector(WORLD_UP, lerp(1.9, 1.25, pEnd));
      s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, s.attackerH * 0.6);
    }
    setPoseClamped(ctx, s.camPos, s.camLook, fovBase);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 2. PAWN BAT — Babe Ruth Callout + Slow-Mo Coil + Thunderous Home Run!
// ============================================================================

interface BatState extends BaseState {
  props: BaseballBatProps;
  batterPos: THREE.Vector3;
  launchDir: THREE.Vector3;
  twinklePos: THREE.Vector3;
  trailAccum: number;
}

const pawnBat: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createBaseballBatProps();
    ctx.sceneGroup.add(props.root);
    ctx.sceneGroup.add(props.starTwinkle);

    ctx.setMood?.("comic", 0.88);

    const batterPos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -0.86)
      .addScaledVector(base.right, 0.48);

    const launchDir = base.dir
      .clone()
      .multiplyScalar(0.62)
      .addScaledVector(WORLD_UP, 0.78)
      .normalize();

    const twinklePos = ctx.victimStart
      .clone()
      .addScaledVector(launchDir, 22.5);

    ctx.attackerMesh.rotation.order = "YXZ";
    ctx.victimMesh.rotation.order = "YXZ";

    const st: BatState = {
      ...base,
      props,
      batterPos,
      launchDir,
      twinklePos,
      trailAccum: 0,
    };
    ctx.state.bat = st;
  },

  update(ctx, t, dt) {
    const s = ctx.state.bat as BatState;
    const { attackerMesh, victimMesh } = ctx;
    const { root: bat, starTwinkle, starMat } = s.props;

    // Stage 1 (0.00 - 0.22): Step up to plate & Babe Ruth outfield callout!
    if (t < 0.22) {
      ctx.camera.setTimeScale(1);
      const pStep = easeOutCubic(remap(t, 0, 0.08));
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.batterPos, pStep);
      attackerMesh.position.y = Math.sin(pStep * Math.PI) * 0.3;
      attackerMesh.rotation.set(0, s.yaw - 0.25 * pStep, 0);

      if (t > 0.06 && once(s, "drawBat")) {
        ctx.playSfx("whoosh", 0.85);
      }

      const pPop = easeOutBack(remap(t, 0.05, 0.12));
      bat.visible = t > 0.04;
      bat.scale.setScalar(Math.max(0.01, pPop));
      bat.position
        .copy(attackerMesh.position)
        .addScaledVector(s.right, 0.2)
        .addScaledVector(WORLD_UP, 0.46);
      bat.rotation.order = "YXZ";
      const pPoint = easeInOutCubic(remap(t, 0.1, 0.2));
      bat.rotation.set(lerp(0.2, 0.95, pPoint), s.yaw - 0.12, lerp(-0.3, -0.08, pPoint));

      // Babe Ruth callout vine_boom right as bat points to the upper deck!
      if (t > 0.13 && once(s, "babeRuth")) {
        ctx.playSfx("vine_boom", 0.95);
        ctx.camera.punchFov?.(-7);
        s.v1.copy(bat.position).addScaledVector(s.dir, 0.9).addScaledVector(WORLD_UP, 0.6);
        ctx.vfx.flashLight(s.v1, "#ffe680", 16, 9, 0.25);
      }

      ctx.camera.setRoll?.(lerp(0, -0.14, pPoint));

      victimMesh.rotation.set(0, Math.sin(t * 58) * 0.12 * pPoint, 0);

      s.camPos
        .copy(s.batterPos)
        .addScaledVector(s.dir, lerp(-2.2, -1.7, pPoint))
        .addScaledVector(s.right, lerp(1.5, 1.12, pPoint))
        .addScaledVector(WORLD_UP, lerp(1.35, 0.9, pPoint));
      s.camLook
        .copy(ctx.victimStart)
        .addScaledVector(WORLD_UP, 0.55)
        .addScaledVector(s.dir, 0.55 * pPoint);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(44, 35, pPoint));
      return;
    }

    // Stage 2 (0.22 - 0.41): Brutal slow-mo coil wind-up & blistering swing!
    if (t < 0.41) {
      attackerMesh.position.copy(s.batterPos);
      bat.visible = true;
      bat.scale.setScalar(1);

      const isWindup = t < 0.34;
      ctx.camera.setTimeScale(isWindup ? 0.34 : 0.9);

      if (isWindup) {
        const p = easeOutCubic(remap(t, 0.22, 0.34));
        const twist = lerp(-0.25, -1.7, p);
        attackerMesh.rotation.set(-0.16 * p, s.yaw + twist, 0);
        bat.position
          .copy(s.batterPos)
          .addScaledVector(s.right, 0.28)
          .addScaledVector(WORLD_UP, 0.5);
        bat.rotation.order = "YXZ";
        bat.rotation.set(
          lerp(0.95, 1.38, p),
          s.yaw + lerp(-0.12, -2.2, p),
          lerp(-0.08, -0.4, p)
        );
        ctx.camera.setRoll?.(lerp(-0.14, -0.24, p));
      } else {
        if (once(s, "swingWhoosh")) {
          ctx.playSfx("whoosh", 1.0);
          ctx.emitHud({ type: "speed_lines", active: true, color: "#ffe680" });
        }
        const p = easeInCubic(remap(t, 0.34, 0.41));
        const swingAngle = lerp(-2.2, 0.28, p);
        attackerMesh.rotation.set(0.18 * p, s.yaw + lerp(-1.7, 0.72, p), 0);
        bat.position
          .copy(s.batterPos)
          .addScaledVector(s.right, lerp(0.28, 0.05, p))
          .addScaledVector(s.dir, 0.22 * p)
          .addScaledVector(WORLD_UP, 0.5);
        bat.rotation.order = "YXZ";
        bat.rotation.set(1.44, s.yaw + swingAngle, 0.16);
        ctx.camera.setRoll?.(lerp(-0.24, 0.18, p));

        // Blazing swing arc sparks off the slugger barrel!
        s.v1
          .copy(bat.position)
          .addScaledVector(s.dir, Math.cos(swingAngle) * 1.35)
          .addScaledVector(s.right, -Math.sin(swingAngle) * 1.35);
        s.vel.set(0, 1.4, 0);
        ctx.vfx.spawnSpark(s.v1, s.vel, "#fff299", 1.05, 0.28);
      }

      const pCam = remap(t, 0.22, 0.41);
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.dir, lerp(-1.85, -1.5, pCam))
        .addScaledVector(s.right, lerp(1.5, 2.2, pCam))
        .addScaledVector(WORLD_UP, lerp(0.9, 0.78, pCam));
      s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.48);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(35, 32, pCam));
      return;
    }

    // Stage 3 (0.41 - 0.76): THUNDEROUS CRACK + GOLD IMPACT FRAME + MLG AIRHORN!
    if (once(s, "crack")) {
      ctx.setMood?.("comic", 1.0);
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.14);
      ctx.camera.addShake(1.25);
      ctx.camera.punchFov?.(-16);
      ctx.camera.setRoll?.(0.26);
      ctx.playSfx("bat_crack", 1.0);
      ctx.playSfx("mlg_airhorn", 0.92);
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 130 });
      ctx.emitHud({ type: "screen_shake", intensity: 0.95, durationMs: 380 });
      ctx.emitHud({ type: "chromatic_glitch", intensity: 0.78, durationMs: 220 });
      ctx.emitHud({
        type: "impact_callout",
        text: "HOME RUN!",
        subtext: "OUT OF THE STADIUM",
        color: "#ffd84d",
        durationMs: 1200,
      });
      ctx.emitHud({ type: "hitmarker", durationMs: 320, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#fff4b8",
        opacity: 0.56,
        durationMs: 210,
      });

      s.v1.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.52);
      ctx.vfx.spawnRing(s.v1, "#fff8cc", 0.2, 3.4, 0.48, s.launchDir);
      ctx.vfx.spawnRing(s.v1, "#ffaa22", 0.14, 2.5, 0.38, s.launchDir);
      ctx.vfx.spawnRing(s.v1, "#ff4422", 0.12, 1.85, 0.3, WORLD_UP);
      ctx.vfx.flashLight(s.v1, "#ffe066", 30, 14, 0.48);

      for (let i = 0; i < 48; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 5.5 + Math.random() * 8.5;
        s.vel
          .copy(s.launchDir)
          .multiplyScalar(spd * 0.78)
          .addScaledVector(s.right, Math.cos(a) * spd * 0.52)
          .addScaledVector(WORLD_UP, Math.abs(Math.sin(a)) * 3.0);
        ctx.vfx.spawnSpark(
          s.v1,
          s.vel,
          i % 2 === 0 ? "#ffffff" : "#ffd144",
          1.05 + Math.random() * 0.75,
          0.55
        );
      }
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2;
        s.vel
          .copy(s.launchDir)
          .multiplyScalar(2.6 + Math.random() * 3.4)
          .addScaledVector(s.right, Math.cos(a) * 2.2);
        ctx.vfx.spawnFire(s.v1, s.vel, 0.65 + Math.random() * 0.45, 0.4, "#ffcc44");
      }
    }

    // Ease Dutch-tilt back to level after the monster swing
    if (t < 0.76) {
      ctx.camera.setRoll?.(lerp(0.26, 0.04, easeOutCubic(remap(t, 0.41, 0.76))));
    } else {
      ctx.camera.setRoll?.(lerp(0.04, 0, easeOutCubic(remap(t, 0.76, 0.92))));
    }

    // Follow-through swing
    const pFollow = easeOutCubic(remap(t, 0.41, 0.54));
    if (t < 0.76) {
      attackerMesh.position.copy(s.batterPos);
      attackerMesh.rotation.set(0.1, s.yaw + lerp(0.72, 1.7, pFollow), 0);
      bat.position
        .copy(s.batterPos)
        .addScaledVector(s.dir, 0.22)
        .addScaledVector(WORLD_UP, 0.5);
      bat.rotation.order = "YXZ";
      bat.rotation.set(1.44, s.yaw + lerp(0.28, 2.3, pFollow), 0.28);
    }

    // Victim rockets into orbit trailing glowing comet smoke!
    const pOrbit = remap(t, 0.41, 0.72);
    if (t < 0.72) {
      const distSky = Math.pow(pOrbit, 1.15) * 22.5;
      victimMesh.position
        .copy(ctx.victimStart)
        .addScaledVector(s.launchDir, distSky);
      victimMesh.rotation.set(pOrbit * 32, pOrbit * 22, pOrbit * 26);
      victimMesh.scale.setScalar(Math.max(0.06, 1 - pOrbit * 0.88));

      s.trailAccum += dt;
      if (s.trailAccum > 0.022 && pOrbit < 0.68) {
        s.trailAccum = 0;
        s.vel.set(0, 0.4, 0);
        ctx.vfx.spawnSmoke(victimMesh.position, s.vel, 0.65, 0.55, "#fff4d6");
        ctx.vfx.spawnSpark(victimMesh.position, s.vel, "#ffe066", 0.95, 0.35);
      }
    } else {
      victimMesh.visible = false;
      if (once(s, "twinkle")) {
        ctx.playSfx("homerun_twinkle", 1.0);
        ctx.camera.punchFov?.(-8);
        ctx.emitHud({
          type: "screen_flash",
          color: "#fffbe6",
          opacity: 0.32,
          durationMs: 240,
        });
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          s.vel.set(Math.cos(a) * 6.0, Math.sin(a) * 6.0, (Math.random() - 0.5) * 3.0);
          ctx.vfx.spawnSpark(s.twinklePos, s.vel, "#fff6a0", 2.1, 0.62);
        }
      }
      const pTw = remap(t, 0.72, 0.92);
      starTwinkle.visible = pTw < 1;
      starTwinkle.position.copy(s.twinklePos);
      const pulse =
        pTw < 0.35
          ? easeOutBack(pTw / 0.35)
          : 1 - easeInCubic((pTw - 0.35) / 0.65);
      starTwinkle.scale.setScalar(Math.max(0.01, pulse * 1.75));
      starTwinkle.rotation.set(0, s.yaw, pTw * Math.PI * 1.8);
      starMat.opacity = Math.max(0, 1 - pTw);
    }

    // Stage 4 (0.76 - 1.00): Stylish bat flip & claim home plate
    if (t >= 0.76) {
      const pEnd = remap(t, 0.76, 1.0);
      bat.position
        .copy(s.batterPos)
        .addScaledVector(s.right, 0.25 + pEnd * 1.5)
        .addScaledVector(WORLD_UP, 0.55 + Math.sin(pEnd * Math.PI) * 1.35);
      bat.rotation.set(1.2 + pEnd * 10.5, s.yaw + pEnd * 4.5, pEnd * 5.5);
      bat.scale.setScalar(Math.max(0.01, 1 - Math.max(0, pEnd - 0.55) * 2.2));

      const pClaim = easeInOutCubic(remap(t, 0.78, 0.98));
      attackerMesh.position.lerpVectors(s.batterPos, ctx.victimStart, pClaim);
      attackerMesh.position.y = Math.sin(pClaim * Math.PI) * 0.24;
      attackerMesh.rotation.set(0, lerp(s.yaw + 1.7, 0, pClaim), 0);
    }

    if (t < 0.83) {
      const pTrack = remap(t, 0.41, 0.83);
      const fov = lerp(54, 42, easeOutCubic(pTrack));
      s.camPos
        .copy(s.batterPos)
        .addScaledVector(s.dir, -1.9)
        .addScaledVector(s.right, 1.25)
        .addScaledVector(WORLD_UP, 0.78);
      s.v1.copy(t < 0.72 ? victimMesh.position : s.twinklePos);
      s.camLook.lerpVectors(ctx.victimStart, s.v1, easeOutCubic(Math.min(1, pTrack * 1.6)));
      setPoseClamped(ctx, s.camPos, s.camLook, fov);
    } else {
      const pHome = easeInOutCubic(remap(t, 0.83, 1.0));
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.dir, lerp(-1.9, 2.0, pHome))
        .addScaledVector(s.right, lerp(1.25, 1.8, pHome))
        .addScaledVector(WORLD_UP, lerp(0.85, 1.35, pHome));
      s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.55);
      setPoseClamped(ctx, s.camPos, s.camLook, 42);
    }
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 3. PAWN GLOCK — Gangster Sideways Rack + Close-Up Dutch-Tilt 7-Shot Mag Dump
// ============================================================================

const GLOCK_SHOT_TIMES = [0.22, 0.28, 0.34, 0.4, 0.46, 0.52, 0.59];

interface GlockState extends BaseState {
  props: GlockProps;
  shooterPos: THREE.Vector3;
  shotsFired: number;
  lastShotT: number;
  recoil: number;
  victimTiltX: number;
  victimTiltZ: number;
  smokeAccum: number;
  rollTarget: number;
}

const pawnGlock: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createGlockProps();
    ctx.sceneGroup.add(props.root);

    ctx.setMood?.("tactical", 0.92);

    const desiredDist = Math.max(1.55, Math.min(base.dist, 2.35));
    const shooterPos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -desiredDist);

    ctx.attackerMesh.rotation.order = "YXZ";
    ctx.victimMesh.rotation.order = "YXZ";

    const st: GlockState = {
      ...base,
      props,
      shooterPos,
      shotsFired: 0,
      lastShotT: -1,
      recoil: 0,
      victimTiltX: 0,
      victimTiltZ: 0,
      smokeAccum: 0,
      rollTarget: -0.22,
    };
    ctx.state.glock = st;
  },

  update(ctx, t, dt) {
    const s = ctx.state.glock as GlockState;
    const { attackerMesh, victimMesh } = ctx;
    const { root: glock, slide, muzzleFlash, muzzlePoint, ejectionPoint } = s.props;

    s.recoil = Math.max(0, s.recoil - dt * 8.2);
    muzzleFlash.visible = s.lastShotT > 0 && t - s.lastShotT < 0.032;

    // Stage 1 (0.00 - 0.21): Slide into stance, whip out Glock, rack slide & sideways tilt!
    if (t < 0.21) {
      ctx.camera.setTimeScale(1);
      const pMove = easeOutCubic(remap(t, 0, 0.08));
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.shooterPos, pMove);
      attackerMesh.rotation.set(0, s.yaw - 0.22 * pMove, 0);

      const pDraw = easeOutBack(remap(t, 0.04, 0.11));
      glock.visible = t > 0.03;
      glock.scale.setScalar(Math.max(0.01, pDraw * 1.15));

      const pRack = remap(t, 0.1, 0.15);
      if (t > 0.1 && once(s, "rack")) {
        ctx.playSfx("vine_boom", 0.95);
        ctx.playSfx("whoosh", 0.7);
        ctx.camera.punchFov?.(-8);
      }
      slide.position.z = 0.17 - Math.sin(pRack * Math.PI) * 0.14;

      const pTilt = easeOutBack(remap(t, 0.13, 0.2));
      glock.position
        .copy(attackerMesh.position)
        .addScaledVector(s.right, 0.28)
        .addScaledVector(s.dir, 0.24)
        .addScaledVector(WORLD_UP, 0.52);
      glock.rotation.order = "YXZ";
      glock.rotation.set(0, s.yaw, -1.46 * pTilt);

      ctx.camera.setRoll?.(lerp(0, -0.22, pTilt));

      if (t > 0.13 && once(s, "vig")) {
        ctx.emitHud({
          type: "vignette",
          color: "#090d14",
          intensity: 0.55,
          durationMs: 2400,
        });
      }

      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.dir, lerp(-1.55, -0.88, pTilt))
        .addScaledVector(s.right, lerp(1.05, 0.64, pTilt))
        .addScaledVector(WORLD_UP, lerp(1.0, 0.7, pTilt));
      s.camLook
        .copy(ctx.victimStart)
        .addScaledVector(WORLD_UP, s.victimH * 0.52);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(42, 32, pTilt));
      return;
    }

    // Stage 2 (0.21 - 0.70): RAPID CLOSE-UP DUTCH-TILT 7-SHOT MAG DUMP!
    if (t < 0.7) {
      ctx.camera.setTimeScale(t < 0.61 ? 0.52 : 0.9);
      attackerMesh.position.copy(s.shooterPos);

      while (
        s.shotsFired < GLOCK_SHOT_TIMES.length &&
        t >= GLOCK_SHOT_TIMES[s.shotsFired]
      ) {
        const shotIdx = s.shotsFired;
        s.shotsFired++;
        s.lastShotT = t;
        s.recoil = 1.0;

        const isFinal = shotIdx === GLOCK_SHOT_TIMES.length - 1;
        ctx.playSfx("pistol_shot", isFinal ? 1.0 : 0.92);
        ctx.camera.addShake(isFinal ? 1.15 : 0.42);
        ctx.camera.punchFov?.(isFinal ? -15 : -5);
        s.rollTarget = isFinal
          ? 0.24
          : -0.24 + (shotIdx % 2 === 0 ? -0.07 : 0.08);
        ctx.camera.setRoll?.(s.rollTarget);

        ctx.emitHud({
          type: "screen_shake",
          intensity: isFinal ? 0.95 : 0.65,
          durationMs: isFinal ? 360 : 180,
        });
        ctx.emitHud({
          type: "hitmarker",
          durationMs: isFinal ? 300 : 115,
          crit: isFinal,
        });

        glock.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.v1);
        ejectionPoint.getWorldPosition(s.v2);

        s.v3
          .copy(ctx.victimStart)
          .addScaledVector(WORLD_UP, s.victimH * (0.34 + ((shotIdx * 37) % 10) * 0.048))
          .addScaledVector(s.right, ((shotIdx % 3) - 1) * 0.12);

        // Thick blazing tracer streak + hot muzzle flashLight!
        ctx.vfx.spawnTracer(
          s.v1,
          s.v3,
          isFinal ? "#ffffff" : "#ffdd55",
          isFinal ? 0.11 : 0.068,
          0.16
        );
        ctx.vfx.flashLight(s.v1, "#ffba44", isFinal ? 28 : 20, 11, 0.12);

        // Spinning brass casing arcing out!
        s.vel
          .copy(s.right)
          .multiplyScalar(1.6 + Math.random() * 1.1)
          .addScaledVector(WORLD_UP, 2.5 + Math.random() * 1.2)
          .addScaledVector(s.dir, -0.5 + (Math.random() - 0.5) * 0.6);
        ctx.vfx.spawnCasing(s.v2, s.vel, 1.9);

        // Chunky bright impact sparks!
        for (let k = 0; k < (isFinal ? 24 : 9); k++) {
          s.vel
            .copy(s.dir)
            .multiplyScalar(-1.8 + Math.random() * 6.0)
            .addScaledVector(s.right, (Math.random() - 0.5) * 5.2)
            .addScaledVector(WORLD_UP, 1.4 + Math.random() * 3.8);
          ctx.vfx.spawnSpark(
            s.v3,
            s.vel,
            k % 2 === 0 ? "#ffffff" : "#ffd244",
            0.95 + Math.random() * 0.55,
            0.38
          );
        }

        s.victimTiltX += 0.15 + Math.random() * 0.09;
        s.victimTiltZ = (shotIdx % 2 === 0 ? 1 : -1) * (0.14 + Math.random() * 0.12);

        if (!isFinal) {
          burstShatter(ctx, s, s.v3, 4, 2.8, 5.4, 1.6);
          if (shotIdx === 3) {
            ctx.emitHud({ type: "chromatic_glitch", intensity: 0.72, durationMs: 180 });
          }
        } else {
          // 7th shot OBLITERATES the victim in BW impact frame!
          ctx.camera.hitStop(0.11);
          ctx.playSfx("shatter", 1.0);
          ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 125 });
          ctx.emitHud({ type: "chromatic_glitch", intensity: 0.92, durationMs: 280 });
          ctx.emitHud({
            type: "impact_callout",
            text: "LIT UP!",
            subtext: "7-ROUND MAG DUMP",
            color: "#ffdd55",
            durationMs: 1150,
          });
          ctx.emitHud({
            type: "screen_flash",
            color: "#fff0b8",
            opacity: 0.48,
            durationMs: 190,
          });
          victimMesh.visible = false;
          burstShatter(ctx, s, ctx.victimStart, 50, 4.2, 8.8, 3.0);
          s.v2.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.45);
          ctx.vfx.spawnRing(s.v2, "#ffffff", 0.2, 3.1, 0.45, s.dir);
          ctx.vfx.spawnRing(s.v2, "#ffbb33", 0.15, 2.2, 0.35, s.dir);
          ctx.vfx.spawnRing(s.v2, "#ff6622", 0.14, 1.9, 0.32, WORLD_UP);
          for (let f = 0; f < 10; f++) {
            s.vel.set(
              (Math.random() - 0.5) * 3.5,
              1.4 + Math.random() * 2.4,
              (Math.random() - 0.5) * 3.5
            );
            ctx.vfx.spawnSmoke(s.v2, s.vel, 0.72, 0.9, "#484d58");
          }
        }
      }

      slide.position.z = 0.17 - s.recoil * 0.15;
      glock.position
        .copy(s.shooterPos)
        .addScaledVector(s.right, 0.28 - s.recoil * 0.05)
        .addScaledVector(s.dir, 0.24 - s.recoil * 0.12)
        .addScaledVector(WORLD_UP, 0.52 + s.recoil * 0.1);
      glock.rotation.order = "YXZ";
      glock.rotation.set(-s.recoil * 0.38, s.yaw + s.recoil * 0.14, -1.46);
      muzzleFlash.rotation.z = t * 53;
      const mfScale = 0.9 + Math.random() * 0.45;
      muzzleFlash.scale.setScalar(mfScale);

      attackerMesh.rotation.set(-s.recoil * 0.12, s.yaw - 0.22, 0);

      if (victimMesh.visible) {
        s.victimTiltX = lerp(s.victimTiltX, Math.min(0.5, s.shotsFired * 0.07), dt * 6);
        victimMesh.position
          .copy(ctx.victimStart)
          .addScaledVector(s.dir, s.shotsFired * 0.05);
        victimMesh.rotation.set(s.victimTiltX, s.yaw, s.victimTiltZ * 0.72);
      }

      const pOrbit = easeInOutCubic(remap(t, 0.21, 0.68));
      s.camPos
        .copy(s.shooterPos)
        .addScaledVector(s.dir, lerp(-0.88, 1.38, pOrbit))
        .addScaledVector(s.right, lerp(0.64, 2.05, pOrbit))
        .addScaledVector(WORLD_UP, lerp(0.7, 1.05, pOrbit));
      s.camLook
        .lerpVectors(s.shooterPos, ctx.victimStart, lerp(0.78, 0.65, pOrbit))
        .addScaledVector(WORLD_UP, 0.48);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(32, 41, pOrbit));
      return;
    }

    // Stage 3 (0.70 - 1.00): Hot barrel smoke curl, slick holster spin & claim square
    ctx.camera.setTimeScale(1);
    const pEnd = remap(t, 0.7, 1.0);
    ctx.camera.setRoll?.(lerp(s.rollTarget, 0, easeOutCubic(Math.min(1, pEnd * 2.0))));

    if (pEnd < 0.42) {
      s.smokeAccum += dt;
      if (s.smokeAccum > 0.04) {
        s.smokeAccum = 0;
        glock.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.v1);
        s.vel.set(0, 1.05, 0);
        ctx.vfx.spawnSmoke(s.v1, s.vel, 0.42, 0.6, "#cfd5e0");
      }
      glock.rotation.set(-0.38 * (pEnd / 0.42), s.yaw, lerp(-1.46, 0, pEnd / 0.42));
    } else {
      const pHide = remap(pEnd, 0.42, 0.7);
      glock.rotation.set(pHide * Math.PI * 3.5, s.yaw, 0);
      glock.scale.setScalar(Math.max(0.01, (1 - pHide) * 1.15));
      if (pHide >= 1) glock.visible = false;
    }

    const pAdvance = easeInOutCubic(remap(t, 0.78, 0.99));
    attackerMesh.position.lerpVectors(s.shooterPos, ctx.victimStart, pAdvance);
    attackerMesh.rotation.set(0, lerp(s.yaw - 0.22, 0, pAdvance), 0);

    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.05, 1.9, pEnd))
      .addScaledVector(s.dir, lerp(-0.3, 1.8, pEnd))
      .addScaledVector(WORLD_UP, lerp(1.05, 1.3, pEnd));
    s.camLook.copy(attackerMesh.position).addScaledVector(WORLD_UP, 0.48);
    setPoseClamped(ctx, s.camPos, s.camLook, 42);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 4. PAWN GRENADE — Quick Bounce Lob + Cover Dive + COLOSSAL Fireball!
// ============================================================================

interface GrenadeState extends BaseState {
  props: GrenadeProps;
  throwPos: THREE.Vector3;
  coverPos: THREE.Vector3;
  bounce1Pos: THREE.Vector3;
  restPos: THREE.Vector3;
  pinVel: THREE.Vector3;
}

const pawnGrenade: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createGrenadeProps();
    ctx.sceneGroup.add(props.grenade);
    ctx.sceneGroup.add(props.pinRing);
    ctx.sceneGroup.add(props.coverBarrier);

    ctx.setMood?.("inferno", 0.76);

    const safeDist = Math.max(1.98, Math.min(base.dist, 2.75));
    const throwPos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -safeDist);
    const coverPos = throwPos
      .clone()
      .addScaledVector(base.dir, 0.62);
    const bounce1Pos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -0.58);
    const restPos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -0.22)
      .addScaledVector(base.right, 0.16);

    props.coverBarrier.position.copy(coverPos);
    props.coverBarrier.rotation.y = base.yaw;

    ctx.attackerMesh.rotation.order = "YXZ";
    ctx.victimMesh.rotation.order = "YXZ";

    const st: GrenadeState = {
      ...base,
      props,
      throwPos,
      coverPos,
      bounce1Pos,
      restPos,
      pinVel: new THREE.Vector3(),
    };
    ctx.state.gren = st;
  },

  update(ctx, t, dt) {
    const s = ctx.state.gren as GrenadeState;
    const { attackerMesh, victimMesh } = ctx;
    const { grenade, pinRing, blinkLed, coverBarrier } = s.props;

    // Stage 1 (0.00 - 0.18): Quick step & crisp pin pull!
    if (t < 0.18) {
      ctx.camera.setTimeScale(1);
      const pPos = easeOutCubic(remap(t, 0, 0.06));
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.throwPos, pPos);
      attackerMesh.rotation.set(0, s.yaw, 0);

      grenade.visible = true;
      grenade.position
        .copy(attackerMesh.position)
        .addScaledVector(s.dir, 0.3)
        .addScaledVector(s.right, 0.2)
        .addScaledVector(WORLD_UP, 0.54);
      grenade.rotation.set(0, s.yaw, 0);

      if (t < 0.09) {
        pinRing.visible = true;
        pinRing.position
          .copy(grenade.position)
          .addScaledVector(WORLD_UP, 0.18)
          .addScaledVector(s.right, -0.08);
      } else {
        if (once(s, "pin")) {
          ctx.playSfx("grenade_pin", 1.0);
          s.pinVel
            .copy(s.right)
            .multiplyScalar(-2.0)
            .addScaledVector(WORLD_UP, 2.6)
            .addScaledVector(s.dir, -0.4);
          for (let i = 0; i < 8; i++) {
            ctx.vfx.spawnSpark(pinRing.position, s.pinVel, "#ffffff", 0.85, 0.28);
          }
        }
        pinRing.position.addScaledVector(s.pinVel, dt);
        s.pinVel.y -= 10.0 * dt;
        pinRing.rotation.x += dt * 16;
        pinRing.rotation.z += dt * 12;
        if (pinRing.position.y < 0.02) {
          pinRing.position.y = 0.02;
          s.pinVel.set(0, 0, 0);
        }

        const pWind = easeOutCubic(remap(t, 0.11, 0.18));
        attackerMesh.rotation.set(-0.36 * pWind, s.yaw, 0);
        grenade.position
          .addScaledVector(s.dir, -0.28 * pWind)
          .addScaledVector(WORLD_UP, 0.24 * pWind);
        ctx.camera.setRoll?.(lerp(0, -0.1, pWind));
      }

      s.camPos
        .copy(s.throwPos)
        .addScaledVector(s.right, 1.5)
        .addScaledVector(s.dir, 0.85)
        .addScaledVector(WORLD_UP, 0.95);
      s.camLook.copy(grenade.position);
      setPoseClamped(ctx, s.camPos, s.camLook, 36);
      return;
    }

    pinRing.visible = false;

    // Stage 2 (0.18 - 0.52): Quick bounce lob + Cover dive + Victim panic vine_boom!
    if (t < 0.52) {
      ctx.camera.setTimeScale(1);

      if (t < 0.31) {
        const p = remap(t, 0.18, 0.31);
        if (once(s, "lobWhoosh")) ctx.playSfx("whoosh", 0.85);
        s.v1
          .copy(s.throwPos)
          .addScaledVector(s.dir, 0.12)
          .addScaledVector(WORLD_UP, 0.74);
        grenade.position.lerpVectors(s.v1, s.bounce1Pos, p);
        grenade.position.y = lerp(0.74, 0.15, p) + Math.sin(p * Math.PI) * 1.75;
        grenade.rotation.x += dt * 15;
        grenade.rotation.z += dt * 9;
        attackerMesh.rotation.set(lerp(-0.36, 0.28, Math.min(1, p * 2.5)), s.yaw, 0);
      } else if (t < 0.39) {
        if (once(s, "bounce1")) {
          ctx.playSfx("grenade_bounce", 1.0);
          s.v1.copy(s.bounce1Pos).setY(0.06);
          ctx.vfx.spawnRing(s.v1, "#ffaa55", 0.08, 0.65, 0.28);
        }
        const p = remap(t, 0.31, 0.39);
        grenade.position.lerpVectors(s.bounce1Pos, s.restPos, p);
        grenade.position.y = 0.15 + Math.sin(p * Math.PI) * 0.52;
        grenade.rotation.x += dt * 10;
      } else {
        if (once(s, "bounce2")) {
          ctx.playSfx("grenade_bounce", 0.75);
        }
        const p = remap(t, 0.39, 0.52);
        grenade.position.copy(s.restPos);
        grenade.position.y = 0.14;
        grenade.rotation.x = Math.PI * 0.42;
        const blinkFreq = lerp(24, 72, p);
        blinkLed.visible = Math.sin(t * blinkFreq) > 0;
        if (blinkLed.visible) {
          ctx.vfx.flashLight(grenade.position, "#ff2211", 10, 5, 0.06);
        }
      }

      // Pop-up sandbag cover barrier + comedic pawn dive behind barrier!
      if (t > 0.28) {
        coverBarrier.visible = true;
        const pBar = easeOutBack(remap(t, 0.28, 0.37));
        coverBarrier.scale.set(1, Math.max(0.01, pBar), 1);
      }
      if (t > 0.32) {
        const pDive = easeOutCubic(remap(t, 0.32, 0.43));
        attackerMesh.position
          .copy(s.throwPos)
          .addScaledVector(s.dir, -0.1 * pDive);
        attackerMesh.rotation.set(-0.98 * pDive, s.yaw, 0);
        attackerMesh.scale.set(1 + 0.12 * pDive, 1 - 0.4 * pDive, 1 + 0.12 * pDive);
      }

      // Victim spots the blinking grenade -> comedic VINE BOOM panic!
      if (t > 0.34) {
        if (once(s, "victimPanic")) {
          ctx.playSfx("vine_boom", 1.0);
          ctx.camera.punchFov?.(-8);
        }
        const pPanic = remap(t, 0.34, 0.52);
        victimMesh.rotation.set(
          0.34 * Math.min(1, pPanic * 2),
          s.yaw + Math.PI + Math.sin(t * 120) * 0.22 * pPanic,
          Math.sin(t * 95) * 0.16 * pPanic
        );
        ctx.camera.setRoll?.(lerp(-0.1, 0.15, pPanic));
      }

      const pCam = easeInOutCubic(remap(t, 0.18, 0.49));
      s.camPos
        .lerpVectors(s.throwPos, s.mid, pCam)
        .addScaledVector(s.right, lerp(1.5, 3.3, pCam))
        .addScaledVector(s.dir, lerp(0.85, -0.38, pCam))
        .addScaledVector(WORLD_UP, lerp(0.95, 1.5, pCam));
      s.camLook
        .lerpVectors(grenade.position, s.mid, pCam * 0.72)
        .addScaledVector(WORLD_UP, 0.38);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(36, 46, pCam));
      return;
    }

    // Stage 3 (0.52 - 0.80): COLOSSAL FIREBALL + BW IMPACT FRAME + TRIPLE RINGS!
    if (once(s, "boom")) {
      ctx.setMood?.("inferno", 1.0);
      grenade.visible = false;
      victimMesh.visible = false;
      ctx.camera.hitStop(0.12);
      ctx.camera.addShake(1.55);
      ctx.camera.punchFov?.(-18);
      ctx.camera.setRoll?.(-0.25);
      ctx.playSfx("explosion_big", 1.0);
      ctx.playSfx("shatter", 0.95);
      ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 135 });
      ctx.emitHud({ type: "chromatic_glitch", intensity: 1.0, durationMs: 300 });
      ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 450 });
      ctx.emitHud({
        type: "impact_callout",
        text: "FRAG OUT!",
        subtext: "FIRE IN THE HOLE",
        color: "#ff7722",
        durationMs: 1200,
      });
      ctx.emitHud({ type: "hitmarker", durationMs: 320, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffaa33",
        opacity: 0.62,
        durationMs: 280,
      });
      burstExplosion(ctx, s, ctx.victimStart, 1.55);
      burstShatter(ctx, s, ctx.victimStart, 52, 4.4, 9.6, 3.6);
    }

    ctx.camera.setTimeScale(t < 0.65 ? 0.4 : 1.0);
    ctx.camera.setRoll?.(lerp(-0.25, 0, easeOutCubic(remap(t, 0.52, 0.86))));

    // Stage 4 (0.78 - 1.00): Cover sinks, unbothered pawn pops up & claims square!
    if (t < 0.78) {
      const rattle = Math.max(0, 1 - (t - 0.52) / 0.16);
      coverBarrier.rotation.x = -rattle * 0.22;
    } else {
      const pClean = remap(t, 0.78, 0.89);
      coverBarrier.scale.set(1, Math.max(0.01, 1 - easeInCubic(pClean)), 1);
      if (pClean >= 1) coverBarrier.visible = false;

      const pRise = easeOutBack(remap(t, 0.78, 0.88));
      attackerMesh.rotation.set(lerp(-0.98, 0, pRise), s.yaw, 0);
      attackerMesh.scale.set(
        lerp(1.12, 1, pRise),
        lerp(0.6, 1, pRise),
        lerp(1.12, 1, pRise)
      );

      const pHop = easeInOutCubic(remap(t, 0.86, 0.99));
      attackerMesh.position.lerpVectors(s.throwPos, ctx.victimStart, pHop);
      attackerMesh.position.y = Math.sin(pHop * Math.PI) * 0.38;
      attackerMesh.rotation.y = lerp(s.yaw, 0, pHop);
    }

    const pPost = remap(t, 0.52, 1.0);
    const fov = lerp(56, 42, easeOutCubic(pPost));
    s.camPos
      .copy(s.mid)
      .addScaledVector(s.right, lerp(3.3, 2.45, pPost))
      .addScaledVector(s.dir, lerp(-0.38, 1.55, pPost))
      .addScaledVector(WORLD_UP, lerp(1.5, 1.65, pPost));
    s.camLook
      .lerpVectors(ctx.victimStart, attackerMesh.position, Math.max(0, (pPost - 0.5) * 2))
      .addScaledVector(WORLD_UP, 0.55);
    setPoseClamped(ctx, s.camPos, s.camLook, fov);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 5. PAWN BONK — Colossal Gleaming Chrome Mallet + Gold Impact + Paper Flatten
// ============================================================================

interface BonkState extends BaseState {
  props: BonkMalletProps;
  strikePos: THREE.Vector3;
}

const pawnBonk: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createBonkMalletProps();
    ctx.sceneGroup.add(props.pivot);

    ctx.setMood?.("comic", 0.9);

    // Match the upgraded 2.35-unit colossal mallet handle so strike cap lands dead square!
    const strikePos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -2.32);

    ctx.attackerMesh.rotation.order = "YXZ";
    ctx.victimMesh.rotation.order = "YXZ";

    const st: BonkState = {
      ...base,
      props,
      strikePos,
    };
    ctx.state.bonk = st;
  },

  update(ctx, t) {
    const s = ctx.state.bonk as BonkState;
    const { attackerMesh, victimMesh } = ctx;
    const { pivot: mallet } = s.props;

    // Stage 1 (0.00 - 0.22): Step in & summon COLOSSAL gleaming mallet overhead (VINE BOOM!)
    if (t < 0.22) {
      ctx.camera.setTimeScale(1);
      const pMove = easeOutCubic(remap(t, 0, 0.09));
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.strikePos, pMove);
      attackerMesh.position.y = Math.sin(pMove * Math.PI) * 0.26;
      attackerMesh.rotation.set(0, s.yaw, 0);

      if (t > 0.06 && once(s, "summon")) {
        ctx.playSfx("vine_boom", 1.0);
        ctx.playSfx("whoosh", 0.95);
        ctx.camera.punchFov?.(-9);
        s.v1.copy(s.strikePos).addScaledVector(WORLD_UP, 1.75);
        ctx.vfx.flashLight(s.v1, "#fff2aa", 24, 12, 0.38);
        ctx.vfx.spawnRing(s.v1, "#ffe066", 0.2, 2.2, 0.36);
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          s.vel.set(Math.cos(a) * 3.8, 1.6 + Math.random() * 2.8, Math.sin(a) * 3.8);
          ctx.vfx.spawnSpark(s.v1, s.vel, "#fff6aa", 1.1, 0.48);
        }
      }

      const pPop = easeOutBack(remap(t, 0.06, 0.2));
      mallet.visible = t > 0.05;
      mallet.scale.setScalar(Math.max(0.01, pPop));
      mallet.position
        .copy(attackerMesh.position)
        .addScaledVector(WORLD_UP, 0.34);
      mallet.rotation.order = "YXZ";
      mallet.rotation.set(lerp(0.15, -0.38, pPop), s.yaw, 0);

      ctx.camera.setRoll?.(lerp(0, -0.18, pPop));

      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, lerp(2.3, 3.05, pPop))
        .addScaledVector(s.dir, lerp(-0.3, 0.72, pPop))
        .addScaledVector(WORLD_UP, lerp(0.95, 0.62, pPop));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.35)
        .addScaledVector(WORLD_UP, lerp(0.75, 1.75, pPop));
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(44, 52, pPop));
      return;
    }

    // Stage 2 (0.22 - 0.47): Slow-mo towering overhead coil -> TERMINAL SLAM!
    if (t < 0.47) {
      attackerMesh.position.copy(s.strikePos);
      mallet.visible = true;
      mallet.scale.setScalar(1);
      mallet.position.copy(s.strikePos).addScaledVector(WORLD_UP, 0.34);
      mallet.rotation.order = "YXZ";

      if (t < 0.39) {
        ctx.camera.setTimeScale(t > 0.28 ? 0.34 : 0.7);
        const p = easeOutCubic(remap(t, 0.22, 0.39));
        mallet.rotation.set(lerp(-0.38, -1.14, p), s.yaw, 0);
        attackerMesh.rotation.set(-0.4 * p, s.yaw, 0);
        ctx.camera.setRoll?.(lerp(-0.18, -0.25, p));

        victimMesh.rotation.set(
          -0.36 * p,
          Math.sin(t * 115) * 0.2 * p,
          Math.sin(t * 95) * 0.14 * p
        );
      } else {
        ctx.camera.setTimeScale(1.0);
        if (once(s, "slamWhoosh")) {
          ctx.playSfx("whoosh", 1.0);
          ctx.emitHud({ type: "speed_lines", active: true, color: "#ffe066" });
        }
        const p = easeInCubic(remap(t, 0.39, 0.47));
        mallet.rotation.set(lerp(-1.14, 1.38, p), s.yaw, 0);
        attackerMesh.rotation.set(lerp(-0.4, 0.45, p), s.yaw, 0);
        ctx.camera.setRoll?.(lerp(-0.25, 0.18, p));
      }

      const pCam = remap(t, 0.22, 0.47);
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, lerp(3.05, 2.65, pCam))
        .addScaledVector(s.dir, lerp(0.72, 1.15, pCam))
        .addScaledVector(WORLD_UP, lerp(0.62, 1.15, pCam));
      s.camLook
        .copy(ctx.victimStart)
        .addScaledVector(WORLD_UP, lerp(1.65, 0.35, easeInCubic(pCam)));
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(52, 44, pCam));
      return;
    }

    // Stage 3 (0.47 - 1.00): THUNDEROUS HOLLOW BONK + GOLD IMPACT + EXPLOSIVE COMIC RINGS!
    if (once(s, "bonk")) {
      ctx.setMood?.("comic", 1.0);
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.14);
      ctx.camera.addShake(1.35);
      ctx.camera.punchFov?.(-15);
      ctx.camera.setRoll?.(0.24);
      ctx.playSfx("bonk_hollow", 1.0);
      ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 130 });
      ctx.emitHud({ type: "screen_shake", intensity: 0.96, durationMs: 400 });
      ctx.emitHud({ type: "chromatic_glitch", intensity: 0.74, durationMs: 200 });
      ctx.emitHud({
        type: "impact_callout",
        text: "BONK!",
        subtext: "PANCAKE FLATTENED",
        color: "#ffd166",
        durationMs: 1150,
      });
      ctx.emitHud({ type: "hitmarker", durationMs: 300, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#fff8cc",
        opacity: 0.54,
        durationMs: 200,
      });

      // Instant comic paper-thin squash!
      victimMesh.position.copy(ctx.victimStart);
      victimMesh.rotation.set(0, 0, 0);
      victimMesh.scale.set(2.15, 0.03, 2.15);

      // Quad explosive comic shockwave rings!
      s.v1.copy(ctx.victimStart).setY(0.06);
      ctx.vfx.spawnRing(s.v1, "#ffffff", 0.25, 3.8, 0.56);
      s.v1.setY(0.15);
      ctx.vfx.spawnRing(s.v1, "#ffd144", 0.2, 3.0, 0.46);
      s.v1.setY(0.24);
      ctx.vfx.spawnRing(s.v1, "#ff4b4b", 0.16, 2.3, 0.36);
      s.v1.setY(0.32);
      s.n1.set(0.3, 0.9, 0.3).normalize();
      ctx.vfx.spawnRing(s.v1, "#ffe680", 0.16, 2.6, 0.4, s.n1);

      s.v1.copy(ctx.victimStart).setY(0.5);
      ctx.vfx.flashLight(s.v1, "#ffe866", 30, 14, 0.48);

      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2 + Math.random() * 0.2;
        const spd = 4.4 + Math.random() * 6.8;
        s.v1.copy(ctx.victimStart).setY(0.16);
        s.vel.set(Math.cos(a) * spd, 1.4 + Math.random() * 3.5, Math.sin(a) * spd);
        ctx.vfx.spawnSpark(
          s.v1,
          s.vel,
          i % 3 === 0 ? "#ffffff" : i % 2 === 0 ? "#ffd144" : "#ff5555",
          1.05 + Math.random() * 0.7,
          0.54
        );
      }
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        s.v1.copy(ctx.victimStart).setY(0.12);
        s.vel.set(Math.cos(a) * 3.0, 0.7 + Math.random() * 0.9, Math.sin(a) * 3.0);
        ctx.vfx.spawnSmoke(s.v1, s.vel, 0.78, 0.75, "#e6e9f2");
      }
    }

    const pPost = remap(t, 0.47, 1.0);
    ctx.camera.setRoll?.(lerp(0.24, 0, easeOutCubic(Math.min(1, pPost * 1.8))));

    // Elastic boing recoil on mallet, then lift & dissolve cleanly
    if (t < 0.71) {
      const pBoing = remap(t, 0.47, 0.71);
      const wobble = Math.sin(pBoing * Math.PI * 4.0) * Math.exp(-pBoing * 4.0) * 0.34;
      mallet.rotation.set(1.38 - Math.abs(wobble), s.yaw, 0);
      attackerMesh.rotation.set(0.38 - Math.abs(wobble) * 0.65, s.yaw, 0);
    } else if (t < 0.85) {
      const pLift = easeInCubic(remap(t, 0.71, 0.85));
      mallet.rotation.set(lerp(1.38, -0.25, pLift), s.yaw, 0);
      mallet.scale.setScalar(Math.max(0.01, 1 - pLift));
      attackerMesh.rotation.set(lerp(0.38, 0, pLift), s.yaw, 0);
    } else {
      mallet.visible = false;
      const pClaim = easeInOutCubic(remap(t, 0.84, 0.99));
      attackerMesh.position.lerpVectors(s.strikePos, ctx.victimStart, pClaim);
      attackerMesh.position.y = Math.sin(pClaim * Math.PI) * 0.36;
      attackerMesh.rotation.set(0, lerp(s.yaw, 0, pClaim), 0);

      if (t > 0.92) {
        const pVanish = remap(t, 0.92, 0.98);
        victimMesh.scale.set(
          2.15 * (1 - pVanish),
          0.03,
          2.15 * (1 - pVanish)
        );
        if (pVanish >= 1) victimMesh.visible = false;
      }
    }

    const fov = lerp(54, 42, easeOutCubic(pPost));
    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.65, 2.0, pPost))
      .addScaledVector(s.dir, lerp(1.15, 1.75, pPost))
      .addScaledVector(WORLD_UP, lerp(1.15, 1.4, pPost));
    s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, lerp(0.25, 0.5, pPost));
    setPoseClamped(ctx, s.camPos, s.camLook, fov);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 6. ROOK MISSILE — Turret Unfold (Tactical->Inferno) + Chase-Cam Dive + Direct Hit!
// ============================================================================

interface MissileState extends BaseState {
  props: RookMissileProps;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  p3: THREE.Vector3;
  prevMissilePos: THREE.Vector3;
  trailAccum: number;
}

function evalCubicBezier(
  out: THREE.Vector3,
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  u: number
): THREE.Vector3 {
  const mu = 1 - u;
  const b0 = mu * mu * mu;
  const b1 = 3 * mu * mu * u;
  const b2 = 3 * mu * u * u;
  const b3 = u * u * u;
  return out.set(
    b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
    b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
    b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z
  );
}

const rookMissile: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createRookMissileProps(ctx.attackerColor);
    ctx.sceneGroup.add(props.turretBase);
    ctx.sceneGroup.add(props.laserBeam);
    ctx.sceneGroup.add(props.reticle);
    ctx.sceneGroup.add(props.missile);

    ctx.setMood?.("tactical", 0.9);

    props.turretBase.position
      .copy(ctx.attackerStart)
      .addScaledVector(WORLD_UP, base.attackerH - 0.04);
    props.turretBase.rotation.y = base.yaw;
    props.launcherPod.position.y = -0.48;
    props.launcherPod.scale.setScalar(0.01);

    props.reticle.position.copy(ctx.victimStart).setY(0.03);

    const p0 = ctx.attackerStart
      .clone()
      .addScaledVector(WORLD_UP, base.attackerH + 0.48);
    const p1 = ctx.attackerStart
      .clone()
      .addScaledVector(base.dir, base.dist * 0.22)
      .addScaledVector(WORLD_UP, 5.7);
    const p2 = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -base.dist * 0.08)
      .addScaledVector(WORLD_UP, 5.4);
    const p3 = ctx.victimStart
      .clone()
      .addScaledVector(WORLD_UP, base.victimH * 0.45);

    const st: MissileState = {
      ...base,
      props,
      p0,
      p1,
      p2,
      p3,
      prevMissilePos: p0.clone(),
      trailAccum: 0,
    };
    ctx.state.missile = st;
  },

  update(ctx, t, dt) {
    const s = ctx.state.missile as MissileState;
    const { attackerMesh, victimMesh } = ctx;
    const {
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
    } = s.props;

    // Stage 1 (0.00 - 0.18): Crown splits open & chunky 4-tube rocket turret unfolds!
    if (t < 0.18) {
      ctx.camera.setTimeScale(1);
      const pSplit = easeOutCubic(remap(t, 0.01, 0.1));
      capLeft.position.set(0.28 * pSplit, 0.04 - 0.04 * pSplit, 0);
      capLeft.rotation.z = -0.72 * pSplit;
      capRight.position.set(-0.28 * pSplit, 0.04 - 0.04 * pSplit, 0);
      capRight.rotation.z = 0.72 * pSplit;

      const pRise = easeOutBack(remap(t, 0.05, 0.17));
      launcherPod.position.y = lerp(-0.44, 0.1, pRise);
      launcherPod.scale.setScalar(Math.max(0.01, pRise));
      launcherPod.rotation.x = lerp(0, -0.45, pRise);
      ctx.camera.setRoll?.(lerp(0, -0.14, pRise));

      if (t > 0.05 && once(s, "vent")) {
        ctx.playSfx("whoosh", 0.75);
        s.v1.copy(ctx.attackerStart).addScaledVector(WORLD_UP, s.attackerH);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          s.vel.set(Math.cos(a) * 1.8, 1.1, Math.sin(a) * 1.8);
          ctx.vfx.spawnSmoke(s.v1, s.vel, 0.55, 0.6, "#d2d8e4");
        }
      }

      s.camPos
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, 1.65)
        .addScaledVector(s.dir, 1.5)
        .addScaledVector(WORLD_UP, s.attackerH + 0.9);
      s.camLook
        .copy(ctx.attackerStart)
        .addScaledVector(WORLD_UP, s.attackerH + 0.22);
      setPoseClamped(ctx, s.camPos, s.camLook, 35);
      return;
    }

    // Stage 2 (0.18 - 0.36): Frantic red laser target-lock sweep & reticle constrict!
    if (t < 0.36) {
      ctx.camera.setTimeScale(1);
      if (once(s, "lock")) {
        ctx.playSfx("missile_lock", 1.0);
      }

      const pLock = remap(t, 0.18, 0.36);
      if (pLock > 0.72 && once(s, "lockSnap")) {
        ctx.playSfx("vine_boom", 0.9);
        ctx.camera.punchFov?.(-7);
      }

      const sweepErr = Math.sin(pLock * Math.PI * 2.4) * Math.pow(1 - pLock, 2) * 1.05;
      s.v1
        .copy(ctx.attackerStart)
        .addScaledVector(WORLD_UP, s.attackerH + 0.72);
      s.v2
        .copy(ctx.victimStart)
        .addScaledVector(s.right, sweepErr)
        .addScaledVector(WORLD_UP, s.victimH * 0.5);

      laserBeam.visible = true;
      laserBeam.position.copy(s.v1);
      laserBeam.lookAt(s.v2);
      laserBeam.scale.set(1, 1, s.v1.distanceTo(s.v2));
      laserMat.opacity = 0.75 + 0.24 * Math.sin(t * 85);

      reticle.visible = true;
      const retScale = lerp(2.0, 0.95, easeOutCubic(pLock));
      reticle.scale.setScalar(retScale);
      reticle.rotation.y = pLock * Math.PI * 3.0;
      reticleInner.rotation.z = -pLock * Math.PI * 5.2;

      victimMesh.rotation.set(
        0,
        Math.sin(t * 95) * 0.18 * pLock,
        Math.sin(t * 78) * 0.11 * pLock
      );

      launcherPod.rotation.x = lerp(-0.45, -1.2, easeInOutCubic(pLock));
      ctx.camera.setRoll?.(lerp(-0.14, 0.12, pLock));

      s.camPos
        .lerpVectors(ctx.attackerStart, ctx.victimStart, pLock * 0.62)
        .addScaledVector(s.right, lerp(1.8, 2.55, pLock))
        .addScaledVector(s.dir, lerp(1.1, -0.8, pLock))
        .addScaledVector(WORLD_UP, lerp(1.6, 1.9, pLock));
      s.camLook
        .lerpVectors(ctx.attackerStart, ctx.victimStart, 0.35 + pLock * 0.65)
        .addScaledVector(WORLD_UP, 0.5);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(36, 42, pLock));
      return;
    }

    // Stage 3 (0.36 - 0.68): TACTICAL -> INFERNO! Missile Chase-Cam Dive with Roaring Trail!
    if (t < 0.68) {
      laserBeam.visible = false;
      reticle.visible = true;
      reticle.rotation.y += dt * 9;
      reticleInner.rotation.z -= dt * 14;

      if (once(s, "launch")) {
        ctx.setMood?.("inferno", 0.92);
        ctx.playSfx("missile_launch", 1.0);
        ctx.camera.addShake(0.68);
        ctx.camera.punchFov?.(-9);
        ctx.emitHud({ type: "screen_shake", intensity: 0.68, durationMs: 240 });
        ctx.vfx.flashLight(s.p0, "#ff9922", 24, 12, 0.42);
        ctx.vfx.spawnRing(s.p0, "#ffaa33", 0.18, 1.9, 0.38);
        for (let i = 0; i < 18; i++) {
          const a = Math.random() * Math.PI * 2;
          s.vel.set(Math.cos(a) * 2.8, 0.8 + Math.random() * 1.8, Math.sin(a) * 2.8);
          ctx.vfx.spawnSmoke(s.p0, s.vel, 0.85, 0.9, "#e0e5ee");
        }
      }

      const pFly = remap(t, 0.36, 0.68);
      const u =
        pFly < 0.48
          ? pFly * 0.92
          : 0.4416 + Math.pow((pFly - 0.48) / 0.52, 1.38) * 0.5584;

      if (pFly > 0.52 && once(s, "diveLines")) {
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ff7733" });
      }
      ctx.camera.setTimeScale(pFly > 0.84 ? 0.38 : 1.0);

      missile.visible = true;
      s.prevMissilePos.copy(missile.position);
      evalCubicBezier(missile.position, s.p0, s.p1, s.p2, s.p3, u);

      evalCubicBezier(s.v1, s.p0, s.p1, s.p2, s.p3, Math.min(1, u + 0.025));
      missile.lookAt(s.v1);
      missileFlame.scale.set(
        0.95 + Math.random() * 0.45,
        0.9 + Math.random() * 0.65,
        0.95 + Math.random() * 0.45
      );

      // Thick roaring rocket fire, sparks & billowing smoke trail!
      s.trailAccum += dt;
      if (s.trailAccum > 0.018) {
        s.trailAccum = 0;
        s.v2.subVectors(missile.position, s.v1).normalize();
        s.v3.copy(missile.position).addScaledVector(s.v2, 0.55);
        s.vel.copy(s.v2).multiplyScalar(2.6);
        ctx.vfx.spawnFire(s.v3, s.vel, 0.62, 0.32, "#ff8818");
        ctx.vfx.spawnSpark(s.v3, s.vel, "#ffe066", 0.88, 0.28);
        s.vel.set(
          (Math.random() - 0.5) * 0.85,
          0.45 + Math.random() * 0.55,
          (Math.random() - 0.5) * 0.85
        );
        ctx.vfx.spawnSmoke(s.v3, s.vel, 0.72, 1.0, "#d2d8e4");
      }

      victimMesh.rotation.set(
        -0.42,
        Math.sin(t * 130) * 0.22,
        Math.sin(t * 105) * 0.14
      );

      // Aggressive banking chase-cam diving behind the missile!
      if (pFly < 0.52) {
        const sub = pFly / 0.52;
        ctx.camera.setRoll?.(lerp(0.12, 0.25, easeInOutCubic(sub)));
        s.camPos
          .copy(missile.position)
          .addScaledVector(s.right, lerp(2.2, 2.85, sub))
          .addScaledVector(s.dir, lerp(-1.25, -0.45, sub))
          .addScaledVector(WORLD_UP, lerp(-0.2, 0.55, sub));
        s.camLook.copy(missile.position);
        setPoseClamped(ctx, s.camPos, s.camLook, lerp(42, 48, sub));
      } else {
        const sub = (pFly - 0.52) / 0.48;
        ctx.camera.setRoll?.(lerp(0.25, -0.26, easeInOutCubic(sub)));
        s.camPos
          .copy(ctx.victimStart)
          .addScaledVector(s.right, lerp(2.85, 2.3, sub))
          .addScaledVector(s.dir, lerp(-1.8, -1.35, sub))
          .addScaledVector(WORLD_UP, lerp(4.8, 1.5, easeInCubic(sub)));
        s.camLook.lerpVectors(missile.position, ctx.victimStart, 0.35 + sub * 0.5);
        setPoseClamped(ctx, s.camPos, s.camLook, lerp(48, 52, sub));
      }
      return;
    }

    // Stage 4 (0.68 - 1.00): EARTH-SHATTERING DIRECT HIT!
    if (once(s, "hit")) {
      ctx.setMood?.("inferno", 1.0);
      missile.visible = false;
      reticle.visible = false;
      victimMesh.visible = false;
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.13);
      ctx.camera.addShake(1.6);
      ctx.camera.punchFov?.(-18);
      ctx.camera.setRoll?.(0.26);
      ctx.playSfx("explosion_big", 1.0);
      ctx.playSfx("shatter", 1.0);
      ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 140 });
      ctx.emitHud({ type: "chromatic_glitch", intensity: 1.0, durationMs: 320 });
      ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 450 });
      ctx.emitHud({
        type: "impact_callout",
        text: "DIRECT HIT!",
        subtext: "TARGET VAPORIZED",
        color: "#ff5522",
        durationMs: 1200,
      });
      ctx.emitHud({ type: "hitmarker", durationMs: 320, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ff9922",
        opacity: 0.64,
        durationMs: 280,
      });
      burstExplosion(ctx, s, ctx.victimStart, 1.62);
      burstShatter(ctx, s, ctx.victimStart, 56, 4.6, 10.0, 3.8);
    }

    ctx.camera.setTimeScale(t < 0.79 ? 0.42 : 1.0);
    ctx.camera.setRoll?.(lerp(0.26, 0, easeOutCubic(remap(t, 0.68, 0.92))));

    const pStow = easeInOutCubic(remap(t, 0.76, 0.87));
    launcherPod.position.y = lerp(0.1, -0.48, pStow);
    launcherPod.scale.setScalar(Math.max(0.01, 1 - pStow));
    capLeft.position.set(0.28 * (1 - pStow), 0.04, 0);
    capLeft.rotation.z = -0.72 * (1 - pStow);
    capRight.position.set(-0.28 * (1 - pStow), 0.04, 0);
    capRight.rotation.z = 0.72 * (1 - pStow);
    if (pStow >= 1) turretBase.visible = false;

    const pAdv = easeInOutCubic(remap(t, 0.85, 0.99));
    attackerMesh.position.lerpVectors(ctx.attackerStart, ctx.victimStart, pAdv);

    const pPost = remap(t, 0.68, 1.0);
    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.5, 2.25, pPost))
      .addScaledVector(s.dir, lerp(-1.5, 1.85, pPost))
      .addScaledVector(WORLD_UP, lerp(1.8, 1.65, pPost));
    s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.6);
    setPoseClamped(ctx, s.camPos, s.camLook, lerp(56, 42, easeOutCubic(pPost)));
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 7. ROOK MINIGUN — Fast Spool-Up + Continuous Dutch-Tilt BRRRRRRT Blizzard!
// ============================================================================

interface MinigunState extends BaseState {
  props: RookMinigunProps;
  spinSpeed: number;
  fireAccum: number;
  hitCount: number;
  smokeAccum: number;
}

const rookMinigun: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createRookMinigunProps();
    ctx.sceneGroup.add(props.root);

    ctx.setMood?.("tactical", 0.88);

    props.root.position
      .copy(ctx.attackerStart)
      .addScaledVector(base.right, 0.48)
      .addScaledVector(WORLD_UP, base.attackerH * 0.56);
    props.root.rotation.order = "YXZ";
    props.root.rotation.set(0, base.yaw, 0);
    props.root.scale.setScalar(0.01);

    ctx.attackerMesh.rotation.order = "YXZ";
    ctx.victimMesh.rotation.order = "YXZ";

    const st: MinigunState = {
      ...base,
      props,
      spinSpeed: 0,
      fireAccum: 0,
      hitCount: 0,
      smokeAccum: 0,
    };
    ctx.state.mg = st;
  },

  update(ctx, t, dt) {
    const s = ctx.state.mg as MinigunState;
    const { attackerMesh, victimMesh } = ctx;
    const { root: mg, barrelCluster, muzzleFlare, muzzlePoint, ejectionPoint } = s.props;

    // Stage 1 (0.00 - 0.20): Snappy Gatling deploy & fast spool-up!
    if (t < 0.2) {
      ctx.camera.setTimeScale(1);
      const pDeploy = easeOutBack(remap(t, 0.01, 0.11));
      mg.visible = true;
      mg.scale.setScalar(Math.max(0.01, pDeploy));
      mg.position
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, lerp(0.14, 0.5, pDeploy))
        .addScaledVector(s.dir, 0.12 * pDeploy)
        .addScaledVector(WORLD_UP, s.attackerH * 0.58);

      if (t > 0.07 && once(s, "spin")) {
        ctx.playSfx("minigun_spin", 1.0);
      }

      const pSpool = remap(t, 0.07, 0.2);
      s.spinSpeed = lerp(0, 56, easeInCubic(pSpool));
      barrelCluster.rotation.z += s.spinSpeed * dt;
      muzzleFlare.visible = false;
      ctx.camera.setRoll?.(lerp(0, -0.16, pSpool));

      s.camPos
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, lerp(1.95, 1.4, pSpool))
        .addScaledVector(s.dir, lerp(1.5, 0.9, pSpool))
        .addScaledVector(WORLD_UP, lerp(1.0, 0.74, pSpool));
      s.camLook
        .copy(mg.position)
        .addScaledVector(s.dir, 0.65);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(40, 34, pSpool));
      return;
    }

    // Stage 2 (0.20 - 0.70): CONTINUOUS DUTCH-TILT BRRRRRRT WALL OF LEAD!
    if (t < 0.7) {
      ctx.camera.setTimeScale(1);
      if (once(s, "brrrt1")) {
        ctx.setMood?.("inferno", 0.96);
        ctx.playSfx("minigun_brrrt", 1.0);
        ctx.camera.punchFov?.(-10);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffbb33" });
        ctx.emitHud({ type: "screen_shake", intensity: 0.78, durationMs: 300 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.75, durationMs: 220 });
        ctx.emitHud({
          type: "impact_callout",
          text: "BRRRRRRT!",
          subtext: "LEAD STORM",
          color: "#ffbb33",
          durationMs: 1250,
        });
        ctx.emitHud({
          type: "vignette",
          color: "#ff6611",
          intensity: 0.52,
          durationMs: 2400,
        });
      }
      if (t > 0.38 && once(s, "pulse2")) {
        ctx.emitHud({ type: "screen_shake", intensity: 0.8, durationMs: 280 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.78, durationMs: 200 });
      }
      if (t > 0.45 && once(s, "brrrt2")) {
        ctx.playSfx("minigun_brrrt", 1.0);
      }
      if (t > 0.56 && once(s, "pulse3")) {
        ctx.emitHud({ type: "screen_shake", intensity: 0.85, durationMs: 280 });
        ctx.emitHud({ type: "chromatic_glitch", intensity: 0.84, durationMs: 220 });
      }

      s.spinSpeed = 62;
      barrelCluster.rotation.z += s.spinSpeed * dt;

      // Continuous vibrating Dutch-tilt camera!
      ctx.camera.setRoll?.(0.18 + Math.sin(t * 82) * 0.085);

      const jitterX = (Math.random() - 0.5) * 0.05;
      const jitterY = (Math.random() - 0.5) * 0.045;
      mg.position
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, 0.5 + jitterX)
        .addScaledVector(s.dir, 0.1 - Math.random() * 0.06)
        .addScaledVector(WORLD_UP, s.attackerH * 0.58 + jitterY);
      attackerMesh.rotation.set(-0.11 - Math.random() * 0.05, s.yaw, 0);

      // Massive flickering muzzle flare!
      muzzleFlare.visible = true;
      muzzleFlare.rotation.z = Math.random() * Math.PI * 2;
      const fScale = 0.88 + Math.random() * 0.6;
      muzzleFlare.scale.set(fScale, fScale, fScale * 1.25);

      ctx.camera.addShake(0.24);

      s.fireAccum += dt;
      while (s.fireAccum >= 0.02) {
        s.fireAccum -= 0.02;
        s.hitCount++;

        mg.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.v1);
        ejectionPoint.getWorldPosition(s.v2);

        const spreadR = (Math.random() - 0.5) * 0.44;
        const spreadY = 0.1 + Math.random() * s.victimH * 0.9;
        s.v3
          .copy(ctx.victimStart)
          .addScaledVector(s.right, spreadR)
          .addScaledVector(WORLD_UP, spreadY);

        // Blazing thick tracer wall!
        ctx.vfx.spawnTracer(
          s.v1,
          s.v3,
          s.hitCount % 3 === 0 ? "#ffffff" : s.hitCount % 2 === 0 ? "#ffdd44" : "#ff8822",
          s.hitCount % 3 === 0 ? 0.09 : 0.064,
          0.11
        );

        // Raining brass casings arcing wildly out of the ejection port!
        s.vel
          .copy(s.right)
          .multiplyScalar(1.8 + Math.random() * 1.8)
          .addScaledVector(WORLD_UP, 2.2 + Math.random() * 1.8)
          .addScaledVector(s.dir, (Math.random() - 0.5) * 1.3);
        ctx.vfx.spawnCasing(s.v2, s.vel, 1.8);

        // Blazing impact sparks & shard blizzard!
        s.vel
          .copy(s.dir)
          .multiplyScalar(2.4 + Math.random() * 5.2)
          .addScaledVector(s.right, (Math.random() - 0.5) * 5.6)
          .addScaledVector(WORLD_UP, 1.6 + Math.random() * 4.4);
        ctx.vfx.spawnSpark(
          s.v3,
          s.vel,
          s.hitCount % 2 === 0 ? "#ffffff" : "#ffcc44",
          0.95 + Math.random() * 0.45,
          0.32
        );

        if (s.hitCount % 2 === 0) {
          burstShatter(ctx, s, s.v3, 3, 3.2, 6.8, 2.0);
        }
        if (s.hitCount % 3 === 0) {
          ctx.vfx.flashLight(s.v1, "#ff9922", 22, 11, 0.1);
          ctx.emitHud({ type: "hitmarker", durationMs: 85, crit: false });
        }
      }

      const pShred = remap(t, 0.2, 0.7);
      victimMesh.position
        .copy(ctx.victimStart)
        .addScaledVector(s.dir, pShred * 0.28 + (Math.random() - 0.5) * 0.07)
        .addScaledVector(s.right, (Math.random() - 0.5) * 0.08);
      victimMesh.rotation.set(
        pShred * 0.38 + (Math.random() - 0.5) * 0.2,
        (Math.random() - 0.5) * 0.28,
        (Math.random() - 0.5) * 0.24
      );
      const shrink = 1 - pShred * 0.34;
      victimMesh.scale.set(shrink, shrink, shrink);

      const pCam = easeInOutCubic(pShred);
      s.camPos
        .lerpVectors(ctx.attackerStart, ctx.victimStart, pCam * 0.65)
        .addScaledVector(s.right, lerp(1.5, 2.35, pCam))
        .addScaledVector(s.dir, lerp(-1.2, 0.72, pCam))
        .addScaledVector(WORLD_UP, lerp(0.88, 1.05, pCam));
      s.camLook
        .lerpVectors(s.mid, ctx.victimStart, 0.35 + pCam * 0.55)
        .addScaledVector(WORLD_UP, 0.5);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(34, 44, pCam));
      return;
    }

    // Stage 3 (0.70 - 1.00): FINAL SHARD BLIZZARD + HOT BARREL SMOKE + ADVANCE!
    if (once(s, "finalShred")) {
      muzzleFlare.visible = false;
      victimMesh.visible = false;
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.camera.hitStop(0.11);
      ctx.camera.addShake(1.2);
      ctx.camera.punchFov?.(-14);
      ctx.camera.setRoll?.(-0.2);
      ctx.playSfx("shatter", 1.0);
      ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 115 });
      ctx.emitHud({ type: "chromatic_glitch", intensity: 0.9, durationMs: 260 });
      ctx.emitHud({ type: "screen_shake", intensity: 0.92, durationMs: 360 });
      ctx.emitHud({ type: "hitmarker", durationMs: 300, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffdd88",
        opacity: 0.48,
        durationMs: 190,
      });

      burstShatter(ctx, s, ctx.victimStart, 56, 4.4, 9.2, 3.2);
      s.v1.copy(ctx.victimStart).setY(0.18);
      ctx.vfx.spawnRing(s.v1, "#ffaa22", 0.22, 3.2, 0.48);
      ctx.vfx.spawnRing(s.v1, "#ffffff", 0.16, 2.3, 0.36);
      ctx.vfx.spawnRing(s.v1, "#ff5518", 0.14, 1.85, 0.3, s.dir);
      ctx.vfx.flashLight(s.v1, "#ffaa33", 26, 13, 0.42);
      for (let i = 0; i < 12; i++) {
        s.vel.set(
          (Math.random() - 0.5) * 3.8,
          1.4 + Math.random() * 2.4,
          (Math.random() - 0.5) * 3.8
        );
        ctx.vfx.spawnSmoke(s.v1, s.vel, 0.8, 0.95, "#424650");
      }
    }

    ctx.camera.setRoll?.(lerp(-0.2, 0, easeOutCubic(remap(t, 0.7, 0.92))));

    s.spinSpeed = Math.max(0, s.spinSpeed - dt * 52);
    barrelCluster.rotation.z += s.spinSpeed * dt;

    if (t < 0.84) {
      s.smokeAccum += dt;
      if (s.smokeAccum > 0.038) {
        s.smokeAccum = 0;
        mg.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.v1);
        s.vel.set(0, 1.15, 0);
        ctx.vfx.spawnSmoke(s.v1, s.vel, 0.52, 0.7, "#c8ceda");
      }
      attackerMesh.rotation.set(lerp(-0.11, 0, remap(t, 0.7, 0.83)), s.yaw, 0);
    } else {
      const pStow = easeInCubic(remap(t, 0.83, 0.91));
      mg.scale.setScalar(Math.max(0.01, 1 - pStow));
      if (pStow >= 1) mg.visible = false;

      const pAdv = easeInOutCubic(remap(t, 0.86, 0.99));
      attackerMesh.position.lerpVectors(ctx.attackerStart, ctx.victimStart, pAdv);
      attackerMesh.rotation.set(0, lerp(s.yaw, 0, pAdv), 0);
    }

    const pPost = remap(t, 0.7, 1.0);
    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.35, 2.1, pPost))
      .addScaledVector(s.dir, lerp(0.72, 1.85, pPost))
      .addScaledVector(WORLD_UP, lerp(1.05, 1.45, pPost));
    s.camLook.copy(attackerMesh.position).addScaledVector(WORLD_UP, 0.55);
    setPoseClamped(ctx, s.camPos, s.camLook, 42);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 8. ROOK TANK — Armored Turret Lock + Massive Muzzle Blast + AP Obliteration!
// ============================================================================

interface TankState extends BaseState {
  props: RookTankProps;
  muzzleOrigin: THREE.Vector3;
  impactTarget: THREE.Vector3;
  trailAccum: number;
}

const rookTank: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createRookTankProps();
    ctx.sceneGroup.add(props.turret);
    ctx.sceneGroup.add(props.shell);

    ctx.setMood?.("tactical", 0.92);

    props.turret.position
      .copy(ctx.attackerStart)
      .addScaledVector(WORLD_UP, base.attackerH - 0.1);
    props.turret.rotation.order = "YXZ";
    props.turret.rotation.set(0, base.yaw - 0.68, 0);
    props.turret.scale.setScalar(0.01);

    ctx.attackerMesh.rotation.order = "YXZ";
    ctx.victimMesh.rotation.order = "YXZ";

    const st: TankState = {
      ...base,
      props,
      muzzleOrigin: new THREE.Vector3(),
      impactTarget: ctx.victimStart
        .clone()
        .addScaledVector(WORLD_UP, base.victimH * 0.5),
      trailAccum: 0,
    };
    ctx.state.tank = st;
  },

  update(ctx, t, dt) {
    const s = ctx.state.tank as TankState;
    const { attackerMesh, victimMesh } = ctx;
    const { turret, barrelAssembly, muzzlePoint, muzzleBlast, shell } = s.props;

    // Stage 1 (0.00 - 0.27): Heavy armored turret unfolds & hydraulic-locks (VINE BOOM!)
    if (t < 0.27) {
      ctx.camera.setTimeScale(1);
      const pPop = easeOutBack(remap(t, 0.01, 0.13));
      turret.visible = true;
      turret.scale.setScalar(Math.max(0.01, pPop));

      const pAim = remap(t, 0.1, 0.24);
      const aimAngle =
        pAim < 0.78
          ? lerp(-0.68, 0.07, easeInOutCubic(pAim / 0.78))
          : lerp(0.07, 0, easeOutCubic((pAim - 0.78) / 0.22));
      turret.rotation.set(0, s.yaw + aimAngle, 0);

      if (t > 0.1 && once(s, "aim")) {
        ctx.playSfx("whoosh", 0.65);
      }
      if (t > 0.2 && once(s, "turretLock")) {
        ctx.playSfx("vine_boom", 1.0);
        ctx.camera.punchFov?.(-8);
      }

      const pPush = easeInOutCubic(remap(t, 0, 0.27));
      ctx.camera.setRoll?.(lerp(0, -0.16, pPush));
      s.camPos
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, lerp(2.25, 1.5, pPush))
        .addScaledVector(s.dir, lerp(1.85, 1.45, pPush))
        .addScaledVector(WORLD_UP, lerp(1.4, 1.05, pPush));
      s.camLook
        .copy(turret.position)
        .addScaledVector(s.dir, 0.75)
        .addScaledVector(WORLD_UP, 0.18);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(42, 32, pPush));
      return;
    }

    // Stage 2 (0.27 - 0.49): MASSIVE MUZZLE BLAST + SLOW-MO BULLET-CAM AP SHELL!
    if (t < 0.49) {
      if (once(s, "fire")) {
        ctx.setMood?.("inferno", 0.95);
        ctx.playSfx("tank_fire", 1.0);
        ctx.camera.addShake(1.3);
        ctx.camera.punchFov?.(-16);
        ctx.camera.setRoll?.(0.24);
        ctx.emitHud({ type: "screen_shake", intensity: 0.95, durationMs: 360 });
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffaa44" });
        ctx.emitHud({
          type: "screen_flash",
          color: "#ffdd88",
          opacity: 0.5,
          durationMs: 200,
        });

        turret.rotation.set(0, s.yaw, 0);
        turret.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.muzzleOrigin);

        ctx.vfx.spawnRing(s.muzzleOrigin, "#ffcc55", 0.22, 2.5, 0.36, s.dir);
        ctx.vfx.spawnRing(s.muzzleOrigin, "#ffffff", 0.16, 1.75, 0.26, s.dir);
        ctx.vfx.flashLight(s.muzzleOrigin, "#ffaa22", 30, 14, 0.4);
        for (let i = 0; i < 18; i++) {
          const a = Math.random() * Math.PI * 2;
          s.vel
            .copy(s.dir)
            .multiplyScalar(1.8 + Math.random() * 3.6)
            .addScaledVector(s.right, Math.cos(a) * 3.0)
            .addScaledVector(WORLD_UP, 0.7 + Math.abs(Math.sin(a)) * 2.2);
          ctx.vfx.spawnSmoke(s.muzzleOrigin, s.vel, 0.78, 0.9, "#d6dce6");
          ctx.vfx.spawnSpark(s.muzzleOrigin, s.vel, "#ffe066", 1.05, 0.36);
        }
      }

      const pShell = remap(t, 0.27, 0.49);
      ctx.camera.setTimeScale(pShell > 0.1 && pShell < 0.88 ? 0.34 : 0.88);
      ctx.camera.setRoll?.(lerp(0.24, 0.14, pShell));

      muzzleBlast.visible = pShell < 0.22;
      if (muzzleBlast.visible) {
        const bs = 1.35 - pShell * 3.6;
        muzzleBlast.scale.setScalar(Math.max(0.2, bs));
      }

      // Hard heavy 120mm cannon recoil & whole Rook rocks backward!
      const recoilCurve =
        pShell < 0.18
          ? easeOutCubic(pShell / 0.18)
          : 1 - easeInOutCubic(remap(pShell, 0.18, 0.85));
      barrelAssembly.position.z = 0.45 - recoilCurve * 0.56;
      const rockBack = -recoilCurve * 0.28;
      attackerMesh.rotation.set(rockBack, s.yaw, 0);
      turret.rotation.set(rockBack, s.yaw, 0);

      shell.visible = true;
      shell.position.lerpVectors(s.muzzleOrigin, s.impactTarget, pShell);
      shell.lookAt(s.impactTarget);

      s.trailAccum += dt;
      if (s.trailAccum > 0.018) {
        s.trailAccum = 0;
        s.vel.copy(s.dir).multiplyScalar(-2.8);
        ctx.vfx.spawnFire(shell.position, s.vel, 0.56, 0.28, "#ff8818");
        ctx.vfx.spawnSpark(shell.position, s.vel, "#fff088", 0.95, 0.28);
      }

      s.camPos
        .copy(shell.position)
        .addScaledVector(s.right, lerp(1.55, 2.05, pShell))
        .addScaledVector(s.dir, lerp(-0.35, 0.48, pShell))
        .addScaledVector(WORLD_UP, 0.55);
      s.camLook.lerpVectors(shell.position, s.impactTarget, 0.34);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(34, 42, pShell));
      return;
    }

    // Stage 3 (0.49 - 1.00): AP SHELL OBLITERATION!
    if (once(s, "hit")) {
      ctx.setMood?.("inferno", 1.0);
      shell.visible = false;
      muzzleBlast.visible = false;
      victimMesh.visible = false;
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.13);
      ctx.camera.addShake(1.6);
      ctx.camera.punchFov?.(-18);
      ctx.camera.setRoll?.(-0.25);
      ctx.playSfx("explosion_big", 1.0);
      ctx.playSfx("shatter", 1.0);
      ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 140 });
      ctx.emitHud({ type: "chromatic_glitch", intensity: 1.0, durationMs: 310 });
      ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 450 });
      ctx.emitHud({
        type: "impact_callout",
        text: "OBLITERATED!",
        subtext: "120MM AP DIRECT HIT",
        color: "#ff6622",
        durationMs: 1200,
      });
      ctx.emitHud({ type: "hitmarker", durationMs: 320, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffaa33",
        opacity: 0.62,
        durationMs: 260,
      });

      burstExplosion(ctx, s, ctx.victimStart, 1.58);
      burstShatter(ctx, s, ctx.victimStart, 56, 4.6, 9.8, 3.6);
    }

    ctx.camera.setTimeScale(t < 0.62 ? 0.42 : 1.0);
    ctx.camera.setRoll?.(lerp(-0.25, 0, easeOutCubic(remap(t, 0.49, 0.86))));

    barrelAssembly.position.z = 0.45;
    attackerMesh.rotation.set(0, lerp(s.yaw, 0, remap(t, 0.78, 0.98)), 0);

    if (t > 0.75) {
      const pStow = easeInCubic(remap(t, 0.75, 0.86));
      turret.scale.setScalar(Math.max(0.01, 1 - pStow));
      if (pStow >= 1) turret.visible = false;

      const pRoll = easeInOutCubic(remap(t, 0.83, 0.99));
      attackerMesh.position.lerpVectors(ctx.attackerStart, ctx.victimStart, pRoll);
    }

    const pPost = remap(t, 0.49, 1.0);
    const fov = lerp(56, 42, easeOutCubic(pPost));
    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.6, 2.2, pPost))
      .addScaledVector(s.dir, lerp(-1.2, 1.8, pPost))
      .addScaledVector(WORLD_UP, lerp(1.5, 1.6, pPost));
    s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.55);
    setPoseClamped(ctx, s.camPos, s.camLook, fov);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 9. ROOK ANVIL — Growing Shadow + Trembling Look-Up + Terminal-Velocity Slam!
// ============================================================================

interface AnvilState extends BaseState {
  props: AnvilProps;
}

const rookAnvil: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createAnvilProps();
    ctx.sceneGroup.add(props.anvil);
    ctx.sceneGroup.add(props.shadowGroup);

    ctx.setMood?.("comic", 0.9);

    props.shadowGroup.position.copy(ctx.victimStart).setY(0.015);
    props.shadowGroup.scale.setScalar(0.12);

    props.anvil.position.copy(ctx.victimStart).setY(15.5);
    props.anvil.rotation.y = base.yaw + Math.PI * 0.25;

    ctx.attackerMesh.rotation.order = "YXZ";
    ctx.victimMesh.rotation.order = "YXZ";

    const st: AnvilState = {
      ...base,
      props,
    };
    ctx.state.anvil = st;
  },

  update(ctx, t) {
    const s = ctx.state.anvil as AnvilState;
    const { attackerMesh, victimMesh } = ctx;
    const { anvil, shadowGroup, shadowMat, warningMat } = s.props;

    // Stage 1 (0.00 - 0.25): Growing shadow + victim looks straight up trembling (VINE BOOM!)
    if (t < 0.25) {
      ctx.camera.setTimeScale(1);

      const pHop = remap(t, 0.01, 0.12);
      attackerMesh.position.copy(ctx.attackerStart);
      attackerMesh.position.y = Math.sin(pHop * Math.PI) * 0.3;

      if (t > 0.06 && once(s, "fallSfx")) {
        ctx.playSfx("vine_boom", 0.95);
        ctx.playSfx("anvil_fall", 1.0);
        ctx.camera.punchFov?.(-7);
      }

      const pShadow = remap(t, 0.06, 0.44);
      shadowGroup.visible = true;
      shadowGroup.scale.setScalar(lerp(0.14, 1.5, easeInCubic(pShadow)));
      shadowMat.opacity = lerp(0.0, 0.84, pShadow);
      warningMat.opacity = 0.35 + 0.62 * Math.abs(Math.sin(t * 36));

      const pPanic = remap(t, 0.09, 0.25);
      victimMesh.rotation.set(
        -0.46 * easeOutCubic(pPanic),
        s.yaw + Math.PI + Math.sin(t * 115) * 0.2 * pPanic,
        Math.sin(t * 95) * 0.15 * pPanic
      );
      ctx.camera.setRoll?.(lerp(0, -0.15, pPanic));

      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, 2.05)
        .addScaledVector(s.dir, 1.48)
        .addScaledVector(WORLD_UP, lerp(1.1, 0.7, pPanic));
      s.camLook
        .copy(ctx.victimStart)
        .addScaledVector(WORLD_UP, lerp(0.4, 0.82, pPanic));
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(42, 37, pPanic));
      return;
    }

    // Stage 2 (0.25 - 0.44): Giant 100T Black-Iron Anvil Plunges at Terminal Velocity!
    if (t < 0.44) {
      ctx.camera.setTimeScale(1);
      if (once(s, "anvilLines")) {
        ctx.emitHud({ type: "speed_lines", active: true, color: "#eef4ff" });
      }

      const pDrop = remap(t, 0.25, 0.44);
      const pShadow = remap(t, 0.06, 0.44);
      shadowGroup.scale.setScalar(lerp(0.14, 1.55, easeInCubic(pShadow)));
      shadowMat.opacity = lerp(0.0, 0.9, pShadow);
      warningMat.opacity = 0.92;

      anvil.visible = true;
      const yPos = lerp(15.0, 0.05, pDrop * pDrop);
      anvil.position.set(ctx.victimStart.x, yPos, ctx.victimStart.z);

      victimMesh.rotation.set(
        -0.48,
        s.yaw + Math.PI + Math.sin(t * 155) * 0.26,
        Math.sin(t * 130) * 0.18
      );
      ctx.camera.setRoll?.(lerp(-0.15, 0.18, pDrop));

      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, 2.4)
        .addScaledVector(s.dir, 1.8)
        .addScaledVector(WORLD_UP, lerp(2.3, 0.85, pDrop));
      s.camLook.set(
        ctx.victimStart.x,
        lerp(Math.min(7.8, yPos), 0.35, Math.pow(pDrop, 1.5)),
        ctx.victimStart.z
      );
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(48, 44, pDrop));
      return;
    }

    // Stage 3 (0.44 - 1.00): EARTH-SHATTERING ANVIL CLANG + BW IMPACT FRAME!
    if (once(s, "clang")) {
      ctx.setMood?.("comic", 1.0);
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.camera.hitStop(0.15);
      ctx.camera.addShake(1.6);
      ctx.camera.punchFov?.(-16);
      ctx.camera.setRoll?.(-0.24);
      ctx.playSfx("anvil_clang", 1.0);
      ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 140 });
      ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 440 });
      ctx.emitHud({ type: "chromatic_glitch", intensity: 0.85, durationMs: 240 });
      ctx.emitHud({
        type: "impact_callout",
        text: "SQUASHED!",
        subtext: "100 TONS OF IRON",
        color: "#ffe066",
        durationMs: 1200,
      });
      ctx.emitHud({ type: "hitmarker", durationMs: 320, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffffff",
        opacity: 0.58,
        durationMs: 220,
      });

      // Paper-thin cartoon pancake!
      victimMesh.position.copy(ctx.victimStart);
      victimMesh.rotation.set(0, 0, 0);
      victimMesh.scale.set(2.25, 0.03, 2.25);

      // Triple explosive shockwave rings + hot metallic flash!
      s.v1.copy(ctx.victimStart).setY(0.06);
      ctx.vfx.spawnRing(s.v1, "#ffffff", 0.28, 3.9, 0.58);
      s.v1.setY(0.16);
      ctx.vfx.spawnRing(s.v1, "#ffd244", 0.22, 2.95, 0.46);
      s.v1.setY(0.26);
      ctx.vfx.spawnRing(s.v1, "#ff6622", 0.16, 2.2, 0.36);
      s.v1.setY(0.5);
      ctx.vfx.flashLight(s.v1, "#ffea99", 30, 14, 0.48);

      for (let i = 0; i < 52; i++) {
        const a = (i / 52) * Math.PI * 2 + Math.random() * 0.18;
        const spd = 4.8 + Math.random() * 7.8;
        s.v1.copy(ctx.victimStart).setY(0.16);
        s.vel.set(Math.cos(a) * spd, 1.8 + Math.random() * 4.6, Math.sin(a) * spd);
        ctx.vfx.spawnSpark(
          s.v1,
          s.vel,
          i % 2 === 0 ? "#ffffff" : "#ffd144",
          1.05 + Math.random() * 0.7,
          0.58
        );
      }
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        s.v1.copy(ctx.victimStart).setY(0.12);
        s.vel.set(Math.cos(a) * 3.4, 0.7 + Math.random() * 1.1, Math.sin(a) * 3.4);
        ctx.vfx.spawnSmoke(s.v1, s.vel, 0.85, 0.8, "#cfd5e0");
      }
    }

    const pPost = remap(t, 0.44, 1.0);
    warningMat.opacity = 0;
    ctx.camera.setRoll?.(lerp(-0.24, 0, easeOutCubic(Math.min(1, pPost * 1.8))));

    // Heavy metallic micro-bounce, deadpan settle, then lift cleanly
    if (t < 0.72) {
      const pBounce = remap(t, 0.44, 0.55);
      const hop = pBounce < 1 ? Math.sin(pBounce * Math.PI) * 0.18 : 0;
      anvil.position.set(ctx.victimStart.x, 0.04 + hop, ctx.victimStart.z);
    } else if (t < 0.85) {
      const pFade = easeInCubic(remap(t, 0.72, 0.85));
      anvil.position.set(ctx.victimStart.x, 0.04 + pFade * 2.5, ctx.victimStart.z);
      anvil.scale.setScalar(Math.max(0.01, 1.52 * (1 - pFade)));
      shadowMat.opacity = 0.9 * (1 - pFade);
    } else {
      anvil.visible = false;
      shadowGroup.visible = false;

      const pClaim = easeInOutCubic(remap(t, 0.84, 0.99));
      attackerMesh.position.lerpVectors(ctx.attackerStart, ctx.victimStart, pClaim);

      if (t > 0.9) {
        const pVan = remap(t, 0.9, 0.96);
        victimMesh.scale.set(2.25 * (1 - pVan), 0.03, 2.25 * (1 - pVan));
        if (pVan >= 1) victimMesh.visible = false;
      }
    }

    const fov = lerp(56, 42, easeOutCubic(pPost));
    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.4, 2.1, pPost))
      .addScaledVector(s.dir, lerp(1.8, 1.85, pPost))
      .addScaledVector(WORLD_UP, lerp(0.95, 1.45, pPost));
    s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.45);
    setPoseClamped(ctx, s.camPos, s.camLook, fov);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 10. SPECIAL EN PASSANT — Pixel Shades + Drive-By Slap + Delayed MLG Detonation!
// ============================================================================

interface EnPassantState extends BaseState {
  props: EnPassantProps;
  glideDir: THREE.Vector3;
  glideRight: THREE.Vector3;
  glideYaw: number;
  passPoint: THREE.Vector3;
  destPoint: THREE.Vector3;
  slapSide: number;
  isAdjacentEP: boolean;
  crackAccum: number;
}

const specialEnPassant: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createEnPassantProps();
    ctx.sceneGroup.add(props.shades);
    ctx.sceneGroup.add(props.slapArc);

    ctx.setMood?.("tactical", 0.88);

    const isAdjacentEP =
      Math.abs(ctx.victimStart.z - ctx.attackerStart.z) < 0.25;

    let destPoint: THREE.Vector3;
    let passPoint: THREE.Vector3;

    if (isAdjacentEP) {
      const forwardZ = ctx.attackerColor === "w" ? -1.0 : 1.0;
      destPoint = new THREE.Vector3(
        ctx.victimStart.x,
        0,
        ctx.victimStart.z + forwardZ
      );
      passPoint = ctx.attackerStart.clone().lerp(destPoint, 0.48);
    } else {
      passPoint = ctx.victimStart
        .clone()
        .addScaledVector(base.right, 0.72)
        .addScaledVector(base.dir, -0.05);
      destPoint = ctx.victimStart
        .clone()
        .addScaledVector(base.dir, 0.88)
        .addScaledVector(base.right, 0.36);
    }

    const glideDir = new THREE.Vector3()
      .subVectors(destPoint, ctx.attackerStart)
      .setY(0);
    if (glideDir.lengthSq() < 0.0001) {
      glideDir.copy(base.dir);
    } else {
      glideDir.normalize();
    }
    const glideRight = new THREE.Vector3()
      .crossVectors(glideDir, WORLD_UP)
      .normalize();
    const glideYaw = Math.atan2(glideDir.x, glideDir.z);

    const toVictim = new THREE.Vector3().subVectors(ctx.victimStart, passPoint);
    const slapSide = toVictim.dot(glideRight) >= 0 ? 1 : -1;

    ctx.attackerMesh.rotation.order = "YXZ";
    ctx.victimMesh.rotation.order = "YXZ";

    const st: EnPassantState = {
      ...base,
      props,
      glideDir,
      glideRight,
      glideYaw,
      passPoint,
      destPoint,
      slapSide,
      isAdjacentEP,
      crackAccum: 0,
    };
    ctx.state.ep = st;
  },

  update(ctx, t, dt) {
    const s = ctx.state.ep as EnPassantState;
    const { attackerMesh, victimMesh } = ctx;
    const { shades, slapArc, slapMat } = s.props;

    const pGlide = easeInOutCubic(remap(t, 0.04, 0.84));
    if (pGlide < 0.5) {
      const sub = pGlide / 0.5;
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.passPoint, sub);
    } else {
      const sub = (pGlide - 0.5) / 0.5;
      attackerMesh.position.lerpVectors(s.passPoint, s.destPoint, sub);
    }

    if (!s.isAdjacentEP && t > 0.86) {
      const pSettle = easeInOutCubic(remap(t, 0.86, 0.99));
      attackerMesh.position.lerpVectors(s.destPoint, ctx.victimStart, pSettle);
    }

    attackerMesh.rotation.set(
      t < 0.86 ? 0.09 : lerp(0.09, 0, remap(t, 0.86, 0.98)),
      t < 0.88 ? s.glideYaw : lerp(s.glideYaw, 0, remap(t, 0.88, 1.0)),
      0
    );

    // "Deal With It" pixel shades drop smoothly onto pawn's head (VINE BOOM on lock!)
    if (t < 0.9) {
      shades.visible = true;
      const pDrop = easeOutCubic(remap(t, 0.01, 0.14));
      shades.position
        .copy(attackerMesh.position)
        .addScaledVector(WORLD_UP, s.attackerH * 0.84 + (1 - pDrop) * 1.2);
      shades.rotation.order = "YXZ";
      shades.rotation.set(0, s.glideYaw, 0);
      shades.scale.setScalar(1);

      if (t >= 0.13 && once(s, "shadesLock")) {
        ctx.playSfx("vine_boom", 0.95);
        ctx.camera.punchFov?.(-7);
        s.v1.copy(shades.position).addScaledVector(s.glideDir, 0.15);
        ctx.vfx.flashLight(s.v1, "#ffffff", 16, 8, 0.2);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          s.vel.set(Math.cos(a) * 2.2, 0.8 + Math.random() * 1.4, Math.sin(a) * 2.2);
          ctx.vfx.spawnSpark(s.v1, s.vel, "#ffffff", 0.85, 0.28);
        }
      }
    } else {
      const pFade = remap(t, 0.9, 0.98);
      shades.position
        .copy(attackerMesh.position)
        .addScaledVector(WORLD_UP, s.attackerH * 0.84 + pFade * 0.5);
      shades.scale.setScalar(Math.max(0.01, 1 - pFade));
      if (pFade >= 1) shades.visible = false;
    }

    // Stage 1 & 2 (0.00 - 0.42): Silky stealth drive-by + Slow-mo slap_snipe + BW Impact!
    if (t < 0.42) {
      ctx.camera.setTimeScale(t > 0.24 ? 0.34 : 0.92);
      ctx.camera.setRoll?.(lerp(0, -0.16 * s.slapSide, easeOutCubic(remap(t, 0.05, 0.32))));

      if (t >= 0.29 && t <= 0.41) {
        const pSlap = remap(t, 0.29, 0.41);
        slapArc.visible = true;
        slapArc.position
          .copy(attackerMesh.position)
          .addScaledVector(WORLD_UP, s.attackerH * 0.56);
        slapArc.scale.set(-s.slapSide, 1, 1);
        slapArc.rotation.order = "YXZ";
        const sweep = lerp(-0.9, 1.0, easeOutCubic(pSlap)) * s.slapSide;
        slapArc.rotation.set(0, s.glideYaw + sweep, 0);
        slapMat.opacity = Math.sin(pSlap * Math.PI) * 0.98;

        if (t >= 0.33 && once(s, "slap")) {
          ctx.playSfx("slap_snipe", 1.0);
          ctx.camera.hitStop(0.11);
          ctx.camera.addShake(0.75);
          ctx.camera.punchFov?.(-12);
          ctx.emitHud({ type: "impact_frame", style: "bw", durationMs: 105 });
          ctx.emitHud({ type: "screen_shake", intensity: 0.74, durationMs: 240 });
          ctx.emitHud({ type: "hitmarker", durationMs: 320, crit: true });
          ctx.emitHud({
            type: "screen_flash",
            color: "#ffffff",
            opacity: 0.44,
            durationMs: 155,
          });

          s.v1.copy(ctx.victimStart).addScaledVector(WORLD_UP, s.victimH * 0.6);
          ctx.vfx.spawnRing(s.v1, "#fff6aa", 0.14, 1.85, 0.35, s.glideRight);
          ctx.vfx.spawnRing(s.v1, "#ffffff", 0.1, 1.3, 0.26, s.glideDir);
          ctx.vfx.flashLight(s.v1, "#fff088", 22, 10, 0.3);
          for (let i = 0; i < 28; i++) {
            const a = Math.random() * Math.PI * 2;
            s.vel.set(
              Math.cos(a) * 4.8,
              1.6 + Math.random() * 3.4,
              Math.sin(a) * 4.8
            );
            ctx.vfx.spawnSpark(
              s.v1,
              s.vel,
              i % 2 === 0 ? "#ffffff" : "#ffe055",
              1.0 + Math.random() * 0.55,
              0.42
            );
          }
        }
      } else {
        slapArc.visible = false;
      }

      const pCam = easeInOutCubic(remap(t, 0, 0.42));
      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.glideRight, -s.slapSide * lerp(2.1, 1.62, pCam))
        .addScaledVector(s.glideDir, lerp(1.1, 0.95, pCam))
        .addScaledVector(WORLD_UP, lerp(1.05, 0.72, pCam));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.45)
        .addScaledVector(WORLD_UP, 0.5);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(40, 33, pCam));
      return;
    }

    slapArc.visible = false;

    // Stage 3 (0.42 - 0.54): Comedic Freeze Delay (time_stop_drop) + Cool Walk-Away Framing!
    if (t < 0.54) {
      if (once(s, "freezeDrop")) {
        ctx.playSfx("time_stop_drop", 0.9);
      }
      ctx.camera.setTimeScale(0.68);
      const pFreeze = remap(t, 0.42, 0.54);

      victimMesh.rotation.set(
        0.1,
        0,
        s.slapSide * 0.16 + Math.sin(t * 160) * 0.045 * pFreeze
      );

      s.crackAccum += dt;
      if (s.crackAccum > 0.028) {
        s.crackAccum = 0;
        s.v1.copy(ctx.victimStart).addScaledVector(WORLD_UP, s.victimH * 0.55);
        s.vel.set(
          (Math.random() - 0.5) * 3.4,
          1.4 + Math.random() * 2.4,
          (Math.random() - 0.5) * 3.4
        );
        ctx.vfx.spawnSpark(s.v1, s.vel, "#ffaa33", 0.95, 0.3);
      }

      const pSwing = easeInOutCubic(pFreeze);
      ctx.camera.setRoll?.(lerp(-0.16 * s.slapSide, 0.1 * s.slapSide, pSwing));
      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.glideDir, lerp(0.95, 1.88, pSwing))
        .addScaledVector(s.glideRight, -s.slapSide * lerp(1.62, 0.95, pSwing))
        .addScaledVector(WORLD_UP, lerp(0.72, 0.85, pSwing));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.55)
        .addScaledVector(WORLD_UP, 0.5);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(33, 42, pSwing));
      return;
    }

    // Stage 4 (0.54 - 1.00): DELAYED MASSIVE EXPLOSION + MLG AIRHORN + EN PASSANT CALLOUT!
    if (once(s, "delayedBoom")) {
      ctx.setMood?.("comic", 0.98);
      victimMesh.visible = false;
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.11);
      ctx.camera.addShake(1.5);
      ctx.camera.punchFov?.(-18);
      ctx.camera.setRoll?.(0.24 * s.slapSide);
      ctx.playSfx("explosion_big", 1.0);
      ctx.playSfx("mlg_airhorn", 0.94);
      ctx.playSfx("shatter", 1.0);
      ctx.emitHud({ type: "impact_frame", style: "gold", durationMs: 120 });
      ctx.emitHud({ type: "chromatic_glitch", intensity: 0.96, durationMs: 300 });
      ctx.emitHud({ type: "screen_shake", intensity: 1.0, durationMs: 420 });
      ctx.emitHud({
        type: "impact_callout",
        text: "EN PASSANT!",
        subtext: "HOLY HELL",
        color: "#ffd84d",
        durationMs: 1250,
      });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffbb55",
        opacity: 0.58,
        durationMs: 250,
      });

      burstExplosion(ctx, s, ctx.victimStart, 1.52);
      burstShatter(ctx, s, ctx.victimStart, 52, 4.4, 9.4, 3.6);
    }

    ctx.camera.setTimeScale(t < 0.76 ? 0.4 : 1.0);

    const pPost = remap(t, 0.54, 1.0);
    ctx.camera.setRoll?.(lerp(0.24 * s.slapSide, 0, easeOutCubic(Math.min(1, pPost * 1.6))));

    const fov = lerp(54, 42, easeOutCubic(pPost));
    s.camPos
      .copy(attackerMesh.position)
      .addScaledVector(s.glideDir, lerp(1.88, 2.2, pPost))
      .addScaledVector(s.glideRight, -s.slapSide * lerp(0.95, 1.25, pPost))
      .addScaledVector(WORLD_UP, lerp(0.85, 1.25, pPost));
    s.camLook
      .lerpVectors(attackerMesh.position, ctx.victimStart, lerp(0.55, 0.25, pPost))
      .addScaledVector(WORLD_UP, 0.52);
    setPoseClamped(ctx, s.camPos, s.camLook, fov);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// Exported Pack A Registry (All 10 Pawn, Rook & En Passant Animations)
// ============================================================================

export const PACK_A_ANIMATIONS: Partial<Record<KillId, KillAnimationModule>> = {
  pawn_dropkick: pawnDropkick,
  pawn_bat: pawnBat,
  pawn_glock: pawnGlock,
  pawn_grenade: pawnGrenade,
  pawn_bonk: pawnBonk,
  rook_missile: rookMissile,
  rook_minigun: rookMinigun,
  rook_tank: rookTank,
  rook_anvil: rookAnvil,
  special_en_passant: specialEnPassant,
};
