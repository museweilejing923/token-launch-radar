# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/museweilejing923/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/museweilejing923/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar v4 (model radar-4): fitted value × tested launch odds, residuals and sensitivity shown, 758 protocols in three lanes, costed farm portfolio. Which pre-token protocol is worth farming next, and what is the farm worth per hour? Every number is fitted from the sealed snapshot's own 758 protocols at run time, and every candidate term — value terms and odds interaction terms alike — is kept or rejected on held-out data. The dashboard's cover prints the validation summary, the three lanes, the verdict distribution and a top-10 Farm-now portfolio totalled from the board rows; its model view shows the term verdicts, the fitted-vs-actual scatter, the value model's out-of-fold residuals, the odds model's held-out calibration, a fitted-only vs EV sensitivity table, and the category effects. The board ranks 220 farmable pre-token protocols by expected value — the full 40-protocol watchlist plus 180 early finds below the $50M floor — and accounts for all 758 protocols in three lanes. Each protocol's detail view decomposes its EV (fitted value × odds), places it against its nearest live peers and gives a 10-step dated farm plan priced in gas, slippage and capital cost.

## How the numbers are made

**EV = fitted launch value × 12-month launch odds.**

- **Fitted launch value** — a Huber-robust regression of log₁₀(market cap) on log₁₀(TVL) plus a shrunk category effect, fitted on the 128 protocols whose token already trades with a positive market cap. Terms join by forward selection against two held-out tests (repeated 5-fold by slug hash; category-stratified 10-fold), with an older→newer split reported as a stress test. Age-band and growth-band terms were tested and rejected as value terms; a pure-noise control was rejected too. The dashboard's model view prints every verdict.
- **Launch odds** — a logistic regression of "a token is recorded" on log TVL, log age, 7-day growth and the category's live share, over all 758 protocols (held-out AUC 0.73). Interaction terms (log TVL × log age, category share × log chains, log TVL × growth) are tested against the base model and kept only if the combined held-out AUC improves by at least 0.005: category share × log chains passes (+0.008, combined AUC 0.663 → 0.671) and joins the model; the other two are rejected and printed with their scores. Its held-out calibration — out-of-fold fitted probabilities in 8 equal-count bins, fitted mean against the recorded share — is charted in the model view. A pre-token protocol's 12-month odds are its fitted age hazard, so odds fall the longer a protocol has run with no token.
- **Residuals and sensitivity** — each live peer is also priced out-of-fold (5-fold by slug hash, so no peer trained its own prediction): the residual histogram shows a near-unbiased median (+0.011 log₁₀) with about a third of peers priced within ×2 of the market, which is why every EV carries an 80% interval. A sensitivity table sets the fitted-only top 5 against the EV top 5 — only one protocol appears on both lists, because the biggest fitted values belong to long-running protocols the peer record says rarely launch.
- **Farm verdicts** — each protocol gets a 10-step dated farm plan with costs and times, written from its own record (its main chain, its 7-day TVL trend for entry timing, its watchlist status) with gas, slippage and opportunity cost split out, and a verdict priced at its plan capital: payout = EV × capital/TVL (a 10% community allocation shared by farmers holding ~10% of TVL), minus gas and 5%/yr capital cost, over 3 hours. Farm now, farm as a cheap option, or skip. The board's portfolio panel totals the ten highest net-$/hour Farm-now plans — capital, hours, expected payout, cost and expected net — recomputed from the same rows.
- **Lanes** — 220 farmable pre-token protocols ranked by EV; 122 set aside (wrapped, staked and versioned forms, bridges and exchanges — the token would belong to something that already trades); 416 already trade, shown at the market's own value and never mixed into the ranking.

“Pre-token” means the snapshot's record carries no market cap, no CoinGecko id and no symbol — not proof the protocol has no token. Fitted values, odds and EVs are this entry's own estimates, never a prediction of whether or when a token launches. The snapshot carries ten fields per protocol (no revenue, no users), so the fit prices from size, category, growth and age alone, and says so.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

`main.ts` (Node 22, standard library only) reads the sealed snapshot, fits both models, writes the ranked board to `out/board.json`, the dashboard's data to `out/data.js`, copies `dashboard/` and `screenshots/` to `out/`, and writes `out/dossier.json` with the vendored make.fun library. The run is deterministic: two runs write the same bytes.

## Layout

- `main.ts` — the entrypoint
- `lib/radar.ts` — the radar-4 model: fitted value with out-of-fold residuals, launch odds with tested interaction terms and held-out calibration, EV ranking, farm plans and verdicts
- `vendor/makefun-board.ts` — make.fun's dossier library, copied from the kit
- `dashboard/` — the static page (index.html, app.css, app.js), no network, no framework
- `screenshots/` — the board, a protocol's detail view, the model & validation view, and a filtered view

---

<sub>Entered on [make.fun](https://make.fun/?ref=st95bjr7&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
