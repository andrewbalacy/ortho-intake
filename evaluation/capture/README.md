# Evaluation set for natural language capture

Invented sentences about the 24 simulated patients, each with the answers a careful reader would take from it. No sentence comes from a real person or a real chart.

The expected answers were written by hand before the reader was run on them. They follow from the sentence alone, never from the patient's chart or the answer key in `data/simulation`.

| File | What it is for |
| --- | --- |
| `development.json` | Read freely while the reader is built |
| `held-out-1.json` | Written by someone who did not see the reader. Run once, after the reader was finished |
| `held-out-2.json` | The same. Kept back for a run after the lessons of the first were used |
| `held-out-3.json` | The same, after the lessons of the second. Its wording is deliberately unlike the first two |
| `held-out-4.json` | The same, after the lessons of the third, in ordinary wording |
| `results/` | The first run of each held-out set, with every error |

## One case

```json
{
  "id": "k4-dictation",
  "patient": "sim-k4",
  "style": "dictation",
  "text": "Left knee pain after slipping on ice yesterday, medial pain, swelling, denies numbness or tingling.",
  "expect": {
    "knee/left": {
      "mechanism": "fall", "details": ["on-ice"], "injury-date": "2026-12-29",
      "spots": ["knee-inner"], "symptoms": ["swelling"], "sensation": "none-left-leg"
    }
  },
  "may": { "knee/left": {} },
  "check": { "knee/left": {} },
  "unread": []
}
```

- **style**: `shorthand` (clinic abbreviations), `formal` (sentences as in a chart note), `dictation` (spoken, with fillers, repeats and self-corrections, little punctuation), or `conversational` (how someone tells a colleague).
- **expect**: what the text clearly says. A concern is `region/side`, and `region/side/area` if the text names an area such as `foot/left/big toe`. Use `/both` for both sides, `/?` if a sided part is named without a side, and the region alone for `lumbar` and `cervical`. The first concern is the primary one. `all` holds answers that apply to every concern in the case, such as one fall that hurt two places.
- **may**: answers a careful reader could take or leave. They count neither as missed nor as unsupported.
- **check**: what the text mentions but leaves unclear (hedged, contradicted, or a side that does not fit). Right is to ask. Recording it without asking is an error, and so is the opposite of it.
- **unread**: words with content that no question has a place for. They have to be kept as text.

Everything else that is recorded counts as unsupported.

## How answers are written

- An option by its ID. Questions that take several have a list. A minus is a denial of one option: `"symptoms": ["swelling", "-bruising"]`.
- `"unsure"` or `"declined"` for a question the patient could not or would not answer.
- Times: an exact day `"2026-12-29"`, month `"2026-11"` or year `"2025"`, a count `"~3 week"`, or `"~? year"` if no number was given. Today is 2026-12-30.
- `"injury-date"` is when an injury happened. `"onset"` is when symptoms started without an injury, or if the text says so separately.
- `"response"` is one option for everything that was tried, or an object with one for each: `{"ice": "some", "tylenol": "no-relief"}`.
- Pain without a place is `"one-spot"` and belongs in `may`.
- A denial of numbness or tingling without a place covers the affected side only (`none-left-leg`), for the back and neck either side (`none-either-leg`). "In the legs" or "in either leg" is `none-either-leg`.
- "No prior surgery" is `"surgery": "no-surgery"`. "No prior problems or injuries" is `"prior": ["none-prior"]`.
- `"seen": "not-seen"` if the text denies an evaluation elsewhere. `imaging` and `records` only if the patient was seen somewhere.

- What the patient was told is free text. It counts as kept if it is an answer to `told` or stays as text.
- Where a question is in both `expect` and `may`, `may` is an accepted alternative, or accepted extras for a list.
- A symptom that is said to be gone belongs in `check`.

The IDs are in `lib/intake/questions.ts` and `lib/intake/regions.ts`.

## Results

The goal was no critical error on texts the reader had not met. **It was not reached.** Only the first run of a set says something about new texts. Afterwards its errors are used to improve the reader, and the set counts as seen.

| First run | Reader at | Texts with a critical error | Precision | Recall | Wrong side | Reversed | Unsupported | Unclear, not asked | HPI exactly as expected |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| held-out-1 | 1a0e6a5 | 19 of 48 | 88% | 72% | 0 | 2 | 49 | 0 | 5 of 48 |
| held-out-2 | 21539fb | 9 of 48 | 97% | 82% | 1 | 0 | 10 | 0 | 11 of 48 |
| held-out-3 | 470c283 | 19 of 48 | 90% | 55% | 4 | 3 | 23 | 1 | 2 of 48 |
| held-out-4 | 9b04eb3 | 12 of 48 | 96% | 82% | 3 | 0 | 16 | 0 | 9 of 48 |

After the lessons of the first three and a few of the fourth, the reader makes no critical error on the development texts. On the held-out sets, now seen, critical errors remain in 2, 3, 4 and 9 of 48 texts. These show that lessons were kept. They say nothing about new wording.

Precision counts accepted extras as correct. An answer that was expected but asked as a question, or missed, lowers recall.

### Limits

- Word lists and rules read what someone thought of. New wording is read worse: the third set shows by how much.
- One author wrote all held-out sets, about the same 24 stories, and had seen the option lists. Nobody else checked the labels. Some errors are differences of opinion about a label, such as whether pain in a finger is "one spot". They are counted as errors all the same.
- The scorer was made stricter after an independent review, and all first runs were scored again with the readers of that time (the whole `lib/intake` of the commit in the table). A complaint the text does not make now counts with every answer under it. This changed the first set from 20 to 19 texts, because one place name was also unified.
- The files under `results/` hold a modelled count of presses for sentences and for buttons. It leaves out reading, typing and mistakes that nobody notices, so it is no evidence of saved effort or time.

## What is measured

Against `expect`, for answers that are offered for recording without a question:

- **Accuracy**: correct answers out of all that were offered (precision) and out of all that were expected (recall).
- **Critical errors**: a wrong side, a denial that was a report or the other way round, and an answer the text does not support.
- **Missed**: expected answers that were not offered. One that was offered as a question counts separately.
- **Corrections**: presses to fix, drop, answer or add something until the result is what was expected.
- **Presses** compared with entering the same answers with the buttons.
- **HPI**: whether the generated history holds every expected answer, and nothing else.

None of this is a clinical validation. The sentences are invented, and presses are counted, not timed.
