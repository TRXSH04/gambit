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
// Shared Math, Easing & Zero-Allocation Helpers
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
  return color === "w" ? ["#f0ede4", "#d6d1c4"] : ["#2c303a", "#495060"];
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
    const elev = 0.15 + Math.random() * 0.85;
    const spd = lerp(speedMin, speedMax, Math.random());
    s.v1.set(
      origin.x + (Math.random() - 0.5) * 0.32,
      origin.y + Math.random() * s.victimH * 0.85,
      origin.z + (Math.random() - 0.5) * 0.32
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
      0.065 + Math.random() * 0.085,
      1.3 + Math.random() * 0.9
    );
  }
}

function burstExplosion(
  ctx: KillAnimationContext,
  s: BaseState,
  origin: THREE.Vector3,
  scale = 1.0
): void {
  const fireCount = Math.round(24 * scale);
  const smokeCount = Math.round(20 * scale);
  const sparkCount = Math.round(26 * scale);

  for (let i = 0; i < fireCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.3 * scale;
    const spd = (1.4 + Math.random() * 3.4) * scale;
    s.v1.set(
      origin.x + Math.cos(a) * r,
      origin.y + 0.12 + Math.random() * 0.35,
      origin.z + Math.sin(a) * r
    );
    s.vel.set(
      Math.cos(a) * spd,
      (1.6 + Math.random() * 3.8) * scale,
      Math.sin(a) * spd
    );
    ctx.vfx.spawnFire(
      s.v1,
      s.vel,
      (0.24 + Math.random() * 0.32) * scale,
      0.55 + Math.random() * 0.45,
      i % 3 === 0 ? "#fff2b2" : i % 2 === 0 ? "#ff8c24" : "#ff4518"
    );
  }

  for (let i = 0; i < smokeCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = (0.8 + Math.random() * 2.2) * scale;
    s.v1.set(
      origin.x + (Math.random() - 0.5) * 0.4,
      origin.y + 0.25 + Math.random() * 0.4,
      origin.z + (Math.random() - 0.5) * 0.4
    );
    s.vel.set(
      Math.cos(a) * spd,
      (1.5 + Math.random() * 2.6) * scale,
      Math.sin(a) * spd
    );
    ctx.vfx.spawnSmoke(
      s.v1,
      s.vel,
      (0.32 + Math.random() * 0.42) * scale,
      1.15 + Math.random() * 0.75,
      i % 2 === 0 ? "#2c2f36" : "#4b4f59"
    );
  }

  for (let i = 0; i < sparkCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = (3.8 + Math.random() * 6.5) * scale;
    s.v1.set(origin.x, origin.y + 0.32, origin.z);
    s.vel.set(
      Math.cos(a) * spd,
      (2.4 + Math.random() * 5.2) * scale,
      Math.sin(a) * spd
    );
    ctx.vfx.spawnSpark(
      s.v1,
      s.vel,
      i % 2 === 0 ? "#ffe07d" : "#ff7b29",
      0.055 + Math.random() * 0.045,
      0.55 + Math.random() * 0.4
    );
  }

  s.v1.set(origin.x, 0.06, origin.z);
  ctx.vfx.spawnRing(s.v1, "#ff9933", 0.25, 2.8 * scale, 0.55);
  s.v1.set(origin.x, 0.14, origin.z);
  ctx.vfx.spawnRing(s.v1, "#fff1c2", 0.15, 2.0 * scale, 0.38);
  s.v1.set(origin.x, 0.7, origin.z);
  ctx.vfx.flashLight(s.v1, "#ff7722", 14 * scale, 10, 0.45);
}

function commonCleanup(ctx: KillAnimationContext): void {
  ctx.camera.setTimeScale(1);
  ctx.emitHud({ type: "speed_lines", active: false });
  ctx.attackerMesh.rotation.set(0, 0, 0);
  ctx.attackerMesh.scale.set(1, 1, 1);
  ctx.attackerMesh.visible = true;
}

