# AI-200 Quiz

Mobile-first PWA with exam-style practice questions for **Microsoft Azure AI-200** (the owner sits the exam on February 2). Deployed to GitHub Pages.

## Stack

- Vite 8 + React 19 + TypeScript 7 (React Compiler via `@rolldown/plugin-babel`)
- **Bootstrap 5.3** for all styling; dark mode = Bootstrap color modes (`data-bs-theme`) synced to `prefers-color-scheme` (`src/lib/theme.ts` + inline script in `index.html`). Custom CSS in `src/index.css` only for what Bootstrap lacks (option states, markdown, highlight.js token colors).
- `react-markdown` + `remark-gfm` + `rehype-highlight` for question/answer/explanation text. Registered languages live in `src/components/Markdown.tsx`; KQL grammar is hand-written in `src/lib/kusto.ts`.
- `vite-plugin-pwa` (autoUpdate service worker, manifest in `vite.config.ts`).
- Vitest + Testing Library (jsdom).
- Hash routing (`#/quiz/<id>`, `#/review/<id>`, `#/mix`, `#/articles`, `#/article/<id>/<anchor>`), no router library.
- `localStorage` (`src/lib/progress.ts`): last results, points and streak (rules and levels in `src/lib/score.ts`), the in-progress run per quiz key `<section>:<difficulty>` (resumed on return, only if the question ids match), and the difficulty filter. "Reset quiz" clears one run, "Reset all progress" clears points, results and runs.

## Commands

```bash
npm run dev      # dev server (served under the base path)
npm test         # vitest run
npm run lint     # oxlint
npm run build    # tsc -b && vite build
npm run build:koko  # the copy embedded in Koko, see below
```

Base path defaults to `/azure/` (live: https://ch3shiredev.github.io/azure/); override with `BASE_PATH`. CI (`.github/workflows/deploy.yml`) runs lint + tests + build on every push/PR and deploys `master` to GitHub Pages (repo setting: Pages → Source: GitHub Actions).

## Embedded in Koko

This repo is also the `azure/` folder of [koko.edu.pl](https://github.com/Ch3shireDev/koko.edu.pl) (a git subtree), served at koko.edu.pl/azure/ and linked from Koko's start screen.

- `npm run build:koko` builds that copy: entry `src/main.koko.tsx` = the same app + Koko's look (`src/koko.css`), a "Back to Koko" arrow, Koko's light/dark setting (`src/lib/koko.ts`), and no service worker or manifest (Koko's service worker caches the files). The normal build contains none of it.
- Changes travel both ways with commands run **in the koko.edu.pl repo**: `npm run azure:pull` and `npm run azure:push`. A push to this repo does not update Koko by itself.
- Progress is stored per site, so github.io and koko.edu.pl keep separate points and runs. Keep `localStorage` keys prefixed with `ai200-`: Koko shares the storage.

## Quiz content (`src/data/sections/*.yaml`)

- **Everything in English**: UI, questions, explanations. (The owner chats in Polish; the app is English.)
- 15 sections = the 15 services from the AI-200 study plan, grouped into 4 domains (`src/lib/domains.ts`, weights from the official study guide). One file per section, `order` 1–15.
- Each section: exactly **20 questions** (aim for 6 easy / 8 medium / 6 hard; tests require ≥4 of each), 300 total; each question: **4 answers, exactly one `correct: true`**, every answer has a `why` (why it is right/wrong), plus a broader `explanation`. All fields are Markdown.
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
