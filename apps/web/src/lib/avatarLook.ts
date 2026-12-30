"use client";

/** Who signs and how they look. Remembered on this device and shared by every page. */
import { useSyncExternalStore } from "react";

export const SKINS = {
  light: "#f1c9a5",
  medium: "#c68c5c",
  tan: "#a86b3c",
  brown: "#7a4a26",
  dark: "#4b2e1a",
} as const;
export type Skin = keyof typeof SKINS;

/** `simple` is the light built-in figure, for old phones and slow connections. */
export const PEOPLE = ["bilal", "ayesha", "simple"] as const;
export type Person = (typeof PEOPLE)[number];

export interface AvatarLook {
  person: Person;
  skin: Skin;
  highlightHands: boolean;
}

export const DEFAULT_LOOK: AvatarLook = { person: "bilal", skin: "medium", highlightHands: false };

/** Address of a realistic signer's model; undefined means the simple figure. */
export const modelUrl = (person: Person): string | undefined =>
  person === "simple" ? undefined : `/avatars/${person}.glb`;

const KEY = "signbridge.avatar.v1";

function readLook(): AvatarLook {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<AvatarLook>;
    return {
      person: PEOPLE.includes(saved.person as Person) ? saved.person! : DEFAULT_LOOK.person,
      skin: saved.skin && saved.skin in SKINS ? saved.skin : DEFAULT_LOOK.skin,
      highlightHands: saved.highlightHands === true,
    };
  } catch {
    return DEFAULT_LOOK;
  }
}

let current: AvatarLook | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const snapshot = () => (current ??= readLook());

export function changeLook(change: Partial<AvatarLook>): void {
  current = { ...snapshot(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Private window: the choice lasts until the page closes.
  }
  listeners.forEach((fn) => fn());
}

/** `null` while rendering on the server, so the wrong model is never downloaded first. */
export const useAvatarLook = (): AvatarLook | null =>
  useSyncExternalStore(subscribe, snapshot, () => null);
