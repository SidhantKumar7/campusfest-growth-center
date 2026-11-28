/* CampusFest Growth Center: app shell, pages, management tools and the AI analyst. */
{
'use strict';
const E = window.Engine;
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n == null || !isFinite(n) ? '–' : Math.round(n).toLocaleString('en-IN');
const inr = n => n == null || !isFinite(n) ? '–' : '₹' + Math.round(n).toLocaleString('en-IN');
const pct = (x, d = 0) => x == null || !isFinite(x) ? '–' : (x * 100).toFixed(d) + '%';
const dshort = d => { if (!d) return '–'; const x = new Date(d.slice(0, 10) + 'T00:00:00Z'); return x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const toast = m => { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => { t.style.display = 'none'; }, 2600); };
const START = '2025-01-15', END = '2025-04-20';
const LS = 'cf-growth-center-v1';

/* ===================== state & persistence ===================== */
function defaultState() {
  return {
    version: 1,
    asOf: END,
    overlays: {}, replaced: null, targetsAdded: [],
    campaignPlans: { // simulated management layer (not in the source data)
      C01: { status: 'active', planned_budget_inr: 45000 }, C02: { status: 'active', planned_budget_inr: 90000 }, C03: { status: 'active', planned_budget_inr: 55000 },
      C04: { status: 'active', planned_budget_inr: 35000 }, C05: { status: 'active', planned_budget_inr: 20000 }, C06: { status: 'active', planned_budget_inr: 15000 }, C07: { status: 'active', planned_budget_inr: 20000 } },
    tasks: [
      ['Weekly growth review: make scale / fix / cut calls per campaign', 'Arjun Verma', null, '2025-04-18', 'doing', 'high'],
      ['Paid Social: cap daily spend and move ₹10k to College Partnerships', 'Arjun Verma', 'C02', '2025-03-22', 'done', 'high'],
      ['Creator Partners: get a unique registration link per creator', 'Nisha Rao', 'C03', '2025-03-20', 'blocked', 'med'],
      ['Sign 10 more college clubs for group registrations', 'Meera Iyer', 'C04', '2025-03-31', 'done', 'high'],
      ['Launch squad referral reward (3 friends checked in = fast lane)', 'Dev Malhotra', 'C05', '2025-03-25', 'done', 'high'],
      ['Refresh the festival FAQ page for search', 'Arjun Verma', 'C06', '2025-03-18', 'done', 'low'],
      ['Community Groups: suppress opted-out members from all sends', 'Nisha Rao', 'C07', '2025-03-17', 'done', 'med'],
      ['Confirm-or-release message to everyone still "interested"', 'Dev Malhotra', null, '2025-04-05', 'done', 'med'],
      ['Brief ambassadors on the gate check-in process (QR + college ID)', 'Meera Iyer', 'C01', '2025-04-09', 'done', 'high'],
      ['T-2 day WhatsApp reminder to all confirmed registrants', 'Dev Malhotra', null, '2025-04-10', 'done', 'high'],
      ['Post-fest review: list confirmed registrants who did not come, by campaign', 'Dev Malhotra', null, '2025-04-22', 'todo', 'high'],
      ['Settle creator and vendor credits in the ledger', 'Nisha Rao', 'C03', '2025-04-25', 'todo', 'low']
    ].map((t, i) => ({ id: 'T' + String(i + 1).padStart(3, '0'), title: t[0], owner: t[1], campaign_id: t[2], due: t[3], status: t[4], priority: t[5], created_by: 'seed (simulated)', notes: '', created_at: '2025-03-15' })),
    settings: { showup_assumption: 0.72, walkin_assumption: 125, elasticity: 0.3, thresholds: { scale_max_ratio: 0.8, fix_ratio: 1.2, stop_ratio: 1.8, min_showup: 0.6, max_optout: 0.1, max_cancel: 0.08, max_gate_issues: 0.05 } },
    plan: null, log: [], ai: { provider: 'auto', geminiKey: '', geminiModel: 'gemini-flash-latest' }
  };
}
const Store = {
  state: null, undo: [], mode: 'this browser', db: null, writing: false, pending: false,
  load() {
    let s = null; try { s = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { }
    this.state = Object.assign(defaultState(), s || {});
    this.state.settings = Object.assign(defaultState().settings, this.state.settings || {});
  },
  persistLocal() { try { localStorage.setItem(LS, JSON.stringify(this.state)); return true; } catch (e) { return false; } },
  shared() { const s = Object.assign({}, this.state); delete s.replaced; delete s.ai; delete s.asOf; delete s.plan; delete s.sim; delete s.taskFilter; delete s.browse; return s; },
  async attachDb() {
    try {
      if (!(window.claude && claude.use)) return;
      const db = await claude.use('db'); if (!db) return;
      const ref = db.doc('growth/state');
      const snap = await ref.get();
      this.db = ref; this.mode = 'shared workspace';
      if (snap && snap.exists) this.adopt(snap.data()); else this.writeDb();
      setSave('Saved · ' + this.mode);
      ref.onSnapshot(sn => { if (!sn.exists || sn.metadata.hasPendingWrites) return; const d = sn.data(); if (d && d.savedAt && d.savedAt !== this.lastSaved) { this.adopt(d); toast('Updated with a teammate\'s changes'); } }, () => { });
    } catch (e) { console.warn('db unavailable', e); }
  },
  adopt(d) {
    const data = JSON.parse(JSON.stringify(d || {})); if (!data.version) return;
    const keep = { replaced: this.state.replaced, ai: this.state.ai, asOf: this.state.asOf, plan: this.state.plan, sim: this.state.sim };
    this.state = Object.assign(defaultState(), data, keep); this.state.settings = Object.assign(defaultState().settings, data.settings || {});
    this.lastSaved = data.savedAt; this.persistLocal(); App.refresh();
  },
  async writeDb() {
    if (!this.db) return; if (this.writing) { this.pending = true; return; }
    this.writing = true;
    try { const body = JSON.parse(JSON.stringify(this.shared())); body.savedAt = new Date().toISOString() + Math.random().toString(36).slice(2, 6); this.lastSaved = body.savedAt; await this.db.set(body); setSave('Saved · ' + this.mode); }
    catch (e) { setSave(e && e.code === 'invalid_argument' ? 'View-only: changes stay in this browser' : 'Saved in this browser only (shared save failed)'); console.warn(e); }
    this.writing = false; if (this.pending) { this.pending = false; this.writeDb(); }
  },
  change(label, fn, who) {
    this.undo.push(JSON.stringify(Object.assign({}, this.state, { replaced: null })));
    if (this.undo.length > 25) this.undo.shift();
    fn(this.state);
    this.state.log.unshift({ at: new Date().toISOString(), what: label, who: who || 'You' });
    this.state.log = this.state.log.slice(0, 200);
    const ok = this.persistLocal(); this.writeDb();
    setSave(ok ? 'Saved · ' + this.mode : 'Not saved (browser storage full or blocked)');
    App.refresh();
  },
  doUndo() {
    const prev = this.undo.pop(); if (!prev) { toast('Nothing to undo'); return; }
    const keep = this.state.replaced; this.state = JSON.parse(prev); this.state.replaced = keep;
    this.persistLocal(); this.writeDb(); App.refresh(); toast('Undone');
  }
};
function setSave(t) { $('#saveState').textContent = t; }

/* ===================== data & snapshot ===================== */
const App = { base: null, db: null, snap: null, page: 'overview' };
App.rebuild = () => {
  const st = Store.state;
  const base = Object.assign({}, App.base);
  if (st.targetsAdded && st.targetsAdded.length) {
    const t = App.base.targets; base.targets = { cols: t.cols, rows: t.rows.concat(st.targetsAdded.map(x => t.cols.map(c => x[c]))) };
  }
  App.db = E.build(base, st);
  App.snap = E.snapshot(App.db, st.asOf, st.settings);
};
App.refresh = () => { App.rebuild(); syncAsOf(); render(); };
const snapAt = d => E.snapshot(App.db, d || Store.state.asOf, Store.state.settings);
const campName = id => id ? (App.db.cname.get(id) || id) : 'All campaigns';
const OWNERS = () => [...new Set(Object.values(App.base.owners).concat(App.db.T.campaigns.map(c => c.owner_name)))].filter(Boolean);

/* ===================== snapshot date control ===================== */
function syncAsOf() {
  const d = Store.state.asOf; $('#asofDate').value = d; $('#asofRange').value = E.daysBetween(START, d);
  document.querySelectorAll('#asofPresets button').forEach(b => b.setAttribute('aria-pressed', b.dataset.d === d));
}
function setAsOf(d) { if (d < START) d = START; if (d > END) d = END; Store.state.asOf = d; Store.persistLocal(); App.refresh(); }
$('#asofPresets').innerHTML = [['2025-02-15', 'Mid-Feb'], ['2025-03-15', 'Plan revised'], ['2025-04-11', 'Eve of fest'], [END, 'Final']].map(([d, l]) => `<button class="chipbtn" data-d="${d}" aria-pressed="false">${l}</button>`).join(' ');
$('#asofPresets').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setAsOf(b.dataset.d); });
$('#asofDate').addEventListener('change', e => e.target.value && setAsOf(e.target.value));
$('#asofRange').addEventListener('input', e => { $('#asofDate').value = E.addDays(START, +e.target.value); });
$('#asofRange').addEventListener('change', e => setAsOf(E.addDays(START, +e.target.value)));
$('#undoBtn').addEventListener('click', () => Store.doUndo());