// ============================================================================
// 1. PAWN DROPKICK — Horizontal Flying Two-Foot Dropkick Into the Void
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

    // Ensure enough runway for a dramatic charge & horizontal flight
    const runway = Math.max(base.dist, 2.1);
    const runStart = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -runway);
    const leapStart = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -Math.min(1.65, runway * 0.72));
    const contactPos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -0.34);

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

    // Stage 1 (0.00 - 0.24): Crouch anticipation + sprint into launch
    if (t < 0.24) {
      ctx.camera.setTimeScale(1);
      if (t < 0.1) {
        const p = easeOutCubic(remap(t, 0, 0.1));
        attackerMesh.position.lerpVectors(ctx.attackerStart, s.runStart, p);
        attackerMesh.rotation.set(0.28 * p, s.yaw, 0);
        attackerMesh.scale.set(1 + 0.14 * p, 1 - 0.22 * p, 1 + 0.14 * p);
      } else {
        const p = easeInCubic(remap(t, 0.1, 0.24));
        attackerMesh.position.lerpVectors(s.runStart, s.leapStart, p);
        attackerMesh.position.y = Math.abs(Math.sin(p * Math.PI * 3)) * 0.14;
        attackerMesh.rotation.set(0.32, s.yaw, 0);
        attackerMesh.scale.set(0.95, 1.08, 0.95);

        s.trailAccum += dt;
        if (s.trailAccum > 0.035) {
          s.trailAccum = 0;
          s.v1.copy(attackerMesh.position).setY(0.06);
          s.vel
            .copy(s.dir)
            .multiplyScalar(-1.6)
            .addScaledVector(WORLD_UP, 0.8);
          ctx.vfx.spawnSmoke(s.v1, s.vel, 0.16, 0.4, "#c8ccd4");
        }
      }
      bootGroup.visible = false;
      speedCone.visible = false;

      // Low dynamic side camera sweeping alongside the charge
      const cp = easeInOutCubic(remap(t, 0, 0.24));
      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.right, lerp(2.1, 2.4, cp))
        .addScaledVector(s.dir, lerp(-1.3, 0.4, cp))
        .addScaledVector(WORLD_UP, lerp(1.15, 0.68, cp));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.55)
        .addScaledVector(WORLD_UP, 0.45);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(43, 38, cp));
      return;
    }

    // Stage 2 (0.24 - 0.46): Horizontal two-foot dropkick in glorious slow-mo!
    if (t < 0.46) {
      if (once(s, "launch")) {
        ctx.playSfx("whoosh", 0.95);
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ffe6a3" });
        s.v1.copy(s.leapStart).setY(0.08);
        ctx.vfx.spawnRing(s.v1, "#ffffff", 0.15, 1.15, 0.35);
      }

      const p = remap(t, 0.24, 0.46);
      // Enter crisp bullet-time slow-mo as feet close in
      ctx.camera.setTimeScale(t > 0.33 ? 0.38 : 0.72);

      const flyEased = easeOutQuad(p);
      attackerMesh.position.lerpVectors(s.leapStart, s.contactPos, flyEased);
      attackerMesh.position.y = 0.48 + Math.sin(p * Math.PI) * 0.42;

      // Pitch backward ~84 degrees so base/sneakers thrust straight forward (+dir)!
      const pitch = lerp(0.32, -Math.PI * 0.47, easeOutCubic(Math.min(1, p * 1.45)));
      attackerMesh.rotation.set(pitch, s.yaw, 0);
      attackerMesh.scale.set(0.92, 1.14, 0.92);

      // Position cartoon sneakers right at the pawn's forward-thrusting base (soles forward, toes up!)
      bootGroup.visible = true;
      bootGroup.position
        .copy(attackerMesh.position)
        .addScaledVector(s.dir, 0.16);
      bootGroup.rotation.order = "YXZ";
      bootGroup.rotation.set(pitch, s.yaw, 0);

      // Kinetic speed cone trailing around flying pawn
      speedCone.visible = true;
      speedCone.position
        .copy(attackerMesh.position)
        .addScaledVector(s.dir, -0.35);
      speedCone.rotation.order = "YXZ";
      speedCone.rotation.set(0, s.yaw, 0);
      speedConeMat.opacity = 0.25 + 0.35 * p;

      // Victim notices & recoils in dread right before contact
      const dread = remap(t, 0.34, 0.46);
      victimMesh.rotation.set(
        -0.18 * dread,
        Math.sin(t * 90) * 0.12 * dread,
        0
      );

      s.trailAccum += dt;
      if (s.trailAccum > 0.028) {
        s.trailAccum = 0;
        s.v1.copy(attackerMesh.position);
        s.vel
          .copy(s.dir)
          .multiplyScalar(-2.4)
          .addScaledVector(WORLD_UP, (Math.random() - 0.5) * 0.6);
        ctx.vfx.spawnSpark(s.v1, s.vel, "#ffe088", 0.045, 0.25);
      }

      // Dramatic tight low-angle orbit around the flying dropkick
      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.right, lerp(2.2, 1.75, p))
        .addScaledVector(s.dir, lerp(0.55, 0.95, p))
        .addScaledVector(WORLD_UP, lerp(0.62, 0.48, p));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.52)
        .addScaledVector(WORLD_UP, 0.45);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(38, 33, p));
      return;
    }

    // Stage 3 (0.46 - 0.80): IMPACT + Hit-stop + Void Launch + Attacker Backflip
    if (once(s, "impact")) {
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.11);
      ctx.camera.addShake(0.62);
      ctx.playSfx("dropkick_impact", 1.0);
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.emitHud({ type: "hitmarker", durationMs: 280, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffffff",
        opacity: 0.38,
        durationMs: 170,
      });

      s.v1.copy(ctx.victimStart).addScaledVector(WORLD_UP, s.victimH * 0.55);
      ctx.vfx.spawnRing(s.v1, "#ffffff", 0.16, 2.3, 0.42, s.dir);
      ctx.vfx.spawnRing(s.v1, "#ffae42", 0.12, 1.65, 0.32, s.dir);
      ctx.vfx.flashLight(s.v1, "#ffd280", 12, 8, 0.35);

      for (let i = 0; i < 28; i++) {
        const spreadA = Math.random() * Math.PI * 2;
        const spd = 4.0 + Math.random() * 6.5;
        s.vel
          .copy(s.dir)
          .multiplyScalar(spd * 0.7)
          .addScaledVector(s.right, Math.cos(spreadA) * spd * 0.65)
          .addScaledVector(WORLD_UP, Math.abs(Math.sin(spreadA)) * spd * 0.7 + 1.2);
        ctx.vfx.spawnSpark(
          s.v1,
          s.vel,
          i % 2 === 0 ? "#ffffff" : "#ffb347",
          0.055 + Math.random() * 0.04,
          0.45 + Math.random() * 0.35
        );
      }
      burstShatter(ctx, s, ctx.victimStart, 10, 2.5, 5.5, 1.8);
    }

    speedCone.visible = false;
    const pImpact = remap(t, 0.46, 0.86);

    // Victim blasts violently backward off the board and plunges into the void!
    if (t < 0.88) {
      const flightDist = pImpact * 14.5;
      // First launches upward/flat, skims board edge around p=0.35, then drops off the abyss!
      let vy = 0;
      if (pImpact < 0.38) {
        const sub = pImpact / 0.38;
        vy = 0.5 + Math.sin(sub * Math.PI) * 1.35;
      } else {
        const sub = (pImpact - 0.38) / 0.62;
        vy = 0.5 + 2.2 * sub - 12.5 * sub * sub;
      }
      if (pImpact > 0.36 && once(s, "edgeBounce")) {
        s.v1.copy(victimMesh.position).setY(0.12);
        ctx.vfx.spawnRing(s.v1, "#ffbb66", 0.1, 1.2, 0.3);
        ctx.playSfx("whoosh", 0.6);
      }

      victimMesh.position
        .copy(ctx.victimStart)
        .addScaledVector(s.dir, flightDist)
        .addScaledVector(s.right, Math.sin(pImpact * 3.2) * 0.45);
      victimMesh.position.y = vy;
      victimMesh.rotation.set(
        pImpact * 17.5,
        s.yaw + pImpact * 11.2,
        pImpact * 13.8
      );
      victimMesh.scale.setScalar(Math.max(0.1, 1 - Math.max(0, pImpact - 0.68) * 2.5));

      s.trailAccum += dt;
      if (s.trailAccum > 0.032 && pImpact < 0.72) {
        s.trailAccum = 0;
        s.vel.set(0, 0.5, 0);
        ctx.vfx.spawnSmoke(victimMesh.position, s.vel, 0.22, 0.45, "#b8bec9");
      }
    } else {
      victimMesh.visible = false;
    }

    // Attacker slick backflip rebound landing heroically onto victimStart
    const pFlip = remap(t, 0.47, 0.76);
    if (pFlip < 1) {
      bootGroup.visible = pFlip < 0.25;
      if (bootGroup.visible) {
        bootGroup.position.copy(attackerMesh.position);
        bootGroup.rotation.copy(attackerMesh.rotation);
      }
      attackerMesh.position.lerpVectors(s.contactPos, ctx.victimStart, easeOutCubic(pFlip));
      attackerMesh.position.y =
        Math.sin(pFlip * Math.PI) * 1.15 + (1 - pFlip) * 0.35;
      attackerMesh.rotation.set(
        lerp(-Math.PI * 0.47, -Math.PI * 2, easeInOutCubic(pFlip)),
        s.yaw,
        0
      );
      attackerMesh.scale.set(1, 1, 1);
    } else {
      bootGroup.visible = false;
      if (once(s, "land")) {
        s.v1.copy(ctx.victimStart).setY(0.05);
        ctx.vfx.spawnRing(s.v1, "#d8dde6", 0.12, 0.95, 0.32);
      }
      const pSettle = remap(t, 0.76, 0.88);
      const squash = Math.sin(pSettle * Math.PI) * 0.16;
      attackerMesh.position.copy(ctx.victimStart);
      attackerMesh.rotation.set(0, lerp(s.yaw, 0, easeOutCubic(remap(t, 0.84, 1))), 0);
      attackerMesh.scale.set(1 + squash, 1 - squash, 1 + squash);
    }

    // Impact wide FOV punch -> pull back to heroic aftermath framing
    const pPost = remap(t, 0.46, 1.0);
    const fovPunch =
      pPost < 0.18
        ? lerp(33, 55, easeOutCubic(pPost / 0.18))
        : lerp(55, 42, easeOutCubic((pPost - 0.18) / 0.82));

    if (t < 0.74) {
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, lerp(2.1, 3.2, pImpact))
        .addScaledVector(s.dir, lerp(-0.8, -1.6, pImpact))
        .addScaledVector(WORLD_UP, lerp(0.85, 1.9, pImpact));
      s.camLook
        .lerpVectors(ctx.victimStart, victimMesh.position, 0.45)
        .addScaledVector(WORLD_UP, 0.45);
    } else {
      const pEnd = easeInOutCubic(remap(t, 0.74, 1.0));
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, lerp(3.2, 2.0, pEnd))
        .addScaledVector(s.dir, lerp(-1.6, 1.9, pEnd))
        .addScaledVector(WORLD_UP, lerp(1.9, 1.25, pEnd));
      s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, s.attackerH * 0.6);
    }
    setPoseClamped(ctx, s.camPos, s.camLook, fovPunch);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 2. PAWN BAT — Babe Ruth Callout + Home Run Into Orbit + Star Twinkle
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

    // Batter stands right beside victim ready to swing across the plate
    const batterPos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -0.78)
      .addScaledVector(base.right, 0.42);

    const launchDir = base.dir
      .clone()
      .multiplyScalar(0.62)
      .addScaledVector(WORLD_UP, 0.78)
      .normalize();

    const twinklePos = ctx.victimStart
      .clone()
      .addScaledVector(launchDir, 22.0);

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

    // Stage 1 (0.00 - 0.24): Step up to plate & Babe Ruth outfield point!
    if (t < 0.24) {
      ctx.camera.setTimeScale(1);
      const pStep = easeOutCubic(remap(t, 0, 0.1));
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.batterPos, pStep);
      attackerMesh.position.y = Math.sin(pStep * Math.PI) * 0.28;
      attackerMesh.rotation.set(0, s.yaw - 0.25 * pStep, 0);

      if (t > 0.08 && once(s, "drawBat")) {
        ctx.playSfx("whoosh", 0.75);
      }

      // Bat pops in and points heroically toward the far upper outfield!
      const pPop = easeOutBack(remap(t, 0.07, 0.15));
      bat.visible = t > 0.06;
      bat.scale.setScalar(Math.max(0.01, pPop));
      bat.position
        .copy(attackerMesh.position)
        .addScaledVector(s.right, 0.18)
        .addScaledVector(WORLD_UP, 0.44);
      bat.rotation.order = "YXZ";
      const pPoint = easeInOutCubic(remap(t, 0.12, 0.22));
      bat.rotation.set(lerp(0.2, 0.92, pPoint), s.yaw - 0.12, lerp(-0.3, -0.08, pPoint));

      // Victim shivers nervously
      victimMesh.rotation.set(0, Math.sin(t * 45) * 0.08 * pPoint, 0);

      // Low over-the-shoulder framing highlighting the Babe Ruth point
      s.camPos
        .copy(s.batterPos)
        .addScaledVector(s.dir, lerp(-2.2, -1.75, pPoint))
        .addScaledVector(s.right, lerp(1.5, 1.15, pPoint))
        .addScaledVector(WORLD_UP, lerp(1.35, 0.95, pPoint));
      s.camLook
        .copy(ctx.victimStart)
        .addScaledVector(WORLD_UP, 0.55)
        .addScaledVector(s.dir, 0.5 * pPoint);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(44, 36, pPoint));
      return;
    }

    // Stage 2 (0.24 - 0.44): Slow-mo coil wind-up & blistering swing!
    if (t < 0.44) {
      attackerMesh.position.copy(s.batterPos);
      bat.visible = true;
      bat.scale.setScalar(1);

      const isWindup = t < 0.37;
      ctx.camera.setTimeScale(isWindup ? 0.42 : 0.85);

      if (isWindup) {
        const p = easeOutCubic(remap(t, 0.24, 0.37));
        const twist = lerp(-0.25, -1.55, p);
        attackerMesh.rotation.set(-0.12 * p, s.yaw + twist, 0);
        bat.position
          .copy(s.batterPos)
          .addScaledVector(s.right, 0.24)
          .addScaledVector(WORLD_UP, 0.48);
        bat.rotation.order = "YXZ";
        bat.rotation.set(
          lerp(0.92, 1.32, p),
          s.yaw + lerp(-0.12, -2.05, p),
          lerp(-0.08, -0.35, p)
        );
      } else {
        if (once(s, "swingWhoosh")) {
          ctx.playSfx("whoosh", 1.0);
        }
        const p = easeInCubic(remap(t, 0.37, 0.44));
        const swingAngle = lerp(-2.05, 0.25, p);
        attackerMesh.rotation.set(0.14 * p, s.yaw + lerp(-1.55, 0.65, p), 0);
        bat.position
          .copy(s.batterPos)
          .addScaledVector(s.right, lerp(0.24, 0.05, p))
          .addScaledVector(s.dir, 0.18 * p)
          .addScaledVector(WORLD_UP, 0.48);
        bat.rotation.order = "YXZ";
        bat.rotation.set(1.42, s.yaw + swingAngle, 0.15);

        // Glowing swing arc sparks off barrel tip
        s.v1
          .copy(bat.position)
          .addScaledVector(s.dir, Math.cos(swingAngle) * 1.1)
          .addScaledVector(s.right, -Math.sin(swingAngle) * 1.1);
        s.vel.set(0, 0.8, 0);
        ctx.vfx.spawnSpark(s.v1, s.vel, "#fff0a6", 0.05, 0.22);
      }

      const pCam = remap(t, 0.24, 0.44);
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.dir, lerp(-1.9, -1.55, pCam))
        .addScaledVector(s.right, lerp(1.5, 2.15, pCam))
        .addScaledVector(WORLD_UP, lerp(0.95, 0.82, pCam));
      s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.48);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(36, 33, pCam));
      return;
    }

    // Stage 3 (0.44 - 0.80): CRACK! Home run into the stratosphere + Star Twinkle!
    if (once(s, "crack")) {
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.13);
      ctx.camera.addShake(0.68);
      ctx.playSfx("bat_crack", 1.0);
      ctx.emitHud({ type: "hitmarker", durationMs: 300, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#fff4cc",
        opacity: 0.42,
        durationMs: 190,
      });

      s.v1.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.5);
      ctx.vfx.spawnRing(s.v1, "#fff6cc", 0.15, 2.4, 0.44, s.launchDir);
      ctx.vfx.spawnRing(s.v1, "#ffaa33", 0.1, 1.7, 0.34, s.launchDir);
      ctx.vfx.flashLight(s.v1, "#ffe088", 13, 9, 0.35);

      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 4.2 + Math.random() * 6.5;
        s.vel
          .copy(s.launchDir)
          .multiplyScalar(spd * 0.75)
          .addScaledVector(s.right, Math.cos(a) * spd * 0.5)
          .addScaledVector(WORLD_UP, Math.abs(Math.sin(a)) * 2.4);
        ctx.vfx.spawnSpark(
          s.v1,
          s.vel,
          i % 2 === 0 ? "#ffffff" : "#ffd15c",
          0.06,
          0.5
        );
      }
    }

    // Follow-through swing
    const pFollow = easeOutCubic(remap(t, 0.44, 0.56));
    if (t < 0.78) {
      attackerMesh.position.copy(s.batterPos);
      attackerMesh.rotation.set(0.08, s.yaw + lerp(0.65, 1.55, pFollow), 0);
      bat.position
        .copy(s.batterPos)
        .addScaledVector(s.dir, 0.18)
        .addScaledVector(WORLD_UP, 0.48);
      bat.rotation.order = "YXZ";
      bat.rotation.set(1.42, s.yaw + lerp(0.25, 2.15, pFollow), 0.25);
    }

    // Victim rockets into orbit!
    const pOrbit = remap(t, 0.44, 0.74);
    if (t < 0.74) {
      const distSky = Math.pow(pOrbit, 1.15) * 22.0;
      victimMesh.position
        .copy(ctx.victimStart)
        .addScaledVector(s.launchDir, distSky);
      victimMesh.rotation.set(pOrbit * 28, pOrbit * 19, pOrbit * 23);
      victimMesh.scale.setScalar(Math.max(0.06, 1 - pOrbit * 0.88));

      s.trailAccum += dt;
      if (s.trailAccum > 0.028 && pOrbit < 0.65) {
        s.trailAccum = 0;
        s.vel.set(0, 0.3, 0);
        ctx.vfx.spawnSmoke(victimMesh.position, s.vel, 0.2, 0.5, "#eef1f7");
      }
    } else {
      victimMesh.visible = false;
      if (once(s, "twinkle")) {
        ctx.playSfx("homerun_twinkle", 1.0);
        ctx.emitHud({
          type: "screen_flash",
          color: "#fffbe6",
          opacity: 0.24,
          durationMs: 220,
        });
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          s.vel.set(Math.cos(a) * 4.5, Math.sin(a) * 4.5, (Math.random() - 0.5) * 2);
          ctx.vfx.spawnSpark(s.twinklePos, s.vel, "#fff6b0", 0.14, 0.55);
        }
      }
      const pTw = remap(t, 0.74, 0.92);
      starTwinkle.visible = pTw < 1;
      starTwinkle.position.copy(s.twinklePos);
      const pulse = pTw < 0.35 ? easeOutBack(pTw / 0.35) : 1 - easeInCubic((pTw - 0.35) / 0.65);
      starTwinkle.scale.setScalar(Math.max(0.01, pulse * 1.45));
      starTwinkle.rotation.set(0, s.yaw, pTw * Math.PI * 1.5);
      starMat.opacity = Math.max(0, 1 - pTw);
    }

    // Stage 4 (0.78 - 1.00): Bat flip & claim home plate
    if (t >= 0.78) {
      const pEnd = remap(t, 0.78, 1.0);
      // Stylish spinning bat flip off to the side
      bat.position
        .copy(s.batterPos)
        .addScaledVector(s.right, 0.2 + pEnd * 1.4)
        .addScaledVector(WORLD_UP, 0.5 + Math.sin(pEnd * Math.PI) * 1.2);
      bat.rotation.set(1.2 + pEnd * 9.5, s.yaw + pEnd * 4.0, pEnd * 5.0);
      bat.scale.setScalar(Math.max(0.01, 1 - Math.max(0, pEnd - 0.55) * 2.2));

      const pClaim = easeInOutCubic(remap(t, 0.8, 0.98));
      attackerMesh.position.lerpVectors(s.batterPos, ctx.victimStart, pClaim);
      attackerMesh.position.y = Math.sin(pClaim * Math.PI) * 0.2;
      attackerMesh.rotation.set(0, lerp(s.yaw + 1.55, 0, pClaim), 0);
    }

    // Camera: tilt up tracking the home run into the sky, then drop to victorious batter
    if (t < 0.84) {
      const pTrack = remap(t, 0.44, 0.84);
      const fov =
        pTrack < 0.16
          ? lerp(33, 56, easeOutCubic(pTrack / 0.16))
          : lerp(56, 42, easeOutCubic((pTrack - 0.16) / 0.84));
      s.camPos
        .copy(s.batterPos)
        .addScaledVector(s.dir, -1.9)
        .addScaledVector(s.right, 1.25)
        .addScaledVector(WORLD_UP, 0.78);
      s.v1.copy(t < 0.74 ? victimMesh.position : s.twinklePos);
      s.camLook.lerpVectors(ctx.victimStart, s.v1, easeOutCubic(Math.min(1, pTrack * 1.6)));
      setPoseClamped(ctx, s.camPos, s.camLook, fov);
    } else {
      const pHome = easeInOutCubic(remap(t, 0.84, 1.0));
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
// 3. PAWN GLOCK — Sideways Gangster Pistol + 7-Shot Bullet-Time Mag Dump
// ============================================================================

const GLOCK_SHOT_TIMES = [0.26, 0.32, 0.38, 0.44, 0.5, 0.56, 0.63];

interface GlockState extends BaseState {
  props: GlockProps;
  shooterPos: THREE.Vector3;
  shotsFired: number;
  lastShotT: number;
  recoil: number;
  victimTiltX: number;
  victimTiltZ: number;
  smokeAccum: number;
}

const pawnGlock: KillAnimationModule = {
  setup(ctx) {
    const base = initBaseState(ctx);
    const props = createGlockProps();
    ctx.sceneGroup.add(props.root);

    // Ensure clear sightline (~1.65 units away from victim)
    const desiredDist = Math.max(1.55, Math.min(base.dist, 2.4));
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
    };
    ctx.state.glock = st;
  },

  update(ctx, t, dt) {
    const s = ctx.state.glock as GlockState;
    const { attackerMesh, victimMesh } = ctx;
    const { root: glock, slide, muzzleFlash, muzzlePoint, ejectionPoint } = s.props;

    // Decay recoil smoothly
    s.recoil = Math.max(0, s.recoil - dt * 7.5);
    muzzleFlash.visible = s.lastShotT > 0 && t - s.lastShotT < 0.025;

    // Stage 1 (0.00 - 0.24): Slide into position, draw pistol, rack slide, tilt sideways!
    if (t < 0.24) {
      ctx.camera.setTimeScale(1);
      const pMove = easeOutCubic(remap(t, 0, 0.1));
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.shooterPos, pMove);
      attackerMesh.rotation.set(0, s.yaw - 0.22 * pMove, 0);

      const pDraw = easeOutBack(remap(t, 0.06, 0.14));
      glock.visible = t > 0.05;
      glock.scale.setScalar(Math.max(0.01, pDraw * 1.15));

      // Rack slide at 0.13-0.18
      const pRack = remap(t, 0.13, 0.18);
      if (t > 0.13 && once(s, "rack")) {
        ctx.playSfx("whoosh", 0.55);
      }
      slide.position.z = 0.135 - Math.sin(pRack * Math.PI) * 0.11;

      // Iconic 82-degree gangster sideways tilt!
      const pTilt = easeOutBack(remap(t, 0.16, 0.23));
      glock.position
        .copy(attackerMesh.position)
        .addScaledVector(s.right, 0.26)
        .addScaledVector(s.dir, 0.22)
        .addScaledVector(WORLD_UP, 0.5);
      glock.rotation.order = "YXZ";
      glock.rotation.set(0, s.yaw, -1.42 * pTilt);

      if (t > 0.16 && once(s, "vig")) {
        ctx.emitHud({
          type: "vignette",
          color: "#0b0d12",
          intensity: 0.45,
          durationMs: 2200,
        });
      }

      // Close-up over-the-shoulder aiming down the sideways pistol
      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.dir, lerp(-1.6, -0.95, pTilt))
        .addScaledVector(s.right, lerp(1.05, 0.68, pTilt))
        .addScaledVector(WORLD_UP, lerp(1.05, 0.72, pTilt));
      s.camLook
        .copy(ctx.victimStart)
        .addScaledVector(WORLD_UP, s.victimH * 0.52);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(42, 33, pTilt));
      return;
    }

    // Stage 2 (0.24 - 0.72): 7-Shot Bullet-Time Mag Dump!
    if (t < 0.74) {
      ctx.camera.setTimeScale(t < 0.65 ? 0.48 : 0.85);
      attackerMesh.position.copy(s.shooterPos);

      // Fire scheduled shots
      while (
        s.shotsFired < GLOCK_SHOT_TIMES.length &&
        t >= GLOCK_SHOT_TIMES[s.shotsFired]
      ) {
        const shotIdx = s.shotsFired;
        s.shotsFired++;
        s.lastShotT = t;
        s.recoil = 1.0;

        const isFinal = shotIdx === GLOCK_SHOT_TIMES.length - 1;
        ctx.playSfx("pistol_shot", isFinal ? 1.0 : 0.84);
        ctx.camera.addShake(isFinal ? 0.48 : 0.2);
        ctx.emitHud({
          type: "hitmarker",
          durationMs: isFinal ? 260 : 110,
          crit: isFinal,
        });

        // Update matrix world to read exact muzzle & ejection port positions
        glock.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.v1);
        ejectionPoint.getWorldPosition(s.v2);

        // Aimed hit spot on victim with slight spread
        s.v3
          .copy(ctx.victimStart)
          .addScaledVector(WORLD_UP, s.victimH * (0.35 + ((shotIdx * 37) % 10) * 0.045))
          .addScaledVector(s.right, ((shotIdx % 3) - 1) * 0.11);

        // Glowing tracer streak!
        ctx.vfx.spawnTracer(s.v1, s.v3, "#ffdd77", isFinal ? 0.05 : 0.032, 0.14);
        ctx.vfx.flashLight(s.v1, "#ffbe55", 9, 6, 0.09);

        // Eject spinning brass casing arcing up & outward!
        s.vel
          .copy(s.right)
          .multiplyScalar(1.3 + Math.random() * 0.8)
          .addScaledVector(WORLD_UP, 2.2 + Math.random() * 1.1)
          .addScaledVector(s.dir, -0.5 + (Math.random() - 0.5) * 0.5);
        ctx.vfx.spawnCasing(s.v2, s.vel, 1.9);

        // Impact sparks & victim stagger
        for (let k = 0; k < 6; k++) {
          s.vel
            .copy(s.dir)
            .multiplyScalar(-1.5 + Math.random() * 4.5)
            .addScaledVector(s.right, (Math.random() - 0.5) * 3.8)
            .addScaledVector(WORLD_UP, 1.2 + Math.random() * 2.8);
          ctx.vfx.spawnSpark(s.v3, s.vel, "#ffe088", 0.045, 0.32);
        }

        s.victimTiltX += 0.14 + Math.random() * 0.08;
        s.victimTiltZ = (shotIdx % 2 === 0 ? 1 : -1) * (0.12 + Math.random() * 0.12);

        if (!isFinal) {
          burstShatter(ctx, s, s.v3, 3, 2.2, 4.4, 1.2);
        } else {
          // Final shot shatters the victim!
          ctx.camera.hitStop(0.09);
          ctx.playSfx("shatter", 1.0);
          ctx.emitHud({
            type: "screen_flash",
            color: "#fff0cc",
            opacity: 0.34,
            durationMs: 170,
          });
          victimMesh.visible = false;
          burstShatter(ctx, s, ctx.victimStart, 36, 3.2, 7.2, 2.5);
          s.v2.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.45);
          ctx.vfx.spawnRing(s.v2, "#ffd97d", 0.15, 2.1, 0.42, s.dir);
          ctx.vfx.spawnSmoke(s.v2, s.vel.set(0, 1.2, 0), 0.45, 0.9, "#484d58");
        }
      }

      // Apply snappy sideways recoil kick to glock & slide
      slide.position.z = 0.135 - s.recoil * 0.12;
      glock.position
        .copy(s.shooterPos)
        .addScaledVector(s.right, 0.26 - s.recoil * 0.04)
        .addScaledVector(s.dir, 0.22 - s.recoil * 0.1)
        .addScaledVector(WORLD_UP, 0.5 + s.recoil * 0.08);
      glock.rotation.order = "YXZ";
      glock.rotation.set(-s.recoil * 0.34, s.yaw + s.recoil * 0.12, -1.42);
      muzzleFlash.rotation.z = t * 47;

      attackerMesh.rotation.set(-s.recoil * 0.1, s.yaw - 0.22, 0);

      // Victim jerks backward on each bullet hit before final shatter
      if (victimMesh.visible) {
        s.victimTiltX = lerp(s.victimTiltX, Math.min(0.45, s.shotsFired * 0.06), dt * 6);
        victimMesh.position
          .copy(ctx.victimStart)
          .addScaledVector(s.dir, s.shotsFired * 0.045);
        victimMesh.rotation.set(s.victimTiltX, s.yaw, s.victimTiltZ * 0.7);
      }

      // Camera smoothly orbits from over-the-shoulder to dramatic 3/4 side view
      const pOrbit = easeInOutCubic(remap(t, 0.24, 0.72));
      s.camPos
        .copy(s.shooterPos)
        .addScaledVector(s.dir, lerp(-0.95, 1.35, pOrbit))
        .addScaledVector(s.right, lerp(0.68, 2.1, pOrbit))
        .addScaledVector(WORLD_UP, lerp(0.72, 1.05, pOrbit));
      s.camLook
        .lerpVectors(s.shooterPos, ctx.victimStart, lerp(0.78, 0.65, pOrbit))
        .addScaledVector(WORLD_UP, 0.48);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(33, 41, pOrbit));
      return;
    }

    // Stage 3 (0.74 - 1.00): Barrel smoke curl, holster spin & claim square
    ctx.camera.setTimeScale(1);
    const pEnd = remap(t, 0.74, 1.0);

    if (pEnd < 0.45) {
      s.smokeAccum += dt;
      if (s.smokeAccum > 0.05) {
        s.smokeAccum = 0;
        glock.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.v1);
        s.vel.set(0, 0.85, 0);
        ctx.vfx.spawnSmoke(s.v1, s.vel, 0.11, 0.55, "#c5cbd6");
      }
      glock.rotation.set(-0.35 * (pEnd / 0.45), s.yaw, lerp(-1.42, 0, pEnd / 0.45));
    } else {
      const pHide = remap(pEnd, 0.45, 0.72);
      glock.rotation.set(pHide * Math.PI * 3, s.yaw, 0);
      glock.scale.setScalar(Math.max(0.01, (1 - pHide) * 1.15));
      if (pHide >= 1) glock.visible = false;
    }

    const pAdvance = easeInOutCubic(remap(t, 0.8, 0.99));
    attackerMesh.position.lerpVectors(s.shooterPos, ctx.victimStart, pAdvance);
    attackerMesh.rotation.set(0, lerp(s.yaw - 0.22, 0, pAdvance), 0);

    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.1, 1.9, pEnd))
      .addScaledVector(s.dir, lerp(-0.3, 1.8, pEnd))
      .addScaledVector(WORLD_UP, lerp(1.05, 1.3, pEnd));
    s.camLook.copy(attackerMesh.position).addScaledVector(WORLD_UP, 0.48);
    setPoseClamped(ctx, s.camPos, s.camLook, 42);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 4. PAWN GRENADE — Pull Pin + Bouncing Lob + Pop-Up Cover Dive + Massive Blast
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

    // Ensure safe comedic distance from blast (~2.0 - 2.8 units)
    const safeDist = Math.max(1.95, Math.min(base.dist, 2.8));
    const throwPos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -safeDist);
    const coverPos = throwPos
      .clone()
      .addScaledVector(base.dir, 0.56);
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

    // Stage 1 (0.00 - 0.22): Move to throw spot & pull pin!
    if (t < 0.22) {
      ctx.camera.setTimeScale(1);
      const pPos = easeOutCubic(remap(t, 0, 0.08));
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.throwPos, pPos);
      attackerMesh.rotation.set(0, s.yaw, 0);

      grenade.visible = true;
      grenade.position
        .copy(attackerMesh.position)
        .addScaledVector(s.dir, 0.28)
        .addScaledVector(s.right, 0.18)
        .addScaledVector(WORLD_UP, 0.52);
      grenade.rotation.set(0, s.yaw, 0);

      if (t < 0.12) {
        pinRing.visible = true;
        pinRing.position
          .copy(grenade.position)
          .addScaledVector(WORLD_UP, 0.15)
          .addScaledVector(s.right, -0.06);
      } else {
        if (once(s, "pin")) {
          ctx.playSfx("grenade_pin", 1.0);
          s.pinVel
            .copy(s.right)
            .multiplyScalar(-1.6)
            .addScaledVector(WORLD_UP, 2.2)
            .addScaledVector(s.dir, -0.4);
          ctx.vfx.spawnSpark(pinRing.position, s.pinVel, "#ffffff", 0.05, 0.25);
        }
        // Pin arcs away spinning
        pinRing.position.addScaledVector(s.pinVel, dt);
        s.pinVel.y -= 9.5 * dt;
        pinRing.rotation.x += dt * 14;
        pinRing.rotation.z += dt * 10;
        if (pinRing.position.y < 0.02) {
          pinRing.position.y = 0.02;
          s.pinVel.set(0, 0, 0);
        }

        // Lean back to heave the grenade
        const pWind = easeOutCubic(remap(t, 0.14, 0.22));
        attackerMesh.rotation.set(-0.32 * pWind, s.yaw, 0);
        grenade.position
          .addScaledVector(s.dir, -0.25 * pWind)
          .addScaledVector(WORLD_UP, 0.22 * pWind);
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

    // Stage 2 (0.22 - 0.58): Bouncing lob arc + Pop-up cover dive + Victim panic!
    if (t < 0.58) {
      ctx.camera.setTimeScale(1);

      // Grenade flight & 2 realistic bounces
      if (t < 0.36) {
        const p = remap(t, 0.22, 0.36);
        if (once(s, "lobWhoosh")) ctx.playSfx("whoosh", 0.75);
        s.v1
          .copy(s.throwPos)
          .addScaledVector(s.dir, 0.1)
          .addScaledVector(WORLD_UP, 0.72);
        grenade.position.lerpVectors(s.v1, s.bounce1Pos, p);
        grenade.position.y = lerp(0.72, 0.12, p) + Math.sin(p * Math.PI) * 1.65;
        grenade.rotation.x += dt * 13;
        grenade.rotation.z += dt * 8;
        attackerMesh.rotation.set(lerp(-0.32, 0.24, Math.min(1, p * 2.5)), s.yaw, 0);
      } else if (t < 0.45) {
        if (once(s, "bounce1")) {
          ctx.playSfx("grenade_bounce", 0.95);
          s.v1.copy(s.bounce1Pos).setY(0.05);
          ctx.vfx.spawnRing(s.v1, "#d0d5dd", 0.06, 0.45, 0.25);
        }
        const p = remap(t, 0.36, 0.45);
        grenade.position.lerpVectors(s.bounce1Pos, s.restPos, p);
        grenade.position.y = 0.12 + Math.sin(p * Math.PI) * 0.48;
        grenade.rotation.x += dt * 9;
      } else {
        if (once(s, "bounce2")) {
          ctx.playSfx("grenade_bounce", 0.65);
        }
        const p = remap(t, 0.45, 0.58);
        grenade.position.copy(s.restPos);
        grenade.position.y = 0.11;
        grenade.rotation.x = Math.PI * 0.42;
        // Rapidly accelerating red blink before detonation!
        const blinkFreq = lerp(18, 55, p);
        blinkLed.visible = Math.sin(t * blinkFreq) > 0;
      }

      // Pop-up sandbag cover barrier + dramatic pawn dive behind cover!
      if (t > 0.34) {
        coverBarrier.visible = true;
        const pBar = easeOutBack(remap(t, 0.34, 0.43));
        coverBarrier.scale.set(1, Math.max(0.01, pBar), 1);
      }
      if (t > 0.38) {
        const pDive = easeOutCubic(remap(t, 0.38, 0.49));
        attackerMesh.position
          .copy(s.throwPos)
          .addScaledVector(s.dir, -0.1 * pDive);
        // Duck down tightly behind the tiny sandbag barricade!
        attackerMesh.rotation.set(-0.95 * pDive, s.yaw, 0);
        attackerMesh.scale.set(1 + 0.1 * pDive, 1 - 0.38 * pDive, 1 + 0.1 * pDive);
      }

      // Victim looks down at grenade and trembles wildly in terror
      if (t > 0.37) {
        const pPanic = remap(t, 0.37, 0.58);
        victimMesh.rotation.set(
          0.3 * Math.min(1, pPanic * 2),
          s.yaw + Math.PI + Math.sin(t * 95) * 0.16 * pPanic,
          Math.sin(t * 78) * 0.12 * pPanic
        );
      }

      // Pull out to wide action side framing BOTH ducking pawn & terrified victim
      const pCam = easeInOutCubic(remap(t, 0.22, 0.54));
      s.camPos
        .lerpVectors(s.throwPos, s.mid, pCam)
        .addScaledVector(s.right, lerp(1.5, 3.35, pCam))
        .addScaledVector(s.dir, lerp(0.85, -0.35, pCam))
        .addScaledVector(WORLD_UP, lerp(0.95, 1.55, pCam));
      s.camLook
        .lerpVectors(grenade.position, s.mid, pCam * 0.75)
        .addScaledVector(WORLD_UP, 0.38);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(36, 46, pCam));
      return;
    }

    // Stage 3 (0.58 - 0.84): MASSIVE FIREBALL DETONATION!
    if (once(s, "boom")) {
      grenade.visible = false;
      victimMesh.visible = false;
      ctx.camera.hitStop(0.1);
      ctx.camera.addShake(1.0);
      ctx.playSfx("explosion_big", 1.0);
      ctx.playSfx("shatter", 0.85);
      ctx.emitHud({ type: "hitmarker", durationMs: 300, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffaa44",
        opacity: 0.52,
        durationMs: 260,
      });
      burstExplosion(ctx, s, ctx.victimStart, 1.25);
      burstShatter(ctx, s, ctx.victimStart, 38, 3.8, 8.2, 3.2);
    }

    // Brief slow-mo to savor the billowing fireball & flying debris
    ctx.camera.setTimeScale(t < 0.69 ? 0.44 : 1.0);

    // Stage 4 (0.80 - 1.00): Cover sinks, pawn pops up unscathed & claims square
    if (t < 0.8) {
      // Hunkered behind cover rattling slightly from shockwave
      const rattle = Math.max(0, 1 - (t - 0.58) / 0.14);
      coverBarrier.rotation.x = -rattle * 0.15;
    } else {
      const pClean = remap(t, 0.8, 0.9);
      coverBarrier.scale.set(1, Math.max(0.01, 1 - easeInCubic(pClean)), 1);
      if (pClean >= 1) coverBarrier.visible = false;

      const pRise = easeOutBack(remap(t, 0.8, 0.89));
      attackerMesh.rotation.set(lerp(-0.95, 0, pRise), s.yaw, 0);
      attackerMesh.scale.set(
        lerp(1.1, 1, pRise),
        lerp(0.62, 1, pRise),
        lerp(1.1, 1, pRise)
      );

      const pHop = easeInOutCubic(remap(t, 0.87, 0.99));
      attackerMesh.position.lerpVectors(s.throwPos, ctx.victimStart, pHop);
      attackerMesh.position.y = Math.sin(pHop * Math.PI) * 0.36;
      attackerMesh.rotation.y = lerp(s.yaw, 0, pHop);
    }

    const pPost = remap(t, 0.58, 1.0);
    const fov =
      pPost < 0.15
        ? lerp(46, 58, easeOutCubic(pPost / 0.15))
        : lerp(58, 43, easeOutCubic((pPost - 0.15) / 0.85));
    s.camPos
      .copy(s.mid)
      .addScaledVector(s.right, lerp(3.35, 2.5, pPost))
      .addScaledVector(s.dir, lerp(-0.35, 1.5, pPost))
      .addScaledVector(WORLD_UP, lerp(1.55, 1.7, pPost));
    s.camLook
      .lerpVectors(ctx.victimStart, attackerMesh.position, Math.max(0, (pPost - 0.5) * 2))
      .addScaledVector(WORLD_UP, 0.55);
    setPoseClamped(ctx, s.camPos, s.camLook, fov);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 5. PAWN BONK — Colossal Gleaming Chrome Bonk Mallet + Paper-Thin Flatten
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

    // Position pawn so the 2.15-unit colossal mallet lands flat & square on victimStart!
    const strikePos = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -2.12);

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

    // Stage 1 (0.00 - 0.24): Step into strike stance & summon colossal chrome mallet!
    if (t < 0.24) {
      ctx.camera.setTimeScale(1);
      const pMove = easeOutCubic(remap(t, 0, 0.11));
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.strikePos, pMove);
      attackerMesh.position.y = Math.sin(pMove * Math.PI) * 0.24;
      attackerMesh.rotation.set(0, s.yaw, 0);

      if (t > 0.08 && once(s, "summon")) {
        ctx.playSfx("whoosh", 0.9);
        s.v1.copy(s.strikePos).addScaledVector(WORLD_UP, 1.5);
        ctx.vfx.flashLight(s.v1, "#ffffff", 10, 7, 0.3);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          s.vel.set(Math.cos(a) * 2.4, 1.4 + Math.random() * 2, Math.sin(a) * 2.4);
          ctx.vfx.spawnSpark(s.v1, s.vel, "#fff6cc", 0.07, 0.45);
        }
      }

      const pPop = easeOutBack(remap(t, 0.08, 0.22));
      mallet.visible = t > 0.07;
      mallet.scale.setScalar(Math.max(0.01, pPop));
      mallet.position
        .copy(attackerMesh.position)
        .addScaledVector(WORLD_UP, 0.34);
      mallet.rotation.order = "YXZ";
      mallet.rotation.set(lerp(0.15, -0.35, pPop), s.yaw, 0);

      // Worm's-eye awe angle looking up at the absurdly towering mallet!
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, lerp(2.2, 2.85, pPop))
        .addScaledVector(s.dir, lerp(-0.3, 0.65, pPop))
        .addScaledVector(WORLD_UP, lerp(0.95, 0.65, pPop));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.35)
        .addScaledVector(WORLD_UP, lerp(0.7, 1.55, pPop));
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(44, 50, pPop));
      return;
    }

    // Stage 2 (0.24 - 0.51): Slow-mo towering overhead wind-up -> brutal slam down!
    if (t < 0.51) {
      attackerMesh.position.copy(s.strikePos);
      mallet.visible = true;
      mallet.scale.setScalar(1);
      mallet.position.copy(s.strikePos).addScaledVector(WORLD_UP, 0.34);
      mallet.rotation.order = "YXZ";

      if (t < 0.43) {
        ctx.camera.setTimeScale(t > 0.31 ? 0.38 : 0.72);
        const p = easeOutCubic(remap(t, 0.24, 0.43));
        const pitch = lerp(-0.35, -1.05, p);
        mallet.rotation.set(pitch, s.yaw, 0);
        attackerMesh.rotation.set(-0.35 * p, s.yaw, 0);

        // Victim looks straight up trembling in existential dread
        victimMesh.rotation.set(
          -0.3 * p,
          Math.sin(t * 88) * 0.15 * p,
          Math.sin(t * 72) * 0.1 * p
        );
      } else {
        ctx.camera.setTimeScale(1.0);
        if (once(s, "slamWhoosh")) ctx.playSfx("whoosh", 1.0);
        const p = easeInCubic(remap(t, 0.43, 0.51));
        // Slam flat gold strike cap right down to y=0.08 onto victimStart!
        mallet.rotation.set(lerp(-1.05, 1.36, p), s.yaw, 0);
        attackerMesh.rotation.set(lerp(-0.35, 0.42, p), s.yaw, 0);
      }

      const pCam = remap(t, 0.24, 0.51);
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, lerp(2.85, 2.55, pCam))
        .addScaledVector(s.dir, lerp(0.65, 1.1, pCam))
        .addScaledVector(WORLD_UP, lerp(0.65, 1.15, pCam));
      s.camLook
        .copy(ctx.victimStart)
        .addScaledVector(WORLD_UP, lerp(1.45, 0.35, easeInCubic(pCam)));
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(50, 44, pCam));
      return;
    }

    // Stage 3 (0.51 - 1.00): HOLLOW BONK + PAPER-THIN FLATTEN + COMIC SHOCKWAVES!
    if (once(s, "bonk")) {
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.13);
      ctx.camera.addShake(0.82);
      ctx.playSfx("bonk_hollow", 1.0);
      ctx.emitHud({ type: "hitmarker", durationMs: 280, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffffff",
        opacity: 0.36,
        durationMs: 165,
      });

      // Instant comic paper-thin squash!
      victimMesh.position.copy(ctx.victimStart);
      victimMesh.rotation.set(0, 0, 0);
      victimMesh.scale.set(1.9, 0.04, 1.9);

      // Triple expanding comic shockwave rings!
      s.v1.copy(ctx.victimStart).setY(0.06);
      ctx.vfx.spawnRing(s.v1, "#ffffff", 0.2, 3.1, 0.52);
      s.v1.setY(0.14);
      ctx.vfx.spawnRing(s.v1, "#ffd166", 0.15, 2.35, 0.42);
      s.v1.setY(0.22);
      ctx.vfx.spawnRing(s.v1, "#ff6b6b", 0.12, 1.75, 0.34);

      s.v1.copy(ctx.victimStart).setY(0.45);
      ctx.vfx.flashLight(s.v1, "#fff0aa", 12, 8, 0.35);

      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2 + Math.random() * 0.2;
        const spd = 3.2 + Math.random() * 5.2;
        s.v1.copy(ctx.victimStart).setY(0.15);
        s.vel.set(Math.cos(a) * spd, 1.0 + Math.random() * 2.5, Math.sin(a) * spd);
        ctx.vfx.spawnSpark(
          s.v1,
          s.vel,
          i % 2 === 0 ? "#ffffff" : "#ffd166",
          0.065,
          0.48
        );
      }
    }

    const pPost = remap(t, 0.51, 1.0);

    // Hilarious elastic boing recoil on mallet, then lift & dissolve cleanly
    if (t < 0.72) {
      const pBoing = remap(t, 0.51, 0.72);
      const wobble = Math.sin(pBoing * Math.PI * 3.5) * Math.exp(-pBoing * 4.2) * 0.28;
      mallet.rotation.set(1.36 - Math.abs(wobble), s.yaw, 0);
      attackerMesh.rotation.set(0.35 - Math.abs(wobble) * 0.6, s.yaw, 0);
    } else if (t < 0.86) {
      const pLift = easeInCubic(remap(t, 0.72, 0.86));
      mallet.rotation.set(lerp(1.36, -0.25, pLift), s.yaw, 0);
      mallet.scale.setScalar(Math.max(0.01, 1 - pLift));
      attackerMesh.rotation.set(lerp(0.35, 0, pLift), s.yaw, 0);
    } else {
      mallet.visible = false;
      const pClaim = easeInOutCubic(remap(t, 0.84, 0.99));
      attackerMesh.position.lerpVectors(s.strikePos, ctx.victimStart, pClaim);
      attackerMesh.position.y = Math.sin(pClaim * Math.PI) * 0.34;
      attackerMesh.rotation.set(0, lerp(s.yaw, 0, pClaim), 0);

      if (t > 0.92) {
        const pVanish = remap(t, 0.92, 0.98);
        victimMesh.scale.set(
          1.9 * (1 - pVanish),
          0.04,
          1.9 * (1 - pVanish)
        );
        if (pVanish >= 1) victimMesh.visible = false;
      }
    }

    const fov =
      pPost < 0.14
        ? lerp(44, 56, easeOutCubic(pPost / 0.14))
        : lerp(56, 42, easeOutCubic((pPost - 0.14) / 0.86));
    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.55, 2.0, pPost))
      .addScaledVector(s.dir, lerp(1.1, 1.75, pPost))
      .addScaledVector(WORLD_UP, lerp(1.15, 1.4, pPost));
    s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, lerp(0.25, 0.5, pPost));
    setPoseClamped(ctx, s.camPos, s.camLook, fov);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 6. ROOK MISSILE — Split Crown Turret + Red Laser Lock + High-Arc Homing Missile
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

    props.turretBase.position
      .copy(ctx.attackerStart)
      .addScaledVector(WORLD_UP, base.attackerH - 0.04);
    props.turretBase.rotation.y = base.yaw;
    props.launcherPod.position.y = -0.45;
    props.launcherPod.scale.setScalar(0.01);

    props.reticle.position.copy(ctx.victimStart).setY(0.03);

    // High arcing homing Bezier trajectory: blasts skyward, dives straight down!
    const p0 = ctx.attackerStart
      .clone()
      .addScaledVector(WORLD_UP, base.attackerH + 0.42);
    const p1 = ctx.attackerStart
      .clone()
      .addScaledVector(base.dir, base.dist * 0.22)
      .addScaledVector(WORLD_UP, 5.4);
    const p2 = ctx.victimStart
      .clone()
      .addScaledVector(base.dir, -base.dist * 0.08)
      .addScaledVector(WORLD_UP, 5.1);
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

    // Stage 1 (0.00 - 0.20): Crown splits open & 4-tube rocket turret rises
    if (t < 0.2) {
      ctx.camera.setTimeScale(1);
      const pSplit = easeOutCubic(remap(t, 0.02, 0.12));
      capLeft.position.set(0.24 * pSplit, 0.04 - 0.04 * pSplit, 0);
      capLeft.rotation.z = -0.65 * pSplit;
      capRight.position.set(-0.24 * pSplit, 0.04 - 0.04 * pSplit, 0);
      capRight.rotation.z = 0.65 * pSplit;

      const pRise = easeOutBack(remap(t, 0.07, 0.19));
      launcherPod.position.y = lerp(-0.4, 0.08, pRise);
      launcherPod.scale.setScalar(Math.max(0.01, pRise));
      launcherPod.rotation.x = lerp(0, -0.45, pRise);

      if (t > 0.07 && once(s, "vent")) {
        ctx.playSfx("whoosh", 0.65);
        s.v1.copy(ctx.attackerStart).addScaledVector(WORLD_UP, s.attackerH);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          s.vel.set(Math.cos(a) * 1.2, 0.8, Math.sin(a) * 1.2);
          ctx.vfx.spawnSmoke(s.v1, s.vel, 0.16, 0.55, "#c5ccd8");
        }
      }

      s.camPos
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, 1.55)
        .addScaledVector(s.dir, 1.45)
        .addScaledVector(WORLD_UP, s.attackerH + 0.85);
      s.camLook
        .copy(ctx.attackerStart)
        .addScaledVector(WORLD_UP, s.attackerH + 0.15);
      setPoseClamped(ctx, s.camPos, s.camLook, 35);
      return;
    }

    // Stage 2 (0.20 - 0.40): Red laser target-lock sweep & reticle constrict!
    if (t < 0.4) {
      ctx.camera.setTimeScale(1);
      if (once(s, "lock")) {
        ctx.playSfx("missile_lock", 1.0);
      }

      const pLock = remap(t, 0.2, 0.4);
      // Laser sweeps across and snaps onto victim center
      const sweepErr = Math.sin(pLock * Math.PI * 2.2) * Math.pow(1 - pLock, 2) * 0.95;
      s.v1
        .copy(ctx.attackerStart)
        .addScaledVector(WORLD_UP, s.attackerH + 0.62);
      s.v2
        .copy(ctx.victimStart)
        .addScaledVector(s.right, sweepErr)
        .addScaledVector(WORLD_UP, s.victimH * 0.5);

      laserBeam.visible = true;
      laserBeam.position.copy(s.v1);
      laserBeam.lookAt(s.v2);
      laserBeam.scale.set(1, 1, s.v1.distanceTo(s.v2));
      laserMat.opacity = 0.7 + 0.28 * Math.sin(t * 70);

      // Glowing target reticle locks onto victim
      reticle.visible = true;
      const retScale = lerp(1.85, 0.92, easeOutCubic(pLock));
      reticle.scale.setScalar(retScale);
      reticle.rotation.y = pLock * Math.PI * 2.4;
      reticleInner.rotation.z = -pLock * Math.PI * 4.5;

      // Victim trembles under laser lock
      victimMesh.rotation.set(
        0,
        Math.sin(t * 75) * 0.14 * pLock,
        Math.sin(t * 62) * 0.08 * pLock
      );

      // Pitch launcher pod steeply skyward ready for vertical launch
      launcherPod.rotation.x = lerp(-0.45, -1.18, easeInOutCubic(pLock));

      // Camera sweeps from rook along the laser beam toward locked victim
      s.camPos
        .lerpVectors(ctx.attackerStart, ctx.victimStart, pLock * 0.6)
        .addScaledVector(s.right, lerp(1.8, 2.5, pLock))
        .addScaledVector(s.dir, lerp(1.1, -0.8, pLock))
        .addScaledVector(WORLD_UP, lerp(1.6, 1.9, pLock));
      s.camLook
        .lerpVectors(ctx.attackerStart, ctx.victimStart, 0.35 + pLock * 0.65)
        .addScaledVector(WORLD_UP, 0.5);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(36, 42, pLock));
      return;
    }

    // Stage 3 (0.40 - 0.72): Homing missile launches sky-high & dives straight down!
    if (t < 0.72) {
      laserBeam.visible = false;
      reticle.visible = true;
      reticle.rotation.y += dt * 7;
      reticleInner.rotation.z -= dt * 11;

      if (once(s, "launch")) {
        ctx.playSfx("missile_launch", 1.0);
        ctx.camera.addShake(0.38);
        ctx.vfx.flashLight(s.p0, "#ffaa33", 12, 8, 0.35);
        for (let i = 0; i < 12; i++) {
          const a = Math.random() * Math.PI * 2;
          s.vel.set(Math.cos(a) * 2.2, 0.6 + Math.random() * 1.4, Math.sin(a) * 2.2);
          ctx.vfx.spawnSmoke(s.p0, s.vel, 0.28, 0.85, "#dce1ea");
        }
      }

      const pFly = remap(t, 0.4, 0.72);
      // Slight ease-in acceleration during supersonic terminal dive!
      const u = pFly < 0.5 ? pFly * 0.92 : 0.46 + Math.pow((pFly - 0.5) / 0.5, 1.35) * 0.54;

      if (pFly > 0.58 && once(s, "diveLines")) {
        ctx.emitHud({ type: "speed_lines", active: true, color: "#ff9966" });
      }
      // Subtle slow-mo right before impact on the vertical plunge
      ctx.camera.setTimeScale(pFly > 0.84 ? 0.45 : 1.0);

      missile.visible = true;
      s.prevMissilePos.copy(missile.position);
      evalCubicBezier(missile.position, s.p0, s.p1, s.p2, s.p3, u);

      // Look ahead along exact curve tangent
      evalCubicBezier(s.v1, s.p0, s.p1, s.p2, s.p3, Math.min(1, u + 0.025));
      missile.lookAt(s.v1);
      missileFlame.scale.set(
        0.85 + Math.random() * 0.35,
        0.8 + Math.random() * 0.5,
        0.85 + Math.random() * 0.35
      );

      // Continuous thick smoke + fire exhaust trail
      s.trailAccum += dt;
      if (s.trailAccum > 0.022) {
        s.trailAccum = 0;
        s.v2.subVectors(missile.position, s.v1).normalize();
        s.v3.copy(missile.position).addScaledVector(s.v2, 0.42);
        s.vel.copy(s.v2).multiplyScalar(1.8);
        ctx.vfx.spawnFire(s.v3, s.vel, 0.16, 0.28, "#ff9922");
        s.vel.set(
          (Math.random() - 0.5) * 0.6,
          0.35 + Math.random() * 0.4,
          (Math.random() - 0.5) * 0.6
        );
        ctx.vfx.spawnSmoke(s.v3, s.vel, 0.24, 0.95, "#cfd5e0");
      }

      // Victim trembling intensely looking up at the diving warhead
      victimMesh.rotation.set(
        -0.38,
        Math.sin(t * 110) * 0.18,
        Math.sin(t * 95) * 0.12
      );

      // Dynamic Missile-Chase Camera soaring up with apex & plunging behind dive!
      if (pFly < 0.55) {
        const sub = pFly / 0.55;
        s.camPos
          .copy(missile.position)
          .addScaledVector(s.right, lerp(2.2, 2.8, sub))
          .addScaledVector(s.dir, lerp(-1.2, -0.4, sub))
          .addScaledVector(WORLD_UP, lerp(-0.2, 0.55, sub));
        s.camLook.copy(missile.position);
        setPoseClamped(ctx, s.camPos, s.camLook, lerp(42, 48, sub));
      } else {
        const sub = (pFly - 0.55) / 0.45;
        s.camPos
          .copy(ctx.victimStart)
          .addScaledVector(s.right, lerp(2.8, 2.3, sub))
          .addScaledVector(s.dir, lerp(-1.8, -1.35, sub))
          .addScaledVector(WORLD_UP, lerp(4.6, 1.55, easeInCubic(sub)));
        s.camLook.lerpVectors(missile.position, ctx.victimStart, 0.35 + sub * 0.5);
        setPoseClamped(ctx, s.camPos, s.camLook, lerp(48, 52, sub));
      }
      return;
    }

    // Stage 4 (0.72 - 1.00): CATASTROPHIC DIRECT HIT + Retract & Advance!
    if (once(s, "hit")) {
      missile.visible = false;
      reticle.visible = false;
      victimMesh.visible = false;
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.camera.hitStop(0.11);
      ctx.camera.addShake(1.0);
      ctx.playSfx("explosion_big", 1.0);
      ctx.playSfx("shatter", 0.95);
      ctx.emitHud({ type: "hitmarker", durationMs: 300, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ff9933",
        opacity: 0.56,
        durationMs: 280,
      });
      burstExplosion(ctx, s, ctx.victimStart, 1.35);
      burstShatter(ctx, s, ctx.victimStart, 40, 4.0, 8.6, 3.4);
    }

    ctx.camera.setTimeScale(t < 0.81 ? 0.44 : 1.0);

    // Retract turret & close crown halves
    const pStow = easeInOutCubic(remap(t, 0.78, 0.88));
    launcherPod.position.y = lerp(0.08, -0.45, pStow);
    launcherPod.scale.setScalar(Math.max(0.01, 1 - pStow));
    capLeft.position.set(0.24 * (1 - pStow), 0.04, 0);
    capLeft.rotation.z = -0.65 * (1 - pStow);
    capRight.position.set(-0.24 * (1 - pStow), 0.04, 0);
    capRight.rotation.z = 0.65 * (1 - pStow);
    if (pStow >= 1) turretBase.visible = false;

    const pAdv = easeInOutCubic(remap(t, 0.86, 0.99));
    attackerMesh.position.lerpVectors(ctx.attackerStart, ctx.victimStart, pAdv);

    const pPost = remap(t, 0.72, 1.0);
    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.5, 2.3, pPost))
      .addScaledVector(s.dir, lerp(-1.5, 1.8, pPost))
      .addScaledVector(WORLD_UP, lerp(1.8, 1.7, pPost));
    s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.6);
    setPoseClamped(ctx, s.camPos, s.camLook, lerp(56, 42, easeOutCubic(pPost)));
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 7. ROOK MINIGUN — 6-Barrel Spinning Gatling Gun + Wall of Tracers & Brass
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

    props.root.position
      .copy(ctx.attackerStart)
      .addScaledVector(base.right, 0.42)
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

    // Stage 1 (0.00 - 0.24): Side-mount 6-barrel Gatling deploys & spools up!
    if (t < 0.24) {
      ctx.camera.setTimeScale(1);
      const pDeploy = easeOutBack(remap(t, 0.02, 0.14));
      mg.visible = true;
      mg.scale.setScalar(Math.max(0.01, pDeploy));
      mg.position
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, lerp(0.12, 0.44, pDeploy))
        .addScaledVector(s.dir, 0.1 * pDeploy)
        .addScaledVector(WORLD_UP, s.attackerH * 0.58);

      if (t > 0.11 && once(s, "spin")) {
        ctx.playSfx("minigun_spin", 1.0);
      }

      const pSpool = remap(t, 0.11, 0.24);
      s.spinSpeed = lerp(0, 46, easeInCubic(pSpool));
      barrelCluster.rotation.z += s.spinSpeed * dt;
      muzzleFlare.visible = false;

      // Dramatic low hero framing on the spinning 6-barrel cluster
      s.camPos
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, lerp(1.9, 1.35, pSpool))
        .addScaledVector(s.dir, lerp(1.5, 0.85, pSpool))
        .addScaledVector(WORLD_UP, lerp(1.0, 0.74, pSpool));
      s.camLook
        .copy(mg.position)
        .addScaledVector(s.dir, 0.55);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(40, 35, pSpool));
      return;
    }

    // Stage 2 (0.24 - 0.72): SUSTAINED BRRRRT WALL OF TRACERS & RAINING BRASS!
    if (t < 0.72) {
      ctx.camera.setTimeScale(1);
      if (once(s, "brrrt1")) {
        ctx.playSfx("minigun_brrrt", 1.0);
        ctx.emitHud({
          type: "vignette",
          color: "#ff8822",
          intensity: 0.42,
          durationMs: 2200,
        });
      }
      if (t > 0.48 && once(s, "brrrt2")) {
        ctx.playSfx("minigun_brrrt", 0.95);
      }

      s.spinSpeed = 52;
      barrelCluster.rotation.z += s.spinSpeed * dt;

      // Heavy recoil rattle on Rook & minigun
      const jitterX = (Math.random() - 0.5) * 0.04;
      const jitterY = (Math.random() - 0.5) * 0.035;
      mg.position
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, 0.44 + jitterX)
        .addScaledVector(s.dir, 0.08 - Math.random() * 0.05)
        .addScaledVector(WORLD_UP, s.attackerH * 0.58 + jitterY);
      attackerMesh.rotation.set(-0.08 - Math.random() * 0.04, s.yaw, 0);

      // Blinding flickering muzzle flare!
      muzzleFlare.visible = true;
      muzzleFlare.rotation.z = Math.random() * Math.PI * 2;
      const fScale = 0.8 + Math.random() * 0.55;
      muzzleFlare.scale.set(fScale, fScale, fScale * 1.15);

      ctx.camera.addShake(0.13);

      // High-rate stream of tracers, raining brass casings & shredding shards!
      s.fireAccum += dt;
      while (s.fireAccum >= 0.024) {
        s.fireAccum -= 0.024;
        s.hitCount++;

        mg.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.v1);
        ejectionPoint.getWorldPosition(s.v2);

        const spreadR = (Math.random() - 0.5) * 0.36;
        const spreadY = 0.12 + Math.random() * s.victimH * 0.85;
        s.v3
          .copy(ctx.victimStart)
          .addScaledVector(s.right, spreadR)
          .addScaledVector(WORLD_UP, spreadY);

        // Blinding tracer bolt
        ctx.vfx.spawnTracer(
          s.v1,
          s.v3,
          s.hitCount % 3 === 0 ? "#ffffff" : "#ffcf55",
          0.036,
          0.1
        );

        // Raining brass casings arcing out of ejection port!
        s.vel
          .copy(s.right)
          .multiplyScalar(1.4 + Math.random() * 1.4)
          .addScaledVector(WORLD_UP, 1.8 + Math.random() * 1.5)
          .addScaledVector(s.dir, (Math.random() - 0.5) * 1.1);
        ctx.vfx.spawnCasing(s.v2, s.vel, 1.7);

        // Impact sparks & chipped shards flying off victim
        s.vel
          .copy(s.dir)
          .multiplyScalar(1.5 + Math.random() * 3.8)
          .addScaledVector(s.right, (Math.random() - 0.5) * 4.2)
          .addScaledVector(WORLD_UP, 1.2 + Math.random() * 3.4);
        ctx.vfx.spawnSpark(s.v3, s.vel, "#ffe088", 0.055, 0.28);

        if (s.hitCount % 2 === 0) {
          burstShatter(ctx, s, s.v3, 2, 2.4, 5.2, 1.5);
        }
        if (s.hitCount % 4 === 0) {
          ctx.vfx.flashLight(s.v1, "#ffaa33", 10, 7, 0.08);
          ctx.emitHud({ type: "hitmarker", durationMs: 90, crit: false });
        }
      }

      // Victim convulses & gets eroded/shredded backward under the hail of lead!
      const pShred = remap(t, 0.24, 0.72);
      victimMesh.position
        .copy(ctx.victimStart)
        .addScaledVector(s.dir, pShred * 0.22 + (Math.random() - 0.5) * 0.05)
        .addScaledVector(s.right, (Math.random() - 0.5) * 0.06);
      victimMesh.rotation.set(
        pShred * 0.32 + (Math.random() - 0.5) * 0.16,
        (Math.random() - 0.5) * 0.2,
        (Math.random() - 0.5) * 0.18
      );
      const shrink = 1 - pShred * 0.28;
      victimMesh.scale.set(shrink, shrink, shrink);

      // Sweeping action cam: starts behind spinning barrels, tracks downrange to shredding victim!
      const pCam = easeInOutCubic(pShred);
      s.camPos
        .lerpVectors(ctx.attackerStart, ctx.victimStart, pCam * 0.65)
        .addScaledVector(s.right, lerp(1.5, 2.3, pCam))
        .addScaledVector(s.dir, lerp(-1.2, 0.7, pCam))
        .addScaledVector(WORLD_UP, lerp(0.9, 1.05, pCam));
      s.camLook
        .lerpVectors(s.mid, ctx.victimStart, 0.35 + pCam * 0.55)
        .addScaledVector(WORLD_UP, 0.5);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(36, 44, pCam));
      return;
    }

    // Stage 3 (0.72 - 1.00): Final Shred Burst + Barrel Spin-Down Smoke + Advance
    if (once(s, "finalShred")) {
      muzzleFlare.visible = false;
      victimMesh.visible = false;
      ctx.camera.hitStop(0.08);
      ctx.camera.addShake(0.55);
      ctx.playSfx("shatter", 1.0);
      ctx.emitHud({ type: "hitmarker", durationMs: 280, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffdd99",
        opacity: 0.32,
        durationMs: 170,
      });

      burstShatter(ctx, s, ctx.victimStart, 36, 3.4, 7.6, 2.6);
      s.v1.copy(ctx.victimStart).setY(0.18);
      ctx.vfx.spawnRing(s.v1, "#ffbb44", 0.15, 2.1, 0.42);
      ctx.vfx.spawnSmoke(s.v1, s.vel.set(0, 1.2, 0), 0.45, 0.95, "#424650");
    }

    // Barrels coast to a halt shedding hot barrel smoke
    s.spinSpeed = Math.max(0, s.spinSpeed - dt * 45);
    barrelCluster.rotation.z += s.spinSpeed * dt;

    if (t < 0.85) {
      s.smokeAccum += dt;
      if (s.smokeAccum > 0.045) {
        s.smokeAccum = 0;
        mg.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.v1);
        s.vel.set(0, 0.95, 0);
        ctx.vfx.spawnSmoke(s.v1, s.vel, 0.16, 0.65, "#bfc5d0");
      }
      attackerMesh.rotation.set(lerp(-0.08, 0, remap(t, 0.72, 0.84)), s.yaw, 0);
    } else {
      const pStow = easeInCubic(remap(t, 0.84, 0.92));
      mg.scale.setScalar(Math.max(0.01, 1 - pStow));
      if (pStow >= 1) mg.visible = false;

      const pAdv = easeInOutCubic(remap(t, 0.87, 0.99));
      attackerMesh.position.lerpVectors(ctx.attackerStart, ctx.victimStart, pAdv);
      attackerMesh.rotation.set(0, lerp(s.yaw, 0, pAdv), 0);
    }

    const pPost = remap(t, 0.72, 1.0);
    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.3, 2.1, pPost))
      .addScaledVector(s.dir, lerp(0.7, 1.85, pPost))
      .addScaledVector(WORLD_UP, lerp(1.05, 1.45, pPost));
    s.camLook.copy(attackerMesh.position).addScaledVector(WORLD_UP, 0.55);
    setPoseClamped(ctx, s.camPos, s.camLook, 42);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 8. ROOK TANK — Heavy Armored Tank Turret + Hard Recoil + AP Shell Obliteration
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

    props.turret.position
      .copy(ctx.attackerStart)
      .addScaledVector(WORLD_UP, base.attackerH - 0.1);
    props.turret.rotation.order = "YXZ";
    props.turret.rotation.set(0, base.yaw - 0.65, 0);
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

    // Stage 1 (0.00 - 0.30): Heavy turret emerges & hydraulic-locks aim onto victim!
    if (t < 0.3) {
      ctx.camera.setTimeScale(1);
      const pPop = easeOutBack(remap(t, 0.02, 0.15));
      turret.visible = true;
      turret.scale.setScalar(Math.max(0.01, pPop));

      // Mechanical hydraulic traverse with slight heavy overshoot & lock!
      const pAim = remap(t, 0.12, 0.27);
      const aimAngle =
        pAim < 0.78
          ? lerp(-0.65, 0.06, easeInOutCubic(pAim / 0.78))
          : lerp(0.06, 0, easeOutCubic((pAim - 0.78) / 0.22));
      turret.rotation.set(0, s.yaw + aimAngle, 0);

      if (t > 0.12 && once(s, "aim")) {
        ctx.playSfx("whoosh", 0.55);
      }

      // Dramatic menacing push-in along the heavy tank barrel
      const pPush = easeInOutCubic(remap(t, 0, 0.3));
      s.camPos
        .copy(ctx.attackerStart)
        .addScaledVector(s.right, lerp(2.2, 1.45, pPush))
        .addScaledVector(s.dir, lerp(1.75, 1.35, pPush))
        .addScaledVector(WORLD_UP, lerp(1.4, 1.05, pPush));
      s.camLook
        .copy(turret.position)
        .addScaledVector(s.dir, 0.65)
        .addScaledVector(WORLD_UP, 0.15);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(42, 33, pPush));
      return;
    }

    // Stage 2 (0.30 - 0.52): THUNDEROUS TANK FIRE + HARD RECOIL + BULLET-CAM SHELL!
    if (t < 0.52) {
      if (once(s, "fire")) {
        ctx.playSfx("tank_fire", 1.0);
        ctx.camera.addShake(0.78);
        ctx.emitHud({
          type: "screen_flash",
          color: "#ffdd99",
          opacity: 0.38,
          durationMs: 185,
        });

        turret.rotation.set(0, s.yaw, 0);
        turret.updateMatrixWorld(true);
        muzzlePoint.getWorldPosition(s.muzzleOrigin);

        // Muzzle blast ring & thick propellant smoke
        ctx.vfx.spawnRing(s.muzzleOrigin, "#ffcc66", 0.16, 1.45, 0.32, s.dir);
        ctx.vfx.flashLight(s.muzzleOrigin, "#ffaa33", 14, 9, 0.3);
        for (let i = 0; i < 12; i++) {
          const a = Math.random() * Math.PI * 2;
          s.vel
            .copy(s.dir)
            .multiplyScalar(1.2 + Math.random() * 2.5)
            .addScaledVector(s.right, Math.cos(a) * 2.2)
            .addScaledVector(WORLD_UP, 0.5 + Math.abs(Math.sin(a)) * 1.8);
          ctx.vfx.spawnSmoke(s.muzzleOrigin, s.vel, 0.28, 0.85, "#cfd4dd");
        }
      }

      const pShell = remap(t, 0.3, 0.52);
      // Crisp slow-mo bullet-cam riding alongside the AP artillery shell!
      ctx.camera.setTimeScale(pShell > 0.12 && pShell < 0.88 ? 0.38 : 0.85);

      muzzleBlast.visible = pShell < 0.18;
      if (muzzleBlast.visible) {
        const bs = 1.2 - pShell * 3.5;
        muzzleBlast.scale.setScalar(Math.max(0.2, bs));
      }

      // Hard heavy cannon barrel recoil & whole Rook rocks backward!
      const recoilCurve =
        pShell < 0.18
          ? easeOutCubic(pShell / 0.18)
          : 1 - easeInOutCubic(remap(pShell, 0.18, 0.85));
      barrelAssembly.position.z = 0.36 - recoilCurve * 0.44;
      const rockBack = -recoilCurve * 0.24;
      attackerMesh.rotation.set(rockBack, s.yaw, 0);
      turret.rotation.set(rockBack, s.yaw, 0);

      // AP Shell rockets straight into the victim's chest!
      shell.visible = true;
      shell.position.lerpVectors(s.muzzleOrigin, s.impactTarget, pShell);
      shell.lookAt(s.impactTarget);

      s.trailAccum += dt;
      if (s.trailAccum > 0.02) {
        s.trailAccum = 0;
        s.vel.copy(s.dir).multiplyScalar(-2.0);
        ctx.vfx.spawnFire(shell.position, s.vel, 0.14, 0.22, "#ff9922");
        ctx.vfx.spawnSpark(shell.position, s.vel, "#fff0aa", 0.045, 0.24);
      }

      // Side-tracking shell bullet-cam!
      s.camPos
        .copy(shell.position)
        .addScaledVector(s.right, lerp(1.5, 2.05, pShell))
        .addScaledVector(s.dir, lerp(-0.35, 0.45, pShell))
        .addScaledVector(WORLD_UP, 0.55);
      s.camLook.lerpVectors(shell.position, s.impactTarget, 0.32);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(34, 42, pShell));
      return;
    }

    // Stage 3 (0.52 - 1.00): AP SHELL OBLITERATION + Turret Stow & Roll-In!
    if (once(s, "hit")) {
      shell.visible = false;
      muzzleBlast.visible = false;
      victimMesh.visible = false;
      ctx.camera.setTimeScale(1);
      ctx.camera.hitStop(0.12);
      ctx.camera.addShake(1.0);
      ctx.playSfx("explosion_big", 1.0);
      ctx.playSfx("shatter", 0.95);
      ctx.emitHud({ type: "hitmarker", durationMs: 300, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffaa44",
        opacity: 0.52,
        durationMs: 250,
      });

      burstExplosion(ctx, s, ctx.victimStart, 1.3);
      burstShatter(ctx, s, ctx.victimStart, 38, 3.8, 8.4, 3.0);
    }

    ctx.camera.setTimeScale(t < 0.64 ? 0.45 : 1.0);

    barrelAssembly.position.z = 0.36;
    attackerMesh.rotation.set(0, lerp(s.yaw, 0, remap(t, 0.78, 0.98)), 0);

    if (t > 0.76) {
      const pStow = easeInCubic(remap(t, 0.76, 0.87));
      turret.scale.setScalar(Math.max(0.01, 1 - pStow));
      if (pStow >= 1) turret.visible = false;

      const pRoll = easeInOutCubic(remap(t, 0.84, 0.99));
      attackerMesh.position.lerpVectors(ctx.attackerStart, ctx.victimStart, pRoll);
    }

    const pPost = remap(t, 0.52, 1.0);
    const fov =
      pPost < 0.16
        ? lerp(42, 56, easeOutCubic(pPost / 0.16))
        : lerp(56, 42, easeOutCubic((pPost - 0.16) / 0.84));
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
// 9. ROOK ANVIL — Growing Shadow + Victim Looks Up + Terminal Velocity Anvil!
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

    props.shadowGroup.position.copy(ctx.victimStart).setY(0.014);
    props.shadowGroup.scale.setScalar(0.1);

    props.anvil.position.copy(ctx.victimStart).setY(15.0);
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

    // Stage 1 (0.00 - 0.28): Growing ominous shadow + victim looks up trembling!
    if (t < 0.28) {
      ctx.camera.setTimeScale(1);

      // Rook smugly hops/nods as if pulling an ACME rope
      const pHop = remap(t, 0.02, 0.14);
      attackerMesh.position.copy(ctx.attackerStart);
      attackerMesh.position.y = Math.sin(pHop * Math.PI) * 0.26;

      if (t > 0.08 && once(s, "fallSfx")) {
        ctx.playSfx("anvil_fall", 1.0);
      }

      const pShadow = remap(t, 0.08, 0.48);
      shadowGroup.visible = true;
      shadowGroup.scale.setScalar(lerp(0.12, 1.35, easeInCubic(pShadow)));
      shadowMat.opacity = lerp(0.0, 0.78, pShadow);
      warningMat.opacity = 0.25 + 0.55 * Math.abs(Math.sin(t * 28));

      // Victim tilts backward looking STRAIGHT UP at the sky & trembles wildly!
      const pPanic = remap(t, 0.12, 0.28);
      victimMesh.rotation.set(
        -0.42 * easeOutCubic(pPanic),
        s.yaw + Math.PI + Math.sin(t * 95) * 0.16 * pPanic,
        Math.sin(t * 82) * 0.12 * pPanic
      );

      // Tense low angle right beside victim watching the shadow swallow its square
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, 2.0)
        .addScaledVector(s.dir, 1.45)
        .addScaledVector(WORLD_UP, lerp(1.1, 0.72, pPanic));
      s.camLook
        .copy(ctx.victimStart)
        .addScaledVector(WORLD_UP, lerp(0.4, 0.75, pPanic));
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(42, 38, pPanic));
      return;
    }

    // Stage 2 (0.28 - 0.48): Giant Black-Iron Anvil Plunges at Terminal Velocity!
    if (t < 0.48) {
      ctx.camera.setTimeScale(1);
      if (once(s, "anvilLines")) {
        ctx.emitHud({ type: "speed_lines", active: true, color: "#dce4f2" });
      }

      const pDrop = remap(t, 0.28, 0.48);
      const pShadow = remap(t, 0.08, 0.48);
      shadowGroup.scale.setScalar(lerp(0.12, 1.4, easeInCubic(pShadow)));
      shadowMat.opacity = lerp(0.0, 0.85, pShadow);
      warningMat.opacity = 0.75;

      // Quadratic free-fall plunge from y=14 -> y=0.05
      anvil.visible = true;
      const yPos = lerp(14.0, 0.05, pDrop * pDrop);
      anvil.position.set(ctx.victimStart.x, yPos, ctx.victimStart.z);

      // Victim frantic maximum cartoon tremor
      victimMesh.rotation.set(
        -0.44,
        s.yaw + Math.PI + Math.sin(t * 140) * 0.22,
        Math.sin(t * 120) * 0.16
      );

      // Camera whips up to reveal the plunging anvil and plunges right down with it!
      s.camPos
        .copy(ctx.victimStart)
        .addScaledVector(s.right, 2.35)
        .addScaledVector(s.dir, 1.75)
        .addScaledVector(WORLD_UP, lerp(2.2, 0.85, pDrop));
      s.camLook.set(
        ctx.victimStart.x,
        lerp(Math.min(7.5, yPos), 0.35, Math.pow(pDrop, 1.5)),
        ctx.victimStart.z
      );
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(48, 44, pDrop));
      return;
    }

    // Stage 3 (0.48 - 1.00): EARTH-SHATTERING CLANG + PAPER-THIN FLATTEN!
    if (once(s, "clang")) {
      ctx.emitHud({ type: "speed_lines", active: false });
      ctx.camera.hitStop(0.14);
      ctx.camera.addShake(1.0);
      ctx.playSfx("anvil_clang", 1.0);
      ctx.emitHud({ type: "hitmarker", durationMs: 300, crit: true });
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffffff",
        opacity: 0.44,
        durationMs: 210,
      });

      // Paper-thin cartoon pancake!
      victimMesh.position.copy(ctx.victimStart);
      victimMesh.rotation.set(0, 0, 0);
      victimMesh.scale.set(2.0, 0.035, 2.0);

      // Ringing metallic sparks + heavy shockwave rings + dust ring!
      s.v1.copy(ctx.victimStart).setY(0.06);
      ctx.vfx.spawnRing(s.v1, "#ffffff", 0.22, 3.2, 0.55);
      s.v1.setY(0.16);
      ctx.vfx.spawnRing(s.v1, "#ffd27d", 0.16, 2.3, 0.42);
      s.v1.setY(0.45);
      ctx.vfx.flashLight(s.v1, "#ffebb3", 13, 9, 0.38);

      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * Math.PI * 2 + Math.random() * 0.18;
        const spd = 3.5 + Math.random() * 6.0;
        s.v1.copy(ctx.victimStart).setY(0.14);
        s.vel.set(Math.cos(a) * spd, 1.4 + Math.random() * 3.8, Math.sin(a) * spd);
        ctx.vfx.spawnSpark(
          s.v1,
          s.vel,
          i % 2 === 0 ? "#ffffff" : "#ffd166",
          0.065,
          0.55
        );
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        s.v1.copy(ctx.victimStart).setY(0.1);
        s.vel.set(Math.cos(a) * 2.4, 0.6 + Math.random() * 0.8, Math.sin(a) * 2.4);
        ctx.vfx.spawnSmoke(s.v1, s.vel, 0.26, 0.75, "#c4cad4");
      }
    }

    const pPost = remap(t, 0.48, 1.0);
    warningMat.opacity = 0;

    // Tiny heavy metallic micro-bounce on impact, then deadpan settle, then lift cleanly
    if (t < 0.74) {
      const pBounce = remap(t, 0.48, 0.58);
      const hop = pBounce < 1 ? Math.sin(pBounce * Math.PI) * 0.14 : 0;
      anvil.position.set(ctx.victimStart.x, 0.04 + hop, ctx.victimStart.z);
    } else if (t < 0.86) {
      const pFade = easeInCubic(remap(t, 0.74, 0.86));
      anvil.position.set(ctx.victimStart.x, 0.04 + pFade * 2.2, ctx.victimStart.z);
      anvil.scale.setScalar(Math.max(0.01, 1.22 * (1 - pFade)));
      shadowMat.opacity = 0.85 * (1 - pFade);
    } else {
      anvil.visible = false;
      shadowGroup.visible = false;

      // Show paper-thin victim for a hilarious split second before shrinking away as Rook claims square!
      const pClaim = easeInOutCubic(remap(t, 0.85, 0.99));
      attackerMesh.position.lerpVectors(ctx.attackerStart, ctx.victimStart, pClaim);

      if (t > 0.9) {
        const pVan = remap(t, 0.9, 0.96);
        victimMesh.scale.set(2.0 * (1 - pVan), 0.035, 2.0 * (1 - pVan));
        if (pVan >= 1) victimMesh.visible = false;
      }
    }

    const fov =
      pPost < 0.14
        ? lerp(44, 58, easeOutCubic(pPost / 0.14))
        : lerp(58, 42, easeOutCubic((pPost - 0.14) / 0.86));
    s.camPos
      .copy(ctx.victimStart)
      .addScaledVector(s.right, lerp(2.35, 2.1, pPost))
      .addScaledVector(s.dir, lerp(1.75, 1.85, pPost))
      .addScaledVector(WORLD_UP, lerp(0.95, 1.45, pPost));
    s.camLook.copy(ctx.victimStart).addScaledVector(WORLD_UP, 0.45);
    setPoseClamped(ctx, s.camPos, s.camLook, fov);
  },

  cleanup: commonCleanup,
};

