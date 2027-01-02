// A transcript or a quick typist leaves out apostrophes, and a clinic shortens words. The rules
// read the full words. Every letter remembers where it stood, so that quotes stay true.

const FULL: Array<[RegExp, (m: RegExpExecArray) => string]> = [
  [/\b(has|have|had|is|was|were|are|does|did|do|could|would|should|ca|wo)nt\b/gi, (m) => `${m[1]}n't`],
  [/\b(she|he|they|it|that|there)(s|re|ve)(?= (?:is|a|an|been|had|got|had|limping|using|taking|having|still|not|no|never|only|just|also|swollen|stiff|sore|worse|better|some|trying|tried|able|unable|doing|in|on|here|hard|pretty|really|very|been|from|out|bruising|swelling)\b)/gi, (m) => `${m[1]}'${m[2]}`],
  [/\bsurgs\b/gi, () => "surgeries"],
  [/\bsurg\b(?:\.(?= (?:hx|history)\b))?/gi, () => "surgery"],
  [/\b(pre|post)[- ]?operative\b/gi, (m) => `${m[1]}-op`],
  [/\bbilat\b\.?/gi, () => "bilateral"],
  [/\bw\/ ?(?=(?:o|out)\b)/gi, () => "w/"],
  [/\bre:? (?=(?:prior|previous|any|a|the|if|hx)\b)/gi, () => "about "],
  [/\bx[- ]?ray(?:ed|ing)\b/gi, () => "did an x-ray of"],
  [/\bprob(?=\b(?! (?:with|w)\b))/gi, () => "probably"],
  [/\bwt\b(?= ?-?bear)/gi, () => "weight"],
  [/(?<=\bbear(?:ing)? )wt\b/gi, () => "weight"],
  [/\b(?:uncertain|not certain|isn't certain)\b/gi, () => "unsure"],
  [/\blat\b\.?(?! (?:pulls?|stretch))/gi, () => "lateral"],
  [/\bshld?r\b/gi, () => "shoulder"],
  [/\bgh\b(?= (?:joint|dislocation|subluxation|pain))/gi, () => "shoulder"],
  [/\bmed\b(?= (?:pain|side|aspect|joint|knee|ankle|elbow))/gi, () => "medial"],
  // "Sx" is surgery in "no prior sx" and symptoms in "no leg sx"
  [/(?<=\b(?:neck|leg|arm|hand|radicular|neuro|neurologic|bowel|bladder|assoc|associated|other|b\/b) )sx\b/gi, () => "symptoms"],
  [/\bprobs\b/gi, () => "problems"],
  [/\bmod\b(?= (?:relief|help|pain|swelling))/gi, () => "moderate"],
  [/\bmin\b\.?(?= (?:relief|help|pain|swelling))/gi, () => "minimal"],
  [/\bsl\b\.?(?= (?:relief|help|better))/gi, () => "slight"],
  [/\bsig\b\.?(?= (?:relief|help|improvement))/gi, () => "significant"],
  [/\bimpr\b\.?/gi, () => "improvement"],
  [/\b(?:incr|inc'd|incr'd)\b\.?/gi, () => "increased"],
  [/\binjs\b/gi, () => "injuries"],
  [/\b(?:ther ?ex)\b/gi, () => "home exercises"],
];

export interface Spelled {
  text: string;
  at: (i: number, end?: boolean) => number; // the place in the original
}
export function spellOut(original: string): Spelled {
  let text = original;
  let map = Array.from({ length: original.length + 1 }, (_, i) => i);
  for (const [pattern, full] of FULL) {
    let out = "";
    const next: number[] = [];
    let done = 0;
    const copy = (to: number) => {
      for (let i = done; i < to; i++) next.push(map[i]);
      out += text.slice(done, to);
      done = to;
    };
    for (const m of text.matchAll(pattern)) {
      copy(m.index);
      const word = full(m as RegExpExecArray);
      // Each new letter points into the old word.
      for (let i = 0; i < word.length; i++) next.push(map[m.index + Math.min(i, m[0].length - 1)]);
      out += word;
      done = m.index + m[0].length;
    }
    copy(text.length);
    next.push(map[text.length]);
    [text, map] = [out, next];
  }
  return { text, at: (i, end) => (end && i > 0 ? map[i - 1] + 1 : map[i]) };
}
