# OrthoIntake Architecture

## Overview

OrthoIntake is a Next.js App Router application. The server reads FHIR resources and derives the intake values. The browser receives both, so any value on screen can be traced to its source record without another request.

```
FHIR sandbox (read-only GET)
      ↓
lib/fhir/service.ts        one chart per patient; each request can fail on its own
      ↓
lib/fhir/transforms.ts     deterministic extraction (what the intake says)
lib/fhir/allergies.ts
      ↓
types/chart.ts ChartData   raw resources + extracted values, sent to the page
      ↓
lib/chart/                 pure view logic (what can be selected, traced or plotted)
      ↓
components/                views
```

## Directory structure

```
app/
├── layout.tsx              # Fonts, and the script that sets the mode before first paint
├── globals.css             # Imports the styles below
├── styles/                 # tokens.css, then one file per area
└── (workspace)/            # Every view; shares the shell and patient list
    ├── layout.tsx          # Patient list, fetched once and kept between pages
    ├── page.tsx            # Patient Intake
    ├── history/            # Patient History
    ├── fhir-explorer/      # FHIR Explorer
    └── about/
components/
├── layout/                 # Shell, navigation, patient list and picker, mode
├── chart/                  # Shared by the patient views: patient bar, details panel, field list, source JSON
├── intake/                 # One card per module
├── history/                # Timeline and year panel
├── explorer/
└── ui/                     # Primitives with no knowledge of clinical data
lib/
├── fhir/                   # Fetching and extraction
├── chart/                  # View logic: selection, resource definitions, open questions, timeline
├── relevance/              # Orthopedic term matching
└── dates.ts                # Formatting that keeps the recorded precision
types/                      # Application types
tests/                      # Unit and rendering tests (Vitest)
e2e/                        # Browser tests and the stand-in FHIR server (Playwright)
```

## Decisions

### The URL is the only record of the selected patient

Next.js treats a change of `?patient=` as the same page, so on its own it keeps the previous record on screen until the next one is ready. `WorkspaceShell` keys the page by patient to prevent that: `loading.tsx` shows at once, and a record or error from one patient cannot stay on screen for another. State that should outlive a change of patient (whether the details panel is open, which resource type the Explorer shows) lives in `ShellContext`.

### A failed request is null, never an empty list

`Chart.records.Condition` is `null` when the request failed and `[]` when the chart has none. The type makes every view handle both. An empty result is worded as missing information, not as a negative finding.

### Extraction and presentation are separate

`lib/fhir` decides what the intake says. `lib/chart` decides how records are listed, traced and plotted, and imports its rules (names, active status, encounter order) from `lib/fhir`, so the two cannot disagree. A change of clinical logic is a change in `lib/fhir`.

### The timeline plots documented dates only

A line joins two marks only when both ends are recorded. A condition without an end gets a short dotted stub, not a bar to the present. Dates are read from the recorded text, so a year stays a year and no date shifts between time zones.

### One set of design tokens, two modes

`app/styles/tokens.css` is the only place colours are defined, and Tailwind utilities read the same names. Status is always shown by shape and words as well as colour. Amber means missing or unknown, red means a failed request, and orthopedic terms use the brand colour because a word match says nothing about urgency.

### Layout is decided by CSS

Three layouts (phone, tablet from 760px, desktop from 1300px) come from media queries, so the server can render without knowing the screen. JavaScript only decides behaviour: whether details open beside the record or over it.

## Adding a module

Medications, observations, imaging or procedures would each need:

1. A request in `fetchChart` and an optional entry in `ChartData`.
2. An entry in `lib/chart/resources.ts`: how the type is used, named, summarised and which fields are read from which paths. The details panel and the FHIR Explorer pick it up from there.
3. A card in `components/intake/`.
4. A check in `lib/chart/checks.ts`, if the module can leave something for staff to ask.

Each specialty's terms are a `SpecialtyConfig` in `lib/relevance/`. SMART on FHIR would replace the base URL and add a token in `lib/fhir/client.ts`, the only place requests are made.
