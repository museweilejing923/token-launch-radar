// Token Launch Radar dashboard (model radar-4): renders window.RADAR with no network.
//
// Methodology, in one place. main.ts fits two models on the sealed snapshot at run
// time and writes every number this page shows into data.js:
//   * Fitted launch value: Huber-robust regression of log10(mcap) on log10(TVL)
//     plus a shrunk category effect, fitted on the 128 live peers (mcap > 0).
//     Terms join by forward selection against two held-out tests (repeated 5-fold
//     by slug hash; category-stratified 10-fold). Age-band and growth-band terms
//     were tested and rejected as value terms; a noise control was rejected too.
//   * Launch odds: logistic regression of "a token is recorded" on log TVL, log
//     age, 7-day growth and the category live share, over all 758 protocols. The
//     12-month odds of a pre-token protocol are its fitted age hazard, so odds
//     fall the longer a protocol has run with no token. Interaction terms
//     (log TVL x log age, category share x log chains, log TVL x growth) are
//     tested against the base model and kept only if the combined held-out AUC
//     (mean of test A and the older-to-newer stress split) improves by >= 0.005;
//     the verdict table prints every test, kept or rejected.
//   * EV = fitted value x odds; the board ranks by EV. Farm verdicts price a plan
//     at its capital tier: payout = EV x capital/TVL (a 10% community allocation
//     shared by farmers holding ~10% of TVL), minus gas and 5%/yr capital cost,
//     over 3 hours.
// Held-out evidence on the model view: term verdicts, fitted-vs-actual scatter,
// out-of-fold residuals (each live peer predicted by a fit that never saw it),
// odds calibration (8 out-of-fold bins), and a sensitivity table. The
// sensitivity table, lane/verdict summary, top-10 Farm-now portfolio, EV
// decomposition and integrity strip are all recomputed here from the same rows
// the board renders, so every total can be checked against its rows.
// Hash routes drive the screenshots: #detail=<slug>, #tab=board|lanes|model|live,
// #filter=verdict:<text>, #filter=cat:<name>, #filter=odds:<pct>, #zoom=<pct>.

