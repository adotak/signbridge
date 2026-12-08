/**
 * Quick phrases & emergency cards (Section 4.2 #13).
 * Works 100% offline; supports English, Urdu, Pashto, and WhatsApp/SMS share intents.
 */

export interface QuickPhrase {
  id: string;
  emergency: boolean;
  glosses: string[];
  text: {
    en: string;
    ur: string;
    ps: string;
  };
}

export const QUICK_PHRASES: QuickPhrase[] = [
  {
    id: "qp_deaf",
    emergency: false,
    glosses: ["ME", "DEAF"],
    text: {
      en: "I am Deaf. Please speak clearly or type here.",
      ur: "میں بہرا/بہری ہوں۔ برائے مہربانی واضح بولیں یا یہاں لکھیں۔",
      ps: "زه کوڼ/کڼه یم. مهرباني وکړئ روښانه وغږېږئ یا دلته ولیکئ.",
    },
  },
  {
    id: "qp_ambulance",
    emergency: true,
    glosses: ["EMERGENCY", "CALL", "AMBULANCE"],
    text: {
      en: "EMERGENCY: Please call an ambulance!",
      ur: "ہنگامی صورتحال: برائے مہربانی ایمبولینس بلائیں!",
      ps: "بیړنی حالت: مهرباني وکړئ امبولانس وغواړئ!",
    },
  },
  {
    id: "qp_hospital",
    emergency: true,
    glosses: ["HOSPITAL", "WHERE"],
    text: {
      en: "Where is the nearest hospital?",
      ur: "قریب ترین ہسپتال کہاں ہے؟",
      ps: "تر ټولو نږدې روغتون چیرته دی؟",
    },
  },
  {
    id: "qp_interpreter",
    emergency: false,
    glosses: ["ME", "NEED", "INTERPRETER"],
    text: {
      en: "I need a certified sign language interpreter.",
      ur: "مجھے اشاروں کی زبان کا مستند ترجمان چاہیے۔",
      ps: "زه د اشارو ژبې تصدیق شوي ژباړونکي ته اړتیا لرم.",
    },
  },
];

export function buildEmergencyShareUrl(
  phrase: QuickPhrase,
  lang: "en" | "ur" | "ps" = "en",
): string {
  const msg = encodeURIComponent(phrase.text[lang]);
  return `https://wa.me/?text=${msg}`;
}
