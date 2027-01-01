import { marksFor, saidOnMap, sideOf, unclearTravel, unfelt, writeMarkers } from "./body/markers";
import { INFORMANTS, join, lower } from "./preview";
import { eitherOf, optionOf, placeOf, type Question } from "./questions";
import { regionOf } from "./regions";
import type { Answer, Concern, Visit, When } from "./types";
import { answerIn, conflictsIn, lacksSide, limbReports, needsRelation, openQuestions, ownerOf, questionsIn } from "./visit";
import { describeWhen } from "./when";

// The history of the present illness, written from the recorded answers. Fixed sentence
// patterns put them in the order and the terms of a chart. A question without an answer is
// left out of the text and listed beside it, so a gap never reads as a no. Nothing here comes
// from the chart.

export interface Sentence {
  text: string;
  from: string[]; // the answers it states, as "concern:question"
}

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const the = (c: Concern) => placeOf(c);

// "left knee", "bilateral knee", "knee (side not recorded)"
function nameOf(c: Concern): string {
  const noun = c.area ?? regionOf(c.region).noun;
  const side = c.side === "both" ? "bilateral " : c.side ? `${c.side} ` : "";
  return `${side}${noun}${lacksSide(c) ? " (side not recorded)" : ""}`;
}
function complaintOf(c: Concern, hurts: boolean): string {
  if (c.region === "other" && !c.area) return `${hurts ? "pain" : "a concern"} in an area not named${c.side ? `, on ${c.side === "both" ? "both sides" : `the ${c.side} side`}` : ""}`;
  const many = /s$|^feet$/.test(c.area ?? "");
  if (many) return `${hurts ? "pain" : "a concern"} in ${the(c)}`;
  return hurts ? `${nameOf(c)} pain` : `a ${nameOf(c)} concern`;
}

const on = (when: When): string => {
  if (when.kind === "ago") return describeWhen(when).replace(/, (number not given)$/, " ($1)");
  if (when.kind === "span") return describeWhen(when);
  return `${when.date.length === 10 ? "on" : "in"} ${describeWhen(when)}`;
};

// What a question was about, after "unsure" and "declined to say".
function matterOf(q: Question, c: Concern): string {
  const limb = regionOf(c.region).limb;
  const limbs = limb && { leg: "legs", foot: "feet", arm: "arms", hand: "hands" }[limb];
  const MATTER: Record<string, string> = {
    mechanism: "what happened",
    details: "how the injury happened",
    "since-surgery": "whether there was a new injury since the surgery",
    "injury-date": "when the injury happened",
    onset: "when symptoms started",
    "worse-side": "which side is worse",
    spots: "where it hurts",
    symptoms: "whether there are other symptoms",
    limits: "what is difficult to do",
    travels: `whether pain radiates down the ${limbs}`,
    sensation: `whether there is numbness or tingling${limbs ? ` in the ${limbs}` : ""}`,
    treatments: "what was tried",
    response: "whether treatment helped",
    prior: `whether there were prior problems or injuries of ${the(c)}`,
    surgery: `whether there was prior surgery on ${the(c)}`,
    "surgery-date": "when the surgery was",
    seen: "whether this was evaluated elsewhere",
    "seen-date": "when the outside evaluation was",
    imaging: `whether images of ${the(c)} were taken`,
    records: "whether a report or disc was brought",
    told: "what the outside evaluation found",
  };
  return MATTER[q.id] ?? q.topic;
}

const IMAGES: Record<string, string> = { xray: "an X-ray", mri: "an MRI", ct: "a CT scan" };
const RELIEF: Record<string, string> = {
  good: "with good relief",
  some: "with some relief",
  minimal: "with minimal relief",
  "no-relief": "without relief",
  worse: "which made it worse",
};

