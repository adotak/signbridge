/**
 * Turns signs in signing order into a natural sentence: "i doctor need" -> "I need a doctor."
 *
 * Only small grammar words (a, the, is, to, my...) are added, and only when the pattern is clear.
 * Anything else returns null, and the caller shows the signs in the order they were made: a clumsy
 * sentence is better than a fluent one the signer never said.
 */
/** A lookup without inherited names, so that a sign called "constructor" can't match. */
const table = <T>(entries: Record<string, T>): Record<string, T> =>
  Object.assign(Object.create(null) as Record<string, T>, entries);
const set = (words: string) => new Set(words.split(/\s*,\s*/));

interface Person {
  subject: string;
  object: string;
  own: string;
  be: string;
  was: string;
}
const I: Person = { subject: "I", object: "me", own: "my", be: "am", was: "was" };
const YOU: Person = { subject: "you", object: "you", own: "your", be: "are", was: "were" };
const WE: Person = { subject: "we", object: "us", own: "our", be: "are", was: "were" };
const HE: Person = { subject: "he", object: "him", own: "his", be: "is", was: "was" };
const SHE: Person = { subject: "she", object: "her", own: "her", be: "is", was: "was" };
const IT: Person = { subject: "it", object: "it", own: "its", be: "is", was: "was" };
const THAT: Person = { subject: "that", object: "that", own: "its", be: "is", was: "was" };
const THEY: Person = { subject: "they", object: "them", own: "their", be: "are", was: "were" };
const PERSON: Record<string, Person> = table({
  i: I,
  me: I,
  you: YOU,
  we: WE,
  us: WE,
  he: HE,
  him: HE,
  she: SHE,
  it: IT,
  this: { ...THAT, subject: "this", object: "this" },
  that: THAT,
  they: THEY,
  them: THEY,
});
const OWN: Record<string, Person> = table({
  mine: I,
  my: I,
  your: YOU,
  our: WE,
  his: HE,
  her: SHE,
  their: THEY,
});

const QUESTION = set("what, where, who, whom, when, why, how");
/** Signed-Urdu helpers. They set the tense or carry nothing in English. */
const HELPER = set("is, am, are, does, has, have, by, of, to, ing, was, were, will");
const TIME = set(
  "today, tomorrow, yesterday, now, right now, again, always, day after tomorrow, at night",
);
/** Sign gloss -> verb and, where the object needs one, its preposition. */
const VERB: Record<string, [string, string?]> = table({
  need: ["need"],
  necessary: ["need"],
  want: ["want"],
  desire: ["want"],
  help: ["help"],
  give: ["give"],
  go: ["go", "to"],
  come: ["come", "to"],
  see: ["see"],
  play: ["play"],
  work: ["work", "at"],
  wait: ["wait", "for"],
  walk: ["walk", "to"],
  find: ["find"],
  search: ["look", "for"],
  use: ["use"],
  forgive: ["forgive"],
  make: ["make"],
  start: ["start"],
  hate: ["hate"],
  admire: ["like"],
  like: ["like"],
  love: ["love"],
  eat: ["eat"],
  drink: ["drink"],
  read: ["read"],
  write: ["write"],
  buy: ["buy"],
  take: ["take"],
  call: ["call"],
  know: ["know"],
  understand: ["understand"],
  learn: ["learn"],
  live: ["live", "in"],
  sleep: ["sleep", "at"],
});
/** Sign gloss -> how someone is. */
const STATE: Record<string, string> = table(
  Object.fromEntries(
    (
      "ill, unwell, weak, angry, upset, unhappy, embarrassed, anxious, calm, safe, busy, lazy, good, " +
      "beautiful, hot, wrong, true, difficult, easy, famous, wise, free, responsible, stubborn, " +
      "sick, tired, hungry, thirsty, happy, sad, afraid, fine, deaf, new, far, near, spoiled, " +
      "interesting, necessary, closed, important, sorry, ready, late"
    )
      .split(", ")
      .map((w) => [w, w]),
  ),
);
Object.assign(STATE, {
  happiness: "happy",
  anger: "angry",
  worry: "worried",
  thirst: "thirsty",
  ache: "in pain",
  "heart broken": "heartbroken",
  unoccupied: "free",
});
const KIN = set(
  "mother, father, papa, brother, sister, son, daughter, wife, husband, uncle, aunt, grandfather, " +
    "grandmother, friend, family, teacher, baby, child",
);
/** After "I" or "you" these usually mean "my ..." or "your ...". */
const OWNED = set("name, house, home, age, address, phone, job, identity card, birthday");
const PROFESSION = set(
  "doctor, teacher, student, farmer, lawyer, judge, laborer, solider, police man, servant, " +
    "security guard, poet, principal, patient",
);
const PLACE = set(
  "hospital, school, bank, market, mosque, office, library, university, college, shop, station, " +
    "railway station, airport, bus stop, hotel, restaurant, garden, village, city, post office, " +
    "washroom, stadium, zoo, museum, factory, hostel, classroom, staffroom, river, mountain, sea",
);
const NAMED = set(
  "pakistan, afghanistan, america, australia, balochistan, bangladesh, chakwal, china, dubai, " +
    "england, faisalabad, gujarat, gujranwala, india, iran, iraq, islamabad, japan, jhelum, " +
    "khyber pakhtunkhwa, kuwait, lahore, multan, murree, peshawar, punjab, rawalpindi, sahiwal, " +
    "sargodha, saudi arabia, sheikhupura, sialkot, sindh, turkey, karachi, quetta, swat, allah, " +
    "english, urdu, islamiat, monday, tuesday, wednesday, thursday, friday, saturday, sunday",
);
/** Things you can have one of, besides places and people. */
const COUNTED = set(
  "ambulance, book, pen, pencil, bag, bus, car, van, rickshaw, chair, table, bottle, camera, " +
    "calculator, photo, newspaper, notebook, diary, eraser, sharpener, shirt, scarf, uniform, " +
    "motorcycle, train, ticket, flower, tree, apple, banana, mango, egg, orange, burger, samosa, " +
    "biscuit, cake, cat, dog, goat, cow, horse, chicken, movie, story, meeting, loan, promise, " +
    "suggestion, complaint, question, word, result, dream, joke, phone, interpreter, person",
);
const PRETTY: Record<string, string> = table({
  papa: "father",
  "police man": "policeman",
  solider: "soldier",
});

