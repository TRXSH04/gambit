import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  CameraRigController,
  REFERENCE_ASPECT,
  computeNarrowAspectFactor,
  type OrbitControlsLike,
} from "./cameraRig";

function createControls(): OrbitControlsLike {
  return {
    target: new THREE.Vector3(),
    enabled: true,
    update: () => {},
  };
}

function horizontalSpanAtDistance(
  fovDeg: number,
  aspect: number,
  distance: number
): number {
  const halfRad = THREE.MathUtils.degToRad(fovDeg * 0.5);
  return 2 * distance * Math.tan(halfRad) * aspect;
}

describe("computeNarrowAspectFactor", () => {
  it("returns 1 for reference or wider aspects and invalid values", () => {
    expect(computeNarrowAspectFactor(REFERENCE_ASPECT)).toBe(1);
    expect(computeNarrowAspectFactor(1.77)).toBe(1);
    expect(computeNarrowAspectFactor(Number.NaN)).toBe(1);
  });

  it("scales up for narrow/square viewports and clamps extreme ratios", () => {
    expect(computeNarrowAspectFactor(1.0)).toBeCloseTo(REFERENCE_ASPECT, 4);
    expect(computeNarrowAspectFactor(0.2)).toBe(1.65);
  });
});

describe("CameraRigController aspect framing & 2D→3D snap", () => {
  it("preserves exact desktop default pose and cutscene pose at aspect=1.4", () => {
    const rig = new CameraRigController();
    const cam = new THREE.PerspectiveCamera(42, 1.4, 0.1, 120);
    const controls = createControls();

    rig.setAspect(1.4);
    rig.configureView("3d", "w", false);
    rig.applyRestPoseNow(cam, controls);

    expect(cam.position.x).toBeCloseTo(0, 4);
    expect(cam.position.y).toBeCloseTo(9.6, 4);
    expect(cam.position.z).toBeCloseTo(10.6, 4);
    expect(controls.target.x).toBeCloseTo(0, 4);
    expect(controls.target.y).toBeCloseTo(0, 4);
    expect(controls.target.z).toBeCloseTo(0, 4);
    expect(cam.fov).toBeCloseTo(42, 4);

    // Cutscene pose stays untouched at desktop aspect
    const shotPos = new THREE.Vector3(3.0, 1.2, 2.5);
    const shotLook = new THREE.Vector3(0, 0.5, 0);
    rig.beginCutscene(cam, controls);
    rig.api.setCutscenePose(shotPos, shotLook, 44);
    for (let i = 0; i < 60; i++) {
      rig.update(cam, controls, 0.05);
    }

    expect(cam.position.distanceTo(shotPos)).toBeLessThan(0.01);
    expect(cam.fov).toBeCloseTo(44, 1);
  });

  it("widens and dollies cutscene framing on square mobile canvas and lifts ultra-low shots", () => {
    const shotPos = new THREE.Vector3(3.0, 0.4, 2.5);
    const shotLook = new THREE.Vector3(0, 0.5, 0);
    const baseDist = shotPos.distanceTo(shotLook);
    const desktopSpan = horizontalSpanAtDistance(44, REFERENCE_ASPECT, baseDist);

    const rig = new CameraRigController();
    const cam = new THREE.PerspectiveCamera(42, 1.0, 0.1, 120);
    const controls = createControls();

    rig.setAspect(1.0);
    rig.configureView("2d", "w", false);
    rig.applyRestPoseNow(cam, controls);

    rig.beginCutscene(cam, controls);
    rig.api.setCutscenePose(shotPos, shotLook, 44);
    rig.update(cam, controls, 0.016);

    const mobileDist = cam.position.distanceTo(shotLook);
    const mobileSpan = horizontalSpanAtDistance(cam.fov, 1.0, mobileDist);

    expect(mobileDist).toBeGreaterThan(baseDist);
    expect(cam.position.y).toBeGreaterThanOrEqual(0.48);
    expect(Math.abs(mobileSpan - desktopSpan) / desktopSpan).toBeLessThan(0.05);
  });

  it("pulls back idle 3D pose and shifts lookAt toward near pieces on square mobile viewport", () => {
    const rig = new CameraRigController();
    const cam = new THREE.PerspectiveCamera(42, 1.0, 0.1, 120);
    const controls = createControls();

    rig.setAspect(1.0);
    rig.configureView("3d", "w", false);
    rig.applyRestPoseNow(cam, controls);

    expect(cam.position.length()).toBeGreaterThan(Math.hypot(9.6, 10.6));
    expect(cam.fov).toBeGreaterThan(42);
    expect(controls.target.z).toBeGreaterThan(0);

    rig.configureView("3d", "b", false);
    rig.applyRestPoseNow(cam, controls);
    expect(controls.target.z).toBeLessThan(0);
  });

  it("snaps immediately on first cutscene pose when starting from 2D mode", () => {
    const rig = new CameraRigController();
    const cam = new THREE.PerspectiveCamera(38, 1.4, 0.1, 120);
    const controls = createControls();

    rig.setAspect(1.4);
    rig.configureView("2d", "w", false);
    rig.applyRestPoseNow(cam, controls);
    expect(cam.position.y).toBeCloseTo(14.2, 4);

    const shotPos = new THREE.Vector3(2.5, 1.5, 3.0);
    const shotLook = new THREE.Vector3(0, 0.6, 0);

    rig.beginCutscene(cam, controls);
    rig.api.setCutscenePose(shotPos, shotLook, 46);
    rig.update(cam, controls, 0.016);

    expect(cam.position.distanceTo(shotPos)).toBeLessThan(0.001);
    expect(cam.fov).toBeCloseTo(46, 2);
  });

  it("smoothly interpolates on first cutscene pose when starting from 3D mode", () => {
    const rig = new CameraRigController();
    const cam = new THREE.PerspectiveCamera(42, 1.4, 0.1, 120);
    const controls = createControls();

    rig.setAspect(1.4);
    rig.configureView("3d", "w", false);
    rig.applyRestPoseNow(cam, controls);

    const shotPos = new THREE.Vector3(2.5, 1.5, 3.0);
    const shotLook = new THREE.Vector3(0, 0.6, 0);

    rig.beginCutscene(cam, controls);
    rig.api.setCutscenePose(shotPos, shotLook, 46);
    rig.update(cam, controls, 0.016);

    // Should still be far from target and far from initial rest pose after 1 frame
    expect(cam.position.y).toBeLessThan(9.6);
    expect(cam.position.y).toBeGreaterThan(2.0);
  });

  it("applies userTimeScale in stepTiming and resets it on begin/end cutscene", () => {
    const rig = new CameraRigController();
    const cam = new THREE.PerspectiveCamera(42, 1.4, 0.1, 120);
    const controls = createControls();

    rig.beginCutscene(cam, controls);
    expect(rig.currentUserTimeScale).toBe(1.0);

    rig.setUserTimeScale(0.3);
    expect(rig.currentUserTimeScale).toBeCloseTo(0.3, 4);

    const step = rig.stepTiming(0.05);
    expect(step.hitStopped).toBe(false);
    expect(step.scaledDt).toBeCloseTo(0.015, 4);

    rig.endCutscene(controls);
    expect(rig.currentUserTimeScale).toBe(1.0);

    rig.setUserTimeScale(0.3);
    rig.beginCutscene(cam, controls);
    expect(rig.currentUserTimeScale).toBe(1.0);
  });
});