export function writeHpi(visit: Visit): Sentence[][] {
  const ordered = [...visit.concerns].sort((a, b) => Number(b.id === visit.primary) - Number(a.id === visit.primary));
  const several = ordered.length > 1;

  // One paragraph for each event, so a shared injury is told once.
  const events = new Map<string, Concern[]>();
  for (const c of ordered) {
    const id = ownerOf(visit, c, "event").id;
    events.set(id, [...(events.get(id) ?? []), c]);
  }
  // One leg, asked about for the knee and for the low back, is written about once: where the most
  // was said, or else where it was said first.
  const limbs = ordered.flatMap((c) => limbReports(visit).filter((r) => r.concern === c.id && r.option));
  const sayer = (concern: string, question: string) => {
    const own = limbs.find((r) => r.concern === concern && r.question === question);
    const alike = limbs.filter((r) => own && r.question === own.question && r.denied === own.denied && r.limb === own.limb);
    const wide = own && (alike.find((r) => r.sides.length > 1) ?? alike.find((r) => r.sides[0] === own.sides[0]));
    const covered = alike.filter((r) => r !== wide && r.sides.every((s) => wide!.sides.includes(s)));
    return { here: !own || wide === own, others: wide === own ? covered : [] };
  };
  const told = new Map<string, Concern>(); // whose care has been described already

  const paragraphs = [...events.values()].map((group, at) => {
    const out: Sentence[] = [];
    const say = (text: string, ...from: string[]) => out.push({ text: `${capital(text)}${/[.]$/.test(text) ? "" : "."}`, from });
    const views = group.map((c) => {
      const questions = questionsIn(visit, c);
      const find = (id: string) => questions.find((q) => q.id === id);
      const any = (id: string): Answer | undefined => {
        const q = find(id);
        return q && answerIn(visit, c, q);
      };
      return {
        c,
        any,
        // Unsure and declined are said in their own sentences, so patterns see only the rest.
        a: (id: string) => {
          const answer = any(id);
          return answer && ["answered", "denied"].includes(answer.state) ? answer : undefined;
        },
        key: (id: string) => `${ownerOf(visit, c, find(id)?.group).id}:${id}`,
        words: (id: string, list: "picks" | "denied" = "picks") =>
          (any(id)?.[list] ?? []).map((o) => {
            const option = optionOf(find(id)!, o);
            return option.hpi ?? (list === "denied" ? lower(option.label) : lower(option.text ?? option.label));
          }),
        questions,
      };
    });
    type View = (typeof views)[number];
    const many = views.length > 1;
    const has = (v: View, id: string, option: string) => Boolean(v.a(id)?.picks.includes(option));
    const hurts = (v: View) => {
      const spots = v.a("spots");
      if (marksFor(v.c, "spots").length) return true;
      return Boolean(spots && (spots.picks.length || spots.words) && !spots.picks.includes("no-pain"));
    };

    // What the patient said beside a choice, and what they could not or would not answer.
    // Words that hold for several concerns are said once.
    const quoted = new Set<string>();
    const quote = (v: View, ids: string[]) => {
      for (const id of ids) {
        const answer = v.any(id);
        const key = v.key(id);
        if (!answer || quoted.has(key)) continue;
        const q = v.questions.find((x) => x.id === id)!;
        const matter = matterOf(q, v.c);
        const ofMany = many && !q.group && !matter.includes(the(v.c)) ? ` (${nameOf(v.c)})` : "";
        if (answer.state === "unsure") say(`Unsure ${matter}${ofMany}`, key);
        if (answer.state === "declined") say(`Declined to say ${matter}${ofMany}`, key);
        if (answer.words) say(id === "told" ? `Recalls being told: “${answer.words}”` : `Asked ${matter}${ofMany}: “${answer.words}”`, key);
        quoted.add(key);
      }
    };

    // ---- Why they are here, and what happened
    const [lead] = views;
    const mechanism = lead.a("mechanism")?.picks[0];
    const injury = mechanism && lead.questions.some((q) => q.id === "injury-date");
    const date = lead.a("injury-date")?.when;
    const onset = lead.a("onset")?.when;
    const from = views.filter((v) => v.any("spots")).map((v) => v.key("spots"));
    for (const v of views) from.push(...marksFor(v.c, "spots").map((m) => `${v.c.id}:map-${m.id}`));
    let opening = `the patient ${at ? "also " : ""}presents with ${join(
      views.map((v) => complaintOf(v.c, hurts(v)) + (several && visit.primary ? (v.c.id === visit.primary ? " (primary)" : " (secondary)") : "")),
    )}`;
    if (injury) {
      const details = lead.a("details")?.picks ?? [];
      const what = mechanism === "fall" && details.includes("tripped") ? "a trip and fall" : lead.words("mechanism")[0];
      opening += ` after ${[what, ...lead.words("details").filter((_, i) => details[i] !== "tripped")].join(" ")}`;
      from.push(lead.key("mechanism"));
      if (lead.a("details")) from.push(lead.key("details"));
    } else if (mechanism === "after-surgery") {
      opening += " after surgery";
      from.push(lead.key("mechanism"));
    }
    if (date) {
      opening += ` ${on(date)}`;
      from.push(lead.key("injury-date"));
    }
    const told1 = !injury && !many && onset; // otherwise each concern says when it began
    if (told1) {
      opening += `, with symptom onset ${on(onset)}`;
      from.push(lead.key("onset"));
    }
    say(opening, ...from);
    if (mechanism && !injury && mechanism !== "after-surgery")
      say(optionOf(lead.questions.find((q) => q.id === "mechanism")!, mechanism).text!, lead.key("mechanism"));
    if (lead.a("since-surgery")?.picks.length)
      say(lead.words("since-surgery")[0], lead.key("since-surgery"));
    if (group.some((c) => c.separate)) say("Reported as a separate problem");
    quote(lead, ["mechanism", "details", "since-surgery", "injury-date"]);

    // ---- Each concern: where, what else, what it stops
    for (const v of views) {
      const { c, a } = v;
      const at = many ? ` at ${the(c)}` : "";
      const began = a("onset")?.when;
      if (began && !told1) say(`${many ? `${nameOf(c)} symptoms` : "symptoms"} began ${on(began)}`, v.key("onset"));
      const side = a("worse-side")?.picks[0];
      if (side) say(side === "worse-same" ? "both sides are about the same" : `the ${side.slice(6)} side is worse`, v.key("worse-side"));

      // Where they point comes first, and what it says already is not said again.
      const marks = writeMarkers(c);
      const drawn = saidOnMap(c);
      const said = (question: string, option: string) => drawn.some((d) => d.question === question && d.option === option);
      // "Down the left leg" is said already by a marker that travels there.
      const mapped = (["travels", "sensation"] as const).flatMap((question) => {
        const report = limbs.find((r) => r.concern === c.id && r.question === question && !r.denied);
        const on = marksFor(c, question);
        return report && report.sides.every((side) => on.some((m) => sideOf(m) === side)) ? [{ question, ids: on.map((m) => m.id) }] : [];
      });
      for (const { text, ids } of marks)
        say(
          text,
          ...ids.map((id) => `${c.id}:map-${id}`),
          ...drawn.filter((d) => ids.includes(d.id) && a(d.question)?.picks.includes(d.option)).map((d) => v.key(d.question)),
          ...mapped.filter((x) => x.ids.some((id) => ids.includes(id))).map((x) => v.key(x.question)),
        );
      const shown = new Set(marksFor(c, "spots").map((m) => m.side));
      const unshown = c.side === "both" && shown.size === 1 ? (shown.has("left") ? "right" : "left") : undefined;
      const spots = (a("spots")?.picks ?? []).filter((id) => id !== "no-pain" && !said("spots", id) && !(id === "one-spot" && shown.size && !unshown));
      const noPain = has(v, "spots", "no-pain");
      // Beside a marker on one of two knees, it is said that the buttons were about both.
      const pain = c.side === "both" && marks.length ? `the pain in ${the(c)}` : many ? `the ${nameOf(c)} pain` : "the pain";
      const where = spots.includes("all-over") ? " is diffuse" : spots.some((id) => id !== "one-spot") ? ` is located at ${placesIn(v.words("spots").filter((_, i) => spots.includes(a("spots")!.picks[i])))}` : "";
      const symptoms = v.words("symptoms").filter((_, i) => !said("symptoms", v.any("symptoms")!.picks[i]));
      const limits = has(v, "limits", "no-limits") ? [] : v.words("limits");
      const hard = limits.length ? `difficulty ${join(limits)}` : "";
      const along = limits.length > 1 && symptoms.length ? `${join(symptoms)}, and ${hard}` : join([...symptoms, ...(hard ? [hard] : [])]);
      const used = [...(symptoms.length ? [v.key("symptoms")] : []), ...(hard ? [v.key("limits")] : [])];
      if (hurts(v) && spots.length) {
        const vague = spots.includes("one-spot");
        // What else was said is about both, and only the place on the other one is missing.
        if (vague && unshown) {
          if (along) say(`${many ? `for ${the(c)}, reports` : "reports"} ${along}`, ...used);
          say(`the exact location of the pain on the ${unshown} side was not recorded`, v.key("spots"));
        } else if (!vague && shown.size && c.side !== "both") say(`${many ? `${nameOf(c)} ` : ""}pain is also ${spots.includes("all-over") ? "described as diffuse" : where.replace(" is located", "reported")}${along && `, with ${along}`}`, v.key("spots"), ...used);
        else if (!vague) say(`${pain}${where}${along && `, with ${along}`}`, v.key("spots"), ...used);
        else if (along) say(`${pain} is associated with ${along}; exact location not recorded`, v.key("spots"), ...used);
        else say(`the exact location of ${pain} was not recorded`, v.key("spots"));
      } else if (along) say(`${many ? `for ${the(c)}, reports` : "reports"} ${along}`, ...used);

      const travels = a("travels")?.picks[0];
      const felt = a("sensation")?.picks[0];
      const once = (question: string) => sayer(c.id, question);
      const keys = (question: string) => [v.key(question), ...once(question).others.map((r) => `${r.concern}:${question}`)];
      const open = (question: string) => once(question).here && !mapped.some((x) => x.question === question);
      if (travels && !travels.startsWith("none-") && open("travels")) say(`the pain radiates down ${limbIn(travels)}`, ...keys("travels"));
      if (felt && !felt.startsWith("none-") && open("sensation")) say(`reports numbness or tingling in ${felt === "there" ? (many ? the(c) : "the area") : limbIn(felt)}`, ...keys("sensation"));

      // A no that something else contradicts is never written as if it were settled.
      const clashing = (question: string, option?: string) =>
        [c.id, ...once(question).others.map((r) => r.concern)].some((id) =>
          conflictsIn(visit, visit.concerns.find((x) => x.id === id)!).some((x) => x.question === question && x.denial && (x.denial === true || x.denial === option)),
        );
      const no: Array<{ text: string; from: string[]; open: boolean }> = [];
      const deny = (text: string, question: string, clash = clashing(question)) => no.push({ text: `denies ${text}`, from: keys(question), open: clash });
      if (noPain) deny(`pain${at}`, "spots");
      const absent = a("symptoms")?.denied ?? [];
      for (const clash of [false, true]) {
        const words = v.words("symptoms", "denied").filter((_, i) => clashing("symptoms", absent[i]) === clash);
        if (absent.length && words.length) deny(`${join(words, "or")}${at}`, "symptoms", clash);
      }
      if (has(v, "limits", "no-limits")) deny(`difficulty with activities${many ? ` because of ${the(c)}` : ""}`, "limits");
      if (a("limits")?.denied?.length) deny(`difficulty ${join(v.words("limits", "denied"), "or")}${many ? ` because of ${the(c)}` : ""}`, "limits");
      if (travels?.startsWith("none-") && once("travels").here) deny(`pain radiating down ${limbIn(travels)}`, "travels");
      if (felt?.startsWith("none-") && once("sensation").here) deny(`numbness or tingling in ${felt === "none-there" ? (many ? the(c) : "the area") : limbIn(felt)}`, "sensation");
      for (const unsettled of [false, true]) {
        const part = no.filter((n) => n.open === unsettled);
        if (part.length) say(`${unsettled ? "answers conflict and need to be clarified: " : ""}${part.map((n) => n.text).join("; ")}`, ...part.flatMap((n) => n.from));
      }
      quote(v, ["onset", "worse-side", "spots", "symptoms", "limits", "travels", "sensation"]);
    }

    // ---- Treatment and outside evaluation, once for all the concerns that share them
    const cares = new Map<string, View[]>();
    for (const v of views) {
      const id = ownerOf(visit, v.c, "care").id;
      cares.set(id, [...(cares.get(id) ?? []), v]);
    }
    for (const [owner, sharers] of cares) {
      const [v] = sharers;
      const whom = join(sharers.map((x) => the(x.c)));
      const prefix = cares.size > 1 ? `for ${whom}, ` : "";
      const before = told.get(owner);
      const given = ["treatments", "seen"].some((id) => v.any(id));
      if (before) {
        if (given) say(`${prefix}treatment and outside evaluation are the same as for ${the(before)}`);
      } else {
        if (given) told.set(owner, v.c);
        const treatments = v.a("treatments");
        const response = v.a("response");
        const from = [v.key("treatments"), ...(response ? [v.key("response")] : [])];
        const names = v.words("treatments");
        const relief = (id: string) => RELIEF[id] ?? "";
        if (treatments?.picks.includes("nothing")) say(`${prefix}has not tried any treatment`, v.key("treatments"));
        else if (names.length && response?.each)
          say(
            `${prefix}has tried ${join(
              treatments!.picks.map((id, i) => {
                const own = response.each![id];
                return `${names[i]} (${own ? relief(own).replace(/^with |^which /, "").replace("without", "no") : "response not asked"})`;
              }),
            )}`,
            ...from,
          );
        else if (names.length) {
          const how = response?.picks[0];
          say(`${prefix}has tried ${join(names)}${how ? `${how === "worse" ? ", " : " "}${relief(how)}` : ""}`, ...from);
        } else if (response?.picks[0]) say(`${prefix}reports treatment ${relief(response.picks[0])}`, ...from);
        quote(v, ["treatments", "response"]);

        const seen = v.a("seen");
        const seenOn = v.a("seen-date")?.when;
        const place = seen?.picks[0];
        if (place === "not-seen") say(`${prefix}denies outside evaluation for this`, v.key("seen"));
        else if (place) say(`${prefix}reports evaluation at ${v.words("seen")[0]}${seenOn ? ` ${on(seenOn)}` : ""}`, v.key("seen"), ...(seenOn ? [v.key("seen-date")] : []));
        else if (seenOn) say(`${prefix}reports an outside evaluation ${on(seenOn)}`, v.key("seen-date"));
        quote(v, ["seen", "seen-date"]);
      }
      for (const s of sharers) {
        const images = s.a("imaging")?.picks ?? [];
        if (images.includes("no-imaging")) say(`reports that no images of ${eitherOf(s.c)} were taken`, s.key("imaging"));
        else if (images.length) say(`reports that ${join(images.map((i) => IMAGES[i]))} of ${the(s.c)} ${images.length > 1 ? "were" : "was"} taken`, s.key("imaging"));
        quote(s, ["imaging"]);
      }
      if (!before) {
        const records = v.a("records")?.picks ?? [];
        if (records.length)
          say(records.includes("nothing-here") ? "brought neither a report nor a disc today" : `brought ${join(records.map((r) => (r === "disc" ? "a disc" : "a report")))} today`, v.key("records"));
        quote(v, ["records", "told"]);
      }
    }

    // ---- History of the same place, and anything else
    for (const v of views) {
      const { c, a } = v;
      const prior = a("prior");
      const none = has(v, "prior", "none-prior");
      const noSurgery = has(v, "surgery", "no-surgery");
      if (none && noSurgery) say(`denies prior problems, injuries or surgery involving ${eitherOf(c)}`, v.key("prior"), v.key("surgery"));
      else if (none) say(`denies prior problems or injuries involving ${eitherOf(c)}`, v.key("prior"));
      else if (prior) {
        const kinds = (list: string[] | undefined) => (list ?? []).map((id) => (id === "prior-injury" ? "a prior injury" : "a prior problem"));
        const yes = kinds(prior.picks);
        const no = kinds(prior.denied);
        const parts = [yes.length && `reports ${join(yes)} involving ${the(c)}`, no.length && `denies ${join(no, "or")} involving ${eitherOf(c)}`].filter(Boolean);
        if (parts.length) say(parts.join("; "), v.key("prior"));
      }
      if (noSurgery && !none) say(`denies prior surgery on ${eitherOf(c)}`, v.key("surgery"));
      if (has(v, "surgery", "had-surgery")) {
        const day = a("surgery-date")?.when;
        say(`reports prior surgery on ${the(c)}${day ? ` ${on(day)}` : ""}`, v.key("surgery"), ...(day ? [v.key("surgery-date")] : []));
      }
      quote(v, ["prior", "surgery", "surgery-date"]);
      for (const n of c.notes) say(`also recorded${several ? ` for ${the(c)}` : ""}: “${n.text}”`);
    }
    return out;
  });
  if (visit.informant && paragraphs.length)
    paragraphs.at(-1)!.push({ text: `History given by ${INFORMANTS[visit.informant]}.`, from: [] });
  return paragraphs;
}

