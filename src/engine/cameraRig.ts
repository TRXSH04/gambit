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

/**
 * Ref-driven camera choreographer supporting:
 * - Sleek 3D angled perspective with constrained OrbitControls
 * - Serene flat 2D overhead top-down mode
 * - Dramatic cutscene swoop, shake, FOV punch, slow-mo timeScale & hit-stop freeze frames
 * - Smooth glide right back to the user's chosen 2D or 3D view after cutscenes
 */
export class CameraRigController {
  public readonly api: CameraRigAPI;

  private mode: CameraMode = "3d";
  private orientation: PieceColor = "w";

  // Cutscene override state
  private overrideActive = false;
  private hasPoseTarget = false;
  private readonly cutsceneTargetPos = new THREE.Vector3(0, 4, 5);
  private readonly cutsceneTargetLookAt = new THREE.Vector3(0, 0.4, 0);
  private cutsceneTargetFov = 44;

  // Smoothed live cutscene vectors (prevents sudden snapping on frame 1)
  private readonly livePos = new THREE.Vector3(0, 9.6, 10.6);
  private readonly liveLookAt = new THREE.Vector3(0, 0, 0);
  private liveFov = FOV_3D;

  // Resting / transition target
  private transitionActive = false;
  private readonly restPos = new THREE.Vector3().copy(POSE_3D_WHITE);
  private readonly restLookAt = new THREE.Vector3().copy(ORIGIN);
  private restFov = FOV_3D;

  // Juice: shake, time dilation, hit-stop
  private shakeIntensity = 0;
  private shakePhase = 0;
  private timeScale = 1.0;
  private hitStopRemaining = 0;

  // Scratch vectors (zero per-frame allocations)
  private readonly _shakeOffset = new THREE.Vector3();
  private readonly _finalPos = new THREE.Vector3();

  constructor() {
    this.api = {
      setCutscenePose: (pos: THREE.Vector3, lookAt: THREE.Vector3, fov?: number) => {
        this.cutsceneTargetPos.copy(pos);
        this.cutsceneTargetLookAt.copy(lookAt);
        if (typeof fov === "number" && Number.isFinite(fov)) {
          this.cutsceneTargetFov = THREE.MathUtils.clamp(fov, 22, 72);
        }
        this.hasPoseTarget = true;
      },
      addShake: (intensity: number) => {
        if (!Number.isFinite(intensity) || intensity <= 0) return;
        this.shakeIntensity = Math.min(1.8, Math.max(this.shakeIntensity, intensity));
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
    };
  }

  public get isCutsceneActive(): boolean {
    return this.overrideActive;
  }

  public get currentTimeScale(): number {
    return this.timeScale;
  }

  public configureView(
    mode: CameraMode,
    orientation: PieceColor,
    triggerTransition = true
  ): void {
    this.mode = mode;
    this.orientation = orientation;
    this.computeDefaultPose(this.restPos, this.restLookAt);
    this.restFov = mode === "2d" ? FOV_2D : FOV_3D;
    if (triggerTransition && !this.overrideActive) {
      this.transitionActive = true;
    }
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
    this.restFov = this.mode === "2d" ? FOV_2D : FOV_3D;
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
    this.transitionActive = false;
    this.shakeIntensity = 0;
    this.timeScale = 1.0;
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
    this.shakeIntensity = 0;
    this.timeScale = 1.0;
    this.hitStopRemaining = 0;

    // Smoothly glide right back to the user's chosen 2D or 3D view
    this.computeDefaultPose(this.restPos, this.restLookAt);
    this.restFov = this.mode === "2d" ? FOV_2D : FOV_3D;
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
    return { scaledDt: dt * this.timeScale, hitStopped: false };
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
      const damp = 1 - Math.exp(-9.5 * dt);
      if (this.hasPoseTarget) {
        this.livePos.lerp(this.cutsceneTargetPos, damp);
        this.liveLookAt.lerp(this.cutsceneTargetLookAt, damp);
        this.liveFov += (this.cutsceneTargetFov - this.liveFov) * damp;
      }

      // Apply decaying multi-axis camera shake
      this._shakeOffset.set(0, 0, 0);
      if (this.shakeIntensity > 0.001) {
        this.shakePhase += dt * 58;
        const amp = this.shakeIntensity * 0.24;
        this._shakeOffset.set(
          Math.sin(this.shakePhase * 1.31) * amp,
          Math.cos(this.shakePhase * 1.73) * amp * 0.85,
          Math.sin(this.shakePhase * 0.97 + 1.4) * amp
        );
        this.shakeIntensity = Math.max(0, this.shakeIntensity * Math.exp(-6.2 * dt) - dt * 0.08);
      }

      this._finalPos.copy(this.livePos).add(this._shakeOffset);
      camera.position.copy(this._finalPos);
      camera.lookAt(this.liveLookAt);

      if (Math.abs(camera.fov - this.liveFov) > 0.02) {
        camera.fov = this.liveFov;
        camera.updateProjectionMatrix();
      }
      return;
    }

    // Normal mode (smooth return from cutscene, 2D/3D toggle, orientation flip, or reset)
    if (this.transitionActive) {
      const damp = 1 - Math.exp(-7.0 * dt);
      const smoothWithoutClamp = this.mode === "2d";

      if (smoothWithoutClamp && controls) {
        controls.enabled = false;
      }

      this.livePos.copy(camera.position).lerp(this.restPos, damp);
      this.liveLookAt.lerp(this.restLookAt, damp);
      this.liveFov = camera.fov + (this.restFov - camera.fov) * damp;

      camera.position.copy(this.livePos);

      if (controls && !smoothWithoutClamp) {
        controls.target.copy(this.liveLookAt);
        controls.update();
      } else {
        camera.lookAt(this.liveLookAt);
      }

      if (Math.abs(camera.fov - this.liveFov) > 0.02) {
        camera.fov = this.liveFov;
        camera.updateProjectionMatrix();
      }

      const posDist = camera.position.distanceToSquared(this.restPos);
      const tgtDist = this.liveLookAt.distanceToSquared(this.restLookAt);
      const fovDiff = Math.abs(camera.fov - this.restFov);
      if (posDist < 0.0004 && tgtDist < 0.0004 && fovDiff < 0.05) {
        camera.position.copy(this.restPos);
        this.livePos.copy(this.restPos);
        this.liveLookAt.copy(this.restLookAt);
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

  private computeDefaultPose(posOut: THREE.Vector3, lookOut: THREE.Vector3): void {
    lookOut.copy(ORIGIN);
    if (this.mode === "2d") {
      posOut.copy(this.orientation === "w" ? POSE_2D_WHITE : POSE_2D_BLACK);
    } else {
      posOut.copy(this.orientation === "w" ? POSE_3D_WHITE : POSE_3D_BLACK);
    }
  }
}
