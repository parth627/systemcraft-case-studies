# SystemCraft case studies

Two real-world surges, guesstimated, broken and fixed with SystemCraft's engine rules:

- **IRCTC Tatkal at 10:00 AM**: lakhs of people refreshing in the same second.
- **Income Tax e-filing on 31 July**: the last night before the deadline.

Each case has three tabs: **Problem** (the guesstimate, real-world anchors with sources, today's architecture under the rush),
**Solution** (switch each redesign change on and watch the numbers re-run) and **Justification** (the maths step by step,
component by component, what each change buys, where the money goes, sources and limits).

Everything is computed in the browser: no AI, no database, no build step. Capacities, health thresholds and prices are the
ones SystemCraft's engine uses (the organiser's AWS price chart, snapshot chart-2026-12).

## Run locally

```bash
python3 -m http.server 8080    # then open http://localhost:8080
```

(Opening `index.html` straight from disk will not work, because the scripts are ES modules.)

## Publish on GitHub Pages

```bash
git init && git add . && git commit -m "SystemCraft case studies"
git branch -M main
git remote add origin <your-github-repo-url>
git push -u origin main
```

Then in the repository: **Settings → Pages → Build and deployment → Deploy from a branch → `main` / root**. The site appears at
`https://<user>.github.io/<repo>/` in a minute or two. The empty `.nojekyll` file tells Pages to serve the files as they are.

## Files

| File | What it is |
|---|---|
| `index.html` | Layout: top bar with the three tabs, left panel with the two cases |
| `assets/model.js` | The calculator: utilisation, health, ceiling, survive sizing, cost |
| `assets/cases.js` | The two cases: guesstimates, architectures, redesign changes, sources |
| `assets/app.js` | Rendering, the animated architecture canvas, interactions |
| `assets/style.css` | SystemCraft's visual style |