// "the medial and lateral aspects and the groin"
function placesIn(words: string[]): string {
  const aspects = words.filter((w) => w.endsWith(" aspect")).map((w) => w.slice(0, -7));
  const others = words.filter((w) => !w.endsWith(" aspect")).map((w) => `the ${w}`);
  return join([...(aspects.length ? [`the ${join(aspects)} aspect${aspects.length > 1 ? "s" : ""}`] : []), ...others]);
}

// The body side is in the ID of the answer, so it stays what was said even if the side of the
// concern is corrected later.
function limbIn(id: string): string {
  const [first, ...rest] = id.replace(/^none-/, "").split("-");
  const limb = rest.join(" ");
  return first === "both" ? `both ${limb}` : first === "either" ? `either ${limb}` : `the ${first} ${limb}`;
}

export const hpiText = (paragraphs: Sentence[][]): string =>
  paragraphs.map((p) => p.map((s) => s.text).join(" ")).join("\n\n");

export interface Hpi {
  text: string; // what is shown: staff wording if there is any, else the generated text
  generated: string;
  edited: boolean;
  added: string[]; // sentences the answers gained since the edit
  dropped: string[]; // sentences they no longer support
}

// An edit is wording, never an answer. When answers change after it, the edit stays as it was
// written and what differs is listed, because neither text may silently replace the other.
export function hpiOf(visit: Visit): Hpi {
  const paragraphs = writeHpi(visit);
  const generated = hpiText(paragraphs);
  if (!visit.hpi || !visit.concerns.length) return { text: generated, generated, edited: false, added: [], dropped: [] };
  const now = traces(visit);
  const { text, from } = visit.hpi;
  return {
    text,
    generated,
    edited: true,
    added: beyond(now, from).map(textOf),
    dropped: beyond(from, now).map(textOf),
  };
}

