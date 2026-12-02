// Token Radar, model radar-4: which pre-token protocol is worth farming next, and
// what is the farm worth per hour? Every number is fitted from the sealed snapshot's
// own 758 protocols at run time; nothing is hand-set and no name is special-cased.
//
// radar-4 adds three pieces of held-out evidence on top of radar-3.1: (a) the value
// model's out-of-fold residuals on the 128 live peers (each peer predicted by the
// 5-fold model that never trained on it), charted as a histogram with the share of
// peers priced within x2 and x3.2; (b) interaction terms in the odds model
// (log TVL x log age, category share x log chains, log TVL x growth), tested one
// at a time against the base odds model on the same held-out protocol and kept
// only if the combined held-out AUC improves by at least 0.005; (c) dashboard
// panels that recompute their numbers from the board rows in the browser (the
// fitted-only vs EV top-5 sensitivity table, the top-10 farm portfolio, and each
// detail view's fitted x odds = EV decomposition), so a reader can check them
// against the rows beside them.
//
// The model has three fitted parts, each tested on data it did not see:
//
//   1. Fitted launch value. On the 128 protocols whose token already trades with a
//      positive market cap, a Huber-robust regression fits
//        log10(mcap) ~ log10(TVL) + category effect
//      where the category effect is the shrunk median residual of the category's live
//      peers (at least 3), entering as a fixed offset. Terms join by forward
//      selection: a candidate (age band, growth band, category, chain count, and a
//      pure-noise control) is kept only if it improves the combined error of two
//      held-out tests — repeated 5-fold by slug hash and category-stratified
//      10-fold — without worsening either by more than 0.01. Age and growth fail
//      as value terms on this snapshot and are dropped from the value fit; they
//      price the odds instead (part 2), so the EV still follows from TVL, growth
//      and age together. An older-to-newer split is reported as a stress test.
//      The dashboard's model view prints every verdict.
//
//   2. Launch odds from the peers' record. A logistic regression on all 758 protocols
//      fits P(a token is recorded) from log TVL, log age, 7d growth and the category's
//      live share. For a protocol that still records no token, the 12-month launch
//      odds are the fitted age hazard: the rate at which peers of the same age cross
//      from no-token to token, so the odds fall the longer a protocol has run with
//      no token. The odds model is scored by AUC on the same two held-out tests,
//      and its held-out calibration (out-of-fold probabilities in 8 equal-count
//      bins, fitted mean against the recorded share) is printed beside the AUC.
//
//   3. Expected value and the farm verdict. EV = fitted value x 12-month odds, and
//      the board ranks by EV. A farm plan's expected payout is
//        EV x (plan capital / TVL)
//      which is a 10% community allocation shared pro-rata by the farmers who hold
//      about 10% of TVL. Net per hour subtracts gas and a 5%/yr capital cost over
//      the holding window and divides by the plan's hours. The verdict follows the
//      number: farm now, farm as a cheap option, or skip.
//
// Lanes account for every one of the 758 protocols exactly once:
//   board  pre-token and farmable: ranked by EV (the 40 watchlist protocols are
//          always here; the watchlist is the floor, never the ceiling)
//   aside  records no token, but the token would belong to something that already
//          trades: wrapped, staked or versioned forms, bridges and exchanges
//   trades a token is already recorded: shown at the market's own value, apart
//
// The snapshot records only ten fields per protocol (no revenue, no users), so the
// value model prices from TVL, growth, age and category alone, and says so. A
// protocol "records no token" is never claimed to have none.

/** One protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'radar-4';

/** The lane a protocol sits in: ranked board, set aside, or already trades. */
export type Lane = 'board' | 'aside' | 'trades';

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. implied_value_usd is the EV. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  token_status: 'pre-token';
  lane: 'board';
  watchlist: boolean;
  implied_value_usd: number;
  fitted_value_usd: number;
  odds_12m: number;
  ev_low_usd: number;
  ev_high_usd: number;
  verdict: string;
  value_note: string;
  farm_steps: string[];
}

/** One live-token peer for the detail view, with the model's fitted value beside the market's. */
export interface Comparable {
  name: string;
  slug: string;
  mcap_usd: number;
  tvl_usd: number;
  multiple: number;
  fitted_usd: number;
}

/** The dashboard's view of one board row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  watchlist: boolean;
  fitted_value_usd: number;
  odds_12m: number;
  ev_usd: number;
  ev_low_usd: number;
  ev_high_usd: number;
  terms: { value_per_tvl: number; category: number; tvl_log: number; category_log: number };
  verdict: string;
  plan_capital_usd: number;
  ev_payout_usd: number;
  conditional_payout_usd: number;
  plan_cost_usd: number;
  plan_hours: number;
  net_per_hour_usd: number;
  value_note: string;
  farm_steps: string[];
  comparables: Comparable[];
  /** Same-category live peers (nearest in log TVL, up to 14) for the detail mini-scatter. */
  peer_points: Array<{ slug: string; tvl_usd: number; mcap_usd: number }>;
}

/** A protocol set aside: records no token, but its token would belong to a traded parent. */
export interface AsideRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

/** A live-token protocol: it already trades, so the page shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One candidate term's held-out verdict: mean |log10 error| on both tests, plus the stress split. */
export interface TermVerdict {
  term: string;
  label: string;
  kept: boolean;
  fold_error: number;
  temporal_error: number;
  fold_error_without: number;
  temporal_error_without: number;
  stress_error: number;
  stress_error_without: number;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  total_protocols: number;
  board_size: number;
  aside_size: number;
  trades_size: number;
  watchlist_size: number;
  watchlist_covered: number;
  early_size: number;
  live_peers: number;
  median_ev_usd: number;
  total_ev_usd: number;
  value_fit: {
    beta: { intercept: number; log_tvl: number; log_age: number; growth: number; category_scale: number };
    category_effects: Array<{ category: string; peers: number; effect: number }>;
    age_bands: Array<{ band: number; up_to_days: number | null; effect: number }>;
    growth_bands: Array<{ band: number; up_to_pct: number | null; effect: number }>;
    fold_median_log_error: number;
    temporal_median_log_error: number;
    interval_low_log: number;
    interval_high_log: number;
    terms: TermVerdict[];
    scatter: Array<{ slug: string; actual: number; fitted: number }>;
    /**
     * Out-of-fold residuals on the live peers: each peer's log10(actual) minus the
     * fitted log10 value from the 5-fold (by slug hash) model that never trained
     * on it. bins is a 0.25-wide histogram of those residuals; within_03 /
     * within_05 are the shares priced within x2.0 / x3.2 out of fold.
     */
    residuals: {
      n: number;
      median: number;
      median_abs: number;
      within_03: number;
      within_05: number;
      q10: number;
      q90: number;
      bins: Array<{ lo: number; hi: number; n: number }>;
    };
  };
  odds_fit: {
    weights: { intercept: number; log_tvl: number; log_age: number; growth: number; category_share: number; tvl_age: number; cat_chains: number; tvl_growth: number };
    /**
     * Interaction terms tested against the base odds model on the held-out
     * protocol (test A median 5-fold AUC and the older-to-newer stress AUC,
     * combined as their mean). A term is kept only if adding it improves the
     * combined AUC by at least 0.005; kept terms join the final model.
     */
    interactions: {
      base_combined_auc: number;
      final_combined_auc: number;
      kept: string[];
      tested: Array<{ term: string; label: string; kept: boolean; delta_combined: number }>;
    };
    fold_auc: number;
    temporal_auc: number;
    /**
     * Held-out calibration of the odds model: every protocol's out-of-fold fitted
     * probability (5-fold by slug hash, the fold's model never saw it), sorted and
     * split into 8 equal-count bins. pred is the bin's mean fitted probability,
     * actual the share that record a token. A calibrated model tracks the diagonal.
     */
    calibration: Array<{ lo: number; hi: number; n: number; pred: number; actual: number }>;
    terms: Array<{
      term: string;
      label: string;
      kept: boolean;
      fold_auc: number;
      fold_auc_without: number;
      temporal_auc: number;
      temporal_auc_without: number;
    }>;
  };
  farm_assumptions: { community_share: number; farmer_tvl_share: number; capital_cost_rate: number; plan_hours: number };
  rows: RadarRow[];
  aside: AsideRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const UNKNOWN_AGE_DAYS = 365;
const CATEGORY_SHRINK_K = 6;
const COMMUNITY_SHARE = 0.1;
const FARMER_TVL_SHARE = 0.1;
const CAPITAL_COST_RATE = 0.05;
const PLAN_HOURS = 3;

function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Whole days from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** A deterministic FNV-1a hash of a slug with an avalanche finish, for fold splits and the noise term. */
function slugHash(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const ASIDE_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'CEX',
  'Anchor BTC',
  'Decentralized BTC',
  'Restaked BTC',
]);

