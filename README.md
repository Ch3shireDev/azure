# AI-200 Quiz

Exam-style practice questions for **Microsoft Azure AI-200**, as a mobile-first PWA.

Live: https://azure.koko.edu.pl/

- 15 sections (one per service in the exam scope), at least 20 questions each (343 total)
- Like on the exam: one or several correct answers, dropdowns, yes/no statements, drag and drop, plus an experimental "put the steps in order"
- Difficulty levels (easy / medium / hard) with a filter on the home page
- Every question links to the section of a built-in article that covers it, plus Microsoft Learn in the explanation
- Quiz runs are saved on the device, resumed on return, and can be reset per quiz or all at once
- Points by difficulty with a streak bonus, 20 levels and confetti; wrong answers only end the streak
- Also a module of [Koko](https://koko.edu.pl/#/azure), with Koko's level bar, combo, day streak and spaced repetition
- Answer order is shuffled on every attempt
- Review mode explains why the correct answer is right **and** why each distractor is wrong
- Markdown with syntax highlighting (Python, Bash, SQL, KQL, JSON...)
- Dark mode follows your OS setting; installable and works offline

## Development

```bash
npm install
npm run dev
npm test
npm run build
```

Questions live in [`src/data/sections`](src/data/sections) as YAML, articles in [`src/data/articles`](src/data/articles) as Markdown. See [CLAUDE.md](CLAUDE.md) for the format and the rules the tests enforce.

## Deployment

Pushes to `master` are built, tested and deployed to GitHub Pages by [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). In the repository settings, set **Pages → Source** to **GitHub Actions**.

---

Unofficial study material, not affiliated with Microsoft. Azure is a trademark of Microsoft Corporation.