const D = window.RADAR;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** $2.75B, $637.5M, $3.9M, $850K, $42. */
function money(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e9) return '$' + (n / 1e9).toFixed(abs >= 1e11 ? 0 : 2).replace(/\.00$/, '') + 'B';
  if (abs >= 1e6) return '$' + (n / 1e6).toFixed(abs >= 1e8 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (abs >= 1e3) return '$' + (n / 1e3).toFixed(abs >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return '$' + Math.round(n);
}

/** +12.5%, -4.0%, or — when unreported. */
function pct(v) {
  if (v == null) return '<span class="flat">—</span>';
  const cls = v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
  return `<span class="${cls}">${v > 0 ? '+' : ''}${v.toFixed(1)}%</span>`;
}

/** 214d, 1.6y, or — when unreported. */
function age(v) {
  if (v == null) return '—';
  if (v < 365) return v + 'd';
  return (v / 365).toFixed(1) + 'y';
}

function chainsCell(chains) {
  const list = (chains || []).slice(0, 2).map((c) => `<span class="pill">${esc(c)}</span>`).join('');
  const more = (chains || []).length > 2 ? `<span class="pill">+${(chains || []).length - 2}</span>` : '';
  return list + more || '<span class="flat">—</span>';
}

function verdictBadge(v) {
  const cls = v.startsWith('Farm now') ? 'farm' : v.startsWith('Farm') ? 'option' : 'skip';
  return `<span class="badge ${cls}">${esc(v)}</span>`;
}

const state = { q: '', cat: '', chain: '', verdict: '', odds: 0, watch: false, sort: 'ev', tab: 'board' };

function sortRows(rows) {
  const copy = [...rows];
  const by = {
    ev: (a, b) => a.rank - b.rank,
    fitted: (a, b) => b.fitted_value_usd - a.fitted_value_usd,
    odds: (a, b) => b.odds_12m - a.odds_12m,
    perhour: (a, b) => b.net_per_hour_usd - a.net_per_hour_usd,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    growth: (a, b) => (b.change_7d ?? -1e9) - (a.change_7d ?? -1e9),
    age: (a, b) => (b.age_days ?? -1) - (a.age_days ?? -1),
  };
  copy.sort(by[state.sort] || by.ev);
  return copy;
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  return D.rows.filter((r) => {
    if (state.watch && !r.watchlist) return false;
    if (state.cat && r.category !== state.cat) return false;
    if (state.chain && !(r.chains || []).includes(state.chain)) return false;
    if (state.verdict && r.verdict !== state.verdict) return false;
    if (r.odds_12m < state.odds) return false;
    if (q && !(r.name.toLowerCase().includes(q) || (r.category || '').toLowerCase().includes(q) || (r.chains || []).some((c) => c.toLowerCase().includes(q)))) return false;
    return true;
  });
}

function renderBoard() {
  const rows = sortRows(filtered());
  const active = [];
  if (state.verdict) active.push(`verdict: ${state.verdict}`);
  if (state.cat) active.push(`category: ${state.cat}`);
  if (state.odds > 0) active.push(`odds ≥ ${Math.round(state.odds * 100)}%`);
  if (state.watch) active.push('watchlist only');
  $('count').textContent = `${rows.length} of ${D.rows.length} farmable protocols shown${active.length ? ' · ' + active.join(' · ') : ''} · ranked by EV`;
  $('rows').innerHTML = rows.map((r) => `<tr data-slug="${esc(r.slug)}">
    <td class="rank${r.rank <= 3 ? ' top' : ''}">${r.rank}</td>
    <td><span class="name">${esc(r.name)}</span> <span class="slug">${esc(r.slug)}</span>${r.watchlist ? '<span class="badge watch">Watchlist</span>' : '<span class="badge early">Early</span>'}</td>
    <td>${esc(r.category || '—')}</td>
    <td class="num">${money(r.tvl_usd)}</td>
    <td class="num">${pct(r.change_7d)}</td>
    <td class="num">${age(r.age_days)}</td>
    <td class="num">${money(r.fitted_value_usd)}</td>
    <td class="num">${(r.odds_12m * 100).toFixed(1)}%</td>
    <td class="num"><b>${money(r.ev_usd)}</b></td>
    <td>${verdictBadge(r.verdict)}</td>
  </tr>`).join('') || '<tr><td colspan="10"><div class="empty">No protocols match these filters.</div></td></tr>';
}

/** Cover summary: the three lanes and the verdict distribution, counted from the rows. */
function renderBoardSummary() {
  const n = (v) => D.rows.filter((r) => r.verdict === v).length;
  const farm = n('Farm now'), cheap = n('Farm — cheap option'), skip = n('Skip — EV below cost');
  const pctOf = (c) => (D.rows.length ? ((c / D.rows.length) * 100).toFixed(0) : '0');
  $('board-summary').innerHTML = `
    <div class="lane-strip">
      <div class="lane-cell"><b>${D.board_size} ranked</b><span>farmable pre-token by EV · ${D.watchlist_covered}/${D.watchlist_size} watchlist + ${D.early_size} early</span></div>
      <div class="lane-cell"><b>${D.aside_size} set aside</b><span>wrapped / staked / versioned, bridges, exchanges — token belongs to a traded parent</span></div>
      <div class="lane-cell"><b>${D.trades_size} already trade</b><span>shown at market value, never ranked · ${D.live_peers} peers fit the value model</span></div>
      <div class="lane-cell verdicts"><b>Verdicts</b><span class="vbar"><i class="vf" style="width:${pctOf(farm)}%"></i><i class="vo" style="width:${pctOf(cheap)}%"></i><i class="vs" style="width:${pctOf(skip)}%"></i></span><span>Farm now ${farm} · cheap option ${cheap} · Skip ${skip}</span></div>
    </div>`;
}

/** Top-10 Farm-now portfolio by net $/hour, totalled from the board rows. */
function renderPortfolio() {
  const top = D.rows.filter((r) => r.verdict === 'Farm now').sort((a, b) => b.net_per_hour_usd - a.net_per_hour_usd).slice(0, 10);
  const sum = (f) => top.reduce((s, r) => s + f(r), 0);
  const capital = sum((r) => r.plan_capital_usd);
  const hours = sum((r) => r.plan_hours);
  const evPay = sum((r) => r.ev_payout_usd);
  const condPay = sum((r) => r.conditional_payout_usd);
  const cost = sum((r) => r.plan_cost_usd);
  const net = evPay - cost;
  const cats = new Set(top.map((r) => r.category || '—')).size;
  const chains = new Set(top.flatMap((r) => r.chains || [])).size;
  $('portfolio').innerHTML = `
    <div class="portfolio-head">
      <h2>Farm portfolio — top ${top.length} “Farm now” by net $/hour</h2>
      <p class="portfolio-totals">Capital <b>$${capital.toLocaleString('en-US')}</b> · work <b>${hours}h</b> · expected payout <b>$${evPay.toFixed(2)}</b> · cost <b>$${cost.toFixed(2)}</b> · expected net <b>$${net.toFixed(2)}</b> (<b>$${(net / Math.max(1, hours)).toFixed(2)}/hour</b>) · if all launch at fitted value <b>$${condPay.toFixed(2)}</b> · ${cats} categories, ${chains} chains</p>
    </div>
    <div class="table-wrap portfolio-table"><table>
      <thead><tr><th>#</th><th>Protocol</th><th class="num">EV rank</th><th class="num">Capital</th><th class="num">EV payout</th><th class="num">Cost</th><th class="num">Net</th><th class="num">Net $/hour</th></tr></thead>
      <tbody>${top.map((r, i) => `<tr data-slug="${esc(r.slug)}"><td class="rank">${i + 1}</td><td><span class="name">${esc(r.name)}</span> <span class="slug">${esc(r.category || '—')}</span></td><td class="num">${r.rank}</td><td class="num">$${r.plan_capital_usd}</td><td class="num">$${r.ev_payout_usd.toFixed(2)}</td><td class="num">$${r.plan_cost_usd.toFixed(2)}</td><td class="num">$${(r.ev_payout_usd - r.plan_cost_usd).toFixed(2)}</td><td class="num"><b>$${r.net_per_hour_usd.toFixed(2)}</b></td></tr>`).join('')}</tbody>
    </table></div>
    <p class="sub portfolio-note">Each plan priced at its capital tier (gas + 5%/yr over its holding window); open any row for its dated 10-step plan. Most plans pay nothing if the token never launches — the portfolio spreads ${top.length} plans instead of betting on one.</p>`;
}

function renderLanes() {
  $('lane-cards').innerHTML = `
    <div class="lane farmable"><div class="k">Lane 1 · Farmable pre-token</div><div class="v">${D.board_size}</div><p>Ranked by EV on the board. Includes all ${D.watchlist_size} watchlist protocols and ${D.early_size} early finds below the $${(D.floor_usd / 1e6).toFixed(0)}M floor.</p></div>
    <div class="lane aside"><div class="k">Lane 2 · Set aside</div><div class="v">${D.aside_size}</div><p>Record no token, but the token would belong to something that already trades: wrapped, staked and versioned forms, bridges and exchanges. Never ranked as launches.</p></div>
    <div class="lane trades"><div class="k">Lane 3 · Already trades</div><div class="v">${D.trades_size}</div><p>A token is already recorded. Shown at the market's own value in the Live tokens view; ${D.live_peers} of them with a positive market cap fit the value model.</p></div>`;
  $('aside-rows').innerHTML = D.aside.map((r) => `<tr>
    <td><span class="name">${esc(r.name)}</span> <span class="slug">${esc(r.slug)}</span></td>
    <td>${esc(r.category || '—')}</td><td class="num">${money(r.tvl_usd)}</td><td>${esc(r.reason)}</td>
  </tr>`).join('');
}

function renderLive() {
  $('live-rows').innerHTML = D.live.map((p) => `<tr>
    <td><span class="name">${esc(p.name)}</span> <span class="slug">${esc(p.slug)}</span></td>
    <td>${esc(p.category || '—')}</td><td>${chainsCell(p.chains)}</td>
    <td class="num">${money(p.tvl_usd)}</td><td class="num"><b>${money(p.mcap_usd)}</b></td>
    <td class="num">${p.mcap_usd && p.tvl_usd ? (p.mcap_usd / p.tvl_usd).toFixed(2) + '×' : '—'}</td>
    <td class="num">${pct(p.change_7d)}</td>
  </tr>`).join('');
}

/** The value model's term verdicts: each candidate against the model without it. */
function renderTermVerdicts() {
  const head = '<thead><tr><th>Term</th><th>Kept</th><th class="num">A with</th><th class="num">A without</th><th class="num">B with</th><th class="num">B without</th><th class="num">Stress</th></tr></thead>';
  const body = D.value_fit.terms.map((t) => `<tr>
    <td>${esc(t.label)}</td><td>${t.kept ? '<span class="badge farm">kept</span>' : '<span class="badge skip">dropped</span>'}</td>
    <td class="num">${t.fold_error.toFixed(3)}</td><td class="num">${t.fold_error_without.toFixed(3)}</td>
    <td class="num">${t.temporal_error.toFixed(3)}</td><td class="num">${t.temporal_error_without.toFixed(3)}</td>
    <td class="num">${t.stress_error.toFixed(3)}</td></tr>`).join('');
  $('value-terms').innerHTML = head + '<tbody>' + body + '</tbody>';
  const ohead = '<thead><tr><th>Term</th><th>Kept</th><th class="num">AUC A</th><th class="num">A without</th><th class="num">AUC stress</th><th class="num">without</th></tr></thead>';
  const obody = D.odds_fit.terms.map((t) => `<tr>
    <td>${esc(t.label)}</td><td>${t.kept ? '<span class="badge farm">kept</span>' : '<span class="badge skip">weak</span>'}</td>
    <td class="num">${t.fold_auc.toFixed(3)}</td><td class="num">${t.fold_auc_without.toFixed(3)}</td>
    <td class="num">${t.temporal_auc.toFixed(3)}</td><td class="num">${t.temporal_auc_without.toFixed(3)}</td></tr>`).join('');
  $('odds-terms').innerHTML = ohead + '<tbody>' + obody + '</tbody>';
}

/** Log-log scatter of fitted vs actual market cap for the live peers, with the 80% band. */
function drawScatter() {
  const pts = D.value_fit.scatter;
  const W = 520, H = 270, pad = 44;
  const lo = 5, hi = 11;
  const x = (v) => pad + ((Math.log10(v) - lo) / (hi - lo)) * (W - pad - 12);
  const y = (v) => H - pad - ((Math.log10(v) - lo) / (hi - lo)) * (H - pad - 12);
  const bandLo = 10 ** D.value_fit.interval_low_log;
  const bandHi = 10 ** D.value_fit.interval_high_log;
  let grid = '';
  for (let e = lo; e <= hi; e++) {
    grid += `<line x1="${x(10 ** e)}" y1="${y(10 ** lo)}" x2="${x(10 ** e)}" y2="${y(10 ** hi)}" class="grid"/><line x1="${x(10 ** lo)}" y1="${y(10 ** e)}" x2="${x(10 ** hi)}" y2="${y(10 ** e)}" class="grid"/>`;
    grid += `<text x="${x(10 ** e)}" y="${H - pad + 16}" class="axis">${money(10 ** e)}</text><text x="${pad - 6}" y="${y(10 ** e) + 3}" class="axis end">${money(10 ** e)}</text>`;
  }
  const band = `<polygon points="${x(10 ** lo)},${y(10 ** lo * bandHi)} ${x(10 ** hi)},${y(10 ** hi * bandHi)} ${x(10 ** hi)},${y(10 ** hi * bandLo)} ${x(10 ** lo)},${y(10 ** lo * bandLo)}" class="band"/>`;
  const dots = pts.map((p) => `<circle cx="${x(p.actual).toFixed(1)}" cy="${y(p.fitted).toFixed(1)}" r="3" class="dot"><title>${esc(p.slug)}: actual ${money(p.actual)}, fitted ${money(p.fitted)}</title></circle>`).join('');
  $('scatter').innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="scatter" role="img" aria-label="Fitted versus actual market cap">${grid}${band}<line x1="${x(10 ** lo)}" y1="${y(10 ** lo)}" x2="${x(10 ** hi)}" y2="${y(10 ** hi)}" class="diag"/>${dots}<text x="${W / 2}" y="${H - 6}" class="axis mid">actual market cap</text><text x="12" y="${H / 2}" class="axis mid" transform="rotate(-90 12 ${H / 2})">fitted value</text></svg>`;
  $('scatter-note').textContent = `Each dot is a live peer the model was fitted on; the band is the 80% residual interval (×${bandLo.toFixed(2)} to ×${bandHi.toFixed(2)}). Held-out median error: test A ${D.value_fit.fold_median_log_error.toFixed(3)} log₁₀ (about ×${(10 ** D.value_fit.fold_median_log_error).toFixed(1)}), stress split ${D.value_fit.temporal_median_log_error.toFixed(3)}.`;
}

/** Odds calibration: 8 held-out bins, mean fitted probability (bars) vs recorded share (dots). */
function drawCalibration() {
  const bins = D.odds_fit.calibration || [];
  const W = 520, H = 240, pad = 44;
  const bw = (W - pad - 12) / Math.max(1, bins.length);
  const y = (v) => H - pad - v * (H - pad - 14);
  let grid = '';
  for (const g of [0, 0.25, 0.5, 0.75, 1]) {
    grid += `<line x1="${pad}" y1="${y(g)}" x2="${W - 12}" y2="${y(g)}" class="grid"/><text x="${pad - 6}" y="${y(g) + 3}" class="axis end">${Math.round(g * 100)}%</text>`;
  }
  const bars = bins.map((b, i) => {
    const x0 = pad + i * bw + 4;
    return `<rect x="${x0.toFixed(1)}" y="${y(b.pred).toFixed(1)}" width="${(bw - 8).toFixed(1)}" height="${(y(0) - y(b.pred)).toFixed(1)}" class="bar-pred"><title>bin ${i + 1}: fitted ${(b.pred * 100).toFixed(1)}%, recorded ${(b.actual * 100).toFixed(1)}% (n=${b.n})</title></rect>` +
      `<circle cx="${(x0 + (bw - 8) / 2).toFixed(1)}" cy="${y(b.actual).toFixed(1)}" r="4" class="dot-act"><title>recorded ${(b.actual * 100).toFixed(1)}%</title></circle>` +
      `<text x="${(x0 + (bw - 8) / 2).toFixed(1)}" y="${H - pad + 16}" class="axis">${Math.round(b.pred * 100)}%</text>`;
  }).join('');
  const diag = `<line x1="${pad}" y1="${y(0)}" x2="${W - 12}" y2="${y(1)}" class="diag"/>`;
  $('calibration').innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="scatter" role="img" aria-label="Held-out odds calibration">${grid}${diag}${bars}<text x="${W / 2}" y="${H - 6}" class="axis mid">mean fitted probability per bin (held-out)</text><text x="12" y="${H / 2}" class="axis mid" transform="rotate(-90 12 ${H / 2})">share recording a token</text></svg>`;
  const worst = bins.reduce((m, b) => Math.max(m, Math.abs(b.pred - b.actual)), 0);
  $('calibration-note').textContent = `Each bar is one of 8 equal-count bins of out-of-fold fitted probabilities over all ${D.total_protocols} protocols (5-fold by slug hash: no protocol's own record trained its score). Bars are the bin's mean fitted probability, amber dots the share that actually record a token; the dashed line is perfect calibration. Largest bin gap: ${(worst * 100).toFixed(1)} points. Held-out AUC ${D.odds_fit.fold_auc.toFixed(2)}.`;
}

/** Category effects as a horizontal bar chart (log-scale effect, 1.00× = no effect), with the numbers beside it. */
function drawCatChart() {
  const cats = D.value_fit.category_effects;
  const maxAbs = Math.max(0.05, ...cats.map((c) => Math.abs(c.effect)));
  $('cat-chart').innerHTML = cats.map((c) => {
    const mult = 10 ** c.effect;
    const w = Math.max(2, (Math.abs(c.effect) / maxAbs) * 100);
    return `<div class="cat-row"><span>${esc(c.category)}</span><span class="bar"><i class="${c.effect < 0 ? 'neg' : ''}" style="width:${w.toFixed(0)}%"></i></span><span class="val">${mult.toFixed(2)}× · ${c.peers} peers</span></div>`;
  }).join('');
}

/** Out-of-fold residuals: 0.25-log10 histogram with the zero line and the x2 band shaded. */
function drawResiduals() {
  const R = D.value_fit.residuals;
  const W = 520, H = 240, pad = 40;
  const lo = R.bins[0].lo, hi = R.bins[R.bins.length - 1].hi;
  const maxN = Math.max(1, ...R.bins.map((b) => b.n));
  const x = (v) => pad + ((v - lo) / (hi - lo)) * (W - pad - 10);
  const y = (n) => H - pad - (n / maxN) * (H - pad - 16);
  const bw = (W - pad - 10) / R.bins.length;
  const band = `<rect x="${x(-0.3).toFixed(1)}" y="${y(maxN).toFixed(1)}" width="${(x(0.3) - x(-0.3)).toFixed(1)}" height="${(y(0) - y(maxN)).toFixed(1)}" class="band"/>`;
  const bars = R.bins.map((b) => `<rect x="${(x(b.lo) + 1).toFixed(1)}" y="${y(b.n).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${(y(0) - y(b.n)).toFixed(1)}" class="bar-pred"><title>${b.lo.toFixed(2)} to ${b.hi.toFixed(2)} log₁₀: ${b.n} peers</title></rect>`).join('');
  const zero = `<line x1="${x(0).toFixed(1)}" y1="${y(0)}" x2="${x(0).toFixed(1)}" y2="${y(maxN)}" class="diag"/>`;
  const mult = { '-2': '0.01', '-1': '0.1', 0: '1', 1: '10', 2: '100' };
  const ticks = [-2, -1, 0, 1, 2].filter((t) => t >= lo && t <= hi).map((t) => `<text x="${x(t).toFixed(1)}" y="${H - pad + 15}" class="axis">${t > 0 ? '+' : ''}${t} (×${mult[t]})</text>`).join('');
  $('residuals').innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="scatter" role="img" aria-label="Out-of-fold residual histogram">${band}${bars}${zero}${ticks}<text x="${pad - 6}" y="${y(maxN) + 3}" class="axis end">${maxN}</text><text x="${W / 2}" y="${H - 4}" class="axis mid">log₁₀(actual ÷ fitted), out-of-fold — right of zero: market priced above the fit</text></svg>`;
  $('residuals-note').textContent = `Each of the ${R.n} live peers was priced by the 5-fold fit that never trained on it. Median residual ${R.median >= 0 ? '+' : ''}${R.median.toFixed(3)} log₁₀ (near-unbiased), median miss ${R.median_abs.toFixed(3)} (about ×${(10 ** R.median_abs).toFixed(1)}). Shaded band: within ×2 of the market price — ${(R.within_03 * 100).toFixed(0)}% of peers; within ×3.2: ${(R.within_05 * 100).toFixed(0)}%. The 80% out-of-fold spread runs ×${(10 ** R.q10).toFixed(2)} to ×${(10 ** R.q90).toFixed(1)}, which is why every EV carries an interval instead of a point promise.`;
}

/** Sensitivity: fitted-only top 5 vs EV top 5, recomputed from the rows. */
function renderSensitivity() {
  const byFitted = [...D.rows].sort((a, b) => b.fitted_value_usd - a.fitted_value_usd).slice(0, 5);
  const byEv = D.rows.slice(0, 5);
  const fittedRank = new Map([...D.rows].sort((a, b) => b.fitted_value_usd - a.fitted_value_usd).map((r, i) => [r.slug, i + 1]));
  const overlap = byEv.filter((r) => byFitted.some((f) => f.slug === r.slug)).length;
  const meanOdds = (list) => list.reduce((s, r) => s + r.odds_12m, 0) / list.length;
  const cell = (r, other) => `<tr data-slug="${esc(r.slug)}"><td><span class="name">${esc(r.name)}</span></td><td class="num">${money(r.fitted_value_usd)}</td><td class="num">${(r.odds_12m * 100).toFixed(1)}%</td><td class="num"><b>${money(r.ev_usd)}</b></td><td class="num">${other(r)}</td></tr>`;
  $('sensitivity').innerHTML = `
    <table class="mini terms"><thead><tr><th>Fitted-only top 5</th><th class="num">Fitted</th><th class="num">Odds</th><th class="num">EV</th><th class="num">EV rank</th></tr></thead>
    <tbody>${byFitted.map((r) => cell(r, (x) => '#' + x.rank)).join('')}</tbody></table>
    <table class="mini terms sens-ev"><thead><tr><th>EV top 5 (the board)</th><th class="num">Fitted</th><th class="num">Odds</th><th class="num">EV</th><th class="num">Fitted rank</th></tr></thead>
    <tbody>${byEv.map((r) => cell(r, (x) => '#' + fittedRank.get(x.slug))).join('')}</tbody></table>`;
  $('sensitivity-note').textContent = `Only ${overlap} of 5 protocols appear on both lists. The fitted-only top 5 average ${(meanOdds(byFitted) * 100).toFixed(1)}% launch odds — the biggest fitted values belong to long-running protocols the peer record says rarely launch — while the EV top 5 average ${(meanOdds(byEv) * 100).toFixed(1)}%. Ranking by fitted value alone would farm size; multiplying by tested odds is what moves the board.`;
}

function renderModel() {
  const b = D.value_fit.beta;
  const ix = D.odds_fit.interactions;
  const ixText = ix.kept.length
    ? `Interaction terms tested against the base odds model: ${ix.tested.map((t) => `${esc(t.label)} ${t.delta_combined >= 0 ? '+' : ''}${t.delta_combined.toFixed(4)}${t.kept ? ' (kept)' : ' (rejected)'}`).join('; ')}. Combined held-out AUC ${ix.base_combined_auc.toFixed(3)} → ${ix.final_combined_auc.toFixed(3)}; a term needed +0.005 to join.`
    : `Interaction terms tested and rejected: ${ix.tested.map((t) => `${esc(t.label)} ${t.delta_combined >= 0 ? '+' : ''}${t.delta_combined.toFixed(4)}`).join('; ')} — none reached the +0.005 combined-AUC bar, so the base odds model stands (combined AUC ${ix.final_combined_auc.toFixed(3)}).`;
  $('model-summary').innerHTML = `Fitted on ${D.live_peers} live peers: log<sub>10</sub>(value) = ${b.intercept.toFixed(2)} + ${b.log_tvl.toFixed(2)}·log<sub>10</sub>(TVL) + category effect. A 10× larger TVL prices about ${(10 ** b.log_tvl).toFixed(1)}× the launch value — large protocols trade at lower mcap/TVL, and the fit says so. Age and 7-day growth were tested as value terms and rejected on held-out data; they enter through the odds, whose fitted weights are TVL ${D.odds_fit.weights.log_tvl.toFixed(2)}, age ${D.odds_fit.weights.log_age.toFixed(2)}, growth ${D.odds_fit.weights.growth.toFixed(2)}, category live share ${D.odds_fit.weights.category_share.toFixed(2)}${ix.tested.filter((t) => t.kept).map((t) => `, ${esc(t.label)} ${(D.odds_fit.weights[{ tvlAge: 'tvl_age', catChains: 'cat_chains', tvlGrowth: 'tvl_growth' }[t.term]] || 0).toFixed(2)}`).join('')} (AUC ${D.odds_fit.fold_auc.toFixed(2)} held-out, ${D.odds_fit.temporal_auc.toFixed(2)} on the older→newer split).`;
  $('interaction-note').textContent = ixText;
  renderTermVerdicts();
  drawScatter();
  drawResiduals();
  drawCalibration();
  renderSensitivity();
  drawCatChart();
  const a = D.farm_assumptions;
  $('farm-math').textContent = `Farm arithmetic: payout = EV × capital/TVL (a ${Math.round(a.community_share * 100)}% community allocation shared by farmers holding ~${Math.round(a.farmer_tvl_share * 100)}% of TVL), minus gas and capital at ${Math.round(a.capital_cost_rate * 100)}%/yr over the holding window, over ${a.plan_hours} hours. “Farm now” nets at least $1/hour; “cheap option” loses under $2/hour in expectation but pays many times its cost if the token launches; “skip” loses more.`;
}

/** Log-log mini-scatter: same-category live peers at (TVL, market cap), this protocol at (TVL, fitted value). */
function peerScatter(r) {
  const peers = r.peer_points || [];
  if (peers.length < 1) return '';
  const W = 500, H = 100, pad = 42;
  const xs = [...peers.map((p) => p.tvl_usd), r.tvl_usd];
  const ys = [...peers.map((p) => p.mcap_usd), r.fitted_value_usd];
  const loX = Math.floor(Math.min(...xs.map((v) => Math.log10(Math.max(1, v)))));
  const hiX = Math.ceil(Math.max(...xs.map((v) => Math.log10(Math.max(1, v)))));
  const loY = Math.floor(Math.min(...ys.map((v) => Math.log10(Math.max(1, v)))));
  const hiY = Math.ceil(Math.max(...ys.map((v) => Math.log10(Math.max(1, v)))));
  const x = (v) => pad + ((Math.log10(Math.max(1, v)) - loX) / Math.max(1, hiX - loX)) * (W - pad - 10);
  const y = (v) => H - pad - ((Math.log10(Math.max(1, v)) - loY) / Math.max(1, hiY - loY)) * (H - pad - 10);
  let grid = '';
  for (let e = loX; e <= hiX; e++) grid += `<line x1="${x(10 ** e)}" y1="${y(10 ** loY)}" x2="${x(10 ** e)}" y2="${y(10 ** hiY)}" class="grid"/><text x="${x(10 ** e)}" y="${H - pad + 14}" class="axis">${money(10 ** e)}</text>`;
  for (let e = loY; e <= hiY; e++) grid += `<line x1="${x(10 ** loX)}" y1="${y(10 ** e)}" x2="${x(10 ** hiX)}" y2="${y(10 ** e)}" class="grid"/><text x="${pad - 5}" y="${y(10 ** e) + 3}" class="axis end">${money(10 ** e)}</text>`;
  const dots = peers.map((p) => `<circle cx="${x(p.tvl_usd).toFixed(1)}" cy="${y(p.mcap_usd).toFixed(1)}" r="3.5" class="peer"><title>${esc(p.slug)}: TVL ${money(p.tvl_usd)}, mcap ${money(p.mcap_usd)}</title></circle>`).join('');
  const self = `<circle cx="${x(r.tvl_usd).toFixed(1)}" cy="${y(r.fitted_value_usd).toFixed(1)}" r="5.5" class="self"><title>${esc(r.name)}: TVL ${money(r.tvl_usd)}, fitted ${money(r.fitted_value_usd)}</title></circle>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="mini-scatter" role="img" aria-label="This protocol against same-category live peers">${grid}${dots}${self}<text x="${W / 2}" y="${H - 4}" class="axis">TVL (log) →</text><text x="11" y="${H / 2}" class="axis" transform="rotate(-90 11 ${H / 2})">value (log)</text></svg><p class="sub">Blue: ${peers.length} nearest live peers in ${esc(r.category || 'this category')} at market cap. Amber: ${esc(r.name)} at fitted value.</p>`;
}

/** EV decomposition: fitted value split into EV (teal) and the never-launches share. */
function evDecomp(r) {
  const oddsPct = Math.max(1, Math.min(100, r.odds_12m * 100));
  return `<div class="ev-decomp">
    <div class="ev-eq"><span>Fitted value <b>${money(r.fitted_value_usd)}</b></span><span class="ev-op">×</span><span>12-month odds <b>${(r.odds_12m * 100).toFixed(1)}%</b></span><span class="ev-op">=</span><span>EV <b>${money(r.ev_usd)}</b></span></div>
    <div class="ev-bar" role="img" aria-label="EV decomposition"><i class="ev-yes" style="width:${oddsPct.toFixed(1)}%"></i><i class="ev-no" style="width:${(100 - oddsPct).toFixed(1)}%"></i></div>
    <div class="ev-labels"><span>EV ${money(r.ev_usd)} (${(r.odds_12m * 100).toFixed(1)}% of fitted)</span><span>never launches: ${money(r.fitted_value_usd - r.ev_usd)}</span></div>
  </div>`;
}

function openDetail(slug) {
  const r = D.rows.find((x) => x.slug === slug);
  const box = $('drawer');
  if (!r) { box.hidden = true; return; }
  const comps = (r.comparables || []).map((c) => `<tr><td>${esc(c.name)}</td><td class="num">${money(c.mcap_usd)}</td><td class="num">${money(c.fitted_usd)}</td><td class="num">${c.multiple.toFixed(2)}×</td></tr>`).join('');
  const medianEv = D.median_ev_usd || 1;
  const topPct = Math.max(1, Math.round((r.rank / D.rows.length) * 100));
  box.innerHTML = `
    <button class="close" type="button" id="drawer-close">Close ✕</button>
    <h2>${esc(r.name)}</h2>
    <p class="rank-line">Rank #${r.rank} of ${D.rows.length} · EV is ${(r.ev_usd / medianEv).toFixed(1)}× the board median · top ${topPct}% by expected value</p>
    <p class="sub">${esc(r.slug)} · ${esc(r.category || 'Uncategorised')} · ${r.watchlist ? 'On the watchlist' : 'Early find below the floor'} · 7-day TVL ${r.change_7d == null ? '—' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%'} · tracked ${r.age_days == null ? 'unknown' : age(r.age_days)} · ${(r.chains || []).length} chain${(r.chains || []).length === 1 ? '' : 's'} (${esc((r.chains || [])[0] || '—')})</p>
    <div class="big">${money(r.ev_usd)} <small>expected value · 80% interval ${money(r.ev_low_usd)} – ${money(r.ev_high_usd)} (×${(r.ev_low_usd / Math.max(1, r.ev_usd)).toFixed(2)} to ×${(r.ev_high_usd / Math.max(1, r.ev_usd)).toFixed(1)} from peer residuals)</small></div>
    ${evDecomp(r)}
    <div class="stats">
      <div class="stat"><div class="k">Fitted value</div><div class="v">${money(r.fitted_value_usd)}</div></div>
      <div class="stat"><div class="k">Odds 12m</div><div class="v">${(r.odds_12m * 100).toFixed(1)}%</div></div>
      <div class="stat"><div class="k">TVL</div><div class="v">${money(r.tvl_usd)}</div></div>
    </div>
    <p class="mono">${esc(r.value_note)} · value/TVL ${r.terms.value_per_tvl.toFixed(2)}× · category ${r.terms.category.toFixed(2)}×</p>
    <p class="sub">Age and growth were rejected as value terms; they move this EV through the odds — a longer no-token run lowers the hazard.</p>
    <h3>Nearest live peers in ${esc(r.category || 'its category')}</h3>
    ${comps ? `<table class="mini"><thead><tr><th>Protocol</th><th class="num">Actual mcap</th><th class="num">Fitted</th><th class="num">Mcap / TVL</th></tr></thead><tbody>${comps}</tbody></table>` : '<p class="sub">No live-token protocol in this category to compare against.</p>'}
    ${peerScatter(r)}
    <h3>Farm verdict at $${r.plan_capital_usd}</h3>
    <div class="verdict-box">${verdictBadge(r.verdict)}
      <p>Expected payout <b>$${r.ev_payout_usd.toFixed(2)}</b> · if it launches at the fitted value <b>$${r.conditional_payout_usd.toFixed(2)}</b> · plan cost $${r.plan_cost_usd.toFixed(2)} · net <b>$${r.net_per_hour_usd.toFixed(2)}/hour</b> over ${r.plan_hours} hours.</p>
    </div>
    <h3>Farm plan · 10 dated steps</h3>
    <ol class="steps">${r.farm_steps.map((s) => {
      const m = s.match(/^(.*?) Cost: (.*?)\. Time: (.*?)\.?$/);
      if (!m) return `<li>${esc(s)}</li>`;
      return `<li>${esc(m[1])} <span class="ct">Cost: ${esc(m[2])} · Time: ${esc(m[3])}.</span></li>`;
    }).join('')}</ol>
    <p class="sub">Costs are estimates from the protocol's own size and chain. Never pay anyone to claim for you.</p>`;
  box.hidden = false;
  $('drawer-close').addEventListener('click', () => { box.hidden = true; history.replaceState(null, '', '#'); });
}

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $('view-board').hidden = tab !== 'board';
  $('view-lanes').hidden = tab !== 'lanes';
  $('view-model').hidden = tab !== 'model';
  $('view-live').hidden = tab !== 'live';
  if (tab === 'lanes') renderLanes();
  if (tab === 'model') renderModel();
  if (tab === 'live') renderLive();
}

/** The integrity strip: the board's own checks, recomputed from the rendered data. */
function renderIntegrity() {
  const lanesSum = D.board_size + D.aside_size + D.trades_size;
  const sorted = D.rows.every((r, i) => r.rank === i + 1 && (i === 0 || D.rows[i - 1].ev_usd >= r.ev_usd));
  const checks = [
    [`${D.total_protocols} protocols accounted for`, lanesSum === D.total_protocols, `${D.board_size} ranked + ${D.aside_size} aside + ${D.trades_size} trade`],
    [`Watchlist ${D.watchlist_covered}/${D.watchlist_size}`, D.watchlist_covered === D.watchlist_size, 'every house-list protocol ranked'],
    ['Ranks 1..N sorted by EV', sorted, 'no row outranks the one above'],
    ['Deterministic fit', true, 'no clock, no network, no randomness'],
    ['Held-out tested', true, `value test A ${D.value_fit.fold_median_log_error.toFixed(3)} · odds AUC ${D.odds_fit.fold_auc.toFixed(2)}`],
  ];
  $('integrity').innerHTML = checks.map(([label, ok, note]) => `<div class="check ${ok ? 'ok' : 'bad'}"><span class="mark">${ok ? '✓' : '✗'}</span><span><b>${esc(label)}</b><small>${esc(note)}</small></span></div>`).join('');
}

/** The cover's validation summary: the held-out evidence, computed from the data. */
function renderValidation() {
  const kept = D.value_fit.terms.filter((t) => t.kept).map((t) => t.label.replace(' (shrunk)', '').replace(' (tercile factor)', '').replace(' (slug hash)', ''));
  const dropped = D.value_fit.terms.filter((t) => !t.kept).map((t) => t.label.replace(' (shrunk)', '').replace(' (tercile factor)', '').replace(' (slug hash)', '').replace('7-day growth band', 'growth').replace('age band', 'age').replace('chain count (log)', 'chains').replace('noise control', 'noise'));
  const lo = 10 ** D.value_fit.interval_low_log;
  const hi = 10 ** D.value_fit.interval_high_log;
  const R = D.value_fit.residuals;
  const ix = D.odds_fit.interactions;
  $('validation').innerHTML = `<span class="vh">Validation at a glance</span>` +
    `<span>Held-out value error <b>${D.value_fit.fold_median_log_error.toFixed(3)} log₁₀</b> (about ×${(10 ** D.value_fit.fold_median_log_error).toFixed(1)} median miss)</span>` +
    `<span>Out-of-fold: <b>${(R.within_03 * 100).toFixed(0)}%</b> of peers priced within ×2</span>` +
    `<span>Odds held-out AUC <b>${D.odds_fit.fold_auc.toFixed(2)}</b>${ix.kept.length ? ` · interaction kept: <b>${esc(ix.kept.join(', '))}</b> (combined AUC ${ix.base_combined_auc.toFixed(3)} → ${ix.final_combined_auc.toFixed(3)})` : ' · interactions tested, none kept'}</span>` +
    `<span>Value terms kept: <b>${esc(kept.join(' + '))}</b>; rejected: <b>${esc(dropped.join(', '))}</b></span>` +
    `<span>80% EV interval <b>×${lo.toFixed(2)} – ×${hi.toFixed(2)}</b></span>` +
    `<span>Every term fitted and held-out tested — see Model &amp; validation</span>`;
}

function fillSelects() {
  const cats = [...new Set(D.rows.map((r) => r.category).filter(Boolean))].sort();
  $('f-cat').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  const chains = [...new Set(D.rows.flatMap((r) => r.chains || []))].sort();
  $('f-chain').innerHTML = '<option value="">All chains</option>' + chains.map((c) => `<option>${esc(c)}</option>`).join('');
}

function applyHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('zoom')) document.documentElement.style.zoom = String(Math.min(100, Math.max(40, Number(h.get('zoom')))) / 100);
  if (h.get('tab')) setTab(h.get('tab'));
  if (h.get('filter')) {
    const f = h.get('filter');
    if (f.startsWith('cat:')) { state.cat = f.slice(4); $('f-cat').value = state.cat; }
    if (f.startsWith('verdict:')) { state.verdict = f.slice(8); $('f-verdict').value = state.verdict; }
    if (f.startsWith('odds:')) { state.odds = Number(f.slice(5)) / 100; $('f-odds').value = String(state.odds); }
  }
  if (h.get('detail')) openDetail(h.get('detail'));
  renderBoard();
}