/** Why a pre-token protocol is set aside, or null when it is farmable. */
function asideReason(p: SnapshotProtocol): string | null {
  if (WRAPPED_WORD.test(p.name)) return 'a wrapped or staked form of a token that already trades';
  if (VERSIONED.test(p.name)) return 'a versioned pool of another protocol, not a launch of its own';
  if (EXCHANGE_PREFIX.test(p.name)) return 'an exchange product; any token belongs to the exchange';
  if (p.category !== null && ASIDE_CATEGORIES.has(p.category)) {
    return p.category === 'CEX'
      ? 'an exchange; any token belongs to the exchange'
      : 'a bridge or wrapped-asset product of a token that already trades';
  }
  return null;
}

/** The lane of one protocol. The watchlist is always on the board: it is the floor. */
export function laneOf(p: SnapshotProtocol, watchlist: Set<string>): Lane {
  if (!isPreToken(p)) return 'trades';
  if (watchlist.has(p.slug)) return 'board';
  return asideReason(p) === null ? 'board' : 'aside';
}

/** The features both fitted models read off one protocol. */
interface Features {
  logTvl: number;
  logAge: number;
  growth: number;
  signedGrowth: number;
  logChains: number;
  noise: number;
  age: number | null;
}

function featuresOf(p: SnapshotProtocol, asOf: string): Features {
  const age = ageDays(asOf, p.listed_at);
  const rawGrowth = Math.min(200, Math.max(-50, finite(p.change_7d, 0))) / 100;
  return {
    logTvl: Math.log10(Math.max(1, p.tvl_usd)),
    logAge: Math.log10((age ?? UNKNOWN_AGE_DAYS) + 30),
    growth: rawGrowth,
    signedGrowth: Math.sign(rawGrowth) * Math.log10(1 + Math.abs(rawGrowth) * 10),
    logChains: Math.log10(Math.min(p.chains.length, 8) + 1),
    noise: (slugHash(p.slug) % 1000) / 1000,
    age,
  };
}

/** Solve a small linear system by Gaussian elimination with partial pivoting. */
function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    const tmp = m[c]!;
    m[c] = m[piv]!;
    m[piv] = tmp;
    const d = m[c]![c] === 0 ? 1e-12 : m[c]![c]!;
    for (let j = c; j <= n; j++) m[c]![j]! /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]!;
      if (f === 0) continue;
      for (let j = c; j <= n; j++) m[r]![j]! -= f * m[c]![j]!;
    }
  }
  return m.map((row) => row[n]!);
}

/** Ordinary least squares by the normal equations, ridge-shrunk off the intercept. */
function ols(x: number[][], y: number[]): number[] {
  const n = x[0]!.length;
  const a: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  for (let k = 0; k < x.length; k++) {
    for (let i = 0; i < n; i++) {
      b[i]! += x[k]![i]! * y[k]!;
      for (let j = 0; j < n; j++) a[i]![j]! += x[k]![i]! * x[k]![j]!;
    }
  }
  for (let i = 0; i < n; i++) a[i]![i]! += i === 0 ? 1e-6 : 3;
  return solveLinear(a, b);
}

/** Huber-robust regression: OLS, then 25 reweighting passes that down-weight outliers. */
function huberFit(x: number[][], y: number[]): number[] {
  let beta = ols(x, y);
  for (let iter = 0; iter < 25; iter++) {
    const res = y.map((yy, k) => yy - x[k]!.reduce((s, v, i) => s + v * beta[i]!, 0));
    const sortedAbs = res.map(Math.abs).sort((p, q) => p - q);
    const scale = 1.4826 * (sortedAbs[Math.floor(sortedAbs.length / 2)] ?? 1) + 1e-9;
    const cut = 1.345 * scale;
    const xw = x.map((row, k) => {
      const w = Math.abs(res[k]!) <= cut ? 1 : cut / Math.abs(res[k]!);
      return row.map((v) => v * Math.sqrt(w));
    });
    const yw = y.map((yy, k) => {
      const w = Math.abs(res[k]!) <= cut ? 1 : cut / Math.abs(res[k]!);
      return yy * Math.sqrt(w);
    });
    beta = ols(xw, yw);
  }
  return beta;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
}

function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
}

/** The value model's candidate terms, in the order the verdict table reads them. */
const VALUE_TERMS = [
  { key: 'logTvl', label: 'log TVL' },
  { key: 'ageBand', label: 'age band (tercile factor)' },
  { key: 'growthBand', label: '7-day growth band (tercile factor)' },
  { key: 'logChains', label: 'chain count (log)' },
  { key: 'noise', label: 'noise control (slug hash)' },
  { key: 'category', label: 'category effect (shrunk)' },
] as const;

type TermKey = (typeof VALUE_TERMS)[number]['key'];

interface ValueFit {
  beta: number[];
  terms: TermKey[];
  categoryEffect: Map<string, number>;
  categoryPeers: Map<string, number>;
  ageBandEffect: Map<number, number>;
  growthBandEffect: Map<number, number>;
  ageCuts: [number, number];
  growthCuts: [number, number];
}

/** The tercile band (0, 1 or 2) of a value against two cut points. */
function bandOf(value: number, cuts: [number, number]): number {
  return value <= cuts[0] ? 0 : value <= cuts[1] ? 1 : 2;
}

/** Shrunk median-residual effects per band: each band's median residual, shrunk by n/(n+6). */
function bandEffects(residuals: Array<{ band: number; residual: number }>): Map<number, number> {
  const byBand = new Map<number, number[]>();
  for (const r of residuals) {
    const list = byBand.get(r.band);
    if (list === undefined) byBand.set(r.band, [r.residual]);
    else list.push(r.residual);
  }
  const effects = new Map<number, number>();
  for (const [band, list] of byBand) {
    if (list.length >= 8) effects.set(band, (median(list) * list.length) / (list.length + CATEGORY_SHRINK_K));
  }
  return effects;
}

/** Category effects: the shrunk median residual of each category's live peers (3 or more). */
function categoryEffects(train: SnapshotProtocol[], asOf: string, terms: TermKey[]): Map<string, number> {
  const numeric = terms.filter((t) => t !== 'category');
  const x = train.map((p) => [1, ...numeric.map((t) => featuresOf(p, asOf)[t as keyof Features] as number)]);
  const y = train.map((p) => Math.log10(p.mcap_usd!));
  const beta = huberFit(x, y);
  const residuals = new Map<string, number[]>();
  train.forEach((p, k) => {
    const pred = x[k]!.reduce((s, v, i) => s + v * beta[i]!, 0);
    const key = p.category ?? '(uncategorised)';
    const list = residuals.get(key);
    if (list === undefined) residuals.set(key, [y[k]! - pred]);
    else list.push(y[k]! - pred);
  });
  const effects = new Map<string, number>();
  for (const [key, list] of residuals) {
    if (list.length >= 3) effects.set(key, (median(list) * list.length) / (list.length + CATEGORY_SHRINK_K));
  }
  return effects;
}

