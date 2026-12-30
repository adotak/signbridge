/** Finger and side names, following the VRM 1.0 humanoid spec. */
export const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Little"] as const;
export type Finger = (typeof FINGERS)[number];
export type Side = "left" | "right";

/** VRM 1.0 finger segment names. Thumb uses Metacarpal/Proximal/Distal, others Proximal/Intermediate/Distal. */
export function fingerSegments(finger: Finger): readonly [string, string, string] {
  return finger === "Thumb"
    ? (["Metacarpal", "Proximal", "Distal"] as const)
    : (["Proximal", "Intermediate", "Distal"] as const);
}

export function fingerBoneNames(side: Side, finger: Finger): string[] {
  return fingerSegments(finger).map((seg) => `${side}${finger}${seg}`);
}