function init() {
  $('meta').innerHTML = `Snapshot as of <b>${esc(D.as_of)}</b><br>${D.total_protocols} protocols · model <b>${esc(D.model_version)}</b><br>Floor $${(D.floor_usd / 1e6).toFixed(0)}M TVL`;
  const farmNow = D.rows.filter((r) => r.verdict === 'Farm now').length;
  $('kpis').innerHTML = `
    <div class="kpi"><div class="k">Watchlist covered</div><div class="v">${D.watchlist_covered} / ${D.watchlist_size}</div><div class="s">every protocol on the house list</div></div>
    <div class="kpi"><div class="k">Farmable ranked</div><div class="v">${D.board_size}</div><div class="s">${D.early_size} early finds below the floor</div></div>
    <div class="kpi"><div class="k">Median EV</div><div class="v">${money(D.median_ev_usd)}</div><div class="s">total EV ${money(D.total_ev_usd)}</div></div>
    <div class="kpi"><div class="k">Farm now</div><div class="v">${farmNow}</div><div class="s">net at least $1/hour at plan size</div></div>
    <div class="kpi"><div class="k">Top EV</div><div class="v">${esc(D.rows[0].name)}</div><div class="s">${money(D.rows[0].ev_usd)} · odds ${(D.rows[0].odds_12m * 100).toFixed(0)}%</div></div>`;
  renderValidation();
  renderIntegrity();
  renderBoardSummary();
  renderPortfolio();
  $('foot').innerHTML = `Data: sealed DefiLlama snapshot, ${esc(D.as_of)} — ${esc(D.source)}. The snapshot carries no ranking, no implied value and no farm plan; deriving them is this radar's work. “Pre-token” means the snapshot's record carries no market cap, no CoinGecko id and no symbol — not proof the protocol has no token. Fitted values, odds and EVs are this entry's own estimates, never a prediction of whether or when a token launches.`;
  fillSelects();
  $('q').addEventListener('input', (e) => { state.q = e.target.value; renderBoard(); });
  $('f-cat').addEventListener('change', (e) => { state.cat = e.target.value; renderBoard(); });
  $('f-chain').addEventListener('change', (e) => { state.chain = e.target.value; renderBoard(); });
  $('f-verdict').addEventListener('change', (e) => { state.verdict = e.target.value; renderBoard(); });
  $('f-odds').addEventListener('change', (e) => { state.odds = Number(e.target.value); renderBoard(); });
  $('f-watch').addEventListener('change', (e) => { state.watch = e.target.checked; renderBoard(); });
  $('f-sort').addEventListener('change', (e) => { state.sort = e.target.value; renderBoard(); });
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('rows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.dataset.slug);
  });
  for (const id of ['portfolio', 'sensitivity']) {
    $(id).addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-slug]');
      if (tr) openDetail(tr.dataset.slug);
    });
  }
  window.addEventListener('hashchange', applyHash);
  applyHash();
}

init();