// Each sentence with the answers it states, so that equal words about two concerns stay two.
const traces = (visit: Visit) => writeHpi(visit).flat().map((s) => `${s.from.join(" ")}|${s.text}`);
const textOf = (trace: string) => trace.slice(trace.indexOf("|") + 1);
const concernsOf = (trace: string) => trace.slice(0, trace.indexOf("|")).split(" ").map((key) => key.split(":")[0]);
// The same words about the same concern are the same statement, also if another answer now says
// it. Counted, because two concerns can share a sentence and lose it one at a time.
function beyond(list: string[], other: string[]): string[] {
  const left = [...other];
  const take = (at: number) => at >= 0 && left.splice(at, 1).length > 0;
  const rest = list.filter((s) => !take(left.indexOf(s)));
  return rest.filter((s) => !take(left.findIndex((o) => textOf(o) === textOf(s) && concernsOf(o).some((c) => concernsOf(s).includes(c)))));
}

export function editHpi(visit: Visit, text: string): Visit {
  const { hpi } = visit;
  // Until the text is really changed there is no edit, so opening the editor leaves no trace.
  if (!hpi && text === hpiText(writeHpi(visit))) return visit;
  return { ...visit, hpi: { text, from: hpi?.from ?? traces(visit) } };
}
export function resetHpi(visit: Visit): Visit {
  const rest = { ...visit };
  delete rest.hpi;
  return rest;
}
// Someone read the changes and kept their own wording.
export const keepHpi = (visit: Visit): Visit =>
  visit.hpi ? { ...visit, hpi: { ...visit.hpi, from: traces(visit) } } : visit;

