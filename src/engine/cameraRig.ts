import * as THREE from "three";
import type { PieceColor } from "@/types/chess";
import type { CameraRigAPI } from "@/types/kill";

export type CameraMode = "3d" | "2d";

export interface OrbitControlsLike {
  target: THREE.Vector3;
  enabled: boolean;
  update: () => void;
}

const POSE_3D_WHITE = new THREE.Vector3(0, 9.6, 10.6);
const POSE_3D_BLACK = new THREE.Vector3(0, 9.6, -10.6);
const POSE_2D_WHITE = new THREE.Vector3(0, 14.2, 0.01);
const POSE_2D_BLACK = new THREE.Vector3(0, 14.2, -0.01);
const ORIGIN = new THREE.Vector3(0, 0, 0);

const FOV_3D = 42;
const FOV_2D = 38;
export const REFERENCE_ASPECT = 1.36;

export function computeNarrowAspectFactor(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect >= REFERENCE_ASPECT) return 1;
  return Math.min(1.65, REFERENCE_ASPECT / Math.max(0.55, aspect));
}

/**
 * Ref-driven camera choreographer supporting:
 * - Sleek 3D angled perspective with constrained OrbitControls
 * - Serene flat 2D overhead top-down mode
 * - Dramatic cutscene swoop, physical multi-axis + roll shake, Dutch-tilt roll,
 *   instant decaying FOV slam punch, slow-mo timeScale & hit-stop freeze frames
 * - Smooth glide right back to the user's chosen 2D or 3D view after cutscenes
 */
export class CameraRigController {
  public readonly api: CameraRigAPI;

  private mode: CameraMode = "3d";
  private orientation: PieceColor = "w";
  private aspect = REFERENCE_ASPECT;
  private snapNextPose = false;

  // Cutscene override state
  private overrideActive = false;
  private hasPoseTarget = false;
  private readonly cutsceneTargetPos = new THREE.Vector3(0, 4, 5);
  private readonly cutsceneTargetLookAt = new THREE.Vector3(0, 0.4, 0);
  private cutsceneTargetFov = 44;
  private cutsceneTargetRoll = 0;

  // Smoothed live cutscene vectors (prevents sudden snapping on frame 1)
  private readonly livePos = new THREE.Vector3(0, 9.6, 10.6);
  private readonly liveLookAt = new THREE.Vector3(0, 0, 0);
  private liveFov = FOV_3D;
  private liveRoll = 0;

  // Resting / transition target
  private transitionActive = false;
  private readonly restPos = new THREE.Vector3().copy(POSE_3D_WHITE);
  private readonly restLookAt = new THREE.Vector3().copy(ORIGIN);
  private restFov = FOV_3D;

  // Juice: physical shake, FOV slam punch, time dilation, hit-stop
  private shakeIntensity = 0;
  private shakePhase = 0;
  private fovPunch = 0;
  private timeScale = 1.0;
  private userTimeScale = 1.0;
  private hitStopRemaining = 0;

  // Scratch vectors & quaternions (zero per-frame allocations)
  private readonly _shakeOffset = new THREE.Vector3();
  private readonly _finalPos = new THREE.Vector3();
  private readonly _dir = new THREE.Vector3();
  private readonly _forward = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _up = new THREE.Vector3();
  private readonly _worldUp = new THREE.Vector3(0, 1, 0);
  private readonly _axisZ = new THREE.Vector3(0, 0, 1);
  private readonly _rollQuat = new THREE.Quaternion();

  constructor() {
    this.api = {
      setCutscenePose: (pos: THREE.Vector3, lookAt: THREE.Vector3, fov?: number) => {
        this.cutsceneTargetPos.copy(pos);
        this.cutsceneTargetLookAt.copy(lookAt);
        if (typeof fov === "number" && Number.isFinite(fov)) {
          this.cutsceneTargetFov = THREE.MathUtils.clamp(fov, 22, 74);
        }
        this.hasPoseTarget = true;
        if (this.snapNextPose) {
          this.livePos.copy(this.cutsceneTargetPos);
          this.liveLookAt.copy(this.cutsceneTargetLookAt);
          this.liveFov = this.cutsceneTargetFov;
          this.snapNextPose = false;
        }
      },
      addShake: (intensity: number) => {
        if (!Number.isFinite(intensity) || intensity <= 0) return;
        const peak = Math.max(this.shakeIntensity, intensity);
        const stacked = peak + Math.min(this.shakeIntensity, intensity) * 0.22;
        this.shakeIntensity = Math.min(2.4, stacked);
      },
      setTimeScale: (scale: number) => {
        if (!Number.isFinite(scale)) return;
        this.timeScale = THREE.MathUtils.clamp(scale, 0.05, 3.0);
      },
      hitStop: (durationSec: number) => {
        if (!Number.isFinite(durationSec) || durationSec <= 0) return;
        this.hitStopRemaining = Math.max(
          this.hitStopRemaining,
          Math.min(0.45, durationSec)
        );
      },
      setRoll: (radians: number) => {
        if (!Number.isFinite(radians)) return;
        this.cutsceneTargetRoll = THREE.MathUtils.clamp(radians, -0.78, 0.78);
      },
      punchFov: (deltaDegrees: number) => {
        if (!Number.isFinite(deltaDegrees) || deltaDegrees === 0) return;
        this.fovPunch = THREE.MathUtils.clamp(
          this.fovPunch + deltaDegrees,
          -20,
          24
        );
      },
    };
  }