/* ===================== charts (hand-drawn SVG, sized to their box) ===================== */
const charts = new Map();
function lineChart(el, sets, opt) {
  opt = opt || {};
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const pad = { l: W < 520 ? 40 : 56, r: 14, t: 14, b: 30 };
    const all = sets.flatMap(s => s.points.map(p => p.y)).concat(opt.yMin != null ? [opt.yMin] : [0]);
    const ymax = Math.max(1, ...all) * 1.08; const n = Math.max(...sets.map(s => s.points.length));
    const x = i => pad.l + (W - pad.l - pad.r) * (n <= 1 ? 0 : i / (n - 1));
    const y = v => H - pad.b - (H - pad.t - pad.b) * (v / ymax);
    let g = '';
    const ticks = 4; for (let i = 0; i <= ticks; i++) { const v = ymax * i / ticks; g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity=".12"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".7">${esc(opt.yfmt ? opt.yfmt(v) : fmt(v))}</text>`; }
    const labs = sets[0].points; const step = Math.ceil(labs.length / (W < 520 ? 4 : 8));
    labs.forEach((p, i) => { if (i % step === 0) g += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity=".7">${esc(dshort(p.x))}</text>`; });
    if (opt.marker != null) { const i = labs.findIndex(p => p.x >= opt.marker); if (i >= 0) g += `<line x1="${x(i)}" x2="${x(i)}" y1="${pad.t}" y2="${H - pad.b}" stroke="currentColor" stroke-dasharray="3 4" stroke-opacity=".6"/><text x="${x(i) + 4}" y="${pad.t + 10}" font-size="11" fill="currentColor">${esc(opt.markerLabel || '')}</text>`; }
    for (const s of sets) {
      const d = s.points.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.y).toFixed(1)).join(' ');
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2.5}" ${s.dash ? 'stroke-dasharray="6 5"' : ''}/>`;
      if (s.bars) s.points.forEach((p, i) => { const bw = Math.max(2, (W - pad.l - pad.r) / n * .6); g += `<rect x="${x(i) - bw / 2}" y="${y(p.y)}" width="${bw}" height="${H - pad.b - y(p.y)}" fill="${s.color}" fill-opacity=".35"/>`; });
    }
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.label || 'chart')}">${g}</svg>`;
  };
  if (charts.has(el)) charts.get(el).disconnect();
  const ro = new ResizeObserver(draw); ro.observe(el); charts.set(el, ro); draw();
}
function bubbleChart(el, pts, opt) {
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const pad = { l: 56, r: 20, t: 16, b: 36 };
    const xm = Math.max(...pts.map(p => p.x)) * 1.15 || 1, ym = Math.max(...pts.map(p => p.y)) * 1.2 || 1;
    const X = v => pad.l + (W - pad.l - pad.r) * v / xm, Y = v => H - pad.b - (H - pad.t - pad.b) * v / ym;
    let g = `<line x1="${pad.l}" x2="${W - pad.r}" y1="${H - pad.b}" y2="${H - pad.b}" stroke="currentColor"/><line x1="${pad.l}" x2="${pad.l}" y1="${pad.t}" y2="${H - pad.b}" stroke="currentColor"/>`;
    g += `<text x="${W - pad.r}" y="${H - 8}" text-anchor="end" font-size="11" fill="currentColor">${esc(opt.xl)}</text><text x="${pad.l + 4}" y="${pad.t + 4}" font-size="11" fill="currentColor">${esc(opt.yl)}</text>`;
    if (opt.avg) g += `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(xm)}" y2="${Y(xm / opt.avg)}" stroke="currentColor" stroke-dasharray="4 4" stroke-opacity=".5"/><text x="${X(xm) - 4}" y="${Math.max(pad.t + 10, Y(xm / opt.avg)) + 12}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity=".7">blended cost line</text>`;
    pts.forEach(p => { g += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${p.r || 8}" fill="${p.color}" stroke="currentColor" stroke-width="1.5"/><text x="${X(p.x) + (p.r || 8) + 4}" y="${Y(p.y) + 4}" font-size="12" fill="currentColor">${esc(W < 520 ? p.short : p.label)}</text>`; });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.label)}">${g}</svg>`;
  };
  if (charts.has(el)) charts.get(el).disconnect();
  const ro = new ResizeObserver(draw); ro.observe(el); charts.set(el, ro); draw();
}

/* ===================== pages ===================== */
const PAGES = { overview, campaigns, diagnose, decide, tasks, 'next-edition': nextEdition, data: dataPage };
function route() { const h = (location.hash || '#overview').slice(1); App.page = PAGES[h] ? h : 'overview'; render(); }
window.addEventListener('hashchange', route);
function render() {
  if (!App.snap) return;
  document.querySelectorAll('#tabs a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + App.page ? 'page' : 'false'));
  for (const ro of charts.values()) ro.disconnect(); charts.clear();
  $('#main').innerHTML = PAGES[App.page]();
  if (App.after) { const f = App.after; App.after = null; f(); }
  renderSugg();
}
const ask = q => `<button class="btn ghost" data-ask="${esc(q)}">Ask the analyst →</button>`;
document.addEventListener('click', e => { const b = e.target.closest('[data-ask]'); if (b) { openCopilot(); Copilot.send(b.dataset.ask); } });

function headline(s) {
  const t = s.targets, a = s.actuals, p = s.projection;
  if (s.phase === 'post-event') {
    const gap = t.unique_external_visitors_goal - a.unique_verified_external_visitors;
    return `${fmt(a.unique_verified_external_visitors)} verified visitors came, ${pct(s.vs_target.visitors_pct)} of the ${fmt(t.unique_external_visitors_goal)} goal${gap > 0 ? ` (${fmt(gap)} short)` : ''}. Registrations were the bigger miss: ${fmt(a.registered_external_people)} of ${fmt(t.registration_goal)}.`;
  }
  const g = p.visitors_gap_to_goal;
  return `On today's pace we land near ${fmt(p.projected_visitors)} visitors against a goal of ${fmt(t.unique_external_visitors_goal)} (${g >= 0 ? '+' : ''}${fmt(g)}). We need ${p.registrations_needed_per_day_to_hit_goal ?? '–'} registrations a day; the last two weeks averaged ${p.daily_registration_run_rate}.`;
}
function kpi(label, val, goal, sub, cls) {
  const r = goal ? Math.min(val / goal, 1.2) : 0;
  return `<div class="box kpi ${cls || ''}"><div class="lbl">${esc(label)}</div><div class="big">${esc(val == null ? '–' : (typeof val === 'number' ? fmt(val) : val))}</div>
  ${goal ? `<div class="meter ${cls === 'em' ? 'on-em' : ''}"><b style="width:${Math.min(r, 1) * 100}%"></b></div><div class="sub">${pct(val / goal)} of ${fmt(goal)} goal</div>` : ''}<div class="sub">${sub || ''}</div></div>`;
}
function overview() {
  const s = App.snap, t = s.targets, a = s.actuals, tot = s.totals, p = s.projection;
  const post = s.phase === 'post-event';
  const funnel = [['Impressions', tot.impressions, 0], ['Clicks', tot.clicks, 0], ['Landing sessions', tot.sessions, 0], ['Identified people', a.identified_external_people, 1], ['Registered', a.registered_external_people, 1], ['Confirmed', a.confirmed_registrations, 1], ['Came (registered)', post || s.phase === 'during event' ? a.unique_verified_external_visitors - s.walk_ins.visitors : null, 1]];
  const maxId = a.identified_external_people || 1, maxAn = tot.impressions || 1;
  let fhtml = ''; let prev = null;
  funnel.forEach(([l, v, id], i) => {
    if (i === 3) fhtml += `<div class="divider">Above: anonymous platform counts (not people). Below: identified, distinct external people.</div>`;
    if (prev != null && v != null && i !== 3) fhtml += `<div class="conv">↓ ${pct(v / prev, 1)} continue</div>`;
    const w = v == null ? 0 : (id ? v / maxId : Math.max(v / maxAn, 0.01)) * 100;
    fhtml += `<div class="frow ${id ? 'id' : ''}"><div class="lab">${esc(l)}</div><div class="bar"><b style="width:${w}%"></b></div><div class="val">${v == null ? 'after fest' : fmt(v)}</div></div>`;
    prev = v;
  });
  const vrows = s.verdicts.list.map(v => `<span class="tag v-${v.verdict}" title="${esc(v.reasons)}">${esc(v.verdict)}</span> ${esc(v.campaign_name)}`).join('<br>');
  App.after = () => {
    const reg = E.series(App.db, 'registrations', s.as_of, { granularity: 'day' });
    const goal = t.registration_goal, d0 = START, d1 = E.addDays(s.event.event_starts_at.slice(0, 10), -1), span = E.daysBetween(d0, d1);
    const pace = reg.map(r => ({ x: r.period, y: Math.min(goal, goal * E.daysBetween(d0, r.period) / span) }));
    lineChart($('#paceFig'), [{ points: pace, color: 'var(--mute)', dash: 1, w: 1.5 }, { points: reg.map(r => ({ x: r.period, y: r.cumulative })), color: 'var(--em)', w: 3 }], { label: 'Cumulative registrations vs straight-line pace to goal', marker: '2025-03-15', markerLabel: 'targets revised' });
  };
  return `<h1>Overview</h1><p class="headline">${esc(headline(s))}</p>
  <div class="grid g4">
   ${kpi('Verified visitors', post || s.phase === 'during event' ? a.unique_verified_external_visitors : 'not yet', t.unique_external_visitors_goal && (post || s.phase === 'during event') ? t.unique_external_visitors_goal : null, post ? `${fmt(s.walk_ins.visitors)} walk-ins · ${fmt(s.attendance.attended_both_days)} came both days` : `Projected ${fmt(p.projected_visitors)} vs goal ${fmt(t.unique_external_visitors_goal)} (assumption-based)`, 'em')}
   ${kpi('Registered people', a.registered_external_people, t.registration_goal, `${fmt(a.confirmed_registrations)} confirmed · ${fmt(s.registration_status.cancelled || 0)} cancelled`)}
   ${kpi('Identified people', a.identified_external_people, t.identified_external_people_goal, 'External people only (staff/test/internal removed)')}
   ${kpi('Marketing spend', inr(a.marketing_spend_inr), null, `${pct(s.vs_target.budget_used_pct)} of ${inr(t.marketing_budget_inr)} budget · ${inr(s.vs_target.budget_remaining_inr)} left`, 'pink')}
  </div>
  <p class="small">Targets in force: ${esc(t.target_version)} (from ${dshort(t.effective_at)}). Phase: ${esc(s.phase)}. ${s.phase === 'pre-event' ? 'Projection: ' + esc(p.method) : ''}</p>
  <div class="grid g2" style="margin-top:14px">
   <div class="box"><h3>Funnel to date</h3>${fhtml}${post || s.phase === 'during event' ? `<p><b>+ ${fmt(s.walk_ins.visitors)} walk-ins = ${fmt(a.unique_verified_external_visitors)} verified visitors</b></p>` : ''}<p class="small">Cost per registration ${inr(s.blended.cost_per_registration)}${s.blended.cost_per_visitor ? ' · cost per verified visitor ' + inr(s.blended.cost_per_visitor) : ''}.</p>${ask('Where is the biggest drop in our funnel right now, and what should we do about it?')}</div>
   <div class="box"><h3>Registrations vs pace to goal</h3><div class="fig" id="paceFig"></div><div class="legend"><span style="--c:var(--em)">Cumulative registrations</span><span style="--c:var(--mute)">Straight line to ${fmt(t.registration_goal)} by ${dshort(E.addDays(s.event.event_starts_at.slice(0, 10), -1))}</span></div></div>
  </div>
  <div class="grid g2" style="margin-top:14px">
   <div class="box"><h3>Campaign calls today</h3><p style="line-height:2">${vrows}</p><a href="#decide">See the rules behind these →</a></div>
   <div class="box"><h3>Open work</h3>${taskMini()}<a href="#tasks">All tasks →</a></div>
  </div>`;
}
function taskMini() {
  const as = Store.state.asOf; const open = Store.state.tasks.filter(t => t.status !== 'done').sort((a, b) => a.due < b.due ? -1 : 1).slice(0, 6);
  if (!open.length) return '<p>No open tasks.</p>';
  return '<ul>' + open.map(t => `<li>${esc(t.title)} <span class="small">· ${esc(t.owner)} · due ${dshort(t.due)}${t.due < as ? ' <span class="overdue">overdue</span>' : ''}</span></li>`).join('') + '</ul>';
}

function campaigns() {
  const s = App.snap; const post = s.phase !== 'pre-event'; const V = new Map(s.verdicts.list.map(v => [v.campaign_id, v]));
  const rows = s.campaigns.map(c => { const v = V.get(c.campaign_id); return `<tr class="click" data-camp="${esc(c.campaign_id)}"><td><b>${esc(c.campaign_name)}</b><div class="small">${esc(c.owner_name)} · ${esc(c.channel)}</div></td><td>${esc(c.status)}</td>
    <td class="n">${inr(c.spend)}<div class="small">of ${inr(c.planned_budget_inr)}</div></td><td class="n">${fmt(c.identified)}</td><td class="n">${fmt(c.registered)}</td><td class="n">${fmt(c.confirmed)}</td>
    <td class="n">${post ? fmt(c.visitors) : '–'}</td><td class="n">${pct(c.lead_to_reg)}</td><td class="n">${post ? pct(c.showup_rate) : '–'}</td><td class="n">${inr(c.cost_per_registration)}</td>
    <td class="n">${post ? inr(c.cost_per_visitor) : inr(c.cost_per_expected_visitor) + '*'}</td><td><span class="tag v-${v.verdict}">${esc(v.verdict)}</span><div class="why">${esc(v.reasons)}</div></td></tr>`; }).join('');
  const w = s.walk_ins;
  App.after = () => document.querySelectorAll('[data-camp]').forEach(r => r.addEventListener('click', () => openCampaign(r.dataset.camp)));
  return `<div class="row" style="justify-content:space-between"><h1>Campaigns</h1><div><button class="btn" id="addCampBtn">Add campaign</button> <button class="btn" id="addSpendBtn">Log daily marketing</button></div></div>
  <p class="small">Click a campaign to see its trend, edit its plan, log activity or open tasks. Numbers are as of ${dshort(s.as_of)}. ${post ? '' : '* Before the fest, cost per expected visitor = spend ÷ (confirmed × ' + pct(Store.state.settings.showup_assumption) + ' assumed show-up).'}</p>
  <div class="box scroll"><table class="stack"><thead><tr><th>Campaign</th><th>Status</th><th class="n">Spend</th><th class="n">Leads</th><th class="n">Registered</th><th class="n">Confirmed</th><th class="n">Visitors</th><th class="n">Lead→reg</th><th class="n">Show-up</th><th class="n">Cost / reg</th><th class="n">Cost / visitor</th><th>Call</th></tr></thead>
  <tbody>${rows}<tr><td><b>Walk-ins (no campaign)</b></td><td></td><td class="n">₹0</td><td class="n">${fmt(w.identified)}</td><td class="n">–</td><td class="n">–</td><td class="n">${post ? fmt(w.visitors) : '–'}</td><td colspan="5" class="small">Not attributable; no acquisition cost recorded (that is not proof of zero cost).</td></tr>
  <tr><td><b>Total</b></td><td></td><td class="n"><b>${inr(s.totals.spend)}</b></td><td class="n"><b>${fmt(s.totals.identified)}</b></td><td class="n"><b>${fmt(s.totals.registered)}</b></td><td class="n"><b>${fmt(s.totals.confirmed)}</b></td><td class="n"><b>${post ? fmt(s.totals.visitors) : '–'}</b></td><td class="n">${pct(s.totals.lead_to_reg)}</td><td class="n">${post ? pct(s.totals.showup_rate) : '–'}</td><td class="n">${inr(s.blended.cost_per_registration)}</td><td class="n">${post ? inr(s.blended.cost_per_visitor) : ''}</td><td></td></tr></tbody></table></div>`;
}
document.addEventListener('click', e => { if (e.target.id === 'addCampBtn') openNewCampaign(); if (e.target.id === 'addSpendBtn') openSpend(); });

function diagnose() {
  const s = App.snap, st = s.registration_status, post = s.phase !== 'pre-event';
  const notConf = (st.cancelled || 0) + (st.waitlisted || 0) + (st.interested || 0);
  const noShow = post ? s.actuals.confirmed_registrations - (s.totals.visitors - s.walk_ins.visitors) : null;
  const leaks = [
    ['Identified but never registered', s.totals.identified - s.walk_ins.identified - s.totals.registered, 'Leads who looked but did not sign up.'],
    ['Registered but not confirmed', notConf, `${fmt(st.cancelled || 0)} cancelled · ${fmt(st.waitlisted || 0)} waitlisted · ${fmt(st.interested || 0)} still "interested"`],
    ['Confirmed but did not come', noShow, post ? 'Confirmed registrants with no verified admission.' : 'Known after the fest.'],
    ['Gate problems', post ? s.attendance.denied + s.attendance.pending : null, post ? `${fmt(s.attendance.denied)} denied · ${fmt(s.attendance.pending)} pending/unverified` : 'Known after the fest.']
  ];
  const V = s.verdicts.list.filter(v => v.bottleneck);
  // week-over-week registrations per campaign
  const wk = s.campaigns.map(c => { const se = E.series(App.db, 'registrations', s.as_of, { campaign_id: c.campaign_id }); const n = se.length; return { name: c.campaign_name, now: n ? se[n - 1].value : 0, prev: n > 1 ? se[n - 2].value : 0 }; });
  App.after = () => {
    const pts = s.campaigns.filter(c => c.spend > 0).map((c, i) => ({ x: c.spend, y: c.expected_visitors, r: 6 + Math.sqrt(c.registered) / 3, label: c.campaign_name, short: c.campaign_name.split(' ')[0], color: ['#00a86b', '#ffd6e0', '#0b0f0d', '#7ad9b4', '#f39bb3', '#9aa5a0', '#c7f0df'][i % 7] }));
    bubbleChart($('#effFig'), pts, { xl: 'Spend (₹)', yl: post ? 'Verified visitors' : 'Expected visitors', avg: s.blended.cost_per_expected_visitor, label: 'Spend vs visitors by campaign' });
  };
  return `<h1>Diagnose</h1><p class="headline">${post ? `The biggest leak was after people said yes: ${fmt(noShow)} confirmed registrants never came.` : `${fmt(notConf)} registrations are not confirmed yet, and ${fmt(s.totals.identified - s.walk_ins.identified - s.totals.registered)} leads have not registered.`}</p>
  <div class="grid g2">
    <div class="box"><h3>Where people drop out</h3><table><tbody>${leaks.map(l => `<tr><td><b>${esc(l[0])}</b><div class="small">${esc(l[2])}</div></td><td class="n" style="font-size:22px;font-weight:800">${l[1] == null ? '–' : fmt(l[1])}</td></tr>`).join('')}</tbody></table>${ask('Which campaign is causing the most drop-off after registration, and why?')}</div>
    <div class="box"><h3>Spend vs ${post ? 'visitors' : 'expected visitors'}</h3><div class="fig" id="effFig"></div><p class="small">Above the dashed line = cheaper than average per visitor. Bubble size = registrations.</p></div>
  </div>
  <div class="grid g2" style="margin-top:14px">
    <div class="box"><h3>Bottlenecks by campaign</h3>${V.length ? `<table class="stack"><thead><tr><th>Campaign</th><th>Weakest stage</th><th class="n">Campaign</th><th class="n">All</th></tr></thead><tbody>${V.map(v => `<tr><td>${esc(v.campaign_name)}</td><td>${esc(v.bottleneck.stage)}</td><td class="n">${pct(v.bottleneck.campaign_rate)}</td><td class="n">${pct(v.bottleneck.all_rate)}</td></tr>`).join('')}</tbody></table>` : '<p>No campaign is more than 2 points below average at any stage.</p>'}</div>
    <div class="box"><h3>Registrations this week vs last</h3><table class="stack"><thead><tr><th>Campaign</th><th class="n">Last week</th><th class="n">This week</th><th class="n">Change</th></tr></thead><tbody>${wk.map(w => `<tr><td>${esc(w.name)}</td><td class="n">${fmt(w.prev)}</td><td class="n">${fmt(w.now)}</td><td class="n">${w.prev ? (w.now >= w.prev ? '+' : '') + pct((w.now - w.prev) / w.prev) : '–'}</td></tr>`).join('')}</tbody></table><p class="small">"This week" is the Monday-start week containing ${dshort(s.as_of)}; it may be partial.</p></div>
  </div>
  <div class="box" style="margin-top:14px"><h3>Engagement signals (external people, to date)</h3>${engTable(s)}</div>`;
}
function engTable(s) {
  const e = s.engagement, order = ['page_visit', 'brochure_download', 'event_question_submitted', 'registration_start', 'nurture_email_sent', 'nurture_email_opened', 'nurture_email_clicked', 'opted_out'];
  return `<div class="scroll"><table><thead><tr><th>Action</th><th class="n">Events</th><th class="n">People</th></tr></thead><tbody>${order.map(k => `<tr><td>${esc(k.replace(/_/g, ' '))}</td><td class="n">${fmt(e.events[k] || 0)}</td><td class="n">${fmt(e.people[k] || 0)}</td></tr>`).join('')}</tbody></table></div>
  <p class="small">Email open rate ${pct((e.people.nurture_email_opened || 0) / (e.people.nurture_email_sent || 1))}, click rate ${pct((e.people.nurture_email_clicked || 0) / (e.people.nurture_email_sent || 1))} of people emailed.</p>`;
}

function decide() {
  const s = App.snap, st = Store.state, th = s.verdicts.thresholds;
  const sim = st.sim || {};
  const res = E.simulate(s, sim, st.settings);
  const rows = res.rows.map(r => `<tr><td>${esc(r.campaign_name)}</td><td class="n">${inr(r.spend_before)}</td><td><input type="number" min="0" step="1000" data-sim="${esc(r.campaign_id)}" value="${r.spend_after}" style="width:110px;min-height:38px;border:2px solid var(--line);background:var(--card);padding:4px 6px" aria-label="New spend for ${esc(r.campaign_name)}"></td><td class="n">${fmt(r.outcome_before)}</td><td class="n">${fmt(r.outcome_after)}</td><td class="n"><b>${r.delta > 0 ? '+' : ''}${fmt(r.delta)}</b></td></tr>`).join('');
  App.after = () => {
    document.querySelectorAll('[data-sim]').forEach(i => i.addEventListener('change', () => { Store.state.sim = Object.assign({}, Store.state.sim, { [i.dataset.sim]: +i.value }); Store.persistLocal(); render(); }));
    $('#simReset').addEventListener('click', () => { Store.state.sim = {}; Store.persistLocal(); render(); });
    $('#simTasks').addEventListener('click', () => {
      const ch = res.rows.filter(r => r.spend_after !== r.spend_before); if (!ch.length) { toast('Change a spend figure first'); return; }
      Store.change('Turned budget what-if into ' + ch.length + ' tasks', S => { ch.forEach(r => S.tasks.push({ id: nextTaskId(S), title: `${r.campaign_name}: move spend ${inr(r.spend_before)} → ${inr(r.spend_after)} (${r.delta > 0 ? '+' : ''}${r.delta} expected visitors)`, owner: (App.db.T.campaigns.find(c => c.campaign_id === r.campaign_id) || {}).owner_name || '', campaign_id: r.campaign_id, due: E.addDays(S.asOf, 3), status: 'todo', priority: 'high', created_by: 'Budget what-if', notes: res.assumption, created_at: S.asOf })); });
      toast('Tasks created');
    });
    $('#thForm').addEventListener('submit', ev => { ev.preventDefault(); const f = new FormData(ev.target); Store.change('Updated decision rules', S => { for (const [k, v] of f.entries()) { if (k in S.settings.thresholds) S.settings.thresholds[k] = +v; else S.settings[k] = +v; } }); toast('Rules saved'); });
  };
  const fld = (k, l, v, step) => `<div class="field"><label for="th_${k}">${esc(l)}</label><input id="th_${k}" name="${k}" type="number" step="${step || 0.01}" value="${v}"></div>`;
  return `<h1>Decide</h1><p class="headline">Move money with the numbers in front of you, then turn the decision into tasks.</p>
  <div class="box"><h3>Budget what-if</h3><p class="small">${esc(res.assumption)} Outcome = ${esc(res.outcome_basis)}.</p>
   <div class="scroll"><table class="stack"><thead><tr><th>Campaign</th><th class="n">Spend to date</th><th>New spend</th><th class="n">Visitors now</th><th class="n">Visitors after</th><th class="n">Change</th></tr></thead><tbody>${rows}
   <tr><td><b>Total (incl. ${fmt(res.walk_ins_unchanged)} walk-ins)</b></td><td class="n"><b>${inr(res.spend_before)}</b></td><td class="n"><b>${inr(res.spend_after)}</b></td><td class="n"><b>${fmt(res.total_before)}</b></td><td class="n"><b>${fmt(res.total_after)}</b></td><td class="n"><b>${res.total_after - res.total_before > 0 ? '+' : ''}${fmt(res.total_after - res.total_before)}</b></td></tr></tbody></table></div>
   ${res.notes.map(n => `<p class="note warn">${esc(n)}</p>`).join('')}
   <div class="row" style="margin-top:10px"><button class="btn pri" id="simTasks">Turn changes into tasks</button><button class="btn" id="simReset">Reset</button>${ask('If we move ₹40,000 out of Paid Social, where should it go to get the most extra visitors? Show the numbers.')}</div></div>
  <form class="box" id="thForm" style="margin-top:14px"><h3>Decision rules (used for Scale / Keep / Fix / Cut everywhere, including the analyst)</h3>
   <p class="small">Ratio = a campaign's cost per (expected) visitor ÷ the blended cost. Today's blended: ${inr(s.verdicts.blended_cost_per_expected_visitor)}.</p>
   <div class="row">${fld('scale_max_ratio', 'Scale if ratio ≤', th.scale_max_ratio)}${fld('fix_ratio', 'Fix if ratio >', th.fix_ratio)}${fld('stop_ratio', 'Cut if ratio ≥', th.stop_ratio)}${fld('min_showup', 'Show-up floor', th.min_showup)}</div>
   <div class="row">${fld('max_optout', 'Max opt-out rate', th.max_optout)}${fld('max_cancel', 'Max cancel rate', th.max_cancel)}${fld('max_gate_issues', 'Max gate issues / visitors', th.max_gate_issues)}</div>
   <div class="row">${fld('showup_assumption', 'Assumed show-up before the fest', st.settings.showup_assumption)}${fld('walkin_assumption', 'Assumed walk-ins', st.settings.walkin_assumption, 1)}${fld('elasticity', 'Diminishing-returns factor (0–0.9)', st.settings.elasticity)}</div>
   <button class="btn pri">Save rules</button> <span class="small">Show-up default 72% = free-event median (PheedLoop). Elasticity 0.3 = each doubling of spend raises cost per result ~23% (assumption).</span></form>`;
}

function nextTaskId(S) { let m = 0; for (const t of S.tasks) { const n = parseInt(String(t.id).replace(/\D/g, ''), 10); if (n > m) m = n; } return 'T' + String(m + 1).padStart(3, '0'); }
function tasks() {
  const S = Store.state, as = S.asOf; const f = S.taskFilter || {};
  const list = S.tasks.filter(t => (!f.owner || t.owner === f.owner) && (!f.campaign || (t.campaign_id || '') === f.campaign));
  const cols = [['todo', 'To do'], ['doing', 'In progress'], ['blocked', 'Blocked'], ['done', 'Done']];
  const card = t => `<div class="card"><div class="t">${esc(t.title)}</div><div class="m">${esc(t.owner || 'Unassigned')} · ${esc(campName(t.campaign_id))} · <span class="${t.status !== 'done' && t.due < as ? 'overdue' : ''}">due ${dshort(t.due)}${t.status !== 'done' && t.due < as ? ' (overdue)' : ''}</span> · ${esc(t.priority)} ${/AI/.test(t.created_by) ? '<span class="ai-badge">AI</span>' : ''}</div>${t.notes ? `<div class="m">${esc(t.notes)}</div>` : ''}
    <div class="acts">${cols.filter(c => c[0] !== t.status).map(c => `<button data-mv="${esc(t.id)}" data-to="${c[0]}">→ ${c[1]}</button>`).join('')}<button data-edit="${esc(t.id)}">Edit</button><button data-del="${esc(t.id)}">Delete</button></div></div>`;
  App.after = () => {
    document.querySelectorAll('[data-mv]').forEach(b => b.addEventListener('click', () => Store.change(`Moved task ${b.dataset.mv} to ${b.dataset.to}`, S => { const t = S.tasks.find(x => x.id === b.dataset.mv); t.status = b.dataset.to; })));
    document.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => openTask(b.dataset.edit)));
    document.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => Store.change(`Deleted task ${b.dataset.del}`, S => { S.tasks = S.tasks.filter(x => x.id !== b.dataset.del); })));
    $('#newTask').addEventListener('click', () => openTask(null));
    $('#fOwner').addEventListener('change', e => { S.taskFilter = Object.assign({}, S.taskFilter, { owner: e.target.value }); render(); });
    $('#fCamp').addEventListener('change', e => { S.taskFilter = Object.assign({}, S.taskFilter, { campaign: e.target.value }); render(); });
  };
  const overdue = S.tasks.filter(t => t.status !== 'done' && t.due < as).length;
  return `<div class="row" style="justify-content:space-between"><h1>Tasks</h1><button class="btn pri" id="newTask">New task</button></div>
  <p class="headline">${fmt(S.tasks.filter(t => t.status !== 'done').length)} open, ${fmt(overdue)} overdue as of ${dshort(as)}.</p>
  <div class="row"><div class="field"><label for="fOwner">Owner</label><select id="fOwner"><option value="">Everyone</option>${OWNERS().map(o => `<option ${f.owner === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>
  <div class="field"><label for="fCamp">Campaign</label><select id="fCamp"><option value="">All</option>${App.db.T.campaigns.map(c => `<option value="${esc(c.campaign_id)}" ${f.campaign === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></div></div>
  <div class="kan">${cols.map(([k, l]) => { const ts = list.filter(t => t.status === k).sort((a, b) => a.due < b.due ? -1 : 1); return `<div class="col"><h3>${l}<span class="pill">${ts.length}</span></h3>${ts.map(card).join('') || '<p class="small">Nothing here.</p>'}</div>`; }).join('')}</div>
  <p class="small">Seed tasks are simulated so the tool opens mid-use; anything you or the analyst add is saved. Task status is the current status, not a history, so it does not change when you move the snapshot date.</p>`;
}

/* ---- next edition plan: the strategy model, live on the data ---- */
const PLAN_DEFAULT = {
  scenario: 'base', capacity_per_day: 3000, day1_share: 0.70, catchment: 260000,
  base: { alloc: { C04: 70000, C05: 45000, C01: 50000, C06: 15000, C07: 25000, C02: 40000, C03: 15000 }, ops: 25000, reserve: 15000, elasticity: 0.3, noshow_cut: 0.26, referral_rate: 0.25, walkins: 200, waitlist: 44, confirm_up: 0 },
  stretch: { alloc: { C04: 80000, C05: 50000, C01: 50000, C06: 15000, C07: 25000, C02: 40000, C03: 15000 }, ops: 25000, reserve: 0, elasticity: 0.2, noshow_cut: 0.40, referral_rate: 0.35, walkins: 350, waitlist: 70, confirm_up: 0.02 }
};
function planModel(P, sc) {
  const h = snapAt(END); const hist = Object.fromEntries(h.campaigns.map(c => [c.campaign_id, c]));
  const nonref = h.campaigns.filter(c => c.channel !== 'referrals').reduce((a, c) => a + c.registered, 0);
  const refC = h.campaigns.find(c => c.channel === 'referrals');
  const histRate = refC && nonref ? refC.registered / nonref : 0;
  const rows = []; let regs = 0, conf = 0, vis = 0, leads = 0, reach = 0, chSpend = 0, baseNonref = 0;
  for (const c of h.campaigns) {
    const sp = sc.alloc[c.campaign_id] != null ? +sc.alloc[c.campaign_id] : 0; chSpend += sp;
    if (!c.spend || !c.registered) { rows.push({ name: c.campaign_name, spend: sp, regs: 0, k: 0, s: 0, vis: 0, note: 'no history' }); continue; }
    const cpr = (c.spend / c.registered) * Math.pow(Math.max(sp, 1) / c.spend, sc.elasticity);
    const R = sp > 0 ? sp / cpr : 0; const k = Math.min((c.confirmed / c.registered) + sc.confirm_up, 0.97);
    const s = 1 - (1 - (c.visitors / (c.confirmed || 1))) * (1 - sc.noshow_cut);
    const V = R * k * s; regs += R; conf += R * k; vis += V; leads += R * c.identified / c.registered; reach += R * c.reach_sum / c.registered;
    if (c.channel !== 'referrals') baseNonref += R;
    rows.push({ name: c.campaign_name, spend: sp, regs: R, k, s, vis: V, cpv: V ? sp / V : null });
  }
  const loop = Math.max(0, sc.referral_rate - histRate) * baseNonref;
  const rk = refC ? refC.confirmed / refC.registered + sc.confirm_up : 0.9, rs = refC ? 1 - (1 - refC.visitors / refC.confirmed) * (1 - sc.noshow_cut) : 0.85;
  const loopV = loop * rk * rs;
  const total = vis + loopV + (+sc.walkins) + (+sc.waitlist);
  const budget = chSpend + (+sc.ops) + (+sc.reserve);
  return { rows, loop, loopV, regs: regs + loop, conf: conf + loop * rk, vis: total, leads: leads + loop * (refC ? refC.identified / refC.registered : 1), reach, budget, cpv: budget / total, histRate, hist: h, day1: total * P.day1_share };
}
function nextEdition() {
  const S = Store.state; const P = S.plan = S.plan || JSON.parse(JSON.stringify(PLAN_DEFAULT));
  const sc = P[P.scenario]; const m = planModel(P, sc); const other = P[P.scenario === 'base' ? 'stretch' : 'base']; const m2 = planModel(P, other);
  const h = m.hist;
  App.after = () => {
    document.querySelectorAll('[data-plan]').forEach(i => i.addEventListener('change', () => { const [a, b] = i.dataset.plan.split('.'); if (b) P[P.scenario][a][b] = +i.value; else if (i.dataset.top) P[a] = +i.value; else P[P.scenario][a] = +i.value; Store.persistLocal(); render(); }));
    document.querySelectorAll('[data-sc]').forEach(b => b.addEventListener('click', () => { P.scenario = b.dataset.sc; Store.persistLocal(); render(); }));
    $('#planReset').addEventListener('click', () => { S.plan = null; Store.persistLocal(); render(); });
  };
  const inp = (path, v, step, top) => `<input type="number" data-plan="${path}" ${top ? 'data-top="1"' : ''} step="${step || 1000}" value="${v}" style="width:100px;min-height:38px;border:2px solid var(--line);background:var(--card);padding:4px 6px">`;
  const capOk = m.day1 <= P.capacity_per_day;
  return `<h1>Next edition plan · Bengaluru</h1>
  <p class="headline">${P.scenario === 'base' ? 'Base' : 'Stretch'} case: ${fmt(m.vis)} verified visitors on ${inr(m.budget)}, at ${inr(m.cpv)} each. Last edition: ${fmt(h.actuals.unique_verified_external_visitors)} on ${inr(h.actuals.marketing_spend_inr)}.</p>
  <div class="row" style="margin-bottom:12px"><button class="chipbtn" data-sc="base" aria-pressed="${P.scenario === 'base'}">Base case</button><button class="chipbtn" data-sc="stretch" aria-pressed="${P.scenario === 'stretch'}">Stretch case</button><button class="btn ghost" id="planReset">Reset to my model</button></div>
  <div class="grid g4">
    <div class="box em kpi"><div class="lbl">Verified visitors</div><div class="big">${fmt(m.vis)}</div><div class="sub">${P.scenario === 'base' ? 'Stretch' : 'Base'}: ${fmt(m2.vis)}</div></div>
    <div class="box kpi"><div class="lbl">Registrations needed</div><div class="big">${fmt(m.regs)}</div><div class="sub">${fmt(m.conf)} confirmed</div></div>
    <div class="box kpi"><div class="lbl">Leads · reach</div><div class="big">${fmt(m.leads)}</div><div class="sub">~${fmt(m.reach)} platform reach (not unique)</div></div>
    <div class="box kpi ${capOk ? '' : 'pink'}"><div class="lbl">Day-1 load vs capacity</div><div class="big">${fmt(m.day1)}</div><div class="sub">of ${fmt(P.capacity_per_day)}/day assumed · ${capOk ? 'fits' : 'over capacity: cap registrations'}</div></div>
  </div>
  <div class="grid" style="margin-top:14px">
   <div class="box scroll"><h3>Channel plan (edit the money)</h3><table class="stack"><thead><tr><th>Channel</th><th>Budget</th><th class="n">Regs</th><th class="n">Confirm</th><th class="n">Show-up</th><th class="n">Visitors</th><th class="n">₹/visitor</th></tr></thead><tbody>
   ${m.rows.map((r, i) => `<tr><td>${esc(r.name)}</td><td>${inp('alloc.' + h.campaigns[i].campaign_id, r.spend)}</td><td class="n">${fmt(r.regs)}</td><td class="n">${pct(r.k)}</td><td class="n">${pct(r.s)}</td><td class="n">${fmt(r.vis)}</td><td class="n">${inr(r.cpv)}</td></tr>`).join('')}
   <tr><td>Squad referral loop (no media cost)</td><td></td><td class="n">${fmt(m.loop)}</td><td></td><td></td><td class="n">${fmt(m.loopV)}</td><td></td></tr>
   <tr><td>Walk-in capture + waitlist release</td><td></td><td></td><td></td><td></td><td class="n">${fmt(+sc.walkins + +sc.waitlist)}</td><td></td></tr>
   <tr><td>Show-up ops (reminders, QR pass)</td><td>${inp('ops', sc.ops)}</td><td colspan="5" class="small">Effect is in the show-up column.</td></tr>
   <tr><td>Reserve for winners</td><td>${inp('reserve', sc.reserve)}</td><td colspan="5"></td></tr></tbody></table></div>
   <div class="box"><h3>Assumptions (edit them)</h3>
    <div class="row"><div class="field"><label>Diminishing returns</label>${inp('elasticity', sc.elasticity, 0.05)}</div><div class="field"><label>No-show cut</label>${inp('noshow_cut', sc.noshow_cut, 0.01)}</div><div class="field"><label>Referral regs per other reg</label>${inp('referral_rate', sc.referral_rate, 0.01)}</div></div>
    <div class="row"><div class="field"><label>Walk-ins</label>${inp('walkins', sc.walkins, 10)}</div><div class="field"><label>Waitlist recovered</label>${inp('waitlist', sc.waitlist, 5)}</div><div class="field"><label>Confirm-rate lift</label>${inp('confirm_up', sc.confirm_up, 0.01)}</div></div>
    <div class="row"><div class="field"><label>Venue capacity / day</label>${inp('capacity_per_day', P.capacity_per_day, 100, 1)}</div><div class="field"><label>Day-1 share of visitors</label>${inp('day1_share', P.day1_share, 0.01, 1)}</div><div class="field"><label>Student catchment</label>${inp('catchment', P.catchment, 10000, 1)}</div></div>
    <p class="note">Channel rates (cost per registration, confirm and show-up) come live from last edition's data in this app, so if the data changes, this plan changes. Historical referral rate: ${pct(m.histRate, 1)} referral registrations per other registration. Visitors = ${pct(m.vis / P.catchment, 2)} of the assumed ${fmt(P.catchment)}-student catchment (Bengaluru Urban has 1,106 colleges, AISHE 2021-22).</p>
    ${ask('Stress-test the next-edition ' + P.scenario + ' plan: which assumption is riskiest and what happens to visitors if it is wrong?')}
   </div>
  </div>`;
}

function dataPage() {
  const db = App.db, q = E.dataQuality(db), S = Store.state;
  const tg = db.T.targets;
  App.after = () => {
    $('#tgForm').addEventListener('submit', e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
      Store.change('Added target version "' + f.target_version + '"', S => { S.targetsAdded.push({ effective_at: f.effective_at + ' 09:00:00', identified_external_people_goal: +f.identified_external_people_goal, registration_goal: +f.registration_goal, unique_external_visitors_goal: +f.unique_external_visitors_goal, marketing_budget_inr: +f.marketing_budget_inr, target_version: f.target_version }); }); toast('Targets added'); });
    $('#csvForm').addEventListener('submit', async e => { e.preventDefault(); const file = $('#csvFile').files[0]; if (!file) { toast('Choose a CSV file'); return; }
      const text = await file.text(); const rows = parseCSV(text); const table = $('#csvTable').value, mode = $('#csvMode').value;
      if (!rows.length) { toast('No rows found'); return; }
      const key = E.KEYS[table]; if (!(key in rows[0])) { toast('CSV needs a "' + key + '" column'); return; }
      for (const r of rows) for (const k of Object.keys(r)) if (/_at$/.test(k) && r[k]) r[k] = r[k].replace('T', ' ').replace(/\+05:30$/, '').slice(0, 19);
      if (mode === 'replace') { S.replaced = Object.assign({}, S.replaced, { [table]: rows }); Store.change(`Replaced table ${table} with ${rows.length} rows from ${file.name}`, () => { }); }
      else Store.change(`Appended ${rows.length} rows to ${table} from ${file.name}`, S => { S.overlays[table] = S.overlays[table] || {}; S.overlays[table].add = (S.overlays[table].add || []).concat(rows); });
      toast('Imported ' + rows.length + ' rows');
    });
    $('#exportBtn').addEventListener('click', async () => { const txt = JSON.stringify(Store.shared(), null, 1); try { await navigator.clipboard.writeText(txt); toast('Copied all changes as JSON'); } catch (e) { $('#exportOut').value = txt; $('#exportOut').style.display = 'block'; toast('Copy it from the box below'); } });
    $('#importBtn').addEventListener('click', () => { try { const o = JSON.parse($('#exportOut').value); Store.change('Restored changes from pasted JSON', S => { Object.assign(S, o); }); } catch (e) { toast('That is not valid JSON'); } });
    $('#resetBtn').addEventListener('click', () => { const y = $('#resetConfirm'); if (y.style.display !== 'inline-block') { y.style.display = 'inline-block'; return; } });
    $('#resetConfirm').addEventListener('click', () => { const keepAI = S.ai; Store.change('Reset to original data and seed plan', St => { const d = defaultState(); Object.keys(St).forEach(k => delete St[k]); Object.assign(St, d, { ai: keepAI }); }); });
    $('#browseTable').addEventListener('change', render); $('#browseSearch').addEventListener('change', render);
  };
  const bt = S.browse = $('#browseTable') ? $('#browseTable').value : (S.browse || 'daily_marketing');
  const bq = $('#browseSearch') ? $('#browseSearch').value : '';
  let rows = db.T[bt] || []; if (bq) rows = rows.filter(r => JSON.stringify(r).toLowerCase().includes(bq.toLowerCase()));
  const cols = rows.length ? Object.keys(rows[0]).filter(k => !['status', 'notes', 'planned_budget_inr'].includes(k) || bt === 'campaigns') : [];
  const lastTg = tg[tg.length - 1];
  return `<h1>Data</h1><p class="headline">The source data is never edited in place: your changes sit on top, so you can always reset.</p>
  <div class="grid g2">
   <div class="box"><h3>Data quality (applied automatically)</h3><table><thead><tr><th>Table</th><th class="n">Rows used</th><th class="n">Repeat IDs removed</th></tr></thead><tbody>${Object.keys(q.tables).map(k => `<tr><td>${esc(k)}</td><td class="n">${fmt(q.tables[k])}</td><td class="n">${fmt(q.exact_duplicate_ids_removed[k])}</td></tr>`).join('')}</tbody></table>
   <ul class="small">${q.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul><p class="small"><b>Not in this data:</b> ${esc(q.not_in_data.join('; '))}.</p></div>
   <div class="box"><h3>Targets and budget</h3><table class="stack"><thead><tr><th>Version</th><th>From</th><th class="n">People</th><th class="n">Regs</th><th class="n">Visitors</th><th class="n">Budget</th></tr></thead><tbody>${tg.map(t => `<tr><td>${esc(t.target_version)}</td><td>${dshort(t.effective_at)}</td><td class="n">${fmt(t.identified_external_people_goal)}</td><td class="n">${fmt(t.registration_goal)}</td><td class="n">${fmt(t.unique_external_visitors_goal)}</td><td class="n">${inr(t.marketing_budget_inr)}</td></tr>`).join('')}</tbody></table>
   <form id="tgForm" style="margin-top:10px"><div class="row"><div class="field"><label>Version name</label><input name="target_version" required value="Team update"></div><div class="field"><label>Effective from</label><input type="date" name="effective_at" required value="${esc(S.asOf)}" min="${START}" max="${END}"></div></div>
   <div class="row"><div class="field"><label>People goal</label><input type="number" name="identified_external_people_goal" value="${lastTg.identified_external_people_goal}"></div><div class="field"><label>Registration goal</label><input type="number" name="registration_goal" value="${lastTg.registration_goal}"></div><div class="field"><label>Visitor goal</label><input type="number" name="unique_external_visitors_goal" value="${lastTg.unique_external_visitors_goal}"></div><div class="field"><label>Budget ₹</label><input type="number" name="marketing_budget_inr" value="${lastTg.marketing_budget_inr}"></div></div><button class="btn pri">Add target version</button></form></div>
  </div>
  <div class="grid g2" style="margin-top:14px">
   <form class="box" id="csvForm"><h3>Import a CSV</h3><p class="small">Same column names as the source CSVs (e.g. daily_marketing needs activity_id, campaign_id, activity_date, marketing_spend_inr…). Append adds or updates rows by ID; replace swaps the whole table (kept in this browser only).</p>
    <div class="row"><div class="field"><label for="csvTable">Table</label><select id="csvTable">${Object.keys(E.KEYS).filter(k => k !== 'targets').map(k => `<option>${k}</option>`).join('')}</select></div><div class="field"><label for="csvMode">Mode</label><select id="csvMode"><option value="append">Append / update</option><option value="replace">Replace table</option></select></div></div>
    <div class="field"><label for="csvFile">File</label><input type="file" id="csvFile" accept=".csv,text/csv"></div><button class="btn pri">Import</button></form>
   <div class="box"><h3>Save, restore, reset</h3><p>Saving to: <b>${esc(Store.mode)}</b>${S.replaced ? ' · <span class="overdue">a replaced table is kept in this browser only</span>' : ''}</p>
    <div class="row"><button class="btn" id="exportBtn">Copy all changes (JSON)</button><button class="btn" id="importBtn">Restore from pasted JSON</button><button class="btn" id="resetBtn">Reset to original data</button><button class="btn pri" id="resetConfirm" style="display:none">Yes, wipe my changes</button></div>
    <textarea id="exportOut" style="display:none;width:100%;min-height:120px;margin-top:8px;border:2px solid var(--line);background:var(--card)" placeholder="Paste exported JSON here to restore"></textarea>
    <h3 style="margin-top:14px">Change log</h3><ul class="small" style="max-height:180px;overflow:auto">${S.log.slice(0, 40).map(l => `<li>${esc(new Date(l.at).toLocaleString('en-IN'))} · ${esc(l.who)}: ${esc(l.what)}</li>`).join('') || '<li>No changes yet.</li>'}</ul></div>
  </div>
  <div class="box" style="margin-top:14px"><h3>Browse records</h3><div class="row"><div class="field"><label for="browseTable">Table</label><select id="browseTable">${Object.keys(E.KEYS).map(k => `<option ${k === bt ? 'selected' : ''}>${k}</option>`).join('')}</select></div><div class="field"><label for="browseSearch">Search</label><input id="browseSearch" value="${esc(bq)}" placeholder="ID, name, date…"></div></div>
   <p class="small">${fmt(rows.length)} rows (after de-duplication and your edits); first 40 shown.</p>
   <div class="scroll"><table><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 40).map(r => `<tr>${cols.map(c => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
}
function parseCSV(text) {
  const out = []; let row = [], cur = '', q = false; const rows = [];
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch; }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = (rows.shift() || []).map(h => h.trim());
  for (const r of rows) { if (r.length === 1 && r[0] === '') continue; const o = {}; head.forEach((h, i) => { o[h] = r[i] === '' ? null : r[i]; }); out.push(o); }
  return out;
}

/* ===================== modals ===================== */
function modal(html, after) { $('#sheet').innerHTML = html; $('#modal').classList.add('open'); if (after) after(); const f = $('#sheet').querySelector('input,select,textarea,button'); if (f) f.focus(); }
function closeModal() { $('#modal').classList.remove('open'); for (const [el, ro] of charts) if (el.closest('#sheet')) { ro.disconnect(); charts.delete(el); } }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
const mhead = t => `<header><h2>${esc(t)}</h2><button class="btn ghost" data-close>Close</button></header>`;

function openCampaign(id) {
  const s = App.snap; const c = s.campaigns.find(x => x.campaign_id === id); const v = s.verdicts.list.find(x => x.campaign_id === id); const src = App.db.T.campaigns.find(x => x.campaign_id === id);
  const ts = Store.state.tasks.filter(t => t.campaign_id === id && t.status !== 'done');
  modal(`${mhead(c.campaign_name)}<p><span class="tag v-${v.verdict}">${esc(v.verdict)}</span> ${esc(v.reasons)}${v.bottleneck ? ` Weakest stage: ${esc(v.bottleneck.stage)} (${pct(v.bottleneck.campaign_rate)} vs ${pct(v.bottleneck.all_rate)} overall).` : ''}</p>
   <p class="small">${esc(src.objective || '')} · Audience: ${esc(src.target_audience || '')} · Planned ${dshort(src.planned_start_at)}–${dshort(src.planned_end_at)}</p>
   <div class="grid g4" style="margin:10px 0">${[['Spend', inr(c.spend)], ['Registered', fmt(c.registered)], [s.phase === 'pre-event' ? 'Expected visitors' : 'Visitors', fmt(c.expected_visitors)], ['Cost / visitor', inr(c.cost_per_expected_visitor)]].map(([l, x]) => `<div class="box kpi"><div class="lbl">${l}</div><div class="big" style="font-size:28px">${x}</div></div>`).join('')}</div>
   <div class="box"><h3>Weekly spend (bars) and registrations (line)</h3><div class="fig" id="cFig" style="min-height:230px"></div></div>
   <form id="planForm" class="box" style="margin-top:12px"><h3>Plan</h3><div class="row">
     <div class="field"><label>Status</label><select name="status">${['active', 'paused', 'stopped'].map(o => `<option ${c.status === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
     <div class="field"><label>Planned budget ₹</label><input type="number" name="planned_budget_inr" value="${c.planned_budget_inr ?? ''}"></div>
     <div class="field"><label>Owner</label><select name="owner_name">${OWNERS().map(o => `<option ${c.owner_name === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div></div>
     <div class="field"><label>Notes</label><textarea name="notes">${esc(src.notes || '')}</textarea></div><button class="btn pri">Save plan</button> <button type="button" class="btn" id="cSpend">Log daily marketing</button> <button type="button" class="btn" id="cTask">Add task</button> <button type="button" class="btn" data-ask="Give me a short diagnosis of ${esc(c.campaign_name)}: what is working, what is not, and the one thing to change." data-close>Ask the analyst</button></form>
   <div class="box" style="margin-top:12px"><h3>Open tasks</h3>${ts.length ? '<ul>' + ts.map(t => `<li>${esc(t.title)} <span class="small">· ${esc(t.owner)} · due ${dshort(t.due)}</span></li>`).join('') + '</ul>' : '<p class="small">None.</p>'}</div>`, () => {
    const sp = E.series(App.db, 'spend', s.as_of, { campaign_id: id }), rg = E.series(App.db, 'registrations', s.as_of, { campaign_id: id });
    const mx = Math.max(1, ...sp.map(p => p.value)), mr = Math.max(1, ...rg.map(p => p.value));
    lineChart($('#cFig'), [{ points: sp.map(p => ({ x: p.period, y: p.value / mx * mr })), color: 'var(--pink-ink)', bars: 1, w: 0 }, { points: rg.map(p => ({ x: p.period, y: p.value })), color: 'var(--em)', w: 3 }], { label: 'Weekly spend and registrations', yfmt: v => fmt(v) });
    $('#planForm').addEventListener('submit', e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
      Store.change(`Updated plan for ${c.campaign_name}`, S => { S.campaignPlans[id] = Object.assign({}, S.campaignPlans[id], { status: f.status, planned_budget_inr: f.planned_budget_inr === '' ? null : +f.planned_budget_inr, owner_name: f.owner_name, notes: f.notes }); }); closeModal(); toast('Plan saved'); });
    $('#cSpend').addEventListener('click', () => openSpend(id)); $('#cTask').addEventListener('click', () => openTask(null, id));
  });
}
function openSpend(cid) {
  const S = Store.state;
  modal(`${mhead('Log daily marketing')}<p class="small">Adds a row to daily marketing. Use a past activity ID to correct a row (same ID replaces it). Spend can be negative for a vendor credit.</p>
   <form id="spForm"><div class="row"><div class="field"><label>Campaign</label><select name="campaign_id">${App.db.T.campaigns.map(c => `<option value="${esc(c.campaign_id)}" ${c.campaign_id === cid ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></div>
   <div class="field"><label>Date</label><input type="date" name="activity_date" value="${esc(S.asOf)}" min="${START}" max="${END}" required></div><div class="field"><label>Activity ID (optional)</label><input name="activity_id" placeholder="auto"></div></div>
   <div class="row">${['marketing_spend_inr', 'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts'].map(k => `<div class="field"><label>${esc(k.replace(/_/g, ' '))}</label><input type="number" name="${k}" value="0"></div>`).join('')}</div>
   <button class="btn pri">Save row</button></form>`, () => {
    $('#spForm').addEventListener('submit', e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
      const row = { activity_id: f.activity_id || ('MAN-' + f.campaign_id + '-' + f.activity_date.replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 5)), campaign_id: f.campaign_id, activity_date: f.activity_date, platform: 'manual entry' };
      for (const k of ['marketing_spend_inr', 'impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts']) row[k] = +f[k] || 0;
      Store.change(`Logged ${inr(row.marketing_spend_inr)} for ${campName(row.campaign_id)} on ${row.activity_date}`, S => { S.overlays.daily_marketing = S.overlays.daily_marketing || {}; (S.overlays.daily_marketing.add = S.overlays.daily_marketing.add || []).push(row); });
      closeModal(); toast('Row saved; analytics updated'); });
  });
}
function openNewCampaign() {
  modal(`${mhead('Add campaign')}<form id="ncForm"><div class="row"><div class="field"><label>Name</label><input name="campaign_name" required></div><div class="field"><label>Channel</label><input name="channel" required placeholder="e.g. whatsapp"></div></div>
   <div class="row"><div class="field"><label>Owner</label><select name="owner_name">${OWNERS().map(o => `<option>${esc(o)}</option>`).join('')}</select></div><div class="field"><label>Planned budget ₹</label><input type="number" name="planned_budget_inr" value="10000"></div></div>
   <div class="field"><label>Audience</label><input name="target_audience"></div><div class="field"><label>Objective</label><input name="objective"></div><button class="btn pri">Create</button></form>`, () => {
    $('#ncForm').addEventListener('submit', e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
      const ids = App.db.T.campaigns.map(c => +c.campaign_id.slice(1)); const id = 'C' + String(Math.max(...ids) + 1).padStart(2, '0');
      Store.change(`Added campaign ${f.campaign_name}`, S => { S.overlays.campaigns = S.overlays.campaigns || {}; (S.overlays.campaigns.add = S.overlays.campaigns.add || []).push({ campaign_id: id, campaign_name: f.campaign_name, channel: f.channel, target_audience: f.target_audience, objective: f.objective, owner_id: null, owner_name: f.owner_name, created_at: S.asOf + ' 09:00:00', planned_start_at: S.asOf + ' 09:00:00', planned_end_at: '2025-04-13 20:00:00' });
        S.campaignPlans[id] = { status: 'active', planned_budget_inr: +f.planned_budget_inr, owner_name: f.owner_name }; });
      closeModal(); toast('Campaign ' + id + ' added'); });
  });
}
function openTask(id, cid) {
  const S = Store.state; const t = id ? S.tasks.find(x => x.id === id) : { title: '', owner: OWNERS()[0], campaign_id: cid || '', due: E.addDays(S.asOf, 3), status: 'todo', priority: 'med', notes: '' };
  modal(`${mhead(id ? 'Edit task ' + id : 'New task')}<form id="tkForm"><div class="field"><label>Task</label><input name="title" required value="${esc(t.title)}"></div>
   <div class="row"><div class="field"><label>Owner</label><select name="owner">${OWNERS().map(o => `<option ${t.owner === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>
   <div class="field"><label>Campaign</label><select name="campaign_id"><option value="">All / none</option>${App.db.T.campaigns.map(c => `<option value="${esc(c.campaign_id)}" ${t.campaign_id === c.campaign_id ? 'selected' : ''}>${esc(c.campaign_name)}</option>`).join('')}</select></div>
   <div class="field"><label>Due</label><input type="date" name="due" value="${esc(t.due)}" required></div><div class="field"><label>Status</label><select name="status">${['todo', 'doing', 'blocked', 'done'].map(o => `<option ${t.status === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
   <div class="field"><label>Priority</label><select name="priority">${['high', 'med', 'low'].map(o => `<option ${t.priority === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div></div>
   <div class="field"><label>Notes</label><textarea name="notes">${esc(t.notes)}</textarea></div><button class="btn pri">Save task</button></form>`, () => {
    $('#tkForm').addEventListener('submit', e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries()); f.campaign_id = f.campaign_id || null;
      Store.change(id ? `Edited task ${id}` : `Created task "${f.title}"`, S => { if (id) Object.assign(S.tasks.find(x => x.id === id), f); else S.tasks.push(Object.assign({ id: nextTaskId(S), created_by: 'You', created_at: S.asOf }, f)); });
      closeModal(); toast('Task saved'); });
  });
}

/* ===================== AI analyst ===================== */
function openCopilot() { $('#shell').classList.remove('nocopilot'); try { localStorage.setItem(LS + '-cp', '1'); } catch (e) { } setTimeout(() => $('#cpInput').focus(), 50); }
function closeCopilot() { $('#shell').classList.add('nocopilot'); try { localStorage.setItem(LS + '-cp', '0'); } catch (e) { } }
$('#cpToggle').addEventListener('click', () => $('#shell').classList.contains('nocopilot') ? openCopilot() : closeCopilot());
$('#fab').addEventListener('click', openCopilot); $('#cpClose').addEventListener('click', closeCopilot);

const camp = a => { if (!a) return null; const v = String(a).toLowerCase(); const c = App.db.T.campaigns.find(c => c.campaign_id.toLowerCase() === v || c.campaign_name.toLowerCase() === v || c.campaign_name.toLowerCase().includes(v)); if (!c) throw new Error('No campaign matches "' + a + '". Campaigns: ' + App.db.T.campaigns.map(c => c.campaign_id + ' ' + c.campaign_name).join(', ')); return c.campaign_id; };
const asOfArg = a => { const d = a && a.as_of ? String(a.as_of).slice(0, 10) : Store.state.asOf; if (!/^\d{4}-\d\d-\d\d$/.test(d)) throw new Error('as_of must be YYYY-MM-DD'); if (d < START || d > END) throw new Error('Data only covers ' + START + ' to ' + END + '.'); return d; };
const compactCamp = (c, v) => ({ id: c.campaign_id, name: c.campaign_name, owner: c.owner_name, channel: c.channel, status: c.status, planned_budget_inr: c.planned_budget_inr, spend_inr: c.spend,
  impressions: c.impressions, clicks: c.clicks, ctr: c.ctr, identified_people: c.identified, registered: c.registered, confirmed: c.confirmed, cancelled: c.cancelled, waitlisted: c.waitlisted, still_interested: c.interested,
  verified_visitors: c.visitors, gate_issues: c.gate_issues, opted_out: c.opted_out, lead_to_reg: c.lead_to_reg, reg_to_confirmed: c.reg_to_confirmed, showup_rate_of_registered: c.showup_rate, visit_rate_of_confirmed: c.confirmed_to_visit,
  cost_per_lead: c.cost_per_lead, cost_per_registration: c.cost_per_registration, cost_per_visitor: c.cost_per_visitor, expected_visitors: c.expected_visitors, cost_per_expected_visitor: c.cost_per_expected_visitor,
  verdict: v && v.verdict, verdict_reasons: v && v.reasons, bottleneck: v && v.bottleneck });
const pending = new Map();
const TOOLS = [
  { name: 'get_overview', description: 'Headline status at a date: goals in force, actuals (identified people, registrations, confirmed, verified visitors, spend), % of goal, budget left, registration status mix, attendance detail, blended costs, projection to event day (with its assumptions), excluded non-external people, list of all target versions.',
    params: { as_of: ['string', 'YYYY-MM-DD snapshot date; default = the date selected in the app'] },
    run: a => { const d = asOfArg(a); const s = snapAt(d); return { as_of: s.as_of, meaning: s.as_of_meaning, phase: s.phase, event: { starts: s.event.event_starts_at, ends: s.event.event_ends_at }, targets_in_force: s.targets, all_target_versions: App.db.T.targets, actuals: s.actuals, vs_target: s.vs_target, registration_status: s.registration_status, attendance: s.phase === 'pre-event' ? 'not yet (event has not started)' : s.attendance, walk_ins: s.walk_ins, blended_costs: s.blended, projection: s.projection, excluded_people: s.excluded_people }; } },
  { name: 'get_campaigns', description: 'Per-campaign funnel, rates, costs and the Scale/Keep/Fix/Cut call with reasons and weakest stage. Omit campaign to get all campaigns plus totals.',
    params: { as_of: ['string', 'YYYY-MM-DD'], campaign: ['string', 'campaign id (C01) or name; optional'] },
    run: a => { const d = asOfArg(a); const s = snapAt(d); const V = new Map(s.verdicts.list.map(v => [v.campaign_id, v])); const id = a.campaign ? camp(a.campaign) : null;
      const list = s.campaigns.filter(c => !id || c.campaign_id === id).map(c => compactCamp(c, V.get(c.campaign_id)));
      return { as_of: d, phase: s.phase, outcome_basis: s.campaigns[0].outcome_basis, decision_thresholds: s.verdicts.thresholds, blended_cost_per_expected_visitor: s.verdicts.blended_cost_per_expected_visitor, campaigns: list, totals: id ? undefined : compactCamp(s.totals), walk_ins: s.walk_ins }; } },
  { name: 'get_time_series', description: 'Daily or weekly values and running totals for one metric. Metrics: ' + E.SERIES.join(', ') + '.',
    params: { metric: ['string', 'metric name', true], granularity: ['string', 'day or week (default week)'], campaign: ['string', 'optional campaign id or name'], start: ['string', 'optional YYYY-MM-DD'], end: ['string', 'optional YYYY-MM-DD'], as_of: ['string', 'YYYY-MM-DD'] },
    run: a => { const d = asOfArg(a); const pts = E.series(App.db, a.metric, d, { granularity: a.granularity === 'day' ? 'day' : 'week', campaign_id: a.campaign ? camp(a.campaign) : null, start: a.start, end: a.end }); return { metric: a.metric, as_of: d, granularity: a.granularity === 'day' ? 'day' : 'week (Monday start)', points: pts.length > 100 ? pts.slice(-100) : pts }; } },
  { name: 'query_records', description: 'Flexible count/sum/distinct over any source table with filters and group-by, respecting the date. Use for questions the other tools do not cover. Tables: daily_marketing, people, interactions, registrations (has status_at_date), registration_history, checkins, campaigns, targets. Rows with person_id get person_type; rows get campaign_name, date, week, month, hour. Remember: goals count external people only, attendance needs result=admitted AND verification=verified.',
    params: { table: ['string', 'table name', true], filters: ['array', 'list of {field, op, value}; op: eq, ne, in, gt, gte, lt, lte, contains, is_null, not_null. value is a string (or list of strings for in)'], group_by: ['array', 'up to 2 field names'], measure_op: ['string', 'count (default), count_distinct, sum, avg, min, max'], measure_field: ['string', 'field for the measure, e.g. person_id or marketing_spend_inr'], limit: ['number', 'max groups (default 60)'], as_of: ['string', 'YYYY-MM-DD'] },
    run: a => E.query(App.db, { table: a.table, filters: a.filters, group_by: a.group_by, measure: { op: a.measure_op || 'count', field: a.measure_field }, limit: a.limit }, asOfArg(a)) },
  { name: 'simulate_budget', description: 'What-if: change campaign spend and see modelled visitors (diminishing returns assumption). Use spend-to-date as the baseline.',
    params: { changes: ['array', 'list of {campaign, new_spend_inr}', true], as_of: ['string', 'YYYY-MM-DD'] },
    run: a => { const d = asOfArg(a); const ch = {}; for (const c of (a.changes || [])) ch[camp(c.campaign)] = +c.new_spend_inr; return E.simulate(snapAt(d), ch, Store.state.settings); } },
  { name: 'get_data_quality', description: 'Cleaning rules applied, duplicates removed, and the list of things this data does NOT contain. Call before answering anything about demographics, colleges, revenue, capacity, reasons for behaviour, or dates outside the range.', params: {}, run: () => E.dataQuality(App.db) },
  { name: 'list_tasks', description: 'Tasks in the management tool with owner, campaign, due date, status, priority; overdue is relative to the selected date.',
    params: { status: ['string', 'todo, doing, blocked, done or open'], owner: ['string', 'owner name'], campaign: ['string', 'campaign id or name'] },
    run: a => { const as = Store.state.asOf; const id = a.campaign ? camp(a.campaign) : null; return { today_in_app: as, tasks: Store.state.tasks.filter(t => (!a.status || (a.status === 'open' ? t.status !== 'done' : t.status === a.status)) && (!a.owner || (t.owner || '').toLowerCase().includes(a.owner.toLowerCase())) && (!id || t.campaign_id === id)).map(t => Object.assign({}, t, { campaign: campName(t.campaign_id), overdue: t.status !== 'done' && t.due < as })) }; } },
  { name: 'propose_task', description: 'Draft a new task. It is NOT created until the user clicks Confirm on the card.',
    params: { title: ['string', 'short action', true], owner: ['string', 'a team member: Meera Iyer, Arjun Verma, Nisha Rao or Dev Malhotra'], campaign: ['string', 'campaign id or name, optional'], due_date: ['string', 'YYYY-MM-DD'], priority: ['string', 'high, med or low'], reason: ['string', 'one line: the evidence behind it', true] },
    run: a => { const cid = a.campaign ? camp(a.campaign) : null; const t = { title: a.title, owner: a.owner || '', campaign_id: cid, due: a.due_date || E.addDays(Store.state.asOf, 3), status: 'todo', priority: a.priority || 'med', notes: a.reason || '' };
      const pid = uid('A'); pending.set(pid, { kind: 'task', data: t, label: 'Create task: ' + t.title, detail: `${t.owner || 'Unassigned'} · ${campName(cid)} · due ${t.due} · ${t.priority}` }); Copilot.cards.push(pid); return { status: 'awaiting user confirmation', card_id: pid }; } },
  { name: 'propose_task_update', description: 'Draft a change to an existing task (status, owner, due date, priority). Applied only after user confirms.',
    params: { task_id: ['string', 'e.g. T004', true], status: ['string', 'todo, doing, blocked, done'], owner: ['string', ''], due_date: ['string', 'YYYY-MM-DD'], priority: ['string', ''], reason: ['string', 'why', true] },
    run: a => { const t = Store.state.tasks.find(x => x.id === a.task_id); if (!t) throw new Error('No task ' + a.task_id); const ch = {}; if (a.status) ch.status = a.status; if (a.owner) ch.owner = a.owner; if (a.due_date) ch.due = a.due_date; if (a.priority) ch.priority = a.priority;
      const pid = uid('A'); pending.set(pid, { kind: 'taskupd', id: t.id, data: ch, label: `Update ${t.id}: ${t.title}`, detail: Object.entries(ch).map(([k, v]) => k + ' → ' + v).join(', ') + ' · ' + (a.reason || '') }); Copilot.cards.push(pid); return { status: 'awaiting user confirmation', card_id: pid }; } },
  { name: 'propose_campaign_update', description: 'Draft a change to a campaign plan: status (active/paused/stopped), planned budget, owner or notes. Applied only after user confirms.',
    params: { campaign: ['string', 'id or name', true], status: ['string', 'active, paused or stopped'], planned_budget_inr: ['number', 'new planned budget'], owner: ['string', ''], notes: ['string', ''], reason: ['string', 'evidence', true] },
    run: a => { const id = camp(a.campaign); const ch = {}; if (a.status) ch.status = a.status; if (a.planned_budget_inr != null) ch.planned_budget_inr = +a.planned_budget_inr; if (a.owner) ch.owner_name = a.owner; if (a.notes) ch.notes = a.notes;
      const pid = uid('A'); pending.set(pid, { kind: 'camp', id, data: ch, label: `Change ${campName(id)} plan`, detail: Object.entries(ch).map(([k, v]) => k.replace(/_/g, ' ') + ' → ' + v).join(', ') + ' · ' + (a.reason || '') }); Copilot.cards.push(pid); return { status: 'awaiting user confirmation', card_id: pid }; } },
  { name: 'calculate', description: 'Exact arithmetic. Use for any ratio, difference or percentage you state. Numbers, + - * / ( ) and % only.',
    params: { expression: ['string', 'e.g. (93000-40000)/273.5', true] },
    run: a => { const ex = String(a.expression).replace(/,/g, ''); if (!/^[\d\s+\-*/().%]+$/.test(ex)) throw new Error('Only numbers and + - * / ( ) % allowed'); const v = Function('"use strict";return (' + ex.replace(/%/g, '/100') + ')')(); return { expression: a.expression, result: Math.round(v * 10000) / 10000 }; } }
];
function schemaOf(t) {
  const props = {}, req = [];
  for (const [k, [type, desc, r]] of Object.entries(t.params)) {
    let p = { type, description: desc };
    if (type === 'array') p.items = k === 'changes' ? { type: 'object', properties: { campaign: { type: 'string' }, new_spend_inr: { type: 'number' } } } : k === 'filters' ? { type: 'object', properties: { field: { type: 'string' }, op: { type: 'string' }, value: { type: 'string' } } } : { type: 'string' };
    props[k] = p; if (r) req.push(k);
  }
  return { type: 'object', properties: props, required: req };
}
async function runTool(name, args) {
  const t = TOOLS.find(x => x.name === name); if (!t) return { error: 'Unknown tool ' + name };
  try { return JSON.parse(JSON.stringify(t.run(args || {}))); } catch (e) { return { error: String(e.message || e) }; }
}
function systemPrompt() {
  const s = App.snap;
  return `You are the AI growth analyst inside the CampusFest 2025 Growth Center (Challenge A: attendee growth). You work for the growth team: ${Object.values(App.base.owners).join(', ')}.
Today, for this conversation, is the snapshot date selected in the app: ${s.as_of} (phase: ${s.phase}). Treat it as "now" unless the user names another date.
How to work:
1. Never state a number you did not get from a tool in this conversation. Call tools first; call several if needed. Use calculate for any arithmetic you report.
2. Say what each number is (e.g. "distinct external people with an admitted + verified check-in, as of 20 Apr").
3. Keep EVIDENCE (from data) apart from ASSUMPTIONS (projections, the show-up assumption, budget what-ifs, anything about causes). Label assumptions with the word "Assumption".
4. If the data cannot answer (check get_data_quality "not_in_data"), say so in the first sentence, say what data would be needed, and offer the closest question the data can answer. Never guess or use general knowledge as if it were data.
5. Attribution is the recorded acquisition source. It shows association, not proof that a campaign caused a visit.
6. To change anything, use propose_task / propose_task_update / propose_campaign_update. These only draft a card; tell the user to confirm it. Never say a change is done unless the user confirmed it.
7. Style: plain, short, human. Lead with the answer in one or two sentences, then the key numbers (a short list or small table), then what to do. Expand abbreviations the first time (e.g. CPV, cost per verified visitor). Use ₹ and Indian digit grouping. No filler.
8. For follow-up questions, reuse earlier context but re-query when the date, campaign or metric changes.
Definitions: identified people = distinct external people first seen by the date. Registered = distinct external people with a registration. Confirmed = latest status confirmed. Visitors = distinct external people with an admitted and verified check-in (two-day attendance counts once). Walk-ins have no campaign. Spend = net ledger amount (credits are negative). Reach/impressions are platform counts, not people. Decision rules: ratio = campaign cost per (expected) visitor / blended; Scale ≤ ${s.verdicts.thresholds.scale_max_ratio}, Fix > ${s.verdicts.thresholds.fix_ratio} or quality flag, Cut ≥ ${s.verdicts.thresholds.stop_ratio}.`;
}

/* ---- providers ---- */
const Copilot = { msgs: [], convo: [], cards: [], busy: false, provider: 'offline', sample: null };
async function detectProvider() {
  const ai = Store.state.ai || {};
  if (ai.provider === 'offline') { Copilot.provider = 'offline'; return showProv(); }
  if (ai.provider === 'auto' || ai.provider === 'claude') { try { if (window.claude && claude.use) { const s = await claude.use('sample'); if (s) { Copilot.sample = s; Copilot.provider = 'claude'; return showProv(); } } } catch (e) { } }
  if (ai.provider === 'auto' || ai.provider === 'server') { try { const r = await fetch('api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ping: true }) }); if (r.ok) { const j = await r.json(); if (j && j.ok) { Copilot.provider = 'server'; Copilot.serverModel = j.model; return showProv(); } } } catch (e) { } }
  if ((ai.provider === 'auto' || ai.provider === 'gemini') && ai.geminiKey) { Copilot.provider = 'gemini'; return showProv(); }
  Copilot.provider = 'offline'; showProv();
}
function showProv() {
  const m = { claude: 'Running on Claude, reading this app\'s live data', server: 'Running on Gemini (' + (Copilot.serverModel || 'server') + '), reading this app\'s live data', gemini: 'Running on Gemini with your key, reading live data', offline: 'Offline analyst: rule-based, limited. Add an AI model in Settings.' };
  $('#cpProv').innerHTML = esc(m[Copilot.provider]) + ' · <button class="btn ghost" id="cpSettings" style="min-height:0;padding:0;font-size:12px">Settings</button>';
  $('#cpSettings').addEventListener('click', openAISettings);
}
function openAISettings() {
  const ai = Store.state.ai;
  modal(`${mhead('AI model settings')}<form id="aiForm"><div class="field"><label>Provider</label><select name="provider">${[['auto', 'Automatic (Claude if available, then server, then your Gemini key)'], ['claude', 'Claude (when opened inside Claude)'], ['server', 'Server proxy (/api/chat on Vercel)'], ['gemini', 'Gemini with my API key'], ['offline', 'Offline rule-based analyst']].map(([v, l]) => `<option value="${v}" ${ai.provider === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
   <div class="field"><label>Gemini API key (kept in this browser only; free at aistudio.google.com)</label><input name="geminiKey" type="password" value="${esc(ai.geminiKey || '')}" autocomplete="off"></div>
   <div class="field"><label>Gemini model</label><input name="geminiModel" value="${esc(ai.geminiModel || 'gemini-flash-latest')}"></div>
   <p class="small">When this page is hosted inside Claude, outside network calls are blocked, so the Gemini options only work in the standalone deploy.</p><button class="btn pri">Save</button></form>`, () => {
    $('#aiForm').addEventListener('submit', e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries()); Store.state.ai = Object.assign({}, Store.state.ai, f); Store.persistLocal(); closeModal(); detectProvider(); toast('AI settings saved'); });
  });
}

async function viaClaude(history, onText, log) {
  const tools = TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: schemaOf(t), execute: async input => { const r = await runTool(t.name, input); log.push({ name: t.name, args: input, result: r }); renderLog(); return r; } }));
  while (history.length && history[0].role !== 'user') history = history.slice(1);
  const msgs = history.map((m, i) => ({ role: m.role, content: i === 0 ? systemPrompt() + '\n\n---\nUser: ' + m.content : m.content }));
  const r = await Copilot.sample(msgs, { tools, onText: ({ text }) => onText(text), cache: false, modelTier: 'default' });
  return r.text;
}
function toGemini(sch) { if (Array.isArray(sch)) return sch.map(toGemini); if (!sch || typeof sch !== 'object') return sch; const o = {}; for (const [k, v] of Object.entries(sch)) { if (k === 'type') o.type = String(v).toUpperCase(); else if (k === 'properties') o.properties = Object.fromEntries(Object.entries(v).map(([a, b]) => [a, toGemini(b)])); else if (k === 'items') o.items = toGemini(v); else if (k === 'description' || k === 'required') o[k] = v; } return o; }
async function viaGemini(history, onText, log) {
  const ai = Store.state.ai;
  while (history.length && history[0].role !== 'user') history = history.slice(1);
  const contents = history.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const body = { systemInstruction: { parts: [{ text: systemPrompt() }] }, tools: [{ functionDeclarations: TOOLS.map(t => ({ name: t.name, description: t.description, parameters: toGemini(schemaOf(t)) })) }], generationConfig: { temperature: 0.2 } };
  for (let step = 0; step < 8; step++) {
    let r;
    if (Copilot.provider === 'server') r = await fetch('api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ contents }, body)) });
    else r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(ai.geminiModel || 'gemini-flash-latest')}:generateContent?key=${encodeURIComponent(ai.geminiKey)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ contents }, body)) });
    const raw = await r.text(); let j; try { j = JSON.parse(raw); } catch (e) { throw new Error(r.status === 504 || /timeout|TIMEOUT/i.test(raw) ? 'the model took too long to reply. Please ask again' : 'server error ' + r.status + ': ' + raw.slice(0, 120)); } if (!r.ok || j.error) throw new Error((j.error && (j.error.message || j.error)) || ('HTTP ' + r.status));
    const cand = j.candidates && j.candidates[0]; const content = cand && cand.content; if (!content) throw new Error('Empty reply from model' + (cand && cand.finishReason ? ' (' + cand.finishReason + ')' : ''));
    contents.push(content);
    const calls = (content.parts || []).filter(p => p.functionCall);
    if (!calls.length) { const txt = (content.parts || []).map(p => p.text || '').join(''); onText(txt); return txt; }
    const responses = [];
    for (const p of calls) { const res = await runTool(p.functionCall.name, p.functionCall.args); log.push({ name: p.functionCall.name, args: p.functionCall.args, result: res }); renderLog(); responses.push({ functionResponse: { name: p.functionCall.name, response: { result: res } } }); }
    contents.push({ role: 'user', parts: responses });
  }
  throw new Error('Stopped after 8 tool rounds');
}

/* ---- offline analyst: same tools, simple routing, honest about its limits ---- */
async function viaOffline(history, onText, log) {
  const q = history[history.length - 1].content.toLowerCase(); const call = async (n, a) => { const r = await runTool(n, a || {}); log.push({ name: n, args: a || {}, result: r }); return r; };
  const dq = await call('get_data_quality');
  const missing = [[/\bage(d|s)?\b|\byears? old\b/, 'age'], [/\bgender|\bmale\b|\bfemale\b/, 'gender'], [/which college|\bcolleges? (are|do|did)|from which college/, 'which college people are from'], [/revenue|ticket sales/, 'revenue / ticket sales'], [/ticket price|\bprice\b/, 'ticket price'], [/capacity/, 'venue capacity'], [/weather|rain/, 'weather'], [/\bwhy did\b|\breason/, 'the reasons behind people\'s behaviour'], [/sponsor/, 'sponsor deals (that is the other dataset)'], [/home city|which city|where .* live/, 'where attendees live'], [/2024|2026|last year|next year/, 'any period outside 15 Jan to 20 Apr 2025']];
  const miss = missing.find(([k]) => k.test(q));
  if (miss) return `The data can't answer that: it has no ${miss[1]}. What it does have: campaign spend and activity, identified people, registrations with status history, engagement actions and gate check-ins. Things it does not contain: ${dq.not_in_data.join('; ')}.`;
  const cs = App.db.T.campaigns.find(c => q.includes(c.campaign_name.toLowerCase()) || q.includes(c.campaign_name.toLowerCase().split(' ')[0]) || q.includes(c.campaign_id.toLowerCase()));
  if (/not tell|missing|data quality|duplicate|cleaning|clean/.test(q)) return `Cleaning applied automatically: ${Object.entries(dq.exact_duplicate_ids_removed).filter(([, v]) => v).map(([k, v]) => v + ' repeated IDs in ' + k).join(', ') || 'no repeated IDs'}. Rules:\n` + dq.rules.map(r => '- ' + r).join('\n') + `\nNot in the data: ${dq.not_in_data.join('; ')}.`;
  if (/task|todo|overdue|owner/.test(q)) { const t = await call('list_tasks', { status: 'open' }); return `${t.tasks.length} open tasks as of ${dshort(t.today_in_app)}, ${t.tasks.filter(x => x.overdue).length} overdue:\n` + t.tasks.map(x => `- ${x.id} ${x.title} (${x.owner}, due ${x.due}${x.overdue ? ', overdue' : ''})`).join('\n'); }
  if (cs) { const r = await call('get_campaigns', { campaign: cs.campaign_id }); const c = r.campaigns[0];
    return `**${c.name}** (${c.owner}) as of ${dshort(r.as_of)}: call is **${c.verdict}**. ${c.verdict_reasons}\n- Spend ${inr(c.spend_inr)} of ${inr(c.planned_budget_inr)} planned\n- ${fmt(c.identified_people)} leads → ${fmt(c.registered)} registered (${pct(c.lead_to_reg)}) → ${fmt(c.confirmed)} confirmed\n- ${r.phase === 'pre-event' ? `Expected visitors ${fmt(c.expected_visitors)} (assumption-based)` : `${fmt(c.verified_visitors)} verified visitors, show-up ${pct(c.showup_rate_of_registered)}`}\n- Cost per registration ${inr(c.cost_per_registration)}, per ${r.phase === 'pre-event' ? 'expected ' : ''}visitor ${inr(c.cost_per_expected_visitor)} (blended ${inr(r.blended_cost_per_expected_visitor)})${c.bottleneck ? `\n- Weakest stage: ${c.bottleneck.stage} (${pct(c.bottleneck.campaign_rate)} vs ${pct(c.bottleneck.all_rate)})` : ''}`; }
  if (/best|worst|rank|efficien|cost per|cpv|cheap|expensive|scale|cut/.test(q)) { const r = await call('get_campaigns', {}); const l = r.campaigns.slice().sort((a, b) => a.cost_per_expected_visitor - b.cost_per_expected_visitor);
    return `Ranked by cost per ${r.phase === 'pre-event' ? 'expected ' : ''}visitor as of ${dshort(r.as_of)} (blended ${inr(r.blended_cost_per_expected_visitor)}):\n` + l.map((c, i) => `${i + 1}. ${c.name}: ${inr(c.cost_per_expected_visitor)} → ${c.verdict}`).join('\n') + `\nCheapest is ${l[0].name}; most expensive is ${l[l.length - 1].name}. Moving money between them is an assumption-heavy call, so use the Decide page to model it.`; }
  if (/drop|bottleneck|leak|no-show|show up|showup|attend/.test(q)) { const o = await call('get_overview', {}); const r = await call('get_campaigns', {}); const b = r.campaigns.filter(c => c.bottleneck).map(c => `- ${c.name}: ${c.bottleneck.stage} ${pct(c.bottleneck.campaign_rate)} vs ${pct(c.bottleneck.all_rate)} overall`);
    return `As of ${dshort(o.as_of)}: ${fmt(o.actuals.registered_external_people)} registered, ${fmt(o.actuals.confirmed_registrations)} confirmed${o.phase !== 'pre-event' ? `, ${fmt(o.actuals.unique_verified_external_visitors)} verified visitors` : ''}. Status mix: ${Object.entries(o.registration_status).map(([k, v]) => k + ' ' + v).join(', ')}.\nCampaigns below average at a stage:\n${b.join('\n') || '- none'}`; }
  if (/budget|spend|money|cost/.test(q)) { const o = await call('get_overview', {}); return `Spent ${inr(o.actuals.marketing_spend_inr)} of ${inr(o.targets_in_force.marketing_budget_inr)} (${pct(o.vs_target.budget_used_pct)}), ${inr(o.vs_target.budget_remaining_inr)} left, as of ${dshort(o.as_of)}. ${o.phase === 'pre-event' ? `At the last 14 days' burn (${inr(o.projection.daily_spend_run_rate)}/day) we'd end near ${inr(o.projection.projected_spend_inr)}. Assumption: burn stays flat.` : ''}`; }
  if (/overview|status|how are we|on track|target|goal|summary|progress/.test(q) || q.length < 25) { const o = await call('get_overview', {}); const p = o.projection;
    return `As of ${dshort(o.as_of)} (${o.phase}), against "${o.targets_in_force.target_version}":\n- Identified people ${fmt(o.actuals.identified_external_people)} / ${fmt(o.targets_in_force.identified_external_people_goal)} (${pct(o.vs_target.identified_people_pct)})\n- Registered ${fmt(o.actuals.registered_external_people)} / ${fmt(o.targets_in_force.registration_goal)} (${pct(o.vs_target.registrations_pct)})\n- ${o.phase === 'pre-event' ? `Projected visitors ${fmt(p.projected_visitors)} / ${fmt(o.targets_in_force.unique_external_visitors_goal)} (assumption: ${pct(p.assumptions.showup_assumption)} show-up + ${p.assumptions.walkin_assumption} walk-ins)` : `Verified visitors ${fmt(o.actuals.unique_verified_external_visitors)} / ${fmt(o.targets_in_force.unique_external_visitors_goal)} (${pct(o.vs_target.visitors_pct)})`}\n- Spend ${inr(o.actuals.marketing_spend_inr)} / ${inr(o.targets_in_force.marketing_budget_inr)}`; }
  return `I'm the offline analyst, so I only handle a few question types: overall status, a named campaign, rankings by cost, drop-offs, budget and tasks. I couldn't map this one safely, so I won't guess. Connect an AI model (Settings, above) for open questions.`;
}

/* ---- chat UI ---- */
function md(t) {
  const lines = esc(t || '').split('\n'); let h = '', list = null, tbl = [];
  const inl = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const flushT = () => { if (!tbl.length) return; const rows = tbl.filter(r => !/^\|?\s*:?-{2,}/.test(r)).map(r => r.replace(/^\||\|$/g, '').split('|').map(c => inl(c.trim()))); h += '<div class="scroll"><table>' + rows.map((r, i) => '<tr>' + r.map(c => i ? `<td>${c}</td>` : `<th>${c}</th>`).join('') + '</tr>').join('') + '</table></div>'; tbl = []; };
  for (const l of lines) {
    if (/^\s*\|/.test(l)) { if (list) { h += `</${list}>`; list = null; } tbl.push(l.trim()); continue; } else flushT();
    const b = l.match(/^\s*[-*•]\s+(.*)/), n = l.match(/^\s*\d+[.)]\s+(.*)/);
    if (b || n) { const tg = b ? 'ul' : 'ol'; if (list !== tg) { if (list) h += `</${list}>`; h += `<${tg}>`; list = tg; } h += `<li>${inl((b || n)[1])}</li>`; continue; }
    if (list) { h += `</${list}>`; list = null; }
    const hd = l.match(/^#{1,4}\s+(.*)/); if (hd) { h += `<p><b>${inl(hd[1])}</b></p>`; continue; }
    if (l.trim()) h += `<p>${inl(l)}</p>`;
  }
  flushT(); if (list) h += `</${list}>`; return h;
}
function renderLog() {
  const el = $('#cpLog');
  if (!Copilot.msgs.length) { el.innerHTML = `<div class="msg bot"><p>Hi! I read this app's live data: campaigns, spend, registrations, check-ins and tasks, at the date you pick at the top. I'll show which data I checked, flag assumptions, and say so when the data can't answer.</p><p>I can also draft tasks or campaign changes for you to confirm.</p></div>`; return; }
  el.innerHTML = Copilot.msgs.map((m, i) => m.role === 'user' ? `<div class="msg user">${esc(m.content)}</div>` :
    `<div class="msg bot">${m.content ? md(m.content) : '<span class="typing">Checking the data…</span>'}
     ${m.log && m.log.length ? `<details class="evidence"><summary>Data checked (${m.log.length}): ${esc([...new Set(m.log.map(l => l.name))].join(', '))}</summary>${m.log.map(l => `<pre>${esc(l.name + ' ' + JSON.stringify(l.args || {}) + '\n→ ' + JSON.stringify(l.result).slice(0, 1500))}</pre>`).join('')}</details>` : ''}
     ${(m.cards || []).map(cardHtml).join('')}${m.error ? `<p class="note warn">${esc(m.error)}</p>` : ''}</div>`).join('');
  el.querySelectorAll('[data-confirm]').forEach(b => b.addEventListener('click', () => confirmCard(b.dataset.confirm, true)));
  el.querySelectorAll('[data-dismiss]').forEach(b => b.addEventListener('click', () => confirmCard(b.dataset.dismiss, false)));
  el.scrollTop = el.scrollHeight;
}
function cardHtml(id) { const p = pending.get(id) || Copilot.done && Copilot.done[id]; if (!p) return ''; return `<div class="action ${p.state ? 'done' : ''}"><div class="t">${esc(p.label)}</div><div class="small">${esc(p.detail)}</div>${p.state ? `<div class="small"><b>${esc(p.state)}</b></div>` : `<div class="acts"><button class="btn pri" data-confirm="${id}">Confirm</button><button class="btn" data-dismiss="${id}">Dismiss</button></div>`}</div>`; }
function confirmCard(id, yes) {
  const p = pending.get(id); if (!p || p.state) return;
  if (yes) {
    let what = '';
    Store.change('AI suggestion confirmed: ' + p.label, S => {
      if (p.kind === 'task') { const t = Object.assign({ id: nextTaskId(S), created_by: 'AI analyst (confirmed)', created_at: S.asOf }, p.data); S.tasks.push(t); what = 'Created task ' + t.id; }
      if (p.kind === 'taskupd') { const t = S.tasks.find(x => x.id === p.id); if (t) { Object.assign(t, p.data); what = 'Updated ' + t.id; } }
      if (p.kind === 'camp') { S.campaignPlans[p.id] = Object.assign({}, S.campaignPlans[p.id], p.data); what = 'Updated ' + campName(p.id) + ' plan'; }
    }, 'AI analyst');
    p.state = 'Done: ' + what; Copilot.convo.push({ role: 'user', content: `[System note: the user confirmed "${p.label}". ${what}.]` }, { role: 'assistant', content: 'Noted.' });
  } else { p.state = 'Dismissed'; Copilot.convo.push({ role: 'user', content: `[System note: the user dismissed "${p.label}".]` }, { role: 'assistant', content: 'Noted.' }); }
  renderLog();
}
Copilot.send = async text => {
  text = (text || '').trim(); if (!text || Copilot.busy) return;
  Copilot.busy = true; $('#cpSend').disabled = true;
  Copilot.msgs.push({ role: 'user', content: text }); Copilot.convo.push({ role: 'user', content: text });
  const bot = { role: 'assistant', content: '', log: [], cards: [] }; Copilot.msgs.push(bot); Copilot.cards = bot.cards; renderLog();
  const onText = t => { bot.content = t; renderLog(); };
  try {
    const hist = Copilot.convo.slice(-16);
    let out;
    if (Copilot.provider === 'claude') out = await viaClaude(hist, onText, bot.log);
    else if (Copilot.provider === 'server' || Copilot.provider === 'gemini') out = await viaGemini(hist, onText, bot.log);
    else out = await viaOffline(hist, onText, bot.log);
    bot.content = out || bot.content || '(no answer)';
    Copilot.convo.push({ role: 'assistant', content: bot.content });
  } catch (e) {
    const code = e && e.code; bot.error = code === 'rate_limited' ? 'The model is rate-limited right now; try again in a minute.' : code === 'not_granted' ? 'The AI permission was not granted. Using the offline analyst instead.' : 'The AI model failed: ' + (e.message || e) + '. Falling back to the offline analyst.';
    if (code !== 'rate_limited') { try { bot.log = []; bot.content = await viaOffline(Copilot.convo.slice(-1), () => { }, bot.log); Copilot.convo.push({ role: 'assistant', content: bot.content }); } catch (e2) { } }
    if (code === 'not_granted') { Copilot.provider = 'offline'; showProv(); }
  }
  Copilot.busy = false; $('#cpSend').disabled = false; renderLog();
};
$('#cpForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#cpInput').value; $('#cpInput').value = ''; Copilot.send(v); });
$('#cpInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#cpForm').requestSubmit(); } });
$('#cpClear').addEventListener('click', () => { Copilot.msgs = []; Copilot.convo = []; renderLog(); });
function renderSugg() {
  const s = App.snap; const sg = {
    overview: ['Are we on track for the visitor goal? What is the gap?', 'What changed in the last 7 days?'],
    campaigns: ['Which campaign should we scale and which should we cut?', 'Compare Paid Social and Student Referrals end to end'],
    diagnose: ['Why did confirmed people not show up, and who is worst?', 'How many people opted out by campaign?'],
    decide: ['If we move ₹30,000 from Creator Partners to College Partnerships, what happens?', 'Draft tasks for this week from the campaign calls'],
    tasks: ['Which tasks are overdue and who owns them?', 'What is missing from our task list given the data?'],
    'next-edition': ['What is the riskiest assumption in the next-edition plan?', 'How many attendees came from people aged 18–21?'],
    data: ['What does the data not tell us?', 'How many duplicate rows were removed and from where?']
  }[App.page] || [];
  $('#cpSugg').innerHTML = sg.map(q => `<button data-ask="${esc(q)}">${esc(q)}</button>`).join('');
}

/* test hook: lets automated tests call the same tools the AI uses */
window.__growthCenter = { runTool, TOOLS, Copilot, pending, renderLog, confirmCard, Store };
/* ===================== boot ===================== */
async function boot() {
  Store.load();
  try { if (localStorage.getItem(LS + '-cp') === '0') closeCopilot(); } catch (e) { }
  if (window.innerWidth < 1000) closeCopilot();
  const r = await fetch('data.json'); App.base = await r.json();
  App.refresh(); route(); renderLog(); setSave('Saved · ' + Store.mode);
  const h = $('#top').offsetHeight; document.documentElement.style.setProperty('--toph', h + 'px');
  new ResizeObserver(() => document.documentElement.style.setProperty('--toph', $('#top').offsetHeight + 'px')).observe($('#top'));
  detectProvider(); Store.attachDb();
}
boot().catch(e => { $('#main').innerHTML = `<div class="box pink"><h2>Could not load the data</h2><p>${esc(e.message || e)}</p><p class="small">If you opened index.html straight from your disk, run a local server instead (see README).</p></div>`; });
}
