/* eslint-disable */
// AUTO-GENERATED from schema/signscript.schema.json. Do not edit by hand.
// Run `pnpm gen:types` to regenerate.

/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "Token".
 */
export type Token = SignToken | FingerspellToken | NumberToken;
/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "NmsTrack".
 */
export type NmsTrack = "brows" | "head" | "eyes" | "mouth" | "shoulders" | "body";
/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "SentenceType".
 */
export type SentenceType =
  | "statement"
  | "yes_no_question"
  | "wh_question"
  | "negation"
  | "conditional"
  | "imperative"
  | "exclamation";

/**
 * Contract between the NLP/gloss service and the motion planner. Single source of truth: Pydantic models and TypeScript types are generated from this file.
 */
export interface SignScript {
  version: "1.0";
  /**
   * Sign language code, e.g. PSL, ASL, BSL, ISL.
   */
  sign_language: string;
  source: Source;
  segments: Segment[];
  rules_version?: string;
  model_version?: string;
}
/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "Source".
 */
export interface Source {
  /**
   * BCP-47 language of the source text, or 'auto'.
   */
  lang: string;
  text: string;
  t_start?: number;
  t_end?: number;
}
/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "Segment".
 */
export interface Segment {
  id: string;
  tokens: Token[];
  nms: NonManualSignal[];
  sentence_type: SentenceType;
  emotion?: Emotion;
  speaker_id?: string | null;
  source_text?: string;
}
/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "SignToken".
 */
export interface SignToken {
  type: "sign";
  gloss: string;
  sign_id?: string | null;
  /**
   * Recorded motion for this sign. Without one the word is fingerspelled.
   */
  clip_id?: string | null;
  /**
   * Length of the recording at normal speed.
   */
  duration_ms?: number;
  source_word?: string;
  confidence: number;
}
/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "FingerspellToken".
 */
export interface FingerspellToken {
  type: "fingerspell";
  text: string;
  source_word?: string;
  confidence: number;
}
/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "NumberToken".
 */
export interface NumberToken {
  type: "number";
  value: string;
  mode?: "cardinal" | "digits";
  source_word?: string;
  confidence: number;
}
/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "NonManualSignal".
 */
export interface NonManualSignal {
  track: NmsTrack;
  action: string;
  from_token: number;
  to_token: number;
  intensity?: number;
}
/**
 * This interface was referenced by `SignScript`'s JSON-Schema
 * via the `definition` "Emotion".
 */
export interface Emotion {
  label: "neutral" | "happy" | "sad" | "angry" | "surprised" | "fearful" | "urgent";
  intensity: number;
}
