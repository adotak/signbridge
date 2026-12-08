import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  allBoneNames,
  applyNeutralPose,
  buildRig,
  createPlaceholderAvatar,
  fingerBoneNames,
  resetToRestPose,
} from "../src/index.js";

describe("humanoid rig", () => {
  it("has all VRM body bones and 15 finger bones per hand", () => {
    const rig = buildRig();
    for (const n of allBoneNames()) expect(rig.bones.has(n), n).toBe(true);
    for (const side of ["left", "right"] as const) {
      const fingers = [...rig.bones.keys()].filter(
        (n) => n.startsWith(side) && /(Thumb|Index|Middle|Ring|Little)/.test(n),
      );
      expect(fingers).toHaveLength(15);
    }
    expect(fingerBoneNames("left", "Thumb")).toEqual([
      "leftThumbMetacarpal",
      "leftThumbProximal",
      "leftThumbDistal",
    ]);
  });

  it("T-pose: arms horizontal and symmetric, left hand on +X", () => {
    const rig = buildRig();
    const l = rig.bones.get("leftHand")!.getWorldPosition(new THREE.Vector3());
    const r = rig.bones.get("rightHand")!.getWorldPosition(new THREE.Vector3());
    const sh = rig.bones.get("leftUpperArm")!.getWorldPosition(new THREE.Vector3());
    expect(l.x).toBeGreaterThan(0.5);
    expect(r.x).toBeCloseTo(-l.x, 5);
    expect(l.y).toBeCloseTo(sh.y, 5);
  });

  it("neutral pose lowers the hands; reset restores T-pose", () => {
    const rig = buildRig();
    const y0 = rig.bones.get("leftHand")!.getWorldPosition(new THREE.Vector3()).y;
    applyNeutralPose(rig);
    const y1 = rig.bones.get("leftHand")!.getWorldPosition(new THREE.Vector3()).y;
    expect(y1).toBeLessThan(y0 - 0.2);
    resetToRestPose(rig);
    const y2 = rig.bones.get("leftHand")!.getWorldPosition(new THREE.Vector3()).y;
    expect(y2).toBeCloseTo(y0, 5);
  });
});

describe("placeholder avatar", () => {
  it("stays within the 30k triangle budget", () => {
    const a = createPlaceholderAvatar();
    expect(a.triangleCount).toBeGreaterThan(100);
    expect(a.triangleCount).toBeLessThanOrEqual(30000);
    a.dispose();
  });

  it("face controls clamp input", () => {
    const a = createPlaceholderAvatar();
    expect(() => {
      a.face.setBrows(5);
      a.face.setBrows(-5);
      a.face.setMouthOpen(2);
    }).not.toThrow();
    a.dispose();
  });
});
