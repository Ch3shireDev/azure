# AI-200 Quiz

Mobile-first PWA with exam-style practice questions for **Microsoft Azure AI-200** (the owner sits the exam on February 2). Deployed to GitHub Pages.

## Stack

- Vite 8 + React 19 + TypeScript 7 (React Compiler via `@rolldown/plugin-babel`)
- **Bootstrap 5.3** for all styling; dark mode = Bootstrap color modes (`data-bs-theme`) synced to `prefers-color-scheme` (`src/lib/theme.ts` + inline script in `index.html`). Custom CSS in `src/index.css` only for what Bootstrap lacks (option states, markdown, highlight.js token colors).
- `react-markdown` + `remark-gfm` + `rehype-highlight` for question/answer/explanation text. Registered languages live in `src/components/Markdown.tsx`; KQL grammar is hand-written in `src/lib/kusto.ts`.
- `vite-plugin-pwa` (autoUpdate service worker, manifest in `vite.config.ts`).
- Vitest + Testing Library (jsdom).
- Hash routing (`#/quiz/<id>`, `#/review/<id>`, `#/mix`, `#/articles`, `#/article/<id>/<anchor>`), no router library.
- `localStorage` (`src/lib/progress.ts`): last results, the app's own points and streak (`src/lib/score.ts`), the in-progress run per quiz key `<section>:<difficulty>` (resumed on return, only if the question ids match), and the difficulty filter. "Reset quiz" clears one run, "Reset all progress" clears results and runs, plus the own points, or in Koko mode the Azure answers kept in Koko (never Koko points).

## Commands

```bash
npm run dev      # dev server
npm test         # vitest run
npm run lint     # oxlint
npm run build    # tsc -b && vite build
```

Base path defaults to `/` (live: https://azure.koko.edu.pl/); override with `BASE_PATH`. CI (`.github/workflows/deploy.yml`) runs lint + tests + build on every push/PR and deploys `master` to GitHub Pages (repo setting: Pages → Source: GitHub Actions).

## Part of Koko

The app lives at https://azure.koko.edu.pl/ (custom domain in the repo's Pages settings) and wears the look of [Koko](https://koko.edu.pl/): `src/koko.css` mirrors, for the standalone mode, the colors and shapes of `src/style.css` in koko.edu.pl on top of Bootstrap. Koko's start screen links here, and the arrow on the home page leads back.

**Two modes.** Opened directly, the app stands alone with its own points and 20 levels (`src/lib/score.ts`) and never contacts Koko. Koko shows it as a module at `https://koko.edu.pl/#/azure`: an iframe with `/?koko` (`inKoko()` in `src/lib/koko.ts`) under Koko's real bars. Check both modes after UI changes.

**Inside Koko, never copy Koko's features here.** The level bar, lesson bar, combo, points, day streak, chests, spaced repetition, paper and colors all come from Koko, so its updates show up without touching this repo. The app hides its own bars, sends `view` and `lesson` (what Koko's bars should show) and `answer`, `finish` and `reset` (Koko counts and saves them) via `postMessage`; the other side is `src/AzureScreen.tsx` and `src/azure.ts` in koko.edu.pl. Publish this repo first when the messages change. To run both locally: `VITE_KOKO=http://localhost:<koko port> npm run build` here and `VITE_AZURE=http://localhost:<azure port> npm run build` in koko.edu.pl. Question ids are keys of review cards, so never change them.

## Quiz content (`src/data/sections/*.yaml`)

- **Everything in English**: UI, questions, explanations. (The owner chats in Polish; the app is English.)
- 15 sections = the 15 services from the AI-200 study plan, grouped into 4 domains (`src/lib/domains.ts`, weights from the official study guide). One file per section, `order` 1–15.
- Each section: at least **20 questions** (tests require ≥4 easy, medium and hard); each question without `kind`: **4 answers, exactly one `correct: true`**, every answer has a `why` (why it is right/wrong), plus a broader `explanation`. All fields are Markdown.
- **Kinds** (`kind`, default `single`; logic in `src/lib/answers.ts`, screens in `src/components/Slots.tsx`). Scoring is all or nothing, so Koko still gets one `hit`.
  - `multiple`: 4 `answers`, two of them correct; the question says how many.
  - `dropdown`: `slots` with `label`, `options`, `answer`, `why`. Optional `template` (code) with `{{1}}`, `{{2}}`...
  - `yesno`: `slots` with a statement as `label` and `answer: Yes` or `No`.
  - `drag`: `tokens` (a value may fit several slots or none) and `slots` without `options`; `template` is optional.
  - `order` (experimental): `steps` in the right order and `extra` steps that don't belong, each with `text` and `why`. Only one order may be correct.
  - With a `template`, values are plain code, without backticks.
- The 43 questions with the newer kinds or topics come from a practice test of the owner (January 2027). They test the same knowledge, but with our own scenarios and wording: never paste questions from other publishers.
- Every question has `difficulty: easy|medium|hard`, `article`: `<article-id>#<heading-slug>` (in-app, GitHub-style slug; tests check the heading exists), shown as "Read article" before answering, and `docs`: an `https://` URL, usually Microsoft Learn, shown only inside the explanation. Questions are sorted easy → hard at load time.
- Quote plain YAML scalars that contain `: ` or start with a backtick; prefer `|-` blocks for anything long.
- Answer order is shuffled at runtime (`src/lib/shuffle.ts`); the YAML order is only used in review mode.
- **Length-bias rule**: the correct answer must not be noticeably longer than the distractors. `src/data/sections.test.ts` enforces: correct/mean-distractor length ≤ 1.3, correct is strictly longest in ≤ 35% of questions (and strictly shortest in ≤ 35%), and correct ids are spread across a–d. Write distractors that are plausible and of similar length.
- Facts must be verifiable against Microsoft Learn; avoid asserting defaults you are not sure of.

- **Citations**: put `[^](https://...)` right after a claim in `explanation`, `why` or an article (never in `question` or answer `text`; every explanation needs at least one, tested). `src/lib/citations.ts` renders it as a small superscript link and numbers it per block. Cite only a page you opened that supports the claim, and link the section (`#anchor`) when there is one. Tip: Microsoft Learn returns Markdown for `<url>?accept=text/markdown`.

## Articles (`src/data/articles/`)

- `index.yaml` lists `id`, `title`, `summary`, `sections` (quiz sections the article covers); the body is `<id>.md`. Every quiz section has an article (tested), and questions link to the subsection about their topic. English, Markdown, headings get ids via `rehype-slug`.
- Link between articles with `#/article/<id>` or `#/article/<id>/<slug>`.

## Conventions

- Unofficial project: keep the footer disclaimer ("not affiliated with Microsoft"). The Azure logo is used on purpose at the owner's request (`public/logo.svg`, icons generated from `public/favicon.svg` with ImageMagick).
- Tone of UI feedback strings is dry/sarcastic, on purpose.

## Git

- Work directly on `master`, no feature branches. Commit and push freely.
- Commit as the repo owner's own git identity. **No `Co-Authored-By: Claude` trailers or other AI attribution** in commits.
