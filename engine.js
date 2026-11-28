/* CampusFest Growth Center: analytics engine.
   Every number shown in the app and every answer the copilot gives comes from here.
   Rules taken from the dataset's own Read me / Field guide:
   - a selected date means end of that day (IST); nothing after it is counted
   - exact repeated IDs are import copies: count once (last copy wins)
   - registration status = latest history version at or before the date
   - attendance = admitted AND verified check-ins of EXTERNAL people, counted as distinct people
   - targets/budget = latest target version effective at the date */
(function (G) {
  'use strict';
  const KEYS = {
    daily_marketing: 'activity_id', people: 'person_id', interactions: 'interaction_id',
    registrations: 'registration_id', registration_history: 'history_id', checkins: 'event_id',
    campaigns: 'campaign_id', targets: 'effective_at'
  };
  const TIME = {
    daily_marketing: 'activity_date', people: 'first_seen_at', interactions: 'occurred_at',
    registrations: 'registered_at', registration_history: 'effective_at', checkins: 'occurred_at',
    targets: 'effective_at', campaigns: 'created_at'
  };
  const NUMERIC = new Set(['impressions', 'clicks', 'reported_reach', 'landing_page_sessions', 'registration_starts',
    'marketing_spend_inr', 'identified_external_people_goal', 'registration_goal', 'unique_external_visitors_goal',
    'marketing_budget_inr', 'planned_budget_inr']);
  const NONE = '_none';

  const toObjs = t => t.rows.map(r => { const o = {}; t.cols.forEach((c, i) => { o[c] = r[i]; }); return o; });
  const endOf = d => d + ' 23:59:59';
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5);
  const r1 = x => (x == null || !isFinite(x)) ? null : Math.round(x * 10) / 10;
  const r3 = x => (x == null || !isFinite(x)) ? null : Math.round(x * 1000) / 1000;
  const div = (a, b) => b ? a / b : null;
  const weekStart = d => { const x = new Date(d.slice(0, 10) + 'T00:00:00Z'); const wd = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - wd); return x.toISOString().slice(0, 10); };

  /* ---------- build the working database: base data + saved edits ---------- */
  function build(base, state) {
    state = state || {};
    const ov = state.overlays || {};
    const quality = { duplicates_removed: {}, rows: {} };
    const T = {};
    for (const name of Object.keys(KEYS)) {
      let rows = (state.replaced && state.replaced[name]) ? state.replaced[name].map(o => Object.assign({}, o)) : toObjs(base[name]);
      const o = ov[name] || {};
      if (o.add) rows = rows.concat(o.add.map(x => Object.assign({}, x)));
      const key = KEYS[name];
      if (o.edit) for (const r of rows) if (o.edit[r[key]]) Object.assign(r, o.edit[r[key]]);
      const del = new Set(o.del || []);
      const map = new Map(); let dups = 0;
      for (const r of rows) {
        if (del.has(r[key])) continue;
        for (const f of NUMERIC) if (f in r && r[f] !== null && r[f] !== '') r[f] = Number(r[f]);
        if (map.has(r[key])) dups++;
        map.set(r[key], r);
      }
      T[name] = [...map.values()];
      quality.duplicates_removed[name] = dups;
      quality.rows[name] = T[name].length;
    }
    // campaign plan fields (simulated management layer) merged onto source campaigns
    const plans = state.campaignPlans || {};
    for (const c of T.campaigns) {
      const p = plans[c.campaign_id] || {};
      c.status = p.status || c.status || 'active';
      c.planned_budget_inr = p.planned_budget_inr != null ? Number(p.planned_budget_inr) : (c.planned_budget_inr != null ? Number(c.planned_budget_inr) : null);
      if (p.owner_name) c.owner_name = p.owner_name;
      c.notes = p.notes || c.notes || '';
    }
    T.targets.sort((a, b) => a.effective_at < b.effective_at ? -1 : 1);
    const ptype = new Map(T.people.map(p => [p.person_id, p.person_type]));
    const pfirst = new Map(T.people.map(p => [p.person_id, p.first_campaign_id || null]));
    const cname = new Map(T.campaigns.map(c => [c.campaign_id, c.campaign_name]));
    cname.set(NONE, 'Unattributed (walk-ins)');
    const regCampaign = new Map(T.registrations.map(r => [r.registration_id, r.campaign_id]));
    // registration history sorted once per registration
    const hist = new Map();
    for (const h of T.registration_history) { if (!hist.has(h.registration_id)) hist.set(h.registration_id, []); hist.get(h.registration_id).push(h); }
    for (const a of hist.values()) a.sort((x, y) => x.effective_at < y.effective_at ? -1 : x.effective_at > y.effective_at ? 1 : (x.history_id < y.history_id ? -1 : 1));
    return { T, ptype, pfirst, cname, regCampaign, hist, quality, event: base.event, owners: base.owners, state };
  }

  function targetsAt(db, asOf) {
    const E = endOf(asOf); let t = null;
    for (const x of db.T.targets) if (x.effective_at <= E) t = x;
    return t || db.T.targets[0];
  }
  function statusAt(db, regId, E) {
    const a = db.hist.get(regId); if (!a) return 'interested';
    let s = null; for (const h of a) { if (h.effective_at <= E) s = h.status; else break; }
    return s || 'interested';
  }
  function phase(db, asOf) {
    const s = db.event.event_starts_at.slice(0, 10), e = db.event.event_ends_at.slice(0, 10);
    return asOf < s ? 'pre-event' : asOf <= e ? 'during event' : 'post-event';
  }

  /* ---------- the core snapshot ---------- */
  function snapshot(db, asOf, settings) {
    settings = Object.assign({ showup_assumption: 0.72, walkin_assumption: 125, elasticity: 0.3 }, settings || {});
    const E = endOf(asOf); const T = db.T;
    const C = {}; const ids = T.campaigns.map(c => c.campaign_id).concat([NONE]);
    const blank = id => ({ campaign_id: id, campaign_name: db.cname.get(id) || id, spend: 0, impressions: 0, clicks: 0, reach_sum: 0, sessions: 0, form_starts: 0,
      identified: 0, registered: 0, confirmed: 0, waitlisted: 0, cancelled: 0, interested: 0, visitors: 0, opted_out: 0, engaged_people: 0, gate_issues: 0, last_activity: null });
    for (const id of ids) C[id] = blank(id);
    const get = id => C[id || NONE] || (C[id] = blank(id));
    // marketing
    for (const r of T.daily_marketing) if (r.activity_date <= asOf) {
      const c = get(r.campaign_id); c.spend += r.marketing_spend_inr || 0; c.impressions += r.impressions || 0; c.clicks += r.clicks || 0;
      c.reach_sum += r.reported_reach || 0; c.sessions += r.landing_page_sessions || 0; c.form_starts += r.registration_starts || 0;
      if (!c.last_activity || r.activity_date > c.last_activity) c.last_activity = r.activity_date;
    }
    // identified external people
    const excluded = { internal: 0, staff: 0, test: 0 };
    for (const p of T.people) if (p.first_seen_at <= E) {
      if (p.person_type === 'external') get(p.first_campaign_id).identified++; else if (excluded[p.person_type] != null) excluded[p.person_type]++;
    }
    // registrations (distinct external people) + status at date
    const regPeople = new Map(); const status = {};
    for (const r of T.registrations) if (r.registered_at <= E && db.ptype.get(r.person_id) === 'external') {
      const st = statusAt(db, r.registration_id, E);
      // one person = one registration in this source; if several, keep the most advanced status
      const rank = { confirmed: 4, waitlisted: 3, interested: 2, cancelled: 1 };
      const prev = regPeople.get(r.person_id);
      if (!prev || rank[st] > rank[prev.st]) regPeople.set(r.person_id, { st, c: r.campaign_id });
    }
    for (const [, v] of regPeople) { const c = get(v.c); c.registered++; c[v.st] = (c[v.st] || 0) + 1; status[v.st] = (status[v.st] || 0) + 1; }
    // attendance
    const visitors = new Map(); const ck = { admitted_verified: 0, denied: 0, pending: 0, unverified: 0, non_external_admissions: 0, manual: 0, scanner: 0 };
    const dayVisitors = {};
    for (const k of T.checkins) if (k.occurred_at <= E) {
      const pt = db.ptype.get(k.person_id);
      if (k.result === 'denied') ck.denied++; if (k.result === 'pending') ck.pending++; if (k.verification !== 'verified') ck.unverified++;
      if (pt === 'external' && (k.result !== 'admitted' || k.verification !== 'verified')) get(k.campaign_id || (k.registration_id && db.regCampaign.get(k.registration_id))).gate_issues++;
      if (k.result === 'admitted' && k.verification === 'verified') {
        if (pt !== 'external') { ck.non_external_admissions++; continue; }
        ck.admitted_verified++; ck[k.source] = (ck[k.source] || 0) + 1;
        const cid = k.campaign_id || (k.registration_id && db.regCampaign.get(k.registration_id)) || NONE;
        if (!visitors.has(k.person_id)) visitors.set(k.person_id, cid);
        const d = k.occurred_at.slice(0, 10); (dayVisitors[d] = dayVisitors[d] || new Set()).add(k.person_id);
      }
    }
    for (const [, cid] of visitors) get(cid).visitors++;
    // engagement
    const ev = {}; const evPeople = {};
    const optPeople = new Map(); const engaged = new Map();
    for (const i of T.interactions) if (i.occurred_at <= E && db.ptype.get(i.person_id) === 'external') {
      ev[i.event_type] = (ev[i.event_type] || 0) + 1;
      (evPeople[i.event_type] = evPeople[i.event_type] || new Set()).add(i.person_id);
      if (i.event_type === 'opted_out') optPeople.set(i.person_id, i.campaign_id);
      if (i.event_type === 'brochure_download' || i.event_type === 'event_question_submitted') engaged.set(i.person_id + '|' + i.campaign_id, i.campaign_id);
    }
    for (const [, cid] of optPeople) get(cid).opted_out++;
    for (const [, cid] of engaged) get(cid).engaged_people++;

    const ph = phase(db, asOf);
    const eventDone = ph === 'post-event';
    const tot = blank('ALL'); tot.campaign_name = 'All campaigns';
    for (const c of Object.values(C)) for (const k of Object.keys(tot)) if (typeof tot[k] === 'number') tot[k] += c[k];
    const showup = settings.showup_assumption;
    const derive = c => {
      c.ctr = r3(div(c.clicks, c.impressions));
      c.lead_to_reg = r3(div(c.registered, c.identified));
      c.reg_to_confirmed = r3(div(c.confirmed, c.registered));
      c.cancel_rate = r3(div(c.cancelled, c.registered));
      c.showup_rate = (ph === 'pre-event') ? null : r3(div(c.visitors, c.registered));
      c.confirmed_to_visit = (ph === 'pre-event') ? null : r3(div(c.visitors, c.confirmed));
      c.optout_rate = r3(div(c.opted_out, c.identified));
      c.cost_per_lead = r1(div(c.spend, c.identified));
      c.cost_per_registration = r1(div(c.spend, c.registered));
      c.cost_per_confirmed = r1(div(c.spend, c.confirmed));
      c.cost_per_visitor = (ph === 'pre-event') ? null : r1(div(c.spend, c.visitors));
      c.expected_visitors = eventDone ? c.visitors : Math.round(c.confirmed * showup);
      c.outcome_basis = eventDone ? 'actual verified visitors' : 'confirmed registrations x assumed show-up ' + Math.round(showup * 100) + '%';
      c.cost_per_expected_visitor = r1(div(c.spend, c.expected_visitors));
      return c;
    };
    Object.values(C).forEach(derive); derive(tot);
    // conversion rates for "all campaigns" exclude walk-ins (they never pass through the campaign funnel)
    const attr = blank('ATTR'); for (const c of Object.values(C)) if (c.campaign_id !== NONE) for (const k of Object.keys(attr)) if (typeof attr[k] === 'number') attr[k] += c[k];
    derive(attr);
    for (const k of ['ctr', 'lead_to_reg', 'reg_to_confirmed', 'cancel_rate', 'showup_rate', 'confirmed_to_visit', 'optout_rate']) tot[k] = attr[k];
    tot.rates_note = 'Rates exclude walk-ins; counts and blended costs include them.';
    const camps = T.campaigns.map(c => Object.assign({ owner_name: c.owner_name, channel: c.channel, status: c.status, planned_budget_inr: c.planned_budget_inr,
      planned_start_at: c.planned_start_at, planned_end_at: c.planned_end_at, budget_used: r3(div(C[c.campaign_id].spend, c.planned_budget_inr)) }, C[c.campaign_id]));
    const walk = C[NONE];

    const tg = targetsAt(db, asOf);
    const people_ext = tot.identified, regs = tot.registered, vis = tot.visitors;
    const out = {
      as_of: asOf, as_of_meaning: 'end of ' + asOf + ' IST; nothing after this is counted', phase: ph,
      event: db.event,
      targets: tg,
      actuals: { identified_external_people: people_ext, registered_external_people: regs, confirmed_registrations: status.confirmed || 0,
        unique_verified_external_visitors: vis, marketing_spend_inr: tot.spend },
      vs_target: {
        identified_people_pct: r3(div(people_ext, tg.identified_external_people_goal)),
        registrations_pct: r3(div(regs, tg.registration_goal)),
        visitors_pct: r3(div(vis, tg.unique_external_visitors_goal)),
        budget_used_pct: r3(div(tot.spend, tg.marketing_budget_inr)),
        budget_remaining_inr: tg.marketing_budget_inr - tot.spend
      },
      registration_status: status,
      totals: tot, campaigns: camps, walk_ins: { visitors: walk.visitors, identified: walk.identified },
      attendance: Object.assign(ck, { by_day: Object.fromEntries(Object.entries(dayVisitors).sort().map(([d, s]) => [d, s.size])),
        attended_both_days: (() => { const ds = Object.values(dayVisitors); if (ds.length < 2) return 0; let n = 0; for (const p of ds[0]) if (ds.slice(1).every(s => s.has(p))) n++; return n; })() }),
      engagement: { events: ev, people: Object.fromEntries(Object.entries(evPeople).map(([k, s]) => [k, s.size])) },
      excluded_people: excluded,
      blended: { cost_per_lead: r1(div(tot.spend, people_ext)), cost_per_registration: r1(div(tot.spend, regs)),
        cost_per_visitor: ph === 'pre-event' ? null : r1(div(tot.spend, vis)),
        cost_per_expected_visitor: r1(div(tot.spend, camps.reduce((a, c) => a + c.expected_visitors, 0))) },
      projection: projection(db, asOf, settings, { regs, confirmed: status.confirmed || 0, spend: tot.spend, vis, tg, ph })
    };
    out.verdicts = verdicts(out, settings);
    return out;
  }

  /* ---------- projection to event day (pre-event) ---------- */
  function projection(db, asOf, settings, s) {
    const start = db.event.event_starts_at.slice(0, 10);
    const regClose = addDays(start, -1);
    const endPlanned = db.T.campaigns.reduce((m, c) => c.planned_end_at && c.planned_end_at.slice(0, 10) > m ? c.planned_end_at.slice(0, 10) : m, start);
    const lookback = 14; const from = addDays(asOf, -lookback + 1);
    let recentRegs = 0, recentSpend = 0;
    for (const r of db.T.registrations) { const d = r.registered_at.slice(0, 10); if (d >= from && d <= asOf && db.ptype.get(r.person_id) === 'external') recentRegs++; }
    for (const r of db.T.daily_marketing) if (r.activity_date >= from && r.activity_date <= asOf) recentSpend += r.marketing_spend_inr || 0;
    const daysLeftRegs = Math.max(0, daysBetween(asOf, regClose));
    const daysLeftSpend = Math.max(0, daysBetween(asOf, endPlanned));
    const projRegs = Math.round(s.regs + recentRegs / lookback * daysLeftRegs);
    const confShare = s.regs ? s.confirmed / s.regs : 0.9;
    const projConfirmed = Math.round(projRegs * confShare);
    const done = s.ph === 'post-event';
    const projVisitors = done ? s.vis : Math.round(projConfirmed * settings.showup_assumption + settings.walkin_assumption);
    const projSpend = Math.round(s.spend + recentSpend / lookback * daysLeftSpend);
    return {
      method: done ? 'Event is over: these are actuals.' : 'Run-rate of the last ' + lookback + ' days carried to registration close (' + regClose + '); visitors = projected confirmed x show-up assumption + walk-in assumption.',
      assumptions: done ? null : { showup_assumption: settings.showup_assumption, walkin_assumption: settings.walkin_assumption, registration_close: regClose, campaign_end: endPlanned },
      daily_registration_run_rate: r1(recentRegs / lookback), daily_spend_run_rate: Math.round(recentSpend / lookback),
      projected_registrations: done ? s.regs : projRegs, projected_confirmed: done ? s.confirmed : projConfirmed,
      projected_visitors: projVisitors, projected_spend_inr: done ? s.spend : projSpend,
      registrations_gap_to_goal: (done ? s.regs : projRegs) - s.tg.registration_goal,
      visitors_gap_to_goal: projVisitors - s.tg.unique_external_visitors_goal,
      spend_vs_budget_inr: (done ? s.spend : projSpend) - s.tg.marketing_budget_inr,
      registrations_needed_per_day_to_hit_goal: daysLeftRegs ? r1(Math.max(0, s.tg.registration_goal - s.regs) / daysLeftRegs) : null
    };
  }

  /* ---------- scale / keep / fix / stop rules ---------- */
  function verdicts(snap, settings) {
    const th = Object.assign({ scale_max_ratio: 0.8, fix_ratio: 1.2, stop_ratio: 1.8, min_showup: 0.6, max_optout: 0.1, max_cancel: 0.08, max_gate_issues: 0.05 }, settings.thresholds || {});
    const blended = snap.blended.cost_per_expected_visitor;
    const tot = snap.totals; const res = [];
    for (const c of snap.campaigns) {
      const why = []; let v;
      const ratio = blended && c.cost_per_expected_visitor != null ? c.cost_per_expected_visitor / blended : null;
      const flags = [];
      if (c.showup_rate != null && c.showup_rate < th.min_showup) flags.push('show-up ' + Math.round(c.showup_rate * 100) + '% (floor ' + Math.round(th.min_showup * 100) + '%)');
      if (c.optout_rate != null && c.optout_rate > th.max_optout) flags.push('opt-out ' + Math.round(c.optout_rate * 100) + '% of leads');
      if (c.cancel_rate != null && c.cancel_rate > th.max_cancel) flags.push('cancellations ' + Math.round(c.cancel_rate * 100) + '%');
      if (c.gate_issues && c.visitors && c.gate_issues / c.visitors > (th.max_gate_issues || 0.05)) flags.push(c.gate_issues + ' denied/pending check-ins');
      if (c.status === 'paused' || c.status === 'stopped') { v = c.status === 'paused' ? 'Paused' : 'Stopped'; why.push('Marked ' + c.status + ' in the plan.'); }
      else if (c.spend > 0 && !c.expected_visitors) { v = 'Fix'; why.push('Spend with no confirmed registrations yet.'); }
      else if (ratio == null) { v = 'Watch'; why.push('Not enough data yet.'); }
      else if (ratio >= th.stop_ratio) { v = 'Cut'; why.push('Costs ' + ratio.toFixed(1) + 'x the blended cost per ' + (snap.phase === 'post-event' ? 'visitor' : 'expected visitor') + '.'); }
      else if (ratio <= th.scale_max_ratio && !flags.length) { v = 'Scale'; why.push('Costs ' + Math.round(ratio * 100) + '% of blended, no quality flags.'); }
      else if (ratio > th.fix_ratio || flags.length) { v = 'Fix'; why.push('Cost ratio ' + ratio.toFixed(2) + 'x blended.'); }
      else { v = 'Keep'; why.push(ratio <= 1 ? Math.round((1 - ratio) * 100) + '% cheaper than blended.' : Math.round((ratio - 1) * 100) + '% dearer than blended.'); }
      if (flags.length) why.push('Flags: ' + flags.join(', ') + '.');
      // bottleneck: stage most below the all-campaign rate
      const stages = [['lead to registration', c.lead_to_reg, tot.lead_to_reg], ['registration to confirmed', c.reg_to_confirmed, tot.reg_to_confirmed]];
      if (c.confirmed_to_visit != null) stages.push(['confirmed to visit', c.confirmed_to_visit, tot.confirmed_to_visit]);
      let worst = null; for (const [n, a, b] of stages) if (a != null && b != null) { const d = a - b; if (!worst || d < worst.gap) worst = { stage: n, campaign_rate: a, all_rate: b, gap: r3(d) }; }
      res.push({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, verdict: v, cost_ratio_vs_blended: r3(ratio), reasons: why.join(' '), bottleneck: worst && worst.gap < -0.02 ? worst : null });
    }
    return { thresholds: th, blended_cost_per_expected_visitor: blended, list: res };
  }

  /* ---------- time series ---------- */
  const SERIES = {
    spend: { t: 'daily_marketing', v: r => r.marketing_spend_inr },
    impressions: { t: 'daily_marketing', v: r => r.impressions }, clicks: { t: 'daily_marketing', v: r => r.clicks },
    sessions: { t: 'daily_marketing', v: r => r.landing_page_sessions }, form_starts: { t: 'daily_marketing', v: r => r.registration_starts },
    identified_people: { t: 'people', v: () => 1, f: (db, r) => r.person_type === 'external', c: r => r.first_campaign_id },
    registrations: { t: 'registrations', v: () => 1, f: (db, r) => db.ptype.get(r.person_id) === 'external' },
    cancellations: { t: 'registration_history', v: () => 1, f: (db, r) => r.status === 'cancelled' && db.ptype.get(r.person_id) === 'external' },
    confirmations: { t: 'registration_history', v: () => 1, f: (db, r) => r.status === 'confirmed' && db.ptype.get(r.person_id) === 'external' },
    opt_outs: { t: 'interactions', v: () => 1, f: (db, r) => r.event_type === 'opted_out' && db.ptype.get(r.person_id) === 'external' },
    verified_admissions: { t: 'checkins', v: () => 1, f: (db, r) => r.result === 'admitted' && r.verification === 'verified' && db.ptype.get(r.person_id) === 'external' }
  };
  function series(db, metric, asOf, opt) {
    opt = opt || {}; const def = SERIES[metric]; if (!def) throw new Error('Unknown metric ' + metric + '. Use one of: ' + Object.keys(SERIES).join(', '));
    const start = opt.start || db.event.history_start, end = opt.end && opt.end < asOf ? opt.end : asOf;
    const E = endOf(end); const tf = TIME[def.t]; const out = {};
    for (const r of db.T[def.t]) {
      const ts = r[tf]; if (!ts || ts > E || ts.slice(0, 10) < start) continue;
      if (def.f && !def.f(db, r)) continue;
      const cid = def.c ? def.c(r) : r.campaign_id;
      if (opt.campaign_id && cid !== opt.campaign_id) continue;
      const k = opt.granularity === 'day' ? ts.slice(0, 10) : weekStart(ts);
      out[k] = (out[k] || 0) + (def.v(r) || 0);
    }
    const keys = []; let d = opt.granularity === 'day' ? start : weekStart(start);
    while (d <= end) { keys.push(d); d = addDays(d, opt.granularity === 'day' ? 1 : 7); }
    let cum = 0;
    return keys.map(k => { cum += out[k] || 0; return { period: k, value: out[k] || 0, cumulative: cum }; });
  }

  /* ---------- generic query over any table (for questions nobody planned for) ---------- */
  function query(db, q, asOf) {
    const t = q.table; if (!db.T[t]) throw new Error('Unknown table ' + t + '. Tables: ' + Object.keys(KEYS).join(', '));
    const E = endOf(asOf); const tf = TIME[t];
    const enrich = r => {
      const o = Object.assign({}, r);
      if (o.person_id) o.person_type = db.ptype.get(o.person_id) || null;
      const cid = o.campaign_id || o.first_campaign_id; if (cid !== undefined) o.campaign_name = db.cname.get(cid || NONE);
      if (t === 'registrations') o.status_at_date = statusAt(db, o.registration_id, E);
      if (tf && o[tf]) { o.date = String(o[tf]).slice(0, 10); o.week = weekStart(o[tf]); o.month = String(o[tf]).slice(0, 7); o.hour = String(o[tf]).slice(11, 13); }
      return o;
    };
    const cmp = (a, b) => { const x = Number(a), y = Number(b); if (a !== '' && b !== '' && isFinite(x) && isFinite(y) && a != null && b != null) return x - y; return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0; };
    const ops = { eq: (a, b) => String(a) === String(b), ne: (a, b) => String(a) !== String(b), in: (a, b) => (b || []).map(String).includes(String(a)),
      gt: (a, b) => cmp(a, b) > 0, gte: (a, b) => cmp(a, b) >= 0, lt: (a, b) => cmp(a, b) < 0, lte: (a, b) => cmp(a, b) <= 0, contains: (a, b) => String(a || '').toLowerCase().includes(String(b).toLowerCase()),
      is_null: a => a == null || a === '', not_null: a => !(a == null || a === '') };
    let rows = [];
    for (const r of db.T[t]) {
      if (tf && r[tf] && t !== 'campaigns' && t !== 'targets' && String(r[tf]).length && (String(r[tf]).length === 10 ? r[tf] > asOf : r[tf] > E)) continue;
      const o = enrich(r);
      let ok = true; for (const f of (q.filters || [])) { const fn = ops[f.op || 'eq']; if (!fn) throw new Error('Unknown op ' + f.op); if (!fn(o[f.field], f.value)) { ok = false; break; } }
      if (ok) rows.push(o);
    }
    const m = q.measure || { op: 'count' };
    const agg = rs => {
      if (m.op === 'count') return rs.length;
      if (m.op === 'count_distinct') return new Set(rs.map(r => r[m.field])).size;
      const vs = rs.map(r => Number(r[m.field])).filter(x => isFinite(x));
      if (m.op === 'sum') return vs.reduce((a, b) => a + b, 0);
      if (m.op === 'avg') return vs.length ? r3(vs.reduce((a, b) => a + b, 0) / vs.length) : null;
      if (m.op === 'min') return vs.length ? Math.min(...vs) : null;
      if (m.op === 'max') return vs.length ? Math.max(...vs) : null;
      throw new Error('Unknown measure op ' + m.op);
    };
    const gb = q.group_by || [];
    if (!gb.length) return { table: t, as_of: asOf, matched_rows: rows.length, value: agg(rows), measure: m };
    const groups = new Map();
    for (const r of rows) { const k = gb.map(g => r[g] == null ? '(empty)' : r[g]).join(' | '); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    let res = [...groups.entries()].map(([k, rs]) => ({ group: k, value: agg(rs) }));
    res.sort((a, b) => q.sort === 'group' ? (a.group < b.group ? -1 : 1) : (b.value - a.value));
    const lim = Math.min(q.limit || 60, 200);
    return { table: t, as_of: asOf, group_by: gb, measure: m, matched_rows: rows.length, groups_total: res.length, groups: res.slice(0, lim), truncated: res.length > lim };
  }

  /* ---------- budget what-if (diminishing returns) ---------- */
  function simulate(snap, changes, settings) {
    const e = (settings && settings.elasticity != null) ? settings.elasticity : 0.3;
    const rows = []; let before = 0, after = 0, spendBefore = 0, spendAfter = 0; const notes = [];
    for (const c of snap.campaigns) {
      const out0 = c.expected_visitors; const s0 = c.spend;
      const s1 = changes[c.campaign_id] != null ? Number(changes[c.campaign_id]) : (changes[c.campaign_name] != null ? Number(changes[c.campaign_name]) : s0);
      let out1;
      if (s0 <= 0) { out1 = out0; if (s1 > 0) notes.push(c.campaign_name + ': no spend history, so extra money cannot be modelled from data.'); }
      else out1 = out0 * Math.pow(Math.max(s1, 0) / s0, 1 - e);
      rows.push({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, spend_before: s0, spend_after: Math.round(s1), outcome_before: out0, outcome_after: Math.round(out1), delta: Math.round(out1 - out0) });
      before += out0; after += out1; spendBefore += s0; spendAfter += s1;
    }
    return { assumption: 'Each campaign keeps its own cost per outcome, but cost rises as spend grows: outcome scales with (new/old spend)^(1-' + e + '). This is an assumption, not observed data.',
      outcome_basis: snap.campaigns[0] && snap.campaigns[0].outcome_basis, rows, walk_ins_unchanged: snap.walk_ins.visitors,
      total_before: Math.round(before + snap.walk_ins.visitors), total_after: Math.round(after + snap.walk_ins.visitors), spend_before: spendBefore, spend_after: Math.round(spendAfter), notes };
  }

  function dataQuality(db) {
    return {
      tables: db.quality.rows, exact_duplicate_ids_removed: db.quality.duplicates_removed,
      rules: ['Repeated IDs are import copies: counted once.', 'Only external people count toward goals; internal, staff and test people are excluded.',
        'Attendance needs admitted + verified; denied, pending and unverified check-ins are not visits.', 'A person who came both days counts once.',
        'Registration status is the latest version at or before the selected date.', 'Reach and impressions are platform event counts, not unique people; summing reach over days overstates people.',
        'Campaign attribution = the recorded acquisition source (first campaign). It is not proof the campaign caused the visit.'],
      not_in_data: ['Ticket price or revenue (event looks free)', 'Age, college, city or demographics of people', 'Unique reach across days', 'Why someone cancelled or did not show up',
        'Venue capacity', 'Sponsor deals (that is the other dataset)', 'Spend split inside a campaign (e.g. which creator or ad set)', 'Anything after ' + db.event.history_end]
    };
  }

  G.Engine = { build, snapshot, series, query, simulate, dataQuality, targetsAt, phase, addDays, daysBetween, KEYS, TIME, SERIES: Object.keys(SERIES), NONE };
})(typeof window !== 'undefined' ? window : globalThis);