/**
 * Fit the value model on a training set with the given terms. Category, age-band
 * and growth-band effects enter as fixed offsets (shrunk median residuals), never
 * as free columns: a free scale on a shrunk offset would undo the shrinkage.
 * Two passes: fit the numeric terms, take the offsets, refit net of them.
 */
function fitValue(train: SnapshotProtocol[], asOf: string, terms: TermKey[]): ValueFit {
  const numeric = terms.filter((t) => t !== 'category' && t !== 'ageBand' && t !== 'growthBand');
  const design = (rows: SnapshotProtocol[]): number[][] =>
    rows.map((p) => {
      const f = featuresOf(p, asOf);
      return [1, ...numeric.map((t) => f[t as keyof Features] as number)];
    });
  const y = train.map((p) => Math.log10(p.mcap_usd!));
  const ages = train.map((p) => ageDays(asOf, p.listed_at) ?? UNKNOWN_AGE_DAYS);
  const growths = train.map((p) => finite(p.change_7d, 0));
  const ageCuts: [number, number] = [quantile(ages, 1 / 3), quantile(ages, 2 / 3)];
  const growthCuts: [number, number] = [quantile(growths, 1 / 3), quantile(growths, 2 / 3)];
  const x = design(train);
  let effects = new Map<string, number>();
  let ageBandEffect = new Map<number, number>();
  let growthBandEffect = new Map<number, number>();
  let beta = huberFit(x, y);
  const offsetOf = (p: SnapshotProtocol): number =>
    (effects.get(p.category ?? '(uncategorised)') ?? 0) +
    (ageBandEffect.get(bandOf(ageDays(asOf, p.listed_at) ?? UNKNOWN_AGE_DAYS, ageCuts)) ?? 0) +
    (growthBandEffect.get(bandOf(finite(p.change_7d, 0), growthCuts)) ?? 0);
  for (let pass = 0; pass < 2; pass++) {
    const residuals = train.map((p, k) => y[k]! - x[k]!.reduce((s, v, i) => s + v * beta[i]!, 0) - offsetOf(p));
    if (terms.includes('category')) {
      const byCat = new Map<string, number[]>();
      train.forEach((p, k) => {
        const key = p.category ?? '(uncategorised)';
        const list = byCat.get(key);
        if (list === undefined) byCat.set(key, [residuals[k]! + (effects.get(key) ?? 0)]);
        else list.push(residuals[k]! + (effects.get(key) ?? 0));
      });
      effects = new Map();
      for (const [key, list] of byCat) {
        if (list.length >= 3) effects.set(key, (median(list) * list.length) / (list.length + CATEGORY_SHRINK_K));
      }
    }
    if (terms.includes('ageBand')) {
      ageBandEffect = bandEffects(train.map((p, k) => ({ band: bandOf(ages[k]!, ageCuts), residual: residuals[k]! + (ageBandEffect.get(bandOf(ages[k]!, ageCuts)) ?? 0) })));
    }
    if (terms.includes('growthBand')) {
      growthBandEffect = bandEffects(train.map((p, k) => ({ band: bandOf(growths[k]!, growthCuts), residual: residuals[k]! + (growthBandEffect.get(bandOf(growths[k]!, growthCuts)) ?? 0) })));
    }
    const net = train.map((p, k) => y[k]! - offsetOf(p));
    beta = huberFit(x, net);
  }
  const peers = new Map<string, number>();
  for (const p of train) peers.set(p.category ?? '(uncategorised)', (peers.get(p.category ?? '(uncategorised)') ?? 0) + 1);
  return { beta, terms, categoryEffect: effects, categoryPeers: peers, ageBandEffect, growthBandEffect, ageCuts, growthCuts };
}

/** The fitted log10 launch value of one protocol, and each term's multiplicative share. */
function fittedLogValue(fit: ValueFit, p: SnapshotProtocol, asOf: string): { logValue: number; shares: Record<string, number> } {
  const f = featuresOf(p, asOf);
  let logValue = fit.beta[0]!;
  const shares: Record<string, number> = {};
  let numericAt = 0;
  for (const t of fit.terms) {
    let contribution: number;
    if (t === 'category') contribution = fit.categoryEffect.get(p.category ?? '(uncategorised)') ?? 0;
    else if (t === 'ageBand') contribution = fit.ageBandEffect.get(bandOf(ageDays(asOf, p.listed_at) ?? UNKNOWN_AGE_DAYS, fit.ageCuts)) ?? 0;
    else if (t === 'growthBand') contribution = fit.growthBandEffect.get(bandOf(finite(p.change_7d, 0), fit.growthCuts)) ?? 0;
    else {
      contribution = fit.beta[numericAt + 1]! * (f[t as keyof Features] as number);
      numericAt++;
    }
    logValue += contribution;
    shares[t] = contribution;
  }
  return { logValue, shares };
}

/** Median |log10 error| of a fitted model on a test set. */
function valueError(fit: ValueFit, test: SnapshotProtocol[], asOf: string): number {
  return median(test.map((p) => Math.abs(fittedLogValue(fit, p, asOf).logValue - Math.log10(p.mcap_usd!))));
}

/**
 * The held-out tests. Test A: repeated 5-fold by slug hash (4 seeds, pooled).
 * Test B: 10-fold by a different slug hash. A term must pass both. The
 * older-half-to-newer-half split is reported as a stress test: the category mix
 * of old protocols differs from new ones, so it is shown, not used as a gate.
 */
const heldOutCache = new Map<string, { fold: number; foldB: number; temporal: number }>();

function heldOutValueErrors(live: SnapshotProtocol[], asOf: string, terms: TermKey[]): { fold: number; foldB: number; temporal: number } {
  const cacheKey = [...terms].sort().join(',');
  const cached = heldOutCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const result = heldOutValueErrorsUncached(live, asOf, terms);
  heldOutCache.set(cacheKey, result);
  return result;
}

function heldOutValueErrorsUncached(live: SnapshotProtocol[], asOf: string, terms: TermKey[]): { fold: number; foldB: number; temporal: number } {
  const pooled = (foldsCount: number, seedPrefix: string, seeds: number): number => {
    const errors: number[] = [];
    for (let seed = 0; seed < seeds; seed++) {
      const folds: SnapshotProtocol[][] = Array.from({ length: foldsCount }, () => []);
      for (const p of live) folds[slugHash(`${seedPrefix}${p.slug}#${seed}`) % foldsCount]!.push(p);
      for (let i = 0; i < foldsCount; i++) {
        const train = folds.filter((_, j) => j !== i).flat();
        const fit = fitValue(train, asOf, terms);
        for (const p of folds[i]!) errors.push(Math.abs(fittedLogValue(fit, p, asOf).logValue - Math.log10(p.mcap_usd!)));
      }
    }
    return median(errors);
  };
  const dated = live.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const half = Math.floor(dated.length / 2);
  const temporalFit = fitValue(dated.slice(0, half), asOf, terms);
  // Test B: category-stratified 10-fold, so no fold's category mix can flatter or sink a term.
  const stratified = (): number => {
    const errors: number[] = [];
    for (let seed = 0; seed < 2; seed++) {
      const ordered = [...live].sort((a, b) => {
        const ca = a.category ?? '';
        const cb = b.category ?? '';
        if (ca !== cb) return ca < cb ? -1 : 1;
        return slugHash(`${a.slug}#${seed}`) - slugHash(`${b.slug}#${seed}`);
      });
      const folds: SnapshotProtocol[][] = Array.from({ length: 10 }, () => []);
      ordered.forEach((p, i) => folds[i % 10]!.push(p));
      for (let i = 0; i < 10; i++) {
        const train = folds.filter((_, j) => j !== i).flat();
        const fit = fitValue(train, asOf, terms);
        for (const p of folds[i]!) errors.push(Math.abs(fittedLogValue(fit, p, asOf).logValue - Math.log10(p.mcap_usd!)));
      }
    }
    return median(errors);
  };
  return { fold: pooled(5, 'a:', 4), foldB: stratified(), temporal: valueError(temporalFit, dated.slice(half), asOf) };
}

