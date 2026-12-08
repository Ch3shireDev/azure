# AI-200 Quiz

Exam-style practice questions for **Microsoft Azure AI-200**, as a mobile-first PWA.

- 15 sections (one per service in the exam scope), 3 questions each, 4 answers per question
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

Questions live in [`src/data/sections`](src/data/sections) as YAML. See [CLAUDE.md](CLAUDE.md) for the format and the rules the tests enforce.

## Deployment

Pushes to `master` are built, tested and deployed to GitHub Pages by [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). In the repository settings, set **Pages → Source** to **GitHub Actions**.

---

Unofficial study material, not affiliated with Microsoft. Azure is a trademark of Microsoft Corporation.
