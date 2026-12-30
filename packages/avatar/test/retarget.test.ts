import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  armPose,
  buildRig,
  handRotation,
  retarget,
  sampleMotion,
  shoulderPosition,
  type BodyFrame,
  type Point3,
} from "../src/index.js";

/** A person facing the camera whose right hand is held, fingers up, at image position (x, y). */
function frame(x: number, y: number, raised = true): BodyFrame {
  const pose = Array.from({ length: 33 }, (): Point3 => [0.5, 0.3, 0]);
  const world = Array.from({ length: 33 }, (): Point3 => [0, -0.6, 0]);
  const put = (i: number, img: Point3, w: Point3) => {
    pose[i] = img;
    world[i] = w;
  };
  put(7, [0.55, 0.3, 0], [0.08, -0.6, 0]);
  put(8, [0.45, 0.3, 0], [-0.08, -0.6, 0]);
  put(0, [0.5, 0.32, 0], [0, -0.58, -0.1]);
  put(11, [0.65, 0.5, 0], [0.17, -0.45, 0]);
  put(12, [0.35, 0.5, 0], [-0.17, -0.45, 0]);
  put(14, [0.28, 0.75, 0], [-0.25, -0.2, 0]);
  put(16, [x, y, 0], [(x - 0.5) * 0.9, -0.3, -0.25]);
  const hand = Array.from({ length: 21 }, (_, i): Point3 => {
    if (i === 0) return [0, 0.08, 0];
    const finger = Math.floor((i - 1) / 4);
    return [(finger - 2) * -0.02, -0.02 * ((i - 1) % 4), 0];
  });
  return {
    pose,
    poseWorld: world,
    ...(raised
      ? {
          right: {
            image: hand.map(([hx, hy]): Point3 => [x + hx * 0.8, y + (hy - 0.08) * 0.8, 0]),
            world: hand,
          },
        }
      : {}),
  };
}

function wristOf(motion: NonNullable<ReturnType<typeof retarget>>, u: number, side = "right") {
  const rig = buildRig();
  sampleMotion(motion, u).forEach((q, name) => rig.bones.get(name)!.quaternion.copy(q));
  rig.root.updateMatrixWorld(true);
  return rig.bones.get(`${side}Hand`)!.getWorldPosition(new THREE.Vector3());
}

describe("arm placement", () => {
  it("puts the wrist where it is asked to", () => {
    const rig = buildRig();
    const target = shoulderPosition("left").add(new THREE.Vector3(-0.1, 0.05, 0.3));
    const hand = handRotation("left", new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0));
    armPose("left", target, new THREE.Vector3(0.4, 1, 0), hand).forEach((q, n) =>
      rig.bones.get(n)!.quaternion.copy(q),
    );
    rig.root.updateMatrixWorld(true);
    const bone = rig.bones.get("leftHand")!;
    expect(bone.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(1e-3);
    const fingers = new THREE.Vector3(1, 0, 0).applyQuaternion(
      bone.getWorldQuaternion(new THREE.Quaternion()),
    );
    expect(fingers.y).toBeCloseTo(1, 3);
  });
});

describe("retarget", () => {
  const opts = { fps: 25, aspect: 4 / 3 };

  it("follows the signer's hand across the body", () => {
    const clip = Array.from({ length: 30 }, (_, i) => frame(0.35 + 0.01 * i, 0.55));
    const m = retarget(clip, opts)!;
    expect(m.frames).toBeGreaterThan(10);
    expect(wristOf(m, 0.9).x - wristOf(m, 0.1).x).toBeGreaterThan(0.1);
    expect(wristOf(m, 0.5).z).toBeGreaterThan(0.05); // in front of the body, not inside it
  });

  it("keeps the unused arm down", () => {
    const m = retarget(
      Array.from({ length: 20 }, () => frame(0.4, 0.5)),
      opts,
    )!;
    expect(wristOf(m, 0.5, "left").y).toBeLessThan(wristOf(m, 0.5).y - 0.2);
  });

  it("bridges frames where tracking lost the hand", () => {
    const clip = Array.from({ length: 30 }, (_, i) => frame(0.4, 0.5, i % 5 !== 2));
    const m = retarget(clip, opts)!;
    const ys = Array.from({ length: 20 }, (_, i) => wristOf(m, i / 19).y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.02);
  });

  it("returns nothing when no hand was raised", () => {
    expect(
      retarget(
        Array.from({ length: 20 }, () => frame(0.4, 0.5, false)),
        opts,
      ),
    ).toBeNull();
  });
});