/** The category live share: the shrunk fraction of a category's protocols that record a token. */
function categoryShares(all: SnapshotProtocol[]): { share: Map<string, number>; global: number } {
  const total = new Map<string, number>();
  const liveCount = new Map<string, number>();
  let liveTotal = 0;
  for (const p of all) {
    const key = p.category ?? '(uncategorised)';
    total.set(key, (total.get(key) ?? 0) + 1);
    if (!isPreToken(p)) {
      liveCount.set(key, (liveCount.get(key) ?? 0) + 1);
      liveTotal++;
    }
  }
  const global = liveTotal / Math.max(1, all.length);
  const share = new Map<string, number>();
  for (const [key, n] of total) share.set(key, ((liveCount.get(key) ?? 0) + global * 8) / (n + 8));
  return { share, global };
}

/** The odds model's candidate interaction terms, each a product of two base features. */
const ODDS_INTERACTIONS = [
  { term: 'tvlAge', label: 'log TVL × log age', uses: ['logTvl', 'logAge'] },
  { term: 'catChains', label: 'category share × log chains', uses: ['categoryShare', 'logChains'] },
  { term: 'tvlGrowth', label: 'log TVL × growth', uses: ['logTvl', 'growth'] },
] as const;

type OddsInteraction = (typeof ODDS_INTERACTIONS)[number]['term'];

/** Which odds features a fit uses: the kept interactions, and base terms dropped for a verdict test. */
interface OddsSpec {
  interactions: OddsInteraction[];
  drop: string[];
}

const BASE_ODDS: OddsSpec = { interactions: [], drop: [] };

/**
 * The odds model's feature row: intercept, log TVL, log age, growth and the
 * category live share, then any kept interaction terms in candidate order.
 * A dropped base term is zeroed, and so is every interaction built from it.
 */
function oddsFeatures(p: SnapshotProtocol, asOf: string, shares: { share: Map<string, number>; global: number }, spec: OddsSpec = BASE_ODDS): number[] {
  const f = featuresOf(p, asOf);
  const share = shares.share.get(p.category ?? '(uncategorised)') ?? shares.global;
  const base: Record<string, number> = {
    intercept: 1,
    logTvl: f.logTvl - 7.5,
    logAge: f.logAge - 2.5,
    growth: f.growth,
    categoryShare: share,
    logChains: f.logChains,
  };
  const row = [base.intercept!, base.logTvl!, base.logAge!, base.growth!, base.categoryShare!];
  const names = ['intercept', 'logTvl', 'logAge', 'growth', 'categoryShare'];
  for (const cand of ODDS_INTERACTIONS) {
    if (!spec.interactions.includes(cand.term)) continue;
    const value =
      cand.term === 'tvlAge' ? base.logTvl! * base.logAge! : cand.term === 'catChains' ? (share - shares.global) * f.logChains : base.logTvl! * base.growth!;
    row.push(value);
    names.push(cand.term);
  }
  return row.map((v, i) => {
    const name = names[i]!;
    if (spec.drop.includes(name)) return 0;
    const cand = ODDS_INTERACTIONS.find((c) => c.term === name);
    return cand !== undefined && cand.uses.some((u) => spec.drop.includes(u)) ? 0 : v;
  });
}

/** Logistic regression by 400 fixed gradient passes: deterministic, no clock, no randomness. */
function fitOdds(train: SnapshotProtocol[], asOf: string, shares: { share: Map<string, number>; global: number }, spec: OddsSpec = BASE_ODDS): number[] {
  const x = train.map((p) => oddsFeatures(p, asOf, shares, spec));
  const dim = x[0]!.length;
  const y = train.map((p) => (isPreToken(p) ? 0 : 1));
  const w = new Array<number>(dim).fill(0);
  for (let iter = 0; iter < 400; iter++) {
    const grad = new Array<number>(dim).fill(0);
    for (let k = 0; k < x.length; k++) {
      const z = x[k]!.reduce((s, v, i) => s + v * w[i]!, 0);
      const pr = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
      for (let i = 0; i < dim; i++) grad[i]! += (pr - y[k]!) * x[k]![i]!;
    }
    for (let i = 0; i < dim; i++) w[i]! -= 0.3 * (grad[i]! / x.length + 0.01 * w[i]!);
  }
  return w;
}

/** The AUC of the odds model on a test set: how often a traded protocol outscores a pre-token one. */
function oddsAuc(w: number[], test: SnapshotProtocol[], asOf: string, shares: { share: Map<string, number>; global: number }, spec: OddsSpec = BASE_ODDS): number {
  const scored = test.map((p) => {
    const row = oddsFeatures(p, asOf, shares, spec);
    return { z: row.reduce((s, v, i) => s + v * w[i]!, 0), y: isPreToken(p) ? 0 : 1 };
  });
  const pos = scored.filter((s) => s.y === 1).map((s) => s.z);
  const neg = scored.filter((s) => s.y === 0).map((s) => s.z);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  return wins / Math.max(1, pos.length * neg.length);
}

/** The odds model's fitted probability that a protocol records a token. */
function oddsProb(w: number[], p: SnapshotProtocol, asOf: string, shares: { share: Map<string, number>; global: number }, spec: OddsSpec = BASE_ODDS): number {
  const z = oddsFeatures(p, asOf, shares, spec).reduce((s, v, i) => s + v * w[i]!, 0);
  return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
}

/**
 * Held-out calibration bins for the odds model. Each protocol is scored by the
 * 5-fold model that never trained on it (folds by slug hash, the same split as
 * test A); the out-of-fold probabilities are sorted and cut into 8 equal-count
 * bins, and each bin reports its mean fitted probability against the share of
 * its protocols that actually record a token.
 */
function oddsCalibration(all: SnapshotProtocol[], asOf: string, spec: OddsSpec = BASE_ODDS): Array<{ lo: number; hi: number; n: number; pred: number; actual: number }> {
  const folds: SnapshotProtocol[][] = [[], [], [], [], []];
  for (const p of all) folds[slugHash(p.slug) % 5]!.push(p);
  const scored: Array<{ prob: number; y: number }> = [];
  for (let i = 0; i < 5; i++) {
    const train = folds.filter((_, j) => j !== i).flat();
    const trainShares = categoryShares(train);
    const w = fitOdds(train, asOf, trainShares, spec);
    for (const p of folds[i]!) scored.push({ prob: oddsProb(w, p, asOf, trainShares, spec), y: isPreToken(p) ? 0 : 1 });
  }
  scored.sort((a, b) => a.prob - b.prob);
  const bins: Array<{ lo: number; hi: number; n: number; pred: number; actual: number }> = [];
  const per = Math.floor(scored.length / 8);
  for (let b = 0; b < 8; b++) {
    const slice = scored.slice(b * per, b === 7 ? scored.length : (b + 1) * per);
    if (slice.length === 0) continue;
    bins.push({
      lo: round4(slice[0]!.prob),
      hi: round4(slice[slice.length - 1]!.prob),
      n: slice.length,
      pred: round4(slice.reduce((s, v) => s + v.prob, 0) / slice.length),
      actual: round4(slice.reduce((s, v) => s + v.y, 0) / slice.length),
    });
  }
  return bins;
}

/**
 * The odds model's held-out AUCs under one feature spec: test A is the median
 * of five slug-hash folds, the stress test fits the older half of dated
 * protocols and scores the newer half. combined is their mean, the number an
 * interaction term must improve by at least 0.005 to be kept.
 */
