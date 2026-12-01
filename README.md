# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/museweilejing923/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/museweilejing923/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar (model radar-3): which pre-token protocol is worth farming next, and what is the farm worth per hour? Every number is fitted from the sealed snapshot's own 758 protocols at run time. The board ranks 220 farmable pre-token protocols by expected value — the full 40-protocol watchlist plus 180 early finds below the $50M floor — and accounts for all 758 protocols in three lanes.

## How the numbers are made

**EV = fitted launch value × 12-month launch odds.**

- **Fitted launch value** — a Huber-robust regression of log₁₀(market cap) on log₁₀(TVL) plus a shrunk category effect, fitted on the 128 protocols whose token already trades with a positive market cap. Terms join by forward selection against two held-out tests (repeated 5-fold by slug hash; category-stratified 10-fold), with an older→newer split reported as a stress test. Age-band and growth-band terms were tested and rejected as value terms; a pure-noise control was rejected too. The dashboard's model view prints every verdict.
- **Launch odds** — a logistic regression of "a token is recorded" on log TVL, log age, 7-day growth and the category's live share, over all 758 protocols (held-out AUC 0.72). A pre-token protocol's 12-month odds are its fitted age hazard, so odds fall the longer a protocol has run with no token.
- **Farm verdicts** — each protocol gets a 10-step dated farm plan with costs and times, and a verdict priced at its plan capital: payout = EV × capital/TVL (a 10% community allocation shared by farmers holding ~10% of TVL), minus gas and 5%/yr capital cost, over 3 hours. Farm now, farm as a cheap option, or skip.
- **Lanes** — 220 farmable pre-token protocols ranked by EV; 122 set aside (wrapped, staked and versioned forms, bridges and exchanges — the token would belong to something that already trades); 416 already trade, shown at the market's own value and never mixed into the ranking.

“Pre-token” means the snapshot's record carries no market cap, no CoinGecko id and no symbol — not proof the protocol has no token. Fitted values, odds and EVs are this entry's own estimates, never a prediction of whether or when a token launches. The snapshot carries ten fields per protocol (no revenue, no users), so the fit prices from size, category, growth and age alone, and says so.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

`main.ts` (Node 22, standard library only) reads the sealed snapshot, fits both models, writes the ranked board to `out/board.json`, the dashboard's data to `out/data.js`, copies `dashboard/` and `screenshots/` to `out/`, and writes `out/dossier.json` with the vendored make.fun library. The run is deterministic: two runs write the same bytes.

## Layout

- `main.ts` — the entrypoint
- `lib/radar.ts` — the radar-3 model: fitted value, launch odds, EV ranking, farm plans and verdicts
- `vendor/makefun-board.ts` — make.fun's dossier library, copied from the kit
- `dashboard/` — the static page (index.html, app.css, app.js), no network, no framework
- `screenshots/` — the board, a protocol's detail view, a filtered view, and the model & validation view

---

<sub>Entered on [make.fun](https://make.fun/?ref=st95bjr7&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
