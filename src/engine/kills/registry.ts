import { ALL_KILL_IDS, type KillAnimationContext, type KillAnimationModule, type KillId } from "@/types/kill";

/**
 * Minimal safe fallback animation so an unknown or unregistered killId can never stall gameplay.
 */
const FALLBACK_ANIMATION: KillAnimationModule = {
  setup(ctx: KillAnimationContext) {
    ctx.state.impacted = false;
    ctx.state.camPos = new ctx.three.Vector3();
    ctx.state.lookPos = new ctx.three.Vector3();
    ctx.state.vel = new ctx.three.Vector3();
  },
  update(ctx: KillAnimationContext, t: number) {
    const camPos = ctx.state.camPos as InstanceType<typeof ctx.three.Vector3>;
    const lookPos = ctx.state.lookPos as InstanceType<typeof ctx.three.Vector3>;
    const vel = ctx.state.vel as InstanceType<typeof ctx.three.Vector3>;

    lookPos.lerpVectors(ctx.attackerStart, ctx.victimStart, 0.65);
    lookPos.y = 0.55;
    camPos.set(lookPos.x + 2.6, 2.4, lookPos.z + 3.2);
    ctx.camera.setCutscenePose(camPos, lookPos, 42);

    if (t < 0.5) {
      const u = t / 0.5;
      ctx.attackerMesh.position.lerpVectors(ctx.attackerStart, ctx.victimStart, u * u);
      ctx.attackerMesh.position.y = Math.sin(u * Math.PI) * 0.9;
    } else {
      ctx.attackerMesh.position.copy(ctx.victimStart);
      if (!ctx.state.impacted) {
        ctx.state.impacted = true;
        ctx.victimMesh.visible = false;
        ctx.camera.hitStop(0.08);
        ctx.camera.addShake(0.8);
        ctx.playSfx("explosion_big", 0.9);
        ctx.vfx.spawnRing(ctx.victimStart, "#ffffff", 0.2, 2.4, 0.5);
        for (let i = 0; i < 18; i++) {
          const ang = (i / 18) * Math.PI * 2;
          vel.set(Math.cos(ang) * 3.2, 2.5 + (i % 4) * 0.8, Math.sin(ang) * 3.2);
          ctx.vfx.spawnShard(ctx.victimStart, vel, "#d4d7de", 1.0, 1.1);
        }
      }
    }
  },
};

const loadedAnimations: Partial<Record<KillId, KillAnimationModule>> = {};
let packsLoaded = false;
let preloadPromise: Promise<void> | null = null;

export const KILL_ANIMATIONS: Record<KillId, KillAnimationModule> = ALL_KILL_IDS.reduce(
  (acc, id) => {
    acc[id] = FALLBACK_ANIMATION;
    return acc;
  },
  {} as Record<KillId, KillAnimationModule>
);

/**
 * Dynamically imports both kill animation packs once (cached singleton promise),
 * keeping the initial 3D bundle lean until idle or first capture cutscene.
 */
export function preloadKillPacks(): Promise<void> {
  if (packsLoaded) {
    return Promise.resolve();
  }
  if (!preloadPromise) {
    preloadPromise = Promise.all([import("./packA"), import("./packB")])
      .then(([modA, modB]) => {
        const combined: Partial<Record<KillId, KillAnimationModule>> = {
          ...modA.PACK_A_ANIMATIONS,
          ...modB.PACK_B_ANIMATIONS,
        };
        for (const id of ALL_KILL_IDS) {
          const anim = combined[id];
          if (anim) {
            loadedAnimations[id] = anim;
            KILL_ANIMATIONS[id] = anim;
          }
        }
        packsLoaded = true;
      })
      .catch((err) => {
        preloadPromise = null;
        console.error("[kills/registry] Failed to dynamically load kill packs:", err);
      });
  }
  return preloadPromise;
}

export function areKillPacksLoaded(): boolean {
  return packsLoaded;
}

export function isKillRegistered(killId: KillId): boolean {
  return Boolean(loadedAnimations[killId]);
}

export function getKillAnimation(killId: KillId): KillAnimationModule {
  return loadedAnimations[killId] ?? KILL_ANIMATIONS[killId] ?? FALLBACK_ANIMATION;
}