function heldOutOddsAucs(all: SnapshotProtocol[], asOf: string, spec: OddsSpec): { fold: number; temporal: number; combined: number } {
  const folds: SnapshotProtocol[][] = [[], [], [], [], []];
  for (const p of all) folds[slugHash(p.slug) % 5]!.push(p);
  const foldAucs: number[] = [];
  for (let i = 0; i < 5; i++) {
    const train = folds.filter((_, j) => j !== i).flat();
    const trainShares = categoryShares(train);
    foldAucs.push(oddsAuc(fitOdds(train, asOf, trainShares, spec), folds[i]!, asOf, trainShares, spec));
  }
  const dated = all.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const half = Math.floor(dated.length / 2);
  const temporalShares = categoryShares(dated.slice(0, half));
  const temporal = oddsAuc(fitOdds(dated.slice(0, half), asOf, temporalShares, spec), dated.slice(half), asOf, temporalShares, spec);
  const fold = median(foldAucs);
  return { fold, temporal, combined: (fold + temporal) / 2 };
}

/**
 * Out-of-fold residuals of the value model on the live peers. The peers are
 * split into five folds by slug hash; each fold is predicted by the value fit
 * on the other four, so no peer's own market cap trained its prediction.
 * The residual is log10(actual) - fitted log10 value: +0.30 means the market
 * priced the peer about twice the fitted value.
 */
function oofResiduals(live: SnapshotProtocol[], asOf: string, terms: TermKey[]): RadarData['value_fit']['residuals'] {
  const folds: SnapshotProtocol[][] = [[], [], [], [], []];
  for (const p of live) folds[slugHash(p.slug) % 5]!.push(p);
  const residuals: number[] = [];
  for (let i = 0; i < 5; i++) {
    const train = folds.filter((_, j) => j !== i).flat();
    const fit = fitValue(train, asOf, terms);
    for (const p of folds[i]!) residuals.push(Math.log10(p.mcap_usd!) - fittedLogValue(fit, p, asOf).logValue);
  }
  const width = 0.25;
  const lo = Math.floor(Math.min(...residuals) / width) * width;
  const hi = Math.ceil(Math.max(...residuals) / width) * width;
  const bins: Array<{ lo: number; hi: number; n: number }> = [];
  for (let b = lo; b < hi; b += width) {
    bins.push({ lo: round4(b), hi: round4(b + width), n: residuals.filter((r) => r >= b && r < b + width).length });
  }
  const share = (cut: number): number => round4(residuals.filter((r) => Math.abs(r) <= cut).length / Math.max(1, residuals.length));
  return {
    n: residuals.length,
    median: round4(median(residuals)),
    median_abs: round4(median(residuals.map(Math.abs))),
    within_03: share(0.3),
    within_05: share(0.5),
    q10: round4(quantile(residuals, 0.1)),
    q90: round4(quantile(residuals, 0.9)),
    bins,
  };
}

/**
 * The 12-month launch odds of a pre-token protocol: the fitted age hazard.
 * F is the fitted share of peers that record a token; the hazard is the rate at
 * which peers of this age cross over, so the odds fall as the no-token run lengthens.
 */
function launchOdds12(w: number[], p: SnapshotProtocol, asOf: string, shares: { share: Map<string, number>; global: number }, spec: OddsSpec = BASE_ODDS): number {
  const f = oddsProb(w, p, asOf, shares, spec);
  const age = ageDays(asOf, p.listed_at) ?? UNKNOWN_AGE_DAYS;
  // The age slope of the logit: the log-age weight plus, when the TVL x age
  // interaction is kept, its weight times this protocol's centred log TVL.
  const at = spec.interactions.indexOf('tvlAge');
  const ageSlope = w[2]! + (at >= 0 ? w[5 + at]! * (featuresOf(p, asOf).logTvl - 7.5) : 0);
  const hazardPerDay = (f * (1 - f) * Math.max(0, ageSlope)) / ((age + 30) * Math.LN10);
  return Math.min(0.85, Math.max(0.01, 1 - Math.exp(-hazardPerDay * 365)));
}

/** How much capital one farm plan positions, from the protocol's own TVL. */
function planCapital(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 100_000_000) return 500;
  if (p.tvl_usd >= 20_000_000) return 250;
  return 100;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The farm verdict and its arithmetic for one protocol at its plan capital. */
function farmVerdict(ev: number, fitted: number, p: SnapshotProtocol, age: number | null): {
  capital: number;
  evPayout: number;
  conditionalPayout: number;
  cost: number;
  netPerHour: number;
  verdict: string;
} {
  const capital = planCapital(p);
  const hold = holdDaysFor(age);
  const shareOfPool = capital / Math.max(1, p.tvl_usd);
  const evPayout = ev * shareOfPool * (COMMUNITY_SHARE / FARMER_TVL_SHARE);
  const conditionalPayout = fitted * shareOfPool * (COMMUNITY_SHARE / FARMER_TVL_SHARE);
  const gas = capital >= 500 ? 12 : capital >= 250 ? 8 : 5;
  const cost = gas + capital * CAPITAL_COST_RATE * (hold / 365);
  const netPerHour = (evPayout - cost) / PLAN_HOURS;
  const verdict = netPerHour >= 1 ? 'Farm now' : netPerHour >= -2 ? 'Farm — cheap option' : 'Skip — EV below cost';
  return { capital, evPayout, conditionalPayout, cost, netPerHour, verdict };
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The category's two qualifying actions, in the words a farmer can follow. */
function actionsFor(p: SnapshotProtocol, capital: number, chain: string): [string, string] {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('uncollateralized')) {
    return [
      `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`,
      `Borrow $20 against the deposit, keep the health factor above 2, and repay it after a week.`,
    ];
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm') || c.includes('liquidity')) {
    return [
      `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`,
      `Swap $10 through the pool once a week so the wallet shows trading activity, not only a deposit.`,
    ];
  }
  if (c.includes('risk') || c.includes('curator') || c.includes('allocator') || c.includes('vault') || c.includes('manager')) {
    return [
      `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares in the same wallet.`,
      `Split a second deposit across a different ${name} vault a week later, so the wallet shows breadth.`,
    ];
  }
  if (c.includes('rwa') || c.includes('real world')) {
    return [
      `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`,
      `Check the yield accrual once a week and keep the receipt token in the same wallet.`,
    ];
  }
  if (c.includes('stak') || c.includes('restak')) {
    return [
      `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token.`,
      `Restake the receipt once, if the protocol offers it, and leave the position staked.`,
    ];
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis') || c.includes('options') || c.includes('synthetic')) {
    return [
      `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`,
      `Close the position after a week and open a fresh one, so the wallet shows repeated use.`,
    ];
  }
  if (c.includes('payment') || c.includes('card')) {
    return [
      `Fund a ${name} account with $${capital} on ${chain} and make one real payment through it.`,
      `Set one recurring payment of $10 a month through ${name} and leave it running.`,
    ];
  }
  if (c.includes('chain')) {
    return [
      `Bridge $${capital} of USDC to ${chain} and use it in the chain's flagship app.`,
      `Make one transaction on ${chain} each week from the same wallet.`,
    ];
  }
  if (c.includes('insurance')) {
    return [
      `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`,
      `Extend the cover once before it lapses, from the same wallet.`,
    ];
  }
  if (c.includes('stable') || c.includes('wrapper')) {
    return [
      `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`,
      `Provide $25 of the stable asset as liquidity on ${chain} for a week.`,
    ];
  }
  if (c.includes('prediction')) {
    return [
      `Fund $${capital} and place one market position on ${name}.`,
      `Settle the position and place a second one the following week.`,
    ];
  }
  if (c.includes('govern') || c.includes('index') || c.includes('locker')) {
    return [
      `Deposit $${capital} into ${name} on ${chain} and delegate the voting power it gives.`,
      `Vote on one live proposal from the same wallet.`,
    ];
  }
  if (c.includes('launchpad')) {
    return [
      `Deposit $${capital} into ${name}'s launch pool on ${chain} and keep the allocation rights.`,
      `Take part in one launch sale with a small ticket, from the same wallet.`,
    ];
  }
  if (c.includes('privacy')) {
    return [
      `Deposit $${capital} into ${name}'s pool on ${chain} and make one shielded transfer.`,
      `Withdraw a small amount after a week, leaving the rest in the pool.`,
    ];
  }
  return [
    `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`,
    `Make a second deposit of $25 a week later, from the same wallet.`,
  ];
}