// What a provider would otherwise take for a no.
export const gapsIn = (visit: Visit): Array<{ concern: string; topics: string[] }> =>
  visit.concerns
    .map((c) => ({
      concern: the(c),
      topics: [...(lacksSide(c) ? ["which side"] : []), ...(unfelt(c).length ? ["what is felt at a place marked on the body map"] : []), ...(unclearTravel(c).length ? ["which symptom travels"] : []), ...(needsRelation(visit, c) ? ["whether it is related"] : []), ...openQuestions(visit, c).map((q) => q.topic)],
    }))
    .filter((g) => g.topics.length);

// The text to hand over, with what would otherwise be lost beside it. Chart differences come
// from the chart, so they stay in a line of their own and never in the history.
export function handoffText(visit: Visit, chart: string[]): string {
  const clashes = visit.concerns.flatMap((c) => conflictsIn(visit, c).map((x) => `${capital(the(c))}: ${x.text[0].toLowerCase()}${x.text.slice(1)}`));
  const gaps = gapsIn(visit).map((g) => `${g.concern}: ${g.topics.join(", ")}`);
  const { text, added, dropped } = hpiOf(visit);
  return [
    "HPI, simulated patient",
    text,
    added.length ? `Recorded after this text was edited. ${added.join(" ")}` : "",
    dropped.length ? `No longer recorded. ${dropped.join(" ")}` : "",
    gaps.length ? `Not asked. ${gaps.map(capital).join(". ")}.` : "",
    clashes.length ? `To clarify with the patient. ${clashes.join(" ")}` : "",
    chart.length ? `From the chart, not from today. ${chart.join(" ")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