// ============================================================================
// 10. SPECIAL EN PASSANT — Stealth Slow-Mo Drive-By Slap + Delayed Explosion!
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

    // Handle BOTH real adjacent en-passant (victim on same rank) AND diagonal lab placement!
    const isAdjacentEP =
      Math.abs(ctx.victimStart.z - ctx.attackerStart.z) < 0.25;

    let destPoint: THREE.Vector3;
    let passPoint: THREE.Vector3;

    if (isAdjacentEP) {
      // True chess en passant: attacker glides diagonally onto the square BEHIND victim
      const forwardZ = ctx.attackerColor === "w" ? -1.0 : 1.0;
      destPoint = new THREE.Vector3(
        ctx.victimStart.x,
        0,
        ctx.victimStart.z + forwardZ
      );
      passPoint = ctx.attackerStart.clone().lerp(destPoint, 0.48);
    } else {
      // Diagonal placement (e.g. Kill Lab or toSquare == victimStart):
      // Glide smoothly past the bypassed pawn's flank, then finish at victimStart!
      passPoint = ctx.victimStart
        .clone()
        .addScaledVector(base.right, 0.72)
        .addScaledVector(base.dir, -0.05);
      destPoint = ctx.victimStart
        .clone()
        .addScaledVector(base.dir, 0.85)
        .addScaledVector(base.right, 0.35);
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

    // Determine which lateral side the victim is on relative to glideDir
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

    // Capturing pawn glides silky-smoothly along its drive-by path, NEVER looking back!
    const pGlide = easeInOutCubic(remap(t, 0.06, 0.84));
    if (pGlide < 0.5) {
      const sub = pGlide / 0.5;
      attackerMesh.position.lerpVectors(ctx.attackerStart, s.passPoint, sub);
    } else {
      const sub = (pGlide - 0.5) / 0.5;
      attackerMesh.position.lerpVectors(s.passPoint, s.destPoint, sub);
    }

    // If not adjacent EP (Kill Lab), smoothly settle onto victimStart at the very end
    if (!s.isAdjacentEP && t > 0.86) {
      const pSettle = easeInOutCubic(remap(t, 0.86, 0.99));
      attackerMesh.position.lerpVectors(s.destPoint, ctx.victimStart, pSettle);
    }

    // Effortless cool forward lean — eyes locked strictly straight ahead!
    attackerMesh.rotation.set(
      t < 0.86 ? 0.08 : lerp(0.08, 0, remap(t, 0.86, 0.98)),
      t < 0.88 ? s.glideYaw : lerp(s.glideYaw, 0, remap(t, 0.88, 1.0)),
      0
    );

    // "Deal With It" pixel shades drop smoothly onto pawn's head!
    if (t < 0.9) {
      shades.visible = true;
      const pDrop = easeOutCubic(remap(t, 0.02, 0.16));
      shades.position
        .copy(attackerMesh.position)
        .addScaledVector(WORLD_UP, s.attackerH * 0.84 + (1 - pDrop) * 1.15);
      shades.rotation.order = "YXZ";
      shades.rotation.set(0, s.glideYaw, 0);
      shades.scale.setScalar(1);
    } else {
      const pFade = remap(t, 0.9, 0.98);
      shades.position
        .copy(attackerMesh.position)
        .addScaledVector(WORLD_UP, s.attackerH * 0.84 + pFade * 0.5);
      shades.scale.setScalar(Math.max(0.01, 1 - pFade));
      if (pFade >= 1) shades.visible = false;
    }

    // Stage 1 & 2 (0.00 - 0.44): Smooth stealth approach + Slow-mo casual sideways slap/snipe!
    if (t < 0.44) {
      ctx.camera.setTimeScale(t > 0.25 ? 0.36 : 0.9);

      // Casual sideways slap arc whips out right as pawn passes victim's cheek!
      if (t >= 0.31 && t <= 0.43) {
        const pSlap = remap(t, 0.31, 0.43);
        slapArc.visible = true;
        slapArc.position
          .copy(attackerMesh.position)
          .addScaledVector(WORLD_UP, s.attackerH * 0.56);
        // Mirror local X so glove reaches the exact lateral side where victim stands
        slapArc.scale.set(-s.slapSide, 1, 1);
        slapArc.rotation.order = "YXZ";
        const sweep = lerp(-0.85, 0.95, easeOutCubic(pSlap)) * s.slapSide;
        slapArc.rotation.set(0, s.glideYaw + sweep, 0);
        slapMat.opacity = Math.sin(pSlap * Math.PI) * 0.95;

        if (t >= 0.35 && once(s, "slap")) {
          ctx.playSfx("slap_snipe", 1.0);
          ctx.camera.hitStop(0.1);
          ctx.camera.addShake(0.38);
          ctx.emitHud({ type: "hitmarker", durationMs: 320, crit: true });
          ctx.emitHud({
            type: "screen_flash",
            color: "#ffffff",
            opacity: 0.3,
            durationMs: 140,
          });

          s.v1.copy(ctx.victimStart).addScaledVector(WORLD_UP, s.victimH * 0.6);
          ctx.vfx.spawnRing(s.v1, "#fff6b0", 0.08, 1.15, 0.32, s.glideRight);
          ctx.vfx.flashLight(s.v1, "#fff0aa", 10, 6, 0.22);
          for (let i = 0; i < 16; i++) {
            const a = Math.random() * Math.PI * 2;
            s.vel.set(
              Math.cos(a) * 3.6,
              1.2 + Math.random() * 2.6,
              Math.sin(a) * 3.6
            );
            ctx.vfx.spawnSpark(s.v1, s.vel, "#fff3a8", 0.05, 0.35);
          }
        }
      } else {
        slapArc.visible = false;
      }

      // Sleek close-up profile tracking the shades-wearing pawn passing the victim
      const pCam = easeInOutCubic(remap(t, 0, 0.44));
      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.glideRight, -s.slapSide * lerp(2.1, 1.65, pCam))
        .addScaledVector(s.glideDir, lerp(1.1, 0.95, pCam))
        .addScaledVector(WORLD_UP, lerp(1.05, 0.72, pCam));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.45)
        .addScaledVector(WORLD_UP, 0.5);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(40, 34, pCam));
      return;
    }

    slapArc.visible = false;

    // Stage 3 (0.44 - 0.56): The ~0.35s Comedic Freeze Delay!
    // Pawn keeps casually gliding away; bypassed pawn stays frozen stiff with glowing crack sparks!
    if (t < 0.56) {
      ctx.camera.setTimeScale(0.75);
      const pFreeze = remap(t, 0.44, 0.56);

      // Frozen rigid tilt with micro-vibration as internal pressure builds!
      victimMesh.rotation.set(
        0.08,
        0,
        s.slapSide * 0.14 + Math.sin(t * 140) * 0.03 * pFreeze
      );

      s.crackAccum += dt;
      if (s.crackAccum > 0.035) {
        s.crackAccum = 0;
        s.v1.copy(ctx.victimStart).addScaledVector(WORLD_UP, s.victimH * 0.55);
        s.vel.set(
          (Math.random() - 0.5) * 2.5,
          1.2 + Math.random() * 1.8,
          (Math.random() - 0.5) * 2.5
        );
        ctx.vfx.spawnSpark(s.v1, s.vel, "#ffaa44", 0.05, 0.25);
      }

      // Iconic "Cool Guys Don't Look At Explosions" framing:
      // Camera swings cleanly IN FRONT of the gliding pawn looking back past its shades at victim!
      const pSwing = easeInOutCubic(pFreeze);
      s.camPos
        .copy(attackerMesh.position)
        .addScaledVector(s.glideDir, lerp(0.95, 1.85, pSwing))
        .addScaledVector(s.glideRight, -s.slapSide * lerp(1.65, 0.95, pSwing))
        .addScaledVector(WORLD_UP, lerp(0.72, 0.85, pSwing));
      s.camLook
        .lerpVectors(attackerMesh.position, ctx.victimStart, 0.55)
        .addScaledVector(WORLD_UP, 0.5);
      setPoseClamped(ctx, s.camPos, s.camLook, lerp(34, 42, pSwing));
      return;
    }

    // Stage 4 (0.56 - 1.00): VIOLENT SLOW-MO DELAYED EXPLOSION BEHIND THE COOL PAWN!
    if (once(s, "delayedBoom")) {
      victimMesh.visible = false;
      ctx.camera.hitStop(0.09);
      ctx.camera.addShake(0.92);
      ctx.playSfx("explosion_big", 1.0);
      ctx.playSfx("shatter", 1.0);
      ctx.emitHud({
        type: "screen_flash",
        color: "#ffbb66",
        opacity: 0.46,
        durationMs: 240,
      });

      burstExplosion(ctx, s, ctx.victimStart, 1.25);
      burstShatter(ctx, s, ctx.victimStart, 38, 3.8, 8.2, 3.2);
    }

    // Glorious slow-mo detonation blooming behind the unbothered gliding pawn!
    ctx.camera.setTimeScale(t < 0.78 ? 0.42 : 1.0);

    const pPost = remap(t, 0.56, 1.0);
    const fov =
      pPost < 0.16
        ? lerp(42, 54, easeOutCubic(pPost / 0.16))
        : lerp(54, 42, easeOutCubic((pPost - 0.16) / 0.84));
    s.camPos
      .copy(attackerMesh.position)
      .addScaledVector(s.glideDir, lerp(1.85, 2.2, pPost))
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