const isNoun = (w: string) =>
  !(w in PERSON) &&
  !(w in OWN) &&
  !QUESTION.has(w) &&
  !HELPER.has(w) &&
  !TIME.has(w) &&
  !(w in VERB) &&
  !(w in STATE) &&
  w !== "no" &&
  w !== "not" &&
  w !== "and";
const capital = (w: string) => w.replace(/\b[a-z]/g, (c) => c.toUpperCase());
const plain = (w: string) => (NAMED.has(w) ? capital(w) : (PRETTY[w] ?? w));

/** A noun with "a" or "the" where English needs it. */
function noun(w: string, how: "some" | "known"): string {
  const text = plain(w);
  if (NAMED.has(w) || (w === "school" && how === "known")) return text;
  if (PLACE.has(w)) return `${how === "known" ? "the" : article(text)} ${text}`;
  if (PROFESSION.has(w) || COUNTED.has(w) || w === "friend" || w === "house")
    return `${how === "known" ? "the" : article(text)} ${text}`;
  return text;
}
const article = (w: string) => (/^[aeio]|^um/.test(w) ? "an" : "a");
/** he helps, she goes, it watches */
const third = (v: string) =>
  /(s|sh|ch|x|o)$/.test(v) ? `${v}es` : /[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ies` : `${v}s`;
const finish = (s: string, end: string) => s[0]!.toUpperCase() + s.slice(1) + end;

interface Subject {
  text: string;
  person: Person;
}

/** `words` are lower-case sign glosses. Letters that were spelled come as one capitalised word. */
export function englishSentence(words: readonly string[]): string | null {
  const past = words.some((w) => w === "was" || w === "were");
  const future = words.includes("will");
  const going = words.includes("ing");
  let rest = words.filter((w) => !HELPER.has(w));
  const times = rest.filter((w) => TIME.has(w));
  rest = rest.filter((w) => !TIME.has(w));
  const asks = rest.filter((w) => QUESTION.has(w));
  rest = rest.filter((w) => !QUESTION.has(w));
  const negative = rest.includes("no") || rest.includes("not");
  rest = rest.filter((w) => w !== "no" && w !== "not");
  if (asks.length > 1 || times.length > 1 || rest.includes("and") || rest.length > 5) return null;
  const ask = asks[0];
  const tail = times[0] ? ` ${times[0]}` : "";

  // Who or what the sentence is about.
  let subject: Subject | null = null;
  const [first, second] = rest;
  const later = rest.slice(2);
  const owner = first === undefined ? undefined : (OWN[first] ?? PERSON[first]);
  const belongs =
    second !== undefined &&
    (OWNED.has(second) || KIN.has(second)) &&
    // "I mother help" is about me; "I mother ill" is about my mother.
    (first! in OWN || !later.some((w) => w in VERB));
  if (owner && belongs) {
    subject = { text: `${owner.own} ${plain(second)}`, person: IT };
    rest = later;
  } else if (first !== undefined && first in PERSON) {
    subject = { text: owner!.subject, person: owner! };
    rest = rest.slice(1);
  } else if (first !== undefined && first in OWN && second !== undefined && isNoun(second)) {
    subject = { text: `${owner!.own} ${plain(second)}`, person: IT };
    rest = later;
  } else if (first !== undefined && isNoun(first) && (second !== undefined || ask)) {
    subject = { text: KIN.has(first) ? plain(first) : noun(first, "known"), person: IT };
    rest = rest.slice(1);
  }

  const verbs = rest.filter((w) => w in VERB);
  const states = rest.filter((w) => w in STATE && !(w in VERB));
  const nouns = rest.filter(isNoun);
  const people = rest.filter((w) => w in PERSON);
  if (verbs.length + states.length > 1 || people.length > 1) return null;
  const known = verbs.length + states.length + nouns.length + people.length;
  if (known !== rest.length) return null;
  const be = subject && (past ? subject.person.was : subject.person.be);

  // Requests without a subject: "help me", "help".
  if (!subject) {
    if (!ask && verbs.length === 1 && nouns.length === 0 && people.length === 1 && !negative) {
      return finish(`${VERB[verbs[0]!]![0]} ${PERSON[people[0]!]!.object}${tail}`, ".");
    }
    return null;
  }

  if (verbs.length === 1) {
    const [verb, prep] = VERB[verbs[0]!]!;
    if (nouns.length > 1 || (nouns.length && people.length && verb !== "give")) return null;
    const target = nouns[0];
    let object = "";
    if (target === "house" && /^(go|come|walk)$/.test(verb)) object = " home";
    else if (target !== undefined) {
      const place = PLACE.has(target) || NAMED.has(target) || target === "house";
      const link = prep && (place || prep === "for") ? ` ${prep}` : "";
      if (prep && !link) return null;
      object = `${link} ${KIN.has(target) ? plain(target) : noun(target, place && prep ? "known" : "some")}`;
    }
    if (people.length) {
      const whom = PERSON[people[0]!]!.object;
      object = verb === "give" ? ` ${whom}${object}` : `${prep ? ` ${prep}` : ""} ${whom}`;
    }
    const single = subject.person.be === "is";
    if (ask) {
      if (ask === "who" || ask === "whom") return null;
      if (ask === "what" && target !== undefined) return null;
      if (going)
        return finish(`${ask} ${be} ${subject.text} ${participle(verb)}${object}${tail}`, "?");
      const aux = future ? "will" : past ? "did" : single ? "does" : "do";
      const not = negative ? " not" : "";
      return finish(`${ask} ${aux} ${subject.text}${not} ${verb}${object}${tail}`, "?");
    }
    if (going) {
      return finish(
        `${subject.text} ${be}${negative ? " not" : ""} ${participle(verb)}${object}${tail}`,
        ".",
      );
    }
    if (future) {
      return finish(`${subject.text} will${negative ? " not" : ""} ${verb}${object}${tail}`, ".");
    }
    if (past) return null; // English past forms would claim more than was signed
    if (negative) {
      return finish(`${subject.text} ${single ? "does" : "do"} not ${verb}${object}${tail}`, ".");
    }
    return finish(`${subject.text} ${single ? third(verb) : verb}${object}${tail}`, ".");
  }

  if (people.length || nouns.length > 1 || (nouns.length && states.length)) return null;
  const not = negative ? " not" : "";
  const is = future ? `will${not} be` : `${be}${not}`;
  if (ask) {
    if (nouns.length) return null;
    if (states.length) {
      if (ask !== "why" && ask !== "how") return null;
      return finish(`${ask} ${be} ${subject.text}${not} ${STATE[states[0]!]}${tail}`, "?");
    }
    return finish(`${ask === "whom" ? "who" : ask} ${be} ${subject.text}${tail}`, "?");
  }
  if (states.length) return finish(`${subject.text} ${is} ${STATE[states[0]!]}${tail}`, ".");
  const what = nouns[0];
  if (what === undefined) return null;
  if (PLACE.has(what)) {
    if (subject.text === "this" || subject.text === "that" || subject.text === "it")
      return finish(`${subject.text} ${is} ${noun(what, "some")}${tail}`, ".");
    return finish(`${subject.text} ${is} at ${noun(what, "known")}${tail}`, ".");
  }
  if (what === "house" && subject.person !== IT)
    return finish(`${subject.text} ${is} at home${tail}`, ".");
  if (/ name$/.test(subject.text)) return finish(`${subject.text} ${is} ${plain(what)}`, ".");
  if (NAMED.has(what)) return finish(`${subject.text} ${is} in ${plain(what)}${tail}`, ".");
  if (PROFESSION.has(what) || /^(this|that|it)$/.test(subject.text))
    return finish(`${subject.text} ${is} ${noun(what, "some")}${tail}`, ".");
  return null;
}

function participle(v: string): string {
  if (/[^aeiou]e$/.test(v)) return `${v.slice(0, -1)}ing`;
  return `${v}ing`;
}

// ------------------------------------------------------------------ Urdu

/** Words after "I" and "you" that mean "my ..." and "your ...", with their grammatical gender. */
const URDU_OWNED: Record<string, "m" | "f"> = table({
  نام: "m",
  گھر: "m",
  عمر: "f",
  ایڈریس: "m",
  ماں: "f",
  امی: "f",
  باپ: "m",
  ابو: "m",
  بھائی: "m",
  بہن: "f",
  بیٹا: "m",
  بیٹی: "f",
  شوہر: "m",
  بیوی: "f",
  دوست: "m",
  خاندان: "m",
  استاد: "m",
});
const URDU_MY: Record<string, { m: string; f: string }> = {
  میں: { m: "میرا", f: "میری" },
  آپ: { m: "آپ کا", f: "آپ کی" },
  تم: { m: "تمہارا", f: "تمہاری" },
  ہم: { m: "ہمارا", f: "ہماری" },
};
const URDU_TO: Record<string, string> = { میں: "مجھے", آپ: "آپ کو", تم: "تمہیں", ہم: "ہمیں" };
const URDU_BE: Record<string, string> = table({ میں: "ہوں", آپ: "ہیں", تم: "ہو", ہم: "ہیں" });
const URDU_NEED = /^(ضرورت|ضروری|چاہیے|چاہئے)$/;
const URDU_ASK = /^(کیا|کون|کہاں|کب|کیسا|کیسی|کیسے)$/;
const URDU_STATE =
  /^(بیمار|کمزور|ناراض|پریشان|اداس|خوش|مصروف|سست|اچھا|خوبصورت|ٹھیک|گرم|غلط|سچ|مشکل|آسان|مشہور|آزاد|سلامت|بےچین|فارغ|تیار|دور|نزدیک)$/;

/** Urdu keeps the order signers use; it mostly lacks the closing "is" and "my" / "to me" forms. */
export function urduSentence(signed: readonly string[]): string | null {
  // "آپ کا نام" and "آپ نام" mean the same here.
  const words = signed.filter(
    (w, i) => !(i === 1 && /^(کا|کی|کے)$/.test(w) && signed[0]! in URDU_BE),
  );
  if (words.length < 2 || words.some((w) => /^(ہوں|ہیں|ہے|ہو|تھا|تھی|تھے)$/.test(w))) return null;
  const [who, second] = words as [string, string];
  const last = words[words.length - 1]!;
  const middle = words.slice(1, -1);
  const pronoun = who in URDU_BE;

  if (pronoun && URDU_NEED.test(last) && middle.length === 1) {
    return `${URDU_TO[who]} ${middle[0]} کی ضرورت ہے۔`;
  }
  if (pronoun && words.length === 2 && last === "مدد") {
    return who === "میں" ? "میری مدد کریں۔" : null;
  }
  let subject = who;
  let rest = words.slice(1);
  let be = URDU_BE[who] ?? "ہے";
  if (pronoun && second in URDU_OWNED && words.length > 2) {
    const gender = URDU_OWNED[second]!;
    subject = `${URDU_MY[who]![gender]} ${second}`;
    rest = words.slice(2);
    be = "ہے";
  }
  if (rest.length === 0 || rest.length > 2) return null;
  const negative = rest.includes("نہیں");
  const said = rest.filter((w) => w !== "نہیں");
  if (said.length !== 1) return null;
  if (URDU_ASK.test(said[0]!)) return negative ? null : `${subject} ${said[0]} ${be}؟`;
  if (!URDU_STATE.test(said[0]!)) return null;
  return `${subject} ${said[0]} ${negative ? "نہیں " : ""}${be}۔`;
}