  public get isCutsceneActive(): boolean {
    return this.overrideActive;
  }

  public get currentTimeScale(): number {
    return this.timeScale;
  }

  public get currentUserTimeScale(): number {
    return this.userTimeScale;
  }

  public setUserTimeScale(scale: number): void {
    if (!Number.isFinite(scale)) return;
    this.userTimeScale = THREE.MathUtils.clamp(scale, 0.15, 1.5);
  }

  public getLiveLookAt(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.liveLookAt);
  }

  public setAspect(aspect: number): void {
    if (!Number.isFinite(aspect) || aspect <= 0.1) return;
    const prevAspect = this.aspect;
    this.aspect = aspect;
    this.computeDefaultPose(this.restPos, this.restLookAt);
    this.restFov = this.computeRestFov();
    if (!this.overrideActive && Math.abs(prevAspect - aspect) > 0.01) {
      this.transitionActive = true;
    }
  }

  public configureView(
    mode: CameraMode,
    orientation: PieceColor,
    triggerTransition = true
  ): void {
    this.mode = mode;
    this.orientation = orientation;
    this.computeDefaultPose(this.restPos, this.restLookAt);
    this.restFov = this.computeRestFov();
    if (triggerTransition && !this.overrideActive) {
      this.transitionActive = true;
    }
  }

  public applyRestPoseNow(
    camera: THREE.PerspectiveCamera,
    controls: OrbitControlsLike | null
  ): void {
    this.computeDefaultPose(this.restPos, this.restLookAt);
    this.restFov = this.computeRestFov();
    this.livePos.copy(this.restPos);
    this.liveLookAt.copy(this.restLookAt);
    this.liveFov = this.restFov;
    this.liveRoll = 0;
    camera.position.copy(this.restPos);
    camera.fov = this.restFov;
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.copy(this.restLookAt);
      controls.update();
    } else {
      camera.lookAt(this.restLookAt);
    }
    this.transitionActive = false;
  }

  public syncCurrentPose(
    camera: THREE.PerspectiveCamera,
    controls: OrbitControlsLike | null
  ): void {
    this.livePos.copy(camera.position);
    if (controls) {
      this.liveLookAt.copy(controls.target);
    } else {
      this.liveLookAt.set(0, 0, 0);
    }
    this.liveFov = camera.fov;
  }

  public requestReset(): void {
    this.computeDefaultPose(this.restPos, this.restLookAt);
    this.restFov = this.computeRestFov();
    if (!this.overrideActive) {
      this.transitionActive = true;
    }
  }

  public cancelTransition(): void {
    if (!this.overrideActive && this.mode === "3d") {
      this.transitionActive = false;
    }
  }

  public beginCutscene(
    camera: THREE.PerspectiveCamera,
    controls: OrbitControlsLike | null
  ): void {
    this.overrideActive = true;
    this.hasPoseTarget = false;
    this.snapNextPose = this.mode === "2d";
    this.transitionActive = false;
    this.shakeIntensity = 0;
    this.fovPunch = 0;
    this.cutsceneTargetRoll = 0;
    this.liveRoll = 0;
    this.timeScale = 1.0;
    this.userTimeScale = 1.0;
    this.hitStopRemaining = 0;

    this.livePos.copy(camera.position);
    if (controls) {
      this.liveLookAt.copy(controls.target);
      controls.enabled = false;
    } else {
      this.liveLookAt.set(0, 0, 0);
    }
    this.liveFov = camera.fov;

    // Seed cutscene target to current pose until animation calls setCutscenePose
    this.cutsceneTargetPos.copy(this.livePos);
    this.cutsceneTargetLookAt.copy(this.liveLookAt);
    this.cutsceneTargetFov = this.liveFov;
  }

  public endCutscene(controls: OrbitControlsLike | null): void {
    this.overrideActive = false;
    this.hasPoseTarget = false;
    this.snapNextPose = false;
    this.shakeIntensity = 0;
    this.cutsceneTargetRoll = 0;
    this.fovPunch = 0;
    this.timeScale = 1.0;
    this.userTimeScale = 1.0;
    this.hitStopRemaining = 0;

    // Smoothly glide right back to the user's chosen 2D or 3D view (and unwind any Dutch tilt to 0)
    this.computeDefaultPose(this.restPos, this.restLookAt);
    this.restFov = this.computeRestFov();
    this.transitionActive = true;

    if (controls) {
      controls.enabled = true;
    }
  }

  /**
   * Advances hit-stop and returns dilated dt for cutscene & VFX simulation.
   */
  public stepTiming(rawDt: number): { scaledDt: number; hitStopped: boolean } {
    const dt = Math.min(rawDt, 0.05);
    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - dt);
      return { scaledDt: 0, hitStopped: true };
    }
    return { scaledDt: dt * this.timeScale * this.userTimeScale, hitStopped: false };
  }

  public update(
    camera: THREE.PerspectiveCamera,
    controls: OrbitControlsLike | null,
    rawDt: number
  ): void {
    const dt = Math.min(rawDt, 0.05);

    if (this.overrideActive) {
      if (controls && controls.enabled) {
        controls.enabled = false;
      }

      // Snappy cinematic swoop even when launching from flat 2D overhead
      const damp = 1 - Math.exp(-10.5 * dt);
      if (this.hasPoseTarget) {
        this.livePos.lerp(this.cutsceneTargetPos, damp);
        this.liveLookAt.lerp(this.cutsceneTargetLookAt, damp);
        this.liveFov += (this.cutsceneTargetFov - this.liveFov) * damp;
      }

      // Smooth Dutch-tilt roll around the camera's view axis
      const rollDamp = 1 - Math.exp(-11.5 * dt);
      this.liveRoll += (this.cutsceneTargetRoll - this.liveRoll) * rollDamp;
      if (Math.abs(this.cutsceneTargetRoll) < 1e-4 && Math.abs(this.liveRoll) < 1e-4) {
        this.liveRoll = 0;
      }

      // Rapid exponential spring-back for instant FOV slam punches
      if (Math.abs(this.fovPunch) > 0.015) {
        this.fovPunch *= Math.exp(-14.0 * dt);
      } else {
        this.fovPunch = 0;
      }

      // Physical camera-local translational + rotational roll micro-shake
      this._shakeOffset.set(0, 0, 0);
      let shakeRoll = 0;
      if (this.shakeIntensity > 0.001) {
        this.shakePhase += dt * 66;
        const p = this.shakePhase;
        const amp = this.shakeIntensity * 0.28;

        // Multi-harmonic impulse: heavy low-mid punch + crisp high-frequency micro-rattle
        const sx = (Math.sin(p * 1.29) * 0.68 + Math.cos(p * 2.87) * 0.32) * amp;
        const sy = (Math.cos(p * 1.67 + 0.4) * 0.64 + Math.sin(p * 3.41) * 0.36) * amp * 0.88;
        const sz = Math.sin(p * 0.94 + 1.5) * amp * 0.48;

        // Compute camera-local right & up axes with zero allocations
        this._forward.subVectors(this.liveLookAt, this.livePos);
        if (this._forward.lengthSq() > 1e-6) {
          this._forward.normalize();
          this._right.crossVectors(this._forward, this._worldUp);
          if (this._right.lengthSq() < 1e-6) {
            this._right.set(1, 0, 0);
          } else {
            this._right.normalize();
          }
          this._up.crossVectors(this._right, this._forward).normalize();
        } else {
          this._right.set(1, 0, 0);
          this._up.set(0, 1, 0);
          this._forward.set(0, 0, -1);
        }

        this._shakeOffset
          .addScaledVector(this._right, sx)
          .addScaledVector(this._up, sy)
          .addScaledVector(this._forward, sz);

        shakeRoll =
          (Math.sin(p * 2.13) * 0.62 + Math.cos(p * 3.79 + 0.8) * 0.38) *
          this.shakeIntensity *
          0.055;

        this.shakeIntensity = Math.max(
          0,
          this.shakeIntensity * Math.exp(-7.6 * dt) - dt * 0.06
        );
      }

      const ratio = computeNarrowAspectFactor(camera.aspect || this.aspect);
      this._finalPos.copy(this.livePos);
      let compensatedFov = this.liveFov;
      if (ratio > 1) {
        const dollyScale = 1 + (ratio - 1) * 0.58;
        this._dir.subVectors(this.livePos, this.liveLookAt);
        this._finalPos.copy(this.liveLookAt).addScaledVector(this._dir, dollyScale);
        this._finalPos.y = Math.max(0.48, this._finalPos.y + (ratio - 1) * 0.42);
        const fovTanScale = ratio / dollyScale;
        const halfRad = THREE.MathUtils.degToRad(this.liveFov * 0.5);
        compensatedFov = THREE.MathUtils.radToDeg(
          2 * Math.atan(Math.tan(halfRad) * fovTanScale)
        );
      }

      this._finalPos.add(this._shakeOffset);
      camera.position.copy(this._finalPos);
      camera.lookAt(this.liveLookAt);

      const totalRoll = this.liveRoll + shakeRoll;
      if (Math.abs(totalRoll) > 1e-4) {
        this._rollQuat.setFromAxisAngle(this._axisZ, totalRoll);
        camera.quaternion.multiply(this._rollQuat);
      }

      const effectiveFov = THREE.MathUtils.clamp(
        compensatedFov + this.fovPunch,
        20,
        86
      );
      if (Math.abs(camera.fov - effectiveFov) > 0.02) {
        camera.fov = effectiveFov;
        camera.updateProjectionMatrix();
      }
      return;
    }

    // Normal mode (smooth return from cutscene, 2D/3D toggle, orientation flip, or reset)
    if (this.transitionActive) {
      const damp = 1 - Math.exp(-7.5 * dt);
      const smoothWithoutClamp = this.mode === "2d";

      if (smoothWithoutClamp && controls) {
        controls.enabled = false;
      }

      this.livePos.copy(camera.position).lerp(this.restPos, damp);
      this.liveLookAt.lerp(this.restLookAt, damp);
      this.liveFov = camera.fov + (this.restFov - camera.fov) * damp;
      this.liveRoll *= Math.exp(-10.0 * dt);
      if (Math.abs(this.liveRoll) < 0.0005) {
        this.liveRoll = 0;
      }

      camera.position.copy(this.livePos);

      if (controls && !smoothWithoutClamp) {
        controls.target.copy(this.liveLookAt);
        controls.update();
      } else {
        camera.lookAt(this.liveLookAt);
      }

      if (Math.abs(this.liveRoll) > 0.0005) {
        this._rollQuat.setFromAxisAngle(this._axisZ, this.liveRoll);
        camera.quaternion.multiply(this._rollQuat);
      }

      if (Math.abs(camera.fov - this.liveFov) > 0.02) {
        camera.fov = this.liveFov;
        camera.updateProjectionMatrix();
      }

      const posDist = camera.position.distanceToSquared(this.restPos);
      const tgtDist = this.liveLookAt.distanceToSquared(this.restLookAt);
      const fovDiff = Math.abs(camera.fov - this.restFov);
      const rollDiff = Math.abs(this.liveRoll);
      if (posDist < 0.0004 && tgtDist < 0.0004 && fovDiff < 0.05 && rollDiff < 0.001) {
        camera.position.copy(this.restPos);
        this.livePos.copy(this.restPos);
        this.liveLookAt.copy(this.restLookAt);
        this.liveRoll = 0;
        camera.fov = this.restFov;
        camera.updateProjectionMatrix();
        if (controls) {
          controls.target.copy(this.restLookAt);
          controls.enabled = true;
          controls.update();
        } else {
          camera.lookAt(this.restLookAt);
        }
        this.transitionActive = false;
      }
    }
  }

  private computeRestFov(): number {
    if (this.mode === "2d") return FOV_2D;
    const ratio = computeNarrowAspectFactor(this.aspect);
    return ratio > 1 ? Math.min(54, FOV_3D + (ratio - 1) * 10) : FOV_3D;
  }

  private computeDefaultPose(posOut: THREE.Vector3, lookOut: THREE.Vector3): void {
    lookOut.copy(ORIGIN);
    if (this.mode === "2d") {
      posOut.copy(this.orientation === "w" ? POSE_2D_WHITE : POSE_2D_BLACK);
    } else {
      posOut.copy(this.orientation === "w" ? POSE_3D_WHITE : POSE_3D_BLACK);
      const ratio = computeNarrowAspectFactor(this.aspect);
      if (ratio > 1) {
        const dolly = 1 + (ratio - 1) * 0.46;
        posOut.multiplyScalar(dolly);
        lookOut.set(
          0,
          0,
          (this.orientation === "w" ? 1 : -1) * (ratio - 1) * 1.05
        );
      }
    }
  }
}
