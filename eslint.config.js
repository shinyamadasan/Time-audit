// Minimal ESLint config — no build step, runs via: npm run lint.
// Targets the extracted .js files only (not index.html which requires an HTML plugin).
export default [
  {
    files: ['daily-command-center.js', 'learning-session-model.js', 'learning-session-repository.js', 'learning-sync-model.js', 'learning-sync.js', 'learning-ui.js', 'learning-outcome.js', 'learning-finish-ui.js', 'intelligence-read-model.js', 'intelligence-ui.js', 'life-ledger-core.js', 'chronasense-life-ledger-adapter.js', 'workout-life-ledger-adapter.js', 'meal-life-ledger-adapter.js', 'life-ledger-runtime.js', 'life-ledger-transport.js', 'life-ledger-export-ui.js', 'life-feed-model.js', 'life-feed-ui.js', 'life-character-sheet-model.js', 'life-character-sheet-ui.js', 'cross-domain-intelligence-model.js', 'cross-domain-intelligence-ui.js', 'obsidian-life-ledger-renderer.js', 'obsidian-life-ledger-writer.js', 'obsidian-life-ledger-sync.js', 'learning-plan-model.js', 'learning-plan-repository.js', 'learning-plan-import.js', 'learning-plan-next-action.js', 'learning-plan-ui.js', 'capability-career-model.js', 'capability-career-repository.js', 'capability-career-import.js', 'capability-career-analytics.js', 'capability-career-ui.js', 'fixtures/resolve-fixture.js', 'life-ledger-sync-cycle.js', 'life-ledger-sync-bridge.js', 'life-ledger-sync-status-ui.js', 'attention-signals.js', 'capability-career-date.js', 'daily-routines-model.js', 'daily-routines-repository.js', 'daily-routines-ui.js', 'windows-hud-bridge.js', 'coarse-life-evidence-model.js', 'coarse-life-evidence-repository.js', 'coarse-life-evidence-ui.js', 'coarse-life-evidence-sync.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        globalThis: 'readonly',
        window: 'readonly',
        document: 'readonly',
        Blob: 'readonly',
        URL: 'readonly',
        process: 'readonly',
        console: 'readonly',
        Intl: 'readonly',
        Date: 'readonly',
        Math: 'readonly',
        Set: 'readonly',
        Map: 'readonly',
        JSON: 'readonly',
        structuredClone: 'readonly',
        crypto: 'readonly',
        TextEncoder: 'readonly',
        indexedDB: 'readonly',
        fetch: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['warn', { vars: 'local', args: 'none' }],
      'no-undef': 'warn',
      'no-duplicate-case': 'error',
      'no-unreachable': 'warn',
      'eqeqeq': ['warn', 'smart'],
    }
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        console: 'readonly',
        process: 'readonly',
        URL: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['warn', { vars: 'local', args: 'none' }],
      'no-undef': 'warn',
      'no-duplicate-case': 'error',
      'no-unreachable': 'warn',
      'eqeqeq': ['warn', 'smart'],
    }
  },
  {
    files: ['*.js'],
    ignores: ['learning-session-model.js', 'learning-session-repository.js', 'learning-sync-model.js', 'learning-sync.js', 'learning-ui.js', 'learning-outcome.js', 'learning-finish-ui.js', 'intelligence-read-model.js', 'intelligence-ui.js', 'daily-routines-model.js', 'daily-routines-repository.js', 'daily-routines-ui.js', 'coarse-life-evidence-model.js', 'coarse-life-evidence-repository.js', 'coarse-life-evidence-ui.js', 'coarse-life-evidence-sync.js', 'www/**', 'node_modules/**', 'attention-signals.js', 'life-ledger-core.js', 'chronasense-life-ledger-adapter.js', 'workout-life-ledger-adapter.js', 'meal-life-ledger-adapter.js', 'life-ledger-runtime.js', 'life-ledger-transport.js', 'life-ledger-export-ui.js', 'life-feed-model.js', 'life-feed-ui.js', 'life-character-sheet-model.js', 'life-character-sheet-ui.js', 'cross-domain-intelligence-model.js', 'cross-domain-intelligence-ui.js', 'obsidian-life-ledger-renderer.js', 'obsidian-life-ledger-writer.js', 'obsidian-life-ledger-sync.js', 'learning-plan-model.js', 'learning-plan-repository.js', 'learning-plan-import.js', 'learning-plan-next-action.js', 'learning-plan-ui.js', 'capability-career-model.js', 'capability-career-repository.js', 'capability-career-import.js', 'capability-career-analytics.js', 'capability-career-ui.js', 'fixtures/resolve-fixture.js', 'life-ledger-sync-cycle.js', 'life-ledger-sync-bridge.js', 'life-ledger-sync-status-ui.js', 'capability-career-date.js', 'windows-hud-bridge.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script', // classic <script> tags — not ES modules
      globals: {
        // Browser globals
        globalThis: 'readonly',
        window: 'readonly', document: 'readonly', console: 'readonly',
        localStorage: 'readonly', setTimeout: 'readonly', clearTimeout: 'readonly',
        setInterval: 'readonly', clearInterval: 'readonly', Date: 'readonly',
        Math: 'readonly', JSON: 'readonly', Promise: 'readonly', Map: 'readonly',
        Set: 'readonly', Array: 'readonly', Object: 'readonly', parseInt: 'readonly',
        parseFloat: 'readonly', isNaN: 'readonly', Intl: 'readonly', URL: 'readonly',
        fetch: 'readonly', navigator: 'readonly', location: 'readonly',
        // Firebase (CDN global)
        firebase: 'readonly',
        // Capacitor (native bridge global)
        Capacitor: 'readonly',
        // App globals defined in index.html — consumed by storage.js, focus-mode.js, insights.js
        entries: 'writable', settings: 'writable', reviews: 'writable',
        weeklyReviews: 'writable', focusRedemptions: 'writable',
        intention: 'writable', dailyCommitment: 'writable', plans: 'writable',
        snoozesUsedToday: 'writable', running: 'writable', timerStartedAt: 'writable',
        totalSecs: 'writable', remaining: 'writable', lastTaskForRepeat: 'writable',
        fbApp: 'writable', fbDb: 'writable', fbRoomRef: 'writable',
        roomCode: 'writable', timerOwnerDeviceId: 'writable', syncedFocusTimer: 'writable', ticker: 'writable',
        taskStartTime: 'writable', currentTask: 'writable', currentTaskPlanItemId: 'writable', breakActive: 'writable',
        breakEndsAt: 'writable', breakTicker: 'writable', breakStartTs: 'writable',
        partnerData: 'writable', syncedDeviceId: 'writable', connectedDevices: 'writable',
        viewingDateKey: 'writable', lastUndoAction: 'writable', _todayRenderKey: 'writable',
        // Functions defined in index.html, called from .js files
        renderToday: 'readonly', renderWeek: 'readonly', showToast: 'readonly',
        renderReflectView: 'readonly', resetReviewModalForAccount: 'readonly',
        updateRing: 'readonly', updateLiveCost: 'readonly', doPing: 'readonly',
        _updateBreakDisplay: 'readonly', endBreak: 'readonly', renderPartnerCard: 'readonly',
        renderPartnerSettings: 'readonly', computeStreak: 'readonly',
        getBucket: 'readonly', toDateKey: 'readonly', tzTime: 'readonly', tzHour: 'readonly',
        tzParseTime: 'readonly', getDateInTZ: 'readonly', validateEntry: 'readonly',
        getDailyGoalHrs: 'readonly', getDailyGoalMins: 'readonly',
        getWeeklyGoalMins: 'readonly', getWorkDayStartTs: 'readonly',
        getTodayEntries: 'readonly', getEntriesForWeekKey: 'readonly',
        getEntriesForDateWindow: 'readonly', getViewingDateKey: 'readonly',
        getPlanItems: 'readonly', deriveAttentionSignals: 'readonly',
        // Single Plan Authority V1 — the target-based plan accessors index.html
        // defines and storage.js / insights.js consume.
        currentPlanTarget: 'readonly', upcomingPlanTarget: 'readonly',
        currentPlanReadTarget: 'readonly', upcomingPlanReadTarget: 'readonly',
        planTargetsForCalendarDate: 'readonly', planItemsFor: 'readonly',
        planPriorityItemsFor: 'readonly', planSecondaryItemsFor: 'readonly',
        planTrackedMinFor: 'readonly',
        attentionSignalLines: 'readonly', renderReviewAttention: 'readonly',
        setReviewFocusRating: 'readonly',
        sumEntryMinutes: 'readonly', sumEnergyMinutes: 'readonly',
        isPassiveObservationEntry: 'readonly', isScheduledAssumptionEntry: 'readonly',
        isComputerSessionEntry: 'readonly', hasConfirmedEnergyClassification: 'readonly',
        persist: 'readonly', syncEntries: 'readonly',
        fmtDur: 'readonly', getActivityColor: 'readonly', resetTimer: 'readonly',
        _startHeartbeat: 'readonly', _stopHeartbeat: 'readonly',
        syncTimerState: 'readonly', syncFocusTimerState: 'readonly',
        syncFocusOverlayFromRemote: 'readonly', clearSyncedFocusOverlay: 'readonly',
        pomodoroPhase: 'readonly',
        buildHeroSuggestions: 'readonly', buildSugItem: 'readonly',
        renderSettings: 'readonly',
        showHeroState: 'readonly', confirm: 'readonly',
        syncCommitmentFromPlan: 'readonly',
        requestAnimationFrame: 'readonly',
        // App globals — timer / state vars defined in index.html
        blockStartTime: 'writable', awayActive: 'writable', awayStartTime: 'writable',
        awayLabel: 'writable', awayElapsedTicker: 'writable',
        currentUser: 'writable', fbTimerReceived: 'writable',
        _feedbackTimer: 'writable',
        // Constants from storage.js
        SEAM_TOLERANCE_MS: 'readonly', MAX_GAP_MS: 'readonly', MIN_GAP_MIN: 'readonly',
        WORK_DAYS_PER_WEEK: 'readonly', NUDGE_MAX_AGE_MS: 'readonly',
      }
    },
    rules: {
      'no-unused-vars': ['warn', { vars: 'local', args: 'none' }],
      'no-undef': 'warn',
      'no-duplicate-case': 'error',
      'no-unreachable': 'warn',
      'eqeqeq': ['warn', 'smart'],
    }
  },
  {
    files: ['plan-tomorrow-model.js', 'plan-tomorrow-ui.js', 'shared-accountability-model.js', 'partner-view-model.js', 'planning-numbers.js', 'partner-plan-update-model.js', 'tomorrow-view-model.js', 'tomorrow-view-ui.js', 'tomorrow-timeline-model.js', 'daily-view-window.js', 'personal-day-boundary-model.js', 'personal-day-boundary-repository.js', 'personal-day-boundary-sync.js', 'personal-day-boundary-wire.js', 'operational-plan-model.js', 'operational-plan-repository.js', 'operational-plan-sync.js', 'personal-day-boundary-live.js', 'personal-day-boundary-ui.js', 'personal-day-boundary-diagnostics.js', 'operational-plan-ui.js', 'plan-authority.js', 'commitments-model.js', 'commitments-repository.js', 'commitments-sync.js', 'stale-plan-recovery-model.js', 'planning-continuity-ui.js', 'plan-by-deadline-model.js', 'plan-by-deadline-repository.js', 'plan-by-deadline-sync.js', 'plan-by-deadline-ui.js', 'calendar-plan-model.js', 'calendar-plan-repository.js', 'calendar-plan-sync.js', 'calendar-plan-live.js', 'calendar-plan-ui.js', 'brain-dump-model.js', 'brain-dump-repository.js', 'brain-dump-sync.js', 'brain-dump-promotion.js', 'brain-dump-ui.js', 'plan-item-origin.js', 'plan-fence-sync.js', 'task-completion-model.js', 'task-completion-repository.js', 'task-completion-sync.js', 'sop-model.js', 'sop-repository.js', 'sop-ui.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        globalThis: 'readonly', document: 'readonly', window: 'readonly',
        Date: 'readonly', Intl: 'readonly', Number: 'readonly', String: 'readonly',
        Set: 'readonly', Map: 'readonly', JSON: 'readonly', FormData: 'readonly',
        Array: 'readonly', Object: 'readonly', Error: 'readonly', Promise: 'readonly',
        btoa: 'readonly', atob: 'readonly'
      }
    }
  },
  {
    // TASK-074: the pure, shared Execution Review Log model (also packaged into functions/shared/). Not loaded by the app.
    files: ['execution-review-model.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        globalThis: 'readonly', Date: 'readonly', Intl: 'readonly', Number: 'readonly', String: 'readonly',
        Set: 'readonly', Map: 'readonly', JSON: 'readonly', Array: 'readonly', Object: 'readonly',
        Error: 'readonly', TypeError: 'readonly', Uint8Array: 'readonly', btoa: 'readonly'
      }
    }
  }
];
