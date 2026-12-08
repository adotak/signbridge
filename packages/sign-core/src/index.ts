export * from "./generated/signscript.js";
export * from "./fingerspelling.js";
export * from "./timeline.js";

export const SIGNSCRIPT_VERSION = "1.0" as const;

/** Mandatory limitation notice (Section 4.3). Shown wherever sign output is displayed. */
export const MACHINE_SIGN_DISCLAIMER =
  "Sign output is machine-generated and may contain mistakes. For medical, legal or emergency situations use a certified human interpreter.";
