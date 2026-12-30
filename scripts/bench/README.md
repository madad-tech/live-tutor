# The drawing benchmark

Measures how good the pages are that the tutor draws, so that a change to the prompt, the drawing library or the second look is kept because it is better, not because one lesson looked nice.

| file | what it does |
|---|---|
| `topics.json` | the questions, each with three facts a right drawing respects: 14 to work with (`dev`) and 18 kept aside (`held`) for a last check on questions nobody tuned for |
| `run.cjs` | real lessons in the real app with the real AI; saves the final pages (picture and HTML), every recorded step, speed, cost, what the app's own checks still find |
| `repair.cjs` | no tutor: takes saved pages and gives them the app's second look, or only shows them again with other code (`--rounds 0`) |
| `judge.mjs` | a blind judge (`gpt-6.1-terra:low`, never the model that draws) compares two folders page by page without knowing which is which |

```bash
# the server of the version to measure
DEEPSEEK_API_KEY=... OPENAI_API_KEY=... NODE_USE_ENV_PROXY=1 ADMIN_PASSWORD=adminpw PORT=3200 node scripts/dev-server.mjs
# 28 lessons (about $0.14 and 6 minutes; more than 5 at once is too much for 4 cores)
node scripts/bench/run.cjs --port 3200 --out /tmp/new --runs 2 --parallel 5
# against the same lessons of another version ($0.09)
OPENAI_API_KEY=... NODE_USE_ENV_PROXY=1 node scripts/bench/judge.mjs pair /tmp/old /tmp/new --once
```

**How to read it.** 71% [61–82] means: the new version won 71% of the comparisons (a tie counts half), and with other lessons the number would most likely fall between 61 and 82. Below 50% is worse; a range that includes 50 proves nothing.

**Lessons differ a lot from one time to the next.** Two runs of the *same* version came out at 71% [46–89] with 14 lessons. So 14 against 14 lessons only shows very big differences. Where it is possible, compare the *same page* before and after a change (`repair.cjs`): far sharper, and it needs no tutor.
