// Focus Wallet scoring rules.
// Pure helpers only: points are computed from entries, while reward spends are stored separately.
(function initFocusWallet(root) {
  'use strict';

  const DEFAULT_FOCUS_WALLET_SETTINGS = Object.freeze({
    deepPointMinutes: 5,
    deepPointsPerUnit: 1,
    retroMultiplier: 0.5,
    liveFocusBonusMin: 60,
    liveFocusBonus: 5,
    dailyGoalMin: 0,
    dailyGoalBonus: 10,
    wastePenaltyMinutes: 10,
    wastePenaltyPoints: 1,
    wastePenaltyDailyCap: 20,
    sportsFreeSessions: 3,
    sportsSessionFourCost: 10,
    sportsExtraSessionCost: 25,
    sportsLongSessionMin: 120,
    sportsLongSessionExtraHourCost: 10,
    carryNegativeDebt: true,
    sportsActivities: [
      'pickleball', 'pickle ball', 'basketball', 'basket ball', 'tennis',
      'soccer', 'football', 'volleyball', 'baseball', 'softball', 'golf',
      'badminton', 'squash', 'racquetball', 'sport'
    ]
  });

  function roundPoints(value) {
    const rounded = Math.round(value * 10) / 10;
    return Math.abs(rounded - Math.round(rounded)) < 0.001 ? Math.round(rounded) : rounded;
  }

  function getFocusWalletSettings(appSettings) {
    const custom = (appSettings && appSettings.focusWallet) || {};
    return {
      ...DEFAULT_FOCUS_WALLET_SETTINGS,
      ...custom,
      sportsActivities: custom.sportsActivities || DEFAULT_FOCUS_WALLET_SETTINGS.sportsActivities
    };
  }

  function getFocusWalletWeekKey(dateInput) {
    const raw = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
    const d = new Date(Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate(), 12, 0, 0));
    d.setUTCDate(d.getUTCDate() + 3 - (d.getUTCDay() + 6) % 7); // the week's Thursday decides the year (TASK-113)
    const weekNum = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 604800000) + 1;
    return `${d.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
  }

  // A weekKey stored before TASK-113 may be an old New Year name (2027-W00, 2025-W53). Read as its ISO week, never rewritten.
  function readStoredWeekKey(weekKey) {
    const m = /^(\d{4})-W(00|53)$/.exec(weekKey);
    return m ? getFocusWalletWeekKey(Date.UTC(Number(m[1]), 0, 4 + (Number(m[2]) - 1) * 7)) : weekKey;
  }

  function getFocusWalletEntryDurationMin(entry, fallbackMin) {
    if (!entry) return fallbackMin || 30;
    const start = Number(entry.tsStart || 0);
    const end = Number(entry.ts || 0);
    if (start > 0 && end > start) return Math.max(1, Math.round((end - start) / 60000));
    if (Array.isArray(entry.segments) && entry.segments.length) {
      const seconds = entry.segments.reduce((sum, seg) => sum + (Number(seg.duration) || 0), 0);
      if (seconds > 0) return Math.max(1, Math.round(seconds / 60));
    }
    const stored = Number(entry.blockIntervalMin);
    if (Number.isFinite(stored) && stored > 0) return Math.max(1, Math.round(stored));
    return fallbackMin || 30;
  }

  function entryStartTs(entry, fallbackMin) {
    if (!entry) return 0;
    if (entry.tsStart) return entry.tsStart;
    if (entry.ts) return entry.ts - getFocusWalletEntryDurationMin(entry, fallbackMin) * 60000;
    return 0;
  }

  function getEntryWeekKey(entry, weekKeyForTs, fallbackMin) {
    if (entry.weekKey) return readStoredWeekKey(entry.weekKey);
    const ts = entryStartTs(entry, fallbackMin) || entry.ts || Date.now();
    return weekKeyForTs ? weekKeyForTs(ts) : getFocusWalletWeekKey(ts);
  }

  function getEntryDateKey(entry, dateKeyForTs, fallbackMin) {
    const ts = entryStartTs(entry, fallbackMin) || entry.ts || Date.now();
    if (dateKeyForTs) return dateKeyForTs(ts);
    return new Date(ts).toISOString().slice(0, 10);
  }

  function isFocusWalletSportsEntry(entry, cfg) {
    if (!entry || !entry.activity) return false;
    const label = String(entry.activity).toLowerCase();
    // Left word-boundary match, not plain substring: "sport"/"sports" should match, but
    // "transport"/"transportation" must not just because they contain "sport".
    return cfg.sportsActivities.some(term => {
      const escaped = String(term).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?:^|[^a-z0-9])${escaped}`).test(label);
    });
  }

  function getDailyGoalMin(appSettings, cfg) {
    const direct = Number(cfg.dailyGoalMin);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const weeklyGoalHrs = Number(appSettings && appSettings.deepGoal);
    return Number.isFinite(weeklyGoalHrs) && weeklyGoalHrs > 0 ? Math.round((weeklyGoalHrs * 60) / 5) : 0;
  }

  // Phase 6G.2: only a user-asserted / timer+label classification earns or
  // costs points. Passive site/app observations, schedule assumptions and
  // "PC Time" computer-session context describe time but do not confirm deep
  // work or waste, so the Wallet abstains on them. Falls back to "confirmed"
  // when the shared helper is not loaded (standalone use / older callers).
  function energyClassificationConfirmed(entry) {
    return typeof root.hasConfirmedEnergyClassification === 'function'
      ? root.hasConfirmedEnergyClassification(entry)
      : true;
  }

  function addBreakdown(breakdown, type, label, points, meta) {
    if (!points) return;
    breakdown.push({ type, label, points: roundPoints(points), ...(meta || {}) });
  }

  function computeFocusWallet(entries, redemptions, appSettings, targetWeekKey, options) {
    const cfg = getFocusWalletSettings(appSettings);
    const fallbackMin = (appSettings && appSettings.intervalMin) || 30;
    const weekKey = targetWeekKey || getFocusWalletWeekKey(Date.now());
    const weekKeyForTs = options && options.weekKeyForTs;
    const dateKeyForTs = options && options.dateKeyForTs;
    const dailyGoalMin = getDailyGoalMin(appSettings, cfg);
    const weeks = new Map();

    function createWeekState(scanWeekKey) {
      return {
        weekKey: scanWeekKey,
        earned: 0,
        autoCosts: 0,
        redeemed: 0,
        breakdown: [],
        deepMinutesByDay: {},
        wasteCostByDay: {},
        sportsSessions: [],
        finalized: false
      };
    }

    function getWeekState(scanWeekKey) {
      if (!weeks.has(scanWeekKey)) weeks.set(scanWeekKey, createWeekState(scanWeekKey));
      return weeks.get(scanWeekKey);
    }

    (entries || []).forEach(entry => {
      if (!entry || entry.deleted || entry.missed) return;
      const entryWeekKey = getEntryWeekKey(entry, weekKeyForTs, fallbackMin);
      if (!entryWeekKey || entryWeekKey > weekKey) return;

      const state = getWeekState(entryWeekKey);
      const includeBreakdown = entryWeekKey === weekKey;
      const durationMin = getFocusWalletEntryDurationMin(entry, fallbackMin);
      const dateKey = getEntryDateKey(entry, dateKeyForTs, fallbackMin);

      if (entry.energy === 'deep' && energyClassificationConfirmed(entry)) {
        const multiplier = entry.retro ? cfg.retroMultiplier : 1;
        const base = Math.floor(durationMin / cfg.deepPointMinutes) * cfg.deepPointsPerUnit * multiplier;
        state.earned += base;
        if (includeBreakdown) addBreakdown(state.breakdown, 'earn', entry.retro ? 'Retro deep work' : 'Deep work', base, { entryId: entry.id });

        if (!entry.retro && durationMin >= cfg.liveFocusBonusMin) {
          state.earned += cfg.liveFocusBonus;
          if (includeBreakdown) addBreakdown(state.breakdown, 'bonus', 'Live focus bonus', cfg.liveFocusBonus, { entryId: entry.id });
        }
        state.deepMinutesByDay[dateKey] = (state.deepMinutesByDay[dateKey] || 0) + durationMin;
      }

      if ((entry.energy === 'waste' || entry.energy === 'distraction') && energyClassificationConfirmed(entry)) {
        const rawCost = Math.floor(durationMin / cfg.wastePenaltyMinutes) * cfg.wastePenaltyPoints;
        state.wasteCostByDay[dateKey] = (state.wasteCostByDay[dateKey] || 0) + rawCost;
      }

      if (isFocusWalletSportsEntry(entry, cfg)) {
        state.sportsSessions.push({
          entry,
          durationMin,
          ts: entryStartTs(entry, fallbackMin) || entry.ts || 0
        });
      }
    });

    (redemptions || []).forEach(item => {
      if (!item || item.deleted) return;
      const itemWeekKey = readStoredWeekKey(item.weekKey) || getFocusWalletWeekKey(item.createdAt || item.ts || Date.now());
      if (!itemWeekKey || itemWeekKey > weekKey) return;
      const state = getWeekState(itemWeekKey);
      const points = Math.max(0, Number(item.points || item.cost || 0));
      state.redeemed += points;
      if (itemWeekKey === weekKey) addBreakdown(state.breakdown, 'spend', item.label || 'Reward', -points, { redemptionId: item.id, entryId: item.entryId });
    });

    function finalizeWeekState(state, includeBreakdown) {
      if (state.finalized) return state;

      Object.entries(state.deepMinutesByDay).forEach(([dateKey, minutes]) => {
        if (dailyGoalMin > 0 && minutes >= dailyGoalMin) {
          state.earned += cfg.dailyGoalBonus;
          if (includeBreakdown) addBreakdown(state.breakdown, 'bonus', 'Daily deep goal bonus', cfg.dailyGoalBonus, { dateKey });
        }
      });

      Object.entries(state.wasteCostByDay).forEach(([dateKey, rawCost]) => {
        const cost = Math.min(rawCost, cfg.wastePenaltyDailyCap);
        state.autoCosts += cost;
        if (includeBreakdown) addBreakdown(state.breakdown, 'cost', 'Waste time cost', -cost, { dateKey });
      });

      state.sportsSessions.sort((a, b) => a.ts - b.ts);
      state.sportsSessions.forEach((session, idx) => {
        const sessionNum = idx + 1;
        let cost = 0;
        if (sessionNum > cfg.sportsFreeSessions) {
          cost += sessionNum === cfg.sportsFreeSessions + 1
            ? cfg.sportsSessionFourCost
            : cfg.sportsExtraSessionCost;
        }
        if (session.durationMin > cfg.sportsLongSessionMin) {
          cost += Math.ceil((session.durationMin - cfg.sportsLongSessionMin) / 60) * cfg.sportsLongSessionExtraHourCost;
        }
        state.autoCosts += cost;
        if (includeBreakdown) addBreakdown(state.breakdown, 'cost', `Sports session ${sessionNum}`, -cost, { entryId: session.entry.id });
      });

      state.finalized = true;
      return state;
    }

    const current = finalizeWeekState(getWeekState(weekKey), true);
    let carriedDebt = 0;
    if (cfg.carryNegativeDebt) {
      Array.from(weeks.keys()).filter(priorWeekKey => priorWeekKey < weekKey).sort().forEach(priorWeekKey => {
        const prior = finalizeWeekState(weeks.get(priorWeekKey), false);
        carriedDebt = Math.min(0, carriedDebt + prior.earned - prior.autoCosts - prior.redeemed);
      });
      if (carriedDebt) {
        addBreakdown(current.breakdown, 'debt', 'Carried focus debt', carriedDebt);
      }
    }

    const totalCosts = current.autoCosts + current.redeemed;
    return {
      weekKey,
      earned: roundPoints(current.earned),
      autoCosts: roundPoints(current.autoCosts),
      redeemed: roundPoints(current.redeemed),
      spent: roundPoints(totalCosts),
      carriedDebt: roundPoints(carriedDebt),
      balance: roundPoints(current.earned - totalCosts + carriedDebt),
      sportsSessions: current.sportsSessions.length,
      breakdown: current.breakdown
    };
  }

  root.DEFAULT_FOCUS_WALLET_SETTINGS = DEFAULT_FOCUS_WALLET_SETTINGS;
  root.getFocusWalletSettings = getFocusWalletSettings;
  root.getFocusWalletWeekKey = getFocusWalletWeekKey;
  root.getFocusWalletEntryDurationMin = getFocusWalletEntryDurationMin;
  root.isFocusWalletSportsEntry = isFocusWalletSportsEntry;
  root.computeFocusWallet = computeFocusWallet;
})(typeof globalThis !== 'undefined' ? globalThis : window);