/** A date `days` after the snapshot's as_of, as YYYY-MM-DD. Deterministic: no clock is read. */
function datePlus(asOf: string, days: number): string {
  const t = Date.parse(`${asOf}T00:00:00Z`) + days * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * A protocol's farm plan: ten dated steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL, age)
 * and from its fitted verdict, never from a hand-written list of names.
 */
export function farmSteps(
  p: SnapshotProtocol,
  asOf: string,
  verdict: { capital: number; evPayout: number; conditionalPayout: number; cost: number; netPerHour: number; verdict: string },
  watchlist = false,
): FarmStep[] {
  const chain = chainOf(p);
  const capital = verdict.capital;
  const age = ageDays(asOf, p.listed_at);
  const hold = holdDaysFor(age);
  const [first, second] = actionsFor(p, capital, chain);
  const gas = capital >= 500 ? 12 : capital >= 250 ? 8 : 5;
  // Costs are split three ways everywhere: gas, a slippage budget for entering
  // and leaving (0.4% of the capital moved), and the opportunity cost of the
  // capital at 5%/yr over the holding window.
  const slip = Math.max(1, Math.round(capital * 0.004 * 100) / 100);
  const oppCost = capital * CAPITAL_COST_RATE * (hold / 365);
  const capCost = Math.max(0, verdict.cost - gas);
  const chainNote =
    p.chains.length > 1
      ? `${chain} is the first chain ${p.name} lists (it also runs on ${p.chains.slice(1, 3).join(' and ')}); farm there first`
      : `${chain} is the only chain ${p.name} lists, so every step stays on ${chain}`;
  const g = p.change_7d;
  const timing =
    g === null
      ? `its 7-day TVL change is unreported, so enter in one go and recheck the trend at day 7`
      : g > 2
        ? `TVL rose ${g.toFixed(1)}% in 7 days, so enter this week while activity is rising`
        : g < -2
          ? `TVL fell ${Math.abs(g).toFixed(1)}% in 7 days, so split the entry into two tranches a week apart`
          : `TVL is roughly flat over 7 days (${g > 0 ? '+' : ''}${g.toFixed(1)}%), so enter in one go this week`;
  const listNote = watchlist
    ? `${p.name} is on the house watchlist, so keep the farm log especially complete: watchlist farms are the ones a snapshot is most likely to check`
    : `${p.name} is an early find, not on the house watchlist, so treat this as a cheap option and never size it above the plan capital`;
  const steps: FarmStep[] = [];
  const add = (text: string, cost: string, time: string): void => {
    steps.push({ text, cost, time });
  };
  add(
    `Day 0 (${datePlus(asOf, 1)}): use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. ${listNote}.`,
    'under $3 of gas for the first transaction; no slippage; no capital committed yet',
    '5 minutes',
  );
  add(
    `Day 0: ${first} Entry timing: ${timing}; ${chainNote}.`,
    `$${capital} of capital; about $${gas} of gas on ${chain}; slippage budget about $${slip.toFixed(2)}; opportunity cost about $${oppCost.toFixed(2)} over the ${hold}-day hold at 5%/yr`,
    '15 minutes to set up',
  );
  add(
    `Day 7 (${datePlus(asOf, 8)}): ${second}`,
    `about $${gas} of gas on ${chain}; slippage budget about $${(slip / 4).toFixed(2)} on the smaller move; the $${capital} stays committed`,
    '10 minutes',
  );
  add(
    `Days 14, 21 and 28: make one qualifying action each week on ${chain}, such as a deposit, a borrow, a swap or a vote, from the same wallet.`,
    'about $2 of gas a week; keep each move small so slippage stays under $0.50 a week',
    '10 minutes a week',
  );
  add(
    `Weekly: open ${p.name}'s own points or rewards page and finish any quest it lists; only ever use the link the protocol itself publishes.`,
    'no fee to check; no capital moved',
    '10 minutes a week',
  );
  add(
    p.chains.length > 1
      ? `Day 21: repeat the first action on a second chain ${p.name} runs on (${p.chains[1]}), with $25, so the wallet is not single-chain.`
      : `Day 21: top the position up by $25 on ${chain} so the wallet shows a rising balance, not a one-off deposit.`,
    '$25 of capital; about $3 of gas; slippage budget about $0.10; opportunity cost about $0.10 for the rest of the hold',
    '10 minutes',
  );
  add(
    `Hold the position for at least ${hold} days (until ${datePlus(asOf, hold + 1)}) so the activity is counted in more than one snapshot.`,
    `the $${capital} stays in the position; opportunity cost about $${oppCost.toFixed(2)} at 5%/yr; no gas while holding`,
    `${hold} days`,
  );
  add(
    `Day ${hold}: write the wallet, the dates and every transaction in a farm log, and check the position still qualifies.`,
    'no fee; no capital moved',
    '10 minutes',
  );
  add(
    `Verdict at this size: ${verdict.verdict}. Expected payout $${verdict.evPayout.toFixed(2)} against $${verdict.cost.toFixed(2)} of cost (about $${gas} gas plus $${capCost.toFixed(2)} of capital cost; slippage budgeted separately at about $${slip.toFixed(2)}), $${verdict.netPerHour.toFixed(2)} per hour over ${PLAN_HOURS} hours; if the token launches at the fitted value the same position pays about $${verdict.conditionalPayout.toFixed(2)}.`,
    'no fee to decide',
    '5 minutes',
  );
  add(
    `If a token launches, claim only from the protocol's own page, never pay anyone to claim for you, and keep the farm log with the claim.`,
    'no fee to claim; budget about $3 of gas to move the claimed tokens',
    '10 minutes',
  );
  return steps;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The four live peers nearest in log TVL within the category, for the detail view. */
function comparablesFor(fit: ValueFit, p: SnapshotProtocol, live: SnapshotProtocol[], asOf: string): Comparable[] {
  const logTvl = Math.log10(Math.max(1, p.tvl_usd));
  return live
    .filter((q) => q.category === p.category)
    .sort((a, b) => Math.abs(Math.log10(a.tvl_usd) - logTvl) - Math.abs(Math.log10(b.tvl_usd) - logTvl))
    .slice(0, 4)
    .map((q) => ({
      name: q.name,
      slug: q.slug,
      mcap_usd: q.mcap_usd!,
      tvl_usd: q.tvl_usd,
      multiple: round4(q.mcap_usd! / q.tvl_usd),
      fitted_usd: Math.round(10 ** fittedLogValue(fit, q, asOf).logValue),
    }));
}

/** Everything the dashboard renders, and the board the gate checks, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const asOf = snapshot.as_of;
  const watchlist = new Set(snapshot.watchlist);
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);

  // Value model: every term is tested on both held-out splits. A core term is kept
  // only if dropping it from the full model makes both tests worse; a candidate term
  // joins only if adding it makes both tests better.
  // Forward selection from the structural term. log TVL is tested against an
  // intercept-only model; each further term joins only if it improves the combined
  // held-out error (the mean of tests A and B) by at least 0.002 and worsens
  // neither test by more than 0.01. The noise control faces the same rule.
  const verdicts: TermVerdict[] = [];
  const keptTerms: TermKey[] = ['logTvl'];
  const interceptOnly = heldOutValueErrors(live, asOf, []);
  let current = heldOutValueErrors(live, asOf, keptTerms);
  verdicts.push({
    term: 'logTvl',
    label: 'log TVL',
    kept: true,
    fold_error: round4(current.fold),
    temporal_error: round4(current.foldB),
    fold_error_without: round4(interceptOnly.fold),
    temporal_error_without: round4(interceptOnly.foldB),
    stress_error: round4(current.temporal),
    stress_error_without: round4(interceptOnly.temporal),
  });
  const combined = (e: { fold: number; foldB: number }): number => (e.fold + e.foldB) / 2;
  const remaining: TermKey[] = ['ageBand', 'growthBand', 'category', 'logChains', 'noise'];
  const tried = new Map<TermKey, { withTerm: { fold: number; foldB: number; temporal: number }; without: { fold: number; foldB: number; temporal: number } }>();
  for (let round = 0; round < remaining.length; round++) {
    let best: { term: TermKey; errors: { fold: number; foldB: number; temporal: number } } | null = null;
    for (const term of remaining) {
      if (keptTerms.includes(term)) continue;
      const withTerm = heldOutValueErrors(live, asOf, [...keptTerms, term]);
      tried.set(term, { withTerm, without: current });
      const improves = combined(withTerm) < combined(current) - 0.002 && withTerm.fold < current.fold + 0.01 && withTerm.foldB < current.foldB + 0.01;
      if (improves && (best === null || combined(withTerm) < combined(best.errors))) best = { term, errors: withTerm };
    }
    if (best === null) break;
    keptTerms.push(best.term);
    current = best.errors;
  }
  for (const term of remaining) {
    const t = tried.get(term)!;
    verdicts.push({
      term,
      label: VALUE_TERMS.find((x) => x.key === term)!.label,
      kept: keptTerms.includes(term),
      fold_error: round4(t.withTerm.fold),
      temporal_error: round4(t.withTerm.foldB),
      fold_error_without: round4(t.without.fold),
      temporal_error_without: round4(t.without.foldB),
      stress_error: round4(t.withTerm.temporal),
      stress_error_without: round4(t.without.temporal),
    });
  }
  const valueFit = fitValue(live, asOf, keptTerms);
  const betaOf = (term: TermKey): number => {
    if (term === 'category' || term === 'ageBand' || term === 'growthBand') return valueFit.terms.includes(term) ? 1 : 0;
    const at = valueFit.terms.filter((t) => t !== 'category' && t !== 'ageBand' && t !== 'growthBand').indexOf(term);
    return at < 0 ? 0 : round4(valueFit.beta[at + 1]!);
  };
  const residuals = live.map((p) => Math.log10(p.mcap_usd!) - fittedLogValue(valueFit, p, asOf).logValue);
  const intervalLow = quantile(residuals, 0.1);
  const intervalHigh = quantile(residuals, 0.9);

  // Odds model, scored on the same two held-out tests. Interaction terms are
  // tested one at a time against the base model and kept greedily: a term
  // joins only if the combined held-out AUC (mean of test A and the stress
  // split) improves by at least 0.005. Rejected terms stay in the verdict
  // table with the AUC they scored, so the test is visible either way.
  const shares = categoryShares(snapshot.protocols);
  const baseAucs = heldOutOddsAucs(snapshot.protocols, asOf, BASE_ODDS);
  const interactionTests = ODDS_INTERACTIONS.map((cand) => {
    const withTerm = heldOutOddsAucs(snapshot.protocols, asOf, { interactions: [cand.term], drop: [] });
    return { cand, withTerm, delta: withTerm.combined - baseAucs.combined };
  });
  const keptInteractions: OddsInteraction[] = [];
  let currentAucs = baseAucs;
  for (;;) {
    let best: { term: OddsInteraction; aucs: { fold: number; temporal: number; combined: number } } | null = null;
    for (const cand of ODDS_INTERACTIONS) {
      if (keptInteractions.includes(cand.term)) continue;
      const aucs = heldOutOddsAucs(snapshot.protocols, asOf, { interactions: [...keptInteractions, cand.term], drop: [] });
      if (aucs.combined - currentAucs.combined >= 0.005 && (best === null || aucs.combined > best.aucs.combined)) best = { term: cand.term, aucs };
    }
    if (best === null) break;
    keptInteractions.push(best.term);
    currentAucs = best.aucs;
  }
  const oddsSpec: OddsSpec = { interactions: keptInteractions, drop: [] };
  const oddsW = fitOdds(snapshot.protocols, asOf, shares, oddsSpec);
  const foldAucFinal = currentAucs.fold;
  const temporalAuc = currentAucs.temporal;
  // Odds term verdicts: drop one feature at a time from the final model and
  // re-score both held-out tests. Dropping a base term also drops every kept
  // interaction built from it.
  const oddsTerms = [
    { term: 'logTvl', label: 'log TVL' },
    { term: 'logAge', label: 'log age (hazard)' },
    { term: 'growth', label: '7-day growth' },
    { term: 'categoryShare', label: 'category live share' },
  ];
  const oddsVerdicts = oddsTerms.map((t) => {
    const without = heldOutOddsAucs(snapshot.protocols, asOf, { interactions: keptInteractions, drop: [t.term] });
    return {
      term: t.term,
      label: t.label,
      kept: without.combined < currentAucs.combined,
      fold_auc: round4(foldAucFinal),
      fold_auc_without: round4(without.fold),
      temporal_auc: round4(temporalAuc),
      temporal_auc_without: round4(without.temporal),
    };
  });
  for (const t of interactionTests) {
    oddsVerdicts.push({
      term: t.cand.term,
      label: `${t.cand.label} (interaction)`,
      kept: keptInteractions.includes(t.cand.term),
      fold_auc: round4(t.withTerm.fold),
      fold_auc_without: round4(baseAucs.fold),
      temporal_auc: round4(t.withTerm.temporal),
      temporal_auc_without: round4(baseAucs.temporal),
    });
  }
  const interactionWeight = (term: OddsInteraction): number => {
    const at = keptInteractions.indexOf(term);
    return at < 0 ? 0 : round4(oddsW[5 + at]!);
  };

  // Lanes, then the board ranked by EV.
  const boardProtocols = snapshot.protocols.filter((p) => laneOf(p, watchlist) === 'board');
  const scored = boardProtocols.map((p) => {
    const { logValue, shares: termShares } = fittedLogValue(valueFit, p, asOf);
    const fitted = 10 ** logValue;
    const odds = launchOdds12(oddsW, p, asOf, shares, oddsSpec);
    const ev = fitted * odds;
    const age = ageDays(asOf, p.listed_at);
    const verdict = farmVerdict(ev, fitted, p, age);
    return { p, fitted, odds, ev, age, verdict, termShares };
  });
  scored.sort((a, b) => b.ev - a.ev || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const board: BoardRow[] = scored.map((s, i) => {
    const steps = farmSteps(s.p, asOf, s.verdict, watchlist.has(s.p.slug)).map(stepText);
    const note =
      `fitted 10^(${round4(valueFit.beta[0]!)} + ${betaOf('logTvl')} x log10($${s.p.tvl_usd.toLocaleString('en-US')}) + ${(s.termShares.category ?? 0).toFixed(2)} category) = $${Math.round(s.fitted).toLocaleString('en-US')}; ` +
      `x ${(s.odds * 100).toFixed(1)}% 12-month odds = EV $${Math.round(s.ev).toLocaleString('en-US')}`;
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      age_days: s.age,
      token_status: 'pre-token',
      lane: 'board',
      watchlist: watchlist.has(s.p.slug),
      implied_value_usd: Math.max(1, Math.round(s.ev)),
      fitted_value_usd: Math.max(1, Math.round(s.fitted)),
      odds_12m: round4(s.odds),
      ev_low_usd: Math.max(1, Math.round(s.ev * 10 ** intervalLow)),
      ev_high_usd: Math.max(1, Math.round(s.ev * 10 ** intervalHigh)),
      verdict: s.verdict.verdict,
      value_note: note,
      farm_steps: steps,
    };
  });

  const rows: RadarRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    age_days: s.age,
    watchlist: watchlist.has(s.p.slug),
    fitted_value_usd: Math.max(1, Math.round(s.fitted)),
    odds_12m: round4(s.odds),
    ev_usd: Math.max(1, Math.round(s.ev)),
    ev_low_usd: Math.max(1, Math.round(s.ev * 10 ** intervalLow)),
    ev_high_usd: Math.max(1, Math.round(s.ev * 10 ** intervalHigh)),
    terms: {
      value_per_tvl: round4(s.fitted / Math.max(1, s.p.tvl_usd)),
      category: round4(10 ** (s.termShares.category ?? 0)),
      tvl_log: round4(s.termShares.logTvl ?? 0),
      category_log: round4(s.termShares.category ?? 0),
    },
    verdict: s.verdict.verdict,
    plan_capital_usd: s.verdict.capital,
    ev_payout_usd: round4(s.verdict.evPayout),
    conditional_payout_usd: round4(s.verdict.conditionalPayout),
    plan_cost_usd: round4(s.verdict.cost),
    plan_hours: PLAN_HOURS,
    net_per_hour_usd: round4(s.verdict.netPerHour),
    value_note: board[i]!.value_note,
    farm_steps: board[i]!.farm_steps,
    comparables: comparablesFor(valueFit, s.p, live, asOf),
    peer_points: live
      .filter((q) => q.category === s.p.category)
      .sort((a, b) => Math.abs(Math.log10(a.tvl_usd) - Math.log10(Math.max(1, s.p.tvl_usd))) - Math.abs(Math.log10(b.tvl_usd) - Math.log10(Math.max(1, s.p.tvl_usd))))
      .slice(0, 14)
      .map((q) => ({ slug: q.slug, tvl_usd: q.tvl_usd, mcap_usd: q.mcap_usd! })),
  }));

  const aside: AsideRow[] = snapshot.protocols
    .filter((p) => laneOf(p, watchlist) === 'aside')
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, reason: asideReason(p) ?? 'set aside' }));

  const liveRows: LiveRow[] = snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 24)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d }));

  const evs = board.map((r) => r.implied_value_usd).sort((a, b) => a - b);
  const radar: RadarData = {
    as_of: asOf,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    total_protocols: snapshot.protocols.length,
    board_size: board.length,
    aside_size: aside.length,
    trades_size: snapshot.protocols.filter((p) => !isPreToken(p)).length,
    watchlist_size: snapshot.watchlist.length,
    watchlist_covered: board.filter((r) => r.watchlist).length,
    early_size: board.filter((r) => !r.watchlist).length,
    live_peers: live.length,
    median_ev_usd: evs[Math.floor(evs.length / 2)] ?? 0,
    total_ev_usd: evs.reduce((s, v) => s + v, 0),
    value_fit: {
      beta: {
        intercept: round4(valueFit.beta[0]!),
        log_tvl: betaOf('logTvl'),
        log_age: betaOf('ageBand'),
        growth: betaOf('growthBand'),
        category_scale: betaOf('category'),
      },
      category_effects: [...valueFit.categoryEffect.entries()]
        .map(([category, effect]) => ({ category, peers: valueFit.categoryPeers.get(category) ?? 0, effect: round4(effect) }))
        .sort((a, b) => b.effect - a.effect),
      age_bands: [0, 1, 2].map((band) => ({
        band,
        up_to_days: band === 2 ? null : Math.round(valueFit.ageCuts[band as 0 | 1]),
        effect: round4(valueFit.ageBandEffect.get(band) ?? 0),
      })),
      growth_bands: [0, 1, 2].map((band) => ({
        band,
        up_to_pct: band === 2 ? null : round4(valueFit.growthCuts[band as 0 | 1]),
        effect: round4(valueFit.growthBandEffect.get(band) ?? 0),
      })),
      fold_median_log_error: round4(current.fold),
      temporal_median_log_error: round4(current.temporal),
      interval_low_log: round4(intervalLow),
      interval_high_log: round4(intervalHigh),
      terms: verdicts,
      scatter: live.map((p) => ({ slug: p.slug, actual: p.mcap_usd!, fitted: Math.round(10 ** fittedLogValue(valueFit, p, asOf).logValue) })),
      residuals: oofResiduals(live, asOf, keptTerms),
    },
    odds_fit: {
      weights: {
        intercept: round4(oddsW[0]!),
        log_tvl: round4(oddsW[1]!),
        log_age: round4(oddsW[2]!),
        growth: round4(oddsW[3]!),
        category_share: round4(oddsW[4]!),
        tvl_age: interactionWeight('tvlAge'),
        cat_chains: interactionWeight('catChains'),
        tvl_growth: interactionWeight('tvlGrowth'),
      },
      interactions: {
        base_combined_auc: round4(baseAucs.combined),
        final_combined_auc: round4(currentAucs.combined),
        kept: keptInteractions.map((t) => ODDS_INTERACTIONS.find((c) => c.term === t)!.label),
        tested: interactionTests.map((t) => ({
          term: t.cand.term,
          label: t.cand.label,
          kept: keptInteractions.includes(t.cand.term),
          delta_combined: round4(t.delta),
        })),
      },
      fold_auc: round4(foldAucFinal),
      temporal_auc: round4(temporalAuc),
      calibration: oddsCalibration(snapshot.protocols, asOf, oddsSpec),
      terms: oddsVerdicts,
    },
    farm_assumptions: { community_share: COMMUNITY_SHARE, farmer_tvl_share: FARMER_TVL_SHARE, capital_cost_rate: CAPITAL_COST_RATE, plan_hours: PLAN_HOURS },
    rows,
    aside,
    live: liveRows,
  };
  return { board, radar };
}

/** Refuse with a SnapshotError unless `ok` holds. */
function check(ok: boolean, message: string): void {
  if (!ok) throw new SnapshotError(message);
}

/** One protocol out of the snapshot's record, refused unless it is the shape the model scores. */
function protocolFrom(v: unknown, i: number): SnapshotProtocol {
  check(typeof v === 'object' && v !== null && !Array.isArray(v), `snapshot.json's protocol ${i} is not an object`);
  const p = v as Record<string, unknown>;
  check(
    typeof p.slug === 'string' && typeof p.name === 'string' && typeof p.tvl_usd === 'number' && Number.isFinite(p.tvl_usd),
    `snapshot.json's protocol ${i} lacks a slug, a name or a TVL`,
  );
  return {
    slug: p.slug as string,
    name: p.name as string,
    category: typeof p.category === 'string' ? p.category : null,
    chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
    tvl_usd: p.tvl_usd as number,
    change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
    mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
    listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
    gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
    symbol: typeof p.symbol === 'string' ? p.symbol : null,
  };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  check(typeof raw === 'object' && raw !== null && !Array.isArray(raw), 'snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  check(typeof o.as_of === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.as_of), 'snapshot.json has no as_of date');
  check(typeof o.source === 'string', 'snapshot.json has no source');
  check(typeof o.floor_usd === 'number' && Number.isSafeInteger(o.floor_usd) && o.floor_usd > 0, 'snapshot.json has no floor_usd');
  check(Array.isArray(o.protocols), 'snapshot.json has no protocols array');
  check(o.protocols.length > 0, 'snapshot.json has no protocols to score');
  check(
    Array.isArray(o.watchlist) && o.watchlist.every((s) => typeof s === 'string'),
    'snapshot.json has no watchlist of slugs',
  );
  const protocols = (o.protocols as unknown[]).map((v, i) => protocolFrom(v, i));
  return {
    as_of: o.as_of as string,
    source: o.source as string,
    floor_usd: o.floor_usd as number,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows, under the 100 the gate wants`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
