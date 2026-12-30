/** What the player and renderer need from an avatar, whatever it is made of. */
import type * as THREE from "three";
import type { HumanoidRig } from "./rig.js";

export interface AvatarAppearance {
  skinTone: string;
  outfit: string;
  /** Outline hands with a contrasting colour (Section 7.5 "hands highlight"). */
  highlightHands: boolean;
}

export interface FaceControls {
  /** -1 (furrow) .. 0 .. 1 (raise). Drives the "brows" NMS track. */
  setBrows(value: number): void;
  /** 0 closed .. 1 open. */
  setMouthOpen(value: number): void;
  /** Smile -1 (corners down) .. 1 (up); pucker 0 .. 1. */
  setMouth(smile: number, pucker: number): void;
  /** 0 open .. 1 closed. */
  setBlink(value: number): void;
}

export interface Avatar {
  rig: HumanoidRig;
  object: THREE.Object3D;
  face: FaceControls;
  setAppearance(a: Partial<AvatarAppearance>): void;
  dispose(): void;
}
