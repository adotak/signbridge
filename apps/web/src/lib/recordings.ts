/**
 * Recordings made on the "Record signs" page. They stay in this browser until someone downloads
 * them; nothing is uploaded. The consent choices travel inside the file with the recordings.
 */
import type { BodyFrame, Point3 } from "@signbridge/avatar";
import { zip } from "./zip";

/** Change this when the wording of the consent form changes. */
export const CONSENT_VERSION = "2026-12-30";
export const TAKES = 5;

export const AGE_GROUPS = ["18-29", "30-44", "45-59", "60+"] as const;
export const REGIONS = [
  "kp",
  "punjab",
  "sindh",
  "balochistan",
  "islamabad",
  "gb",
  "ajk",
  "other",
] as const;

export interface Session {
  format: "signbridge-recordings-1";
  sign_language: "PSL";
  participant: {
    code: string;
    age_group: (typeof AGE_GROUPS)[number];
    region: (typeof REGIONS)[number];
    hand: "right" | "left";
  };
  consent: {
    form: string;
    adult_and_explained: true;
    positions: true;
    video: boolean;
    share_positions: boolean;
    share_video: boolean;
  };
}

/** Everyday words. Those marked * are missing from the dictionary, so any recording adds them. */
export const WORDS: readonly (readonly [en: string, ur: string])[] = [
  ["hello", "سلام"], // *
  ["thank you", "شکریہ"], // *
  ["please", "برائے مہربانی"], // *
  ["sorry", "معذرت"], // *
  ["yes", "ہاں"], // *
  ["no", "نہیں"],
  ["i", "میں"],
  ["you", "آپ"],
  ["we", "ہم"],
  ["name", "نام"],
  ["what", "کیا"],
  ["where", "کہاں"], // *
  ["who", "کون"],
  ["when", "کب"],
  ["why", "کیوں"], // *
  ["how", "کیسا"],
  ["need", "ضرورت"], // *
  ["want", "چاہیے"], // *
  ["help", "مدد"],
  ["doctor", "ڈاکٹر"],
  ["hospital", "ہسپتال"],
  ["medicine", "دوا"],
  ["ill", "بیمار"],
  ["pain", "درد"],
  ["emergency", "ایمرجنسی"],
  ["washroom", "واش روم"],
  ["water", "پانی"], // *
  ["eat", "کھانا"], // *
  ["drink", "پینا"], // *
  ["tea", "چائے"],
  ["sleep", "سونا"], // *
  ["stop", "رکو"], // *
  ["go", "جاؤ"],
  ["come", "آؤ"],
  ["give", "دو"],
  ["wait", "انتظار"],
  ["mother", "ماں"],
  ["father", "باپ"],
  ["brother", "بھائی"],
  ["sister", "بہن"],
  ["friend", "دوست"],
  ["house", "گھر"],
  ["school", "اسکول"],
  ["work", "کام"],
  ["money", "پیسے"], // *
  ["phone", "فون"], // *
  ["today", "آج"],
  ["tomorrow", "کل"],
  ["good", "اچھا"],
  ["understand", "سمجھنا"], // *
];

export interface Take {
  id: string;
  word: string;
  ur: string;
  /** Picture width / height. */
  aspect: number;
  frames: { t: number; frame: BodyFrame }[];
  video?: Blob | undefined;
}

const slug = (w: string) => w.replace(/[^a-z0-9]+/gi, "-");
export const takeId = (code: string, word: string, n: number) => `${code}_${slug(word)}_${n}`;

const round = (points: readonly Point3[]) =>
  points.map((p) => p.map((v) => Math.round(v * 1e4) / 1e4));

/** Positions only: 33 body points and 21 per hand. Faces are not measured on this page. */
export function takeJson(take: Take): string {
  const hand = (h: BodyFrame["left"]) => h && { image: round(h.image), world: round(h.world) };
  return JSON.stringify({
    word: take.word,
    ur: take.ur,
    aspect: Math.round(take.aspect * 1e4) / 1e4,
    frames: take.frames.map(({ t, frame }) => ({
      t: Math.round(t),
      pose: round(frame.pose),
      poseWorld: round(frame.poseWorld),
      left: hand(frame.left),
      right: hand(frame.right),
    })),
  });
}

export async function pack(session: Session, takes: Take[]): Promise<Blob> {
  const text = (s: string) => new TextEncoder().encode(s);
  const files = [{ name: "session.json", data: text(JSON.stringify(session, null, 2)) }];
  for (const take of takes) {
    files.push({ name: `takes/${take.id}.json`, data: text(takeJson(take)) });
    if (take.video && session.consent.video) {
      const ext = take.video.type.includes("mp4") ? "mp4" : "webm";
      files.push({
        name: `video/${take.id}.${ext}`,
        data: new Uint8Array(await take.video.arrayBuffer()),
      });
    }
  }
  return zip(files);
}

// ------------------------------------------------------------------ storage in this browser

const DB = "signbridge-recordings";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("takes", { keyPath: "id" });
      req.result.createObjectStore("session");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (takes: IDBObjectStore, session: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(["takes", "session"], mode);
      const req = work(tx.objectStore("takes"), tx.objectStore("session"));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const saveSession = (s: Session) => run("readwrite", (_, session) => session.put(s, "now"));
export const readSession = () =>
  run<Session>("readonly", (_, session) => session.get("now") as IDBRequest<Session>);
export const saveTake = (t: Take) => run("readwrite", (takes) => takes.put(t));
export const deleteTake = (id: string) => run("readwrite", (takes) => void takes.delete(id));
export const readTakes = () =>
  run<Take[]>("readonly", (takes) => takes.getAll() as IDBRequest<Take[]>).then((t) => t ?? []);
export const deleteEverything = () =>
  run("readwrite", (takes, session) => {
    takes.clear();
    session.clear();
  });
