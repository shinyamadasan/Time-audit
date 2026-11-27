# Release packet (FINAL candidate): QUEUE-20261126 + QUEUE-20261126-B

Status: **ready for owner approval. NOT approved, NOT merged, NOT deployed.** The candidate is on a release branch
for hosted CI only; `main` is untouched at `0ff39ec`.
Prepared 2026-11-27 by Claude (TASK-054). It supersedes `docs/RELEASE_PACKET_QUEUE_20261126.md` (candidate `da5c4d4`).
Every claim below was read back from raw evidence for this packet. Where no raw evidence exists, the claim says
**UNVERIFIED** and stays in.

**In one line:** Option A moves the storage wall from about 7 to about 40–58 day-equivalents of heavy use at your
scale. Storage is **not solved**: each entry is still stored three times, and Option B is the fix (§4.2).

Shorthand used throughout:
- `$E` = `D:/ChronaSenseQualificationEvidence/20261126-queue`
- `$W` = `C:/Users/DevLabs-Test/.t3/worktrees/Time-audit/task-044-durability-integration`
- `$M` = `C:/Users/DevLabs-Test/.t3/projects/Time-audit` (the main checkout)

---

## 1. Candidate

| Item | Value |
|---|---|
| Final candidate | `5da38db6a720d16c5ba99a252a0e4d8f8ea544c7` |
| Working branch | `task-044-durability-integration`. Local only; its upstream is `origin/main`, so **never run a bare `git push`** from it. |
| Release branch (hosted CI) | `release/queue-20261126-b-rc`. `git ls-remote` on 2026-11-27 shows it at `5da38db…`, and `refs/heads/main` still at `0ff39ec…`. |
| Hosted CI | Run [46071074246](https://github.com/shinyamadasan/Time-audit/actions/runs/46071074246): conclusion success, **14 of 14 required jobs green**. Evidence: `$E/task-053/run.json`, `hosted-summary.txt`, `packaged-job.log`. |
| Base (live production) | `0ff39ec10508b283aa5bd2b3c608080a6b4fc08c` (Merge PR #27, Household My Day). It is an ancestor of the candidate (`git merge-base --is-ancestor` exit 0). |
| Commits | 43 from base to candidate; at review (HEAD `ad59a63`) the branch head has 6 more, all docs only (§1.3). |
| Branch head after this packet | 5da38db plus docs-only commits. `git diff --name-only 5da38db HEAD` lists only `TASKS.md`, `TEST_REPORT.md` and `planning/PROPOSALS.md` before this packet. This packet (`7a89fd9`) adds `docs/RELEASE_PACKET_QUEUE_20261126_FINAL.md` and edits `docs/RELEASE_PACKET_QUEUE_20261126.md`, `STATUS.md` and `TASKS.md`; `ad59a63` edits `DECISIONS.md` (#47); the TASK-054 review edits `REVIEW.md`, `TASKS.md`, this packet and `planning/PROPOSALS.md`. All `.md`. |

### 1.1 Artifact build commit and runtime identity

Artifacts are built from `cd48824112d8576bb914861641ed61513ec7b166`. `git diff --name-only cd48824 5da38db` lists
`.github/workflows/ci.yml`, `CHANGELOG.md`, `REVIEW.md`, `TASKS.md`, `TEST_REPORT.md` and
`tests/daily-command-center.spec.js`. Restricted to runtime paths (`www`, `*.html`, `*.js`, `*.css`, excluding
`tests/`), it prints nothing. **So the APK and web bundle built at cd48824 are the runtime of 5da38db.**
`git diff --quiet 5da38db HEAD -- www` also exits 0.

| Artifact | Value | Raw evidence |
|---|---|---|
| Debug APK (the one you install) | `$E/task-052/release/chronasense-debug.apk`, SHA-256 **`15f0f7787510cfb0b1c51ea7e1adc2bc4fb3aa4085d39beba9280af10054f884`**, 5,970,217 bytes. Re-hashed for this packet with `sha256sum`. | the file; `$E/task-052/release/release-manifest.json` |
| Web tree | `2cec5b19…6f2c` (111 files) = ci.yml pin | `$E/task-052/independent-apk-byte-check.json`; `$E/task-052-review/apkcheck.py` |
| Android bundle tree | `f8b9fc78…afa5` (111 + 2 empty Cordova files) = ci.yml pin | same |
| Rules | `93f0a774…be00`, unchanged from live main | same |
| Signer | v2, one "Android Debug" signer. Cert SHA-1 `d2458c8b…1913`, SHA-256 `dc0b164f…05cb`. | `$E/task-052/apk-signature.log` |
| Hosted build | The online Gradle build on the runner produced web/bundle trees equal to the pins and an APK of the same 5,970,217 bytes. Its hash `15aa0837…3609` differs only because each runner debug-signs with its own key (CI prints "debug-signed on this runner; not the reviewed APK binary"). | `$E/task-053/packaged-job.log` lines 641–680 |

The APK hash depends on this PC's debug key. It cannot be reproduced from Git alone.

### 1.2 What changes for you (compared with live main 0ff39ec)

The runtime diff from `0ff39ec` is only `accounting-command.js` and `index.html` (and their `www/` copies). `storage.js`,
the service worker, rules, `capacitor.config.json` and Household files are unchanged.

- **More storage headroom (Option A, TASK-050, DECISIONS #47).** Settled accounting history of every kind (pings,
  automatic logs, edits, Focus, breaks/away, undo, Start/Stop) is copied to IndexedDB and dropped from local storage
  only after the copy is read back and matches. At about 2,500 entries under heavy mixed use, the measured wall moves
  from about 7 to about **40–58 day-equivalents**. That is weeks to about two months, not "solved": your time
  entries themselves are still stored three times and keep growing (Option B, §4.2).
- **Honest save status (TASK-045, DECISIONS #45).** When storage is full the app no longer claims "kept safely".
  A change it could not write is shown as held in the page, with a real count: "N accounting change(s) is/are held in
  this page. Keep this page open while storage recovers." In a desktop browser, leaving the page then asks
  "Leave site?". The held change is retried with its original id and time. When the wall is hit, the archive can now
  free room by itself (at-wall relief).
- **Old blocked state repaired (TASK-041, DECISIONS #44).** A device holding an old "orphan heartbeat" record that
  blocked accounting is repaired under the account lock, keeping every original fact. The page may stay paused until
  reload or sign-in.
- **Test fixes, no app change:** Focus Stop test race (TASK-047), Plan Tomorrow modal height float noise (TASK-056).
- **Life Ledger lock (TASK-049, DECISIONS #46).** The PC backup worker (not the app) could let two scheduled runs take a
  stale lock at once. Locks are now published by hard link and removed only after an identity check.
- **Household My Day** is already live on main behind `?household=1`, and this release does not change it.

### 1.3 Commits (oldest first)

Base `0ff39ec` → candidate `5da38db` (43):

```
1fd669e test(accounting): TASK-041 checkpoint blocked recovery investigation
b18cc52 fix(accounting): TASK-041 recover historical orphan observations under owner lock
2ff79d9 test(task-042): reconcile fixture paths and retained quota expectations
835f182 test(task-042): stabilize qualification fixtures and refresh artifact expectations
cbdb472 docs(task-042): record qualified gates and Android toolchain boundary
c7c6eb9 docs(task-042): close baseline quota attribution without waiving CI
a5de93e docs(task-042): November26 real APK qualification, superseding Stop attribution, NO-GO record
9eb6cf2 merge(task-044): integrate TASK-041 runtime + TASK-042 qualification (a5de93e) onto Household main 0ff39ec
48d9c92 docs(queue): record owner-authorized QUEUE-20261126 (TASK-044..048)
6029be3 docs(task-044): combined-tree baseline passes; queue dependency rule; TASK-045 ready
21daca4 docs(accounting): record TASK-045 quota diagnosis and preservation approach
c2b6f95 fix(accounting): preserve captures at local storage quota (TASK-045)
120dba5 review(task-045): independent APPROVE WITH NOTES, held approved; record archive-scope limit; TASK-046 ready
0dc2a07 ci(task-046): refresh release-artifact pins and wider count for the combined TASK-044/045 tree
fc29b2c docs(task-046): combined-tree qualification evidence; TASK-046 to review
8e8ece9 review(task-046): independent APPROVE, held approved; Focus flake pre-existing, routed to TASK-047
3d8c9f9 test(task-047): hold the Focus terminal Stop before it reaches the emulator
c18bb2a docs(task-047): required-CI reproduction, Focus flake proof, archive warm-up correction; TASK-047 blocked
b227889 docs(queue): TASK-049 Life Ledger worker stale-lock race (unblocks TASK-047)
015c298 fix(life-ledger-worker): a stale-lock takeover removes only the generation it judged (TASK-049)
806854c docs(task-049): evidence for the stale-lock fix; TASK-049 to review
cd2032f review(task-049): round 1 changes required
14aeefc fix(life-ledger-worker): a lock or claim never exists empty, and removal checks file identity (TASK-049 r2)
50d909b docs(task-049): round-2 evidence; TASK-049 to review
49907ae review(task-047): independent APPROVE WITH NOTES for the Focus Stop test fix
9db0bf5 review(task-049): round 2 independent APPROVE, held approved; correct DECISIONS #46 identity wording
da5c4d4 test(task-047): unit job green x3 on 9db0bf5 after TASK-049; TASK-047 approved (held); TASK-048 ready
ff51ad3 docs(task-048): release packet and physical-device checklist for QUEUE-20261126; TASK-048 to review
e79f540 docs(release-packet): record storage options A/B in PROPOSALS; preserve scratch evidence under the evidence root
ca723fa docs(task-048): packet review round 1 (changes required) and fixes
43047d8 review(task-048): packet round 2 independent APPROVE, held approved; reviewer wording fixes
98b32b4 docs(queue): owner decision A+B - QUEUE-20261126-B (TASK-050..055)
70986e0 feat(accounting): archive every settled history kind; at-wall verified cut (TASK-050)
681870b docs(accounting): Decision 47 per-kind archive audit; CODEMAP for the TASK-050 cut (TASK-050)
48c8f83 docs(task-051): offline time-loss triage + independent review AGREE (no release blocker)
0744ea2 docs(task-050): record gate evidence; TASK-050 to review; TASK-051 approved
934a8ed docs(task-050): implementer addendum - full gate counts, migration controls, both capacity estimators
8d8c693 docs(task-055): Option B storage plan
cd48824 review(task-050): independent APPROVE, held approved; capacity estimator correction; TASK-052 ready  <- artifact build
1d216ff ci(task-052): refresh release-artifact pins and wider count for the TASK-050 candidate
35aa9cd test(task-052): full local requalification of the Option A candidate; TASK-052 to review
8c22798 test(task-056): Plan Tomorrow modal height compares within one 1/64px layout unit
5da38db review(task-052,task-056): independent APPROVE, held approved; tighten modal allowance to 1/128px  <- candidate
```

After the candidate (docs only): `4ed1519`, `54274a6` (TASK-053 hosted CI record), `580f033` (TASK-053 Android
emulator record; it touches only `TEST_REPORT.md`), `2abbbf2` (proposals, TASK-054 ready), `7a89fd9` (this packet) and
`ad59a63` (DECISIONS #47 capacity range and cross-tab residual).

---

## 2. Gate table

"Tree" is where the gate ran. `1d216ff`, `8c22798` and `5da38db` all have the runtime of `cd48824` (§1.1).
"Local" ran on Windows, Node 24, one Playwright worker, TMP/TEMP on D:. Each local browser run was preceded by two
process checks 30 s apart that found no other Playwright, Chromium or emulator process.

### 2.1 Hosted CI on the exact candidate (run 46071074246, `5da38db`, ubuntu, Node 22, default workers)

| Job | Result |
|---|---|
| unit, lint, parity (`npm ci`, www parity, rules builder, functions-shared, lint, `npm test`) | success |
| accounting suite shards 1/3, 2/3, 3/3, plus "ran 490 of 490" | success (4 jobs) |
| wider browser suite shards 1–4, plus "no failure outside the recorded baseline" | success (5 jobs) |
| packaged web and Android release bytes (online Gradle build; trees equal the pins; 62/62) | success |
| Conversational Read Worker | success |
| Firebase rules, fence and verifier | success |
| release gate | success |

Raw evidence: `$E/task-053/run.json` (every job and step, with conclusions), `$E/task-053/hosted-summary.txt` and
`$E/task-053/packaged-job.log`. This closes the old packet's "hosted CI not run", "hosted `npm ci`" and "one worker vs
default" caveats for this candidate.

### 2.2 Local requalification (TASK-052) and independent reruns

| # | Gate | Tree | Result | Raw evidence |
|---|---|---|---|---|
| 1 | www parity, runtime mirror, rules builder, functions-shared | 1d216ff | exit 0; 111-file closure byte-identical | `$E/task-052/gates/{www-parity,runtime-mirror,firebase-rules,functions-shared}.*` |
| 2 | Lint | 1d216ff | exit 0; 0 errors, 172 baseline warnings | `$E/task-052/gates/lint.log` |
| 3 | `npm test` | 1d216ff; rerun 8c22798 | exit 0. Node runner 2,574 tests: 2,573 pass, 0 fail, 1 existing skip. Custom runners 455/455. Reviewer rerun identical. | `$E/task-052/gates/npm-test.log`; `$E/task-052-review/npm-test.log` |
| 4 | Emulator suites: rules, tombstone, fences, reliability, mutation | 1d216ff | 142/142; tombstone required 3/3; fences 23/23; reliability required 1/1; mutation 43/43 | `$E/task-052/gates/{rules-suites,tombstone,fences,reliability,mutation,provision}.*` |
| 5 | Conversational Worker 55/55 + wrangler dry-run bundle | 1d216ff | PASS | `$E/task-052/gates/worker-{test,bundle}.*` |
| 6 | Mandatory accounting (10 specs, 3 shards) | 1d216ff; rerun 8c22798 | 186 + 264 + 40 = **490/490**, required-490 PASS. Reviewer shard 2: 264. | `$E/task-052/gates/mandatory-{1,2,3}.*`, `mandatory-required-490.log`; `$E/task-052-review/mandatory-2.*` |
| 7 | Wider regression (1,111 tests vs `scripts/ci-known-failures.json`) | 1d216ff + reviewer shard 4 on 8c22798 | **Aggregate exit 0**: 812 pass, 299 fail, **0 outside the baseline**, 297 known, 2 history-only, 17 baseline tests now pass. The clean implementer r2 aggregate was exit 1 on the Plan Tomorrow float flake (pre-existing: 8/20 on 0ff39ec), fixed by TASK-056. | `$E/task-052/gates/wider/`; `$E/task-052-review/wider-aggregate-review.log`, `wider-4*.log`; flake proof `$E/task-052/gates/wider/flake-plan-tomorrow-x20{,-0ff39ec}.*` |
| 8 | TASK-056 Plan Tomorrow test | 5da38db test body | 20/20 green at 1/128 px; 1/64 px overflow mutant fails 10/10 | `$E/task-056/v3/` (`run-*.log`, `mutant64-*.log`, `summary.txt`) |
| 9 | Household My Day (11 tests, Auth/Firestore emulators) | 1d216ff; rerun 8c22798 | **11/11**, both runs | `$E/task-052/household.*`; `$E/task-052-review/household.*` |
| 10 | Packaged (real release bundles, 31 web + 31 Android) + pins | 1d216ff vs `task-052/release` | **62/62**, required-62 PASS; web/android/rules pins OK (r3; r2 superseded and kept) | `$E/task-052/gates/packaged-r3.*`, `packaged-pins-r3.log` |
| 11 | APK parity from raw Git blobs | cd48824 | 111/111 www files byte-equal to `git cat-file` blobs; extras are 2 empty Cordova files; no `server.url`. Reproduced by the reviewer with their own script. | `$E/task-052/independent-apk-byte-check.json`; `$E/task-052-review/apkcheck.py` (REVIEW.md TASK-052 §2) |
| 12 | APK signature and badging | — | Verifies; v2; 1 debug signer; `com.timeaudit.app` 1/1.0, minSdk 24, target 36 | `$E/task-052/apk-signature.log`, `apk-badging-*.log` |
| 13 | `zz-perf-profile` (blob unchanged since 0ff39ec) + storage-durability spec | 1d216ff | perf 1/1; durability **7/7** | `$E/task-052/gates/perf-profile.*`, `storage-durability.*` |
| 14 | **Capacity** (mixed-workload probe; see "How capacity is measured" below) | 1d216ff; 8d8c693 (reviewer) | **40.2–57.6 day-equivalents** at E=2,489. TASK-052: 49.1 (maxima slope, conservative) / 57.6 (minima). TASK-050 reviewer: 40.2 (conservative; its JSON labels it "minima" because that earlier run projected the minima slope from the last daily maximum) / 45.5 (maxima). Peak 4,675,745 of 5,242,880. Target ≥30 met on every run. | `$E/task-052/mixed/minmax-projection.{json,out}`; `$E/task-050-review/mixed/minmax-projection.json` |
| 15 | Forward migration (synthetic state written by 0ff39ec → candidate) + 0ff39ec→0ff39ec control | 1d216ff | Entries and physical keys identical (2,507). 3 pending ops kept; offline session filed once (server 2,508). Unfiled entry held, never sent. 0 records missing; 67 dropped / 68 archive rows; history 116→58. Release outcome identical to the control. | `$E/task-052/migration/forward-0ff39ec*.report.json`, `.log` |
| 16 | Rollback (candidate → 0ff39ec → candidate, same origin and profile) | 1d216ff; reviewer rerun 8c22798 | **4/4** (rules identical, R1, R2, R2C control). The reviewer added "unfiled cache byte-identical on roll-forward": passes. Limits in §3.10. | `$E/task-052/fault/rollback-r2.log`, `fault/reports/R*.json`; `$E/task-052-review/rollback-R1-R2.log` |
| 17 | Fault injection (real app bytes, RTDB emulator, real IndexedDB) | 1d216ff; reviewer F2 rerun | **6/6**: F1a page-held then recovered; F1b page-held lost on reload (documented limit; no phantom, no false claim); F2 reload between archive write and drop; F3 kill during the IndexedDB write; F4 two tabs cutting; F5 real quota wall. No page errors, no false modal, every session filed once. | `$E/task-052/fault/fault-recovery-r2.log`, `fault/reports/F*.json`; `$E/task-052-review/fault-F2.log` |
| 18 | Offline time-loss triage (TASK-051) | 98b32b4 vs 0ff39ec | **No release-blocking case.** Every time-loss-shaped known failure now passes, encodes an obsolete expectation, or is a harness defect. Real paths log once on both trees. Independent review AGREE. | `docs/OFFLINE_TIME_LOSS_TRIAGE_20261126.md`; `$E/task-051/review/VERDICT.md`, `review/probes/` |
| 19 | Android emulator (API 35, WebView 124, never signed in) | APK 15f0f778 | Install `Success`; cold launch, no crash or ANR; bundled assets with no `server.url`; WebView inspectable; localStorage wall 5,242,877 chars; IndexedDB kept across Back, swipe, kill and force-stop; no false recovery modal after any exit; Household hidden on the APK; offline relaunch works from cache. Four pre-existing behaviours were found (§3.4–3.7). | `$E/task-053/android-emulator/` (numbered files per step; `logcat-full.txt`); TEST_REPORT "TASK-053 … Android emulator" (580f033) |
| 20 | Life Ledger worker (TASK-049) | 50d909b / 9db0bf5 | 24/24 in each of 200 consecutive runs; reviewer 150/150. The unit job reran green after it, both locally and hosted. | `$E/task-049/round2/loop-200.log`; `$E/task-049/review2/rerun-loop-150.log` |
| 21 | **Physical device, signed in** | — | **NOT RUN.** Needs you (§6). | none |

**How capacity is measured.** The TASK-046 mixed-workload harness runs unchanged (`mixed/harness.sha256`). It seeds
2,489 synthetic entries (your scale, about 676 characters each) and then replays a heavy day of 19 actions per
day-equivalent on a compressed clock: Start/Stop ×4, heartbeats and pings, an automatic log, a break, an away
interval, Focus and an edit. It samples total local storage after every action. History is now a bounded sawtooth
(about 53–78 records), so the day-end sample depends on where in the sawtooth it falls (26.5 on one run, 73 or 96 on
others) and is **not** used. The figure used is the slope of the daily minima and daily maxima from day 2 (after the
first cut) to day 6, projected linearly to the 5,242,880-character Chromium wall: 6 + (wall − that series' day-6 level)
÷ slope. The conservative figure starts from the day-6 maximum and uses the larger slope. Limits: linear; synthetic
entry size; compressed clock; Chromium's quota (the Android emulator wall was the same, 5,242,877). Your real daily
entry rate decides the calendar time (Option B question 5).

### 2.3 Independent review verdicts

| Task | Verdict | Gate | Where |
|---|---|---|---|
| TASK-041 | APPROVE (implementation QA cycle 2) | `blocked` in TASKS.md (stale: its release blockers, npm test fixtures and staged-effects, are closed by TASK-042/044/052; see §4.4) | TEST_REPORT TASK-041; `$E/preserved-scratch/chronasense-task041-evidence-20261124/independent-qa-cycle2/` |
| TASK-044 (merge 9eb6cf2) | **UNVERIFIED:** the merge step itself never had a separate independent review. The combined bytes were later re-derived from raw blobs by the TASK-046 and TASK-052 reviewers, and hosted CI passes on the result. | approved (held) | `$E/task-044/` |
| TASK-045 | APPROVE WITH NOTES. Its MAJOR (archive scope) is addressed by TASK-050. | approved (held) | REVIEW.md |
| TASK-046 | APPROVE | approved (held) | `$E/task-046/review/VERDICT.md` |
| TASK-047 | APPROVE WITH NOTES (N1–N4) | approved (held) | `$E/task-047/review/VERDICT.md` |
| TASK-048 | APPROVE (round 2); superseded by this packet | approved (held) | REVIEW.md |
| TASK-049 | APPROVE (round 2) | approved (held) | `$E/task-049/review2/` |
| TASK-050 | APPROVE; findings 1–4 non-blocking (§3.12) | approved (held) | REVIEW.md; `$E/task-050-review/` |
| TASK-051 | AGREE: no release-blocking case | approved | `$E/task-051/review/VERDICT.md` |
| TASK-052 | APPROVE | approved (held) | REVIEW.md; `$E/task-052-review/` |
| TASK-053 | Hosted CI and emulator evidence recorded; no separate reviewer verdict (evidence-only task) | approved | `$E/task-053/` |
| TASK-056 | APPROVE (allowance then tightened to 1/128 px) | approved (held) | REVIEW.md; `$E/task-056/v3/` |
| TASK-054 (this packet) | **Pending** independent review | review | — |

---

## 3. Risks and limits (current, unsoftened)

### 3.1 Storage is better, not solved
- About **40–58 day-equivalents** of heavy mixed use at E=2,489 before the localStorage wall (§2.2 #14). At a lighter
  real pace that is longer, but every new entry still costs about 1.7K characters, because it is stored three times:
  envelope committed view, envelope physical records and the `ta3-entries` cache. There is also a fourth, transient
  copy during the first hydrate.
- The remaining growth (about 13–16K characters per heavy day) is entries plus drop-map residue. Option A cannot
  reduce it. **Option B (TASK-055) is the next project**; see §4.2.
- Twice your current entry count does not fit in local storage at all today (Option B plan §3 model: 8.6M needed).
- At the wall, relief archives settled history to make room. A capture bigger than what relief can free stays
  page-held and visible (DECISIONS #47).

### 3.2 Paused-logging residual (known, not data loss)
A device with **about 2,500 entries plus one cached entry that no accounting record explains** (in practice, data
from before accounting existed) cannot store the roughly 1.4M-character legacy capture next to the cache itself.
The capture stays page-held and **logging pauses** (`accounting-recovery-unconfirmed`) until room exists.
- No recorded time is lost. The offline Start/Stop stays durable in the queue, and the unfiled entry stays in the cache
  byte for byte. The capture is re-derived after every reload, and nothing is sent twice (TASK-050 review §3,
  TASK-052 rollback R2/R2C).
- 0ff39ec behaves identically (R2C control). Option B is what removes it.
- **You would notice it as:** logging paused with a recovery/legacy-review notice on that device.

### 3.3 Page-held changes are lost on a forced close
A change that could not be written even to intake exists only in page memory. A forced close, process kill, crash or
OS reclaim loses it (DECISIONS #45; fault F1b). Desktop browsers warn before unload. **The Android app gives no
warning**: on the emulator, Back, swipe-away, force-stop and kill fire no `beforeunload` at all
(`$E/task-053/android-emulator/07*`, `08*`, `09*`). The app says truthfully that the change is "held in this page",
but that is not durable.

### 3.4 Android: localStorage commits about 0.9 s late (pre-existing; PROPOSALS item 1)
On the emulator, a localStorage write that already read back was **lost** when the app process died within about
0.8 s (14 of 15 trials) and kept from 0.9 s on (12 of 12). IndexedDB writes were kept 27 of 27 times. So on Android,
"written and read back" is not on disk for about the first second. A crash, OOM, WebView update or renderer death in
that window can lose the most recent change. A renderer death kills the whole app, because Capacitor does not handle
it (`16-renderer-kill.txt`). Ordinary swipe-away after about 2 s was safe 3 of 3 times. Evidence: `10-write-then-kill.txt`.
The same is true on live main.

### 3.5 Android: no final heartbeat (pre-existing; PROPOSALS item 2, sharpens D-4)
The last heartbeat write lives in `beforeunload` (`index.html` ~5305), which never fires on an Android exit. A session
whose page was suspended right after Start can be recovered as 0 minutes without warning (triage D-4). Same on live
main.

### 3.6 Firebase SDK is not bundled (pre-existing; PROPOSALS item 4)
The SDK loads from the gstatic CDN. A **first-ever launch while offline**, or (by inference, **UNVERIFIED**) a launch
after Android clears the WebView cache, throws `firebase is not defined` (`storage.js:1224`;
`12-first-offline-launch.txt`). Relaunching online recovers it (`13-*`). Same scripts and tags on live main. That is
why the first launch in §6 must be online.

### 3.7 `navigator.onLine` is always true in the Android WebView (PROPOSALS item 3)
The offline shortcuts in `task-completion-sync.js` (~151, ~182) never trigger on the APK. Time tracking uses Firebase's
connection signal and is not affected. Low priority.

### 3.8 Upgrade and recovery caveats from the offline triage
- **D-3. A phone still on a pre-accounting build with unsynced entries.** Updated in place, it opens blocked on
  "Legacy time needs recovery review". The only exit, "Keep server version", discards that device-only time by policy
  P4. **Before any update on such a phone, open the old app online and let it sync** (§6 step 2). Not reachable from
  0ff39ec (the reviewer served 0ff39ec then the candidate: everything carried over once).
- **D-4.** Recovering a provisional session shows no "logged so far" duration, and the final observation on unload is
  missing (≤ 15 s; on Android, §3.5). Raised here as the triage review asked: "before any Android release".
- **D-6 (UX).** "Keep server version" is offered for ordinary offline pending time and holds the entry in conflict
  instead of delivering it. Start is refused for about 1–3 s after the app opens. Both are visible, and both are the
  same on live main.

### 3.9 Pre-existing known failures
297 wider tests fail on both this candidate and live main (the ledger). TASK-051 traced each time-shaped one: none
loses time on the real path. The original daily-use F-1..F-3 assertions are **not** required tests today; their O1
replacements are in the mandatory 490. D-1 restores them.

### 3.10 Rollback consequences (TASK-052 gate 16)
- 0ff39ec reads the candidate's cut envelope, keeps everything and finishes pending work (R1: offline session filed
  once).
- 0ff39ec never cuts (its flag defaults off). The envelope grows again at the old rate (about 7 day-equivalents of
  heavy use from a fresh state), and the misleading "kept safely" toast returns. Live main also fails the required perf
  profile in hosted CI (TEST_REPORT TASK-041/042).
- Archived records stay in IndexedDB. Both versions keep them; neither shows them.
- A page-held change is lost by the rollback reload, as by any reload.
- An Android downgrade needs an APK signed with the same key. Never uninstall or clear a real-data install.

### 3.11 Life Ledger worker: `lock_unsupported_filesystem`
If its `backupsRoot` is moved to FAT/exFAT (USB) or an SMB/NAS share without hard links, every cycle exits 1 before
taking the lock and writes no status. `EPERM` maps to "unsupported", so an ACL denial gives a misleading message. The
default NTFS location was probed OK. The scheduler has never been registered. Orphan `.claim-*` files are not pruned.

### 3.12 Review notes still open (none blocking)
- **TASK-050 #1 (LOW).** A cut sees only this tab's page-held captures. Another tab's held Stop whose settled parent
  was archived is held as `ordinary-predecessor-unproven`: visible and held, not lost. The recommended one-line
  DECISIONS #47 residual was added in `ad59a63` (docs only); the behaviour itself is unchanged.
- **TASK-050 #2.** Relief waits while intake is stuck behind a held queue head (durable, nothing lost).
- **TASK-050 #3 (note).** Folding an old checkpoint can re-point ids on a sibling branch. Rare.
- **TASK-050 #4 (doc nit, partly closed).** DECISIONS #47 now gives the 40–58 range (`ad59a63`). Still open: the code
  comment at `index.html:2817` (not CODEMAP) says the protect hook runs "about once per 25 commits"; it runs on every
  eligible commit. Fixing a comment changes runtime bytes, so it waits for the next runtime change.
- **TASK-045 minors.** No throttle on the page-held toast (it can repeat every 30 s). The committed tests do not
  exercise the automatic `eligible` predicate. A stale cache can raise a false legacy prompt, which fails safe. NIT on
  in-memory archived copies.
- **TASK-047.** N1: no case covers "server applied the Stop, reply lost across reload". N2: the reload split is
  flag-based. N3: the "4/4 without the pause" claim has no raw log (**UNVERIFIED**; covered by reviewer reruns).
- **TASK-052 #3.** "67 archived" should read "67 dropped / 68 archive rows" in TEST_REPORT (this packet uses the
  correct figure).

### 3.13 UNVERIFIED (consolidated)
1. Native Google sign-in in this debug APK. The debug SHA-1 `d2458c8b…1913` may not be registered in Firebase
   (§6 step 5 settles it).
2. Physical-device behaviour: a real WebView (the emulator had 124), real quota, background suspension, OEM process
   killing, notifications. iOS Safari is not covered at all.
3. The Android commit window (§3.4) was measured on an emulator only.
4. A signed-in launch after Android evicts the WebView cache (§3.6).
5. The TASK-044 merge step had no separate independent review (§2.3).
6. The TASK-047 N3 raw log.
7. Production RTDB rules. All probes ran against emulators. The rules file equals live main's (`93f0a774…`), but the
   rules installed in production were not re-read in this queue.
8. Hosted CI ran on `5da38db`, not on the docs-only commits after it. The docs-only guard in §5(b) covers this, and
   the push to `main` reruns CI.

---

## 4. Decisions for you at approval

### 4.1 Approve this release?
Approving accepts §3 as known limits: storage better but bounded, the paused-logging residual, page-held loss on a
forced close, and the Android items that are the same on live main. All engineering tasks in both queues (TASK-044 to
TASK-056, except TASK-054/055) are held `approved`, waiting on your merge.
**Recommendation:** approve after §6 passes. The candidate is strictly better than live main on storage, honesty and
CI, and nothing in §3 is new or worse than live main.

### 4.2 Option B (TASK-055): the six questions from `docs/STORAGE_OPTION_B_PLAN.md` §7

| # | Question | Recommendation |
|---|---|---|
| 1 | Approve the direction: B1 (stop persisting the `ta3-entries` cache once a confirmed envelope exists) → B2 (store physical records only, derive entries; expand/contract) → B3/B4, with C (IndexedDB) deferred to a trigger? Or go straight to C? | **The plan recommends B1 → B2 → B3/B4, with C deferred** until about 7,500 entries. B1 alone is about 150 day-equivalents, and B1+B2 about 400 (model). C reopens Hard Rules 6/8 and the boot order. |
| 2 | B2's rollback window: the reader release N must ship before the encoder N+1, and N+1 rolls back to N, never to live main. How long should N soak? | **The plan suggests at least one release cycle and at least 7 days.** |
| 3 | May a `legacy-accounting-caches` record that is proven fully on the server be archived to IndexedDB (an upgraded-install fourth copy)? | The plan gives no recommendation. TASK-055-A fixtures measure how common it is first. |
| 4 | Request `navigator.storage.persist()` on web and Android? (Some browsers prompt.) | The plan gives no recommendation. It is relevant now for the IndexedDB archive (the emulator reports `persisted()` false) and mandatory if C ships. |
| 5 | Capacity target: probe rate (9 entries/day) or your real daily rate? And is "fits at 2× entries including a first sign-in on a new device" a requirement? (That forces B3.) | **The plan proposes ≥120 day-equivalents for B1 and ≥300 for B1+B2.** |
| 6 | Include `ta3-focus-redemptions` in B1 for symmetry, or leave it unchanged? | The plan gives no recommendation (small saving either way). |

### 4.3 Android durability follow-ups (`planning/PROPOSALS.md`, from TASK-053)
1. localStorage commit window → capture/intake durability through IndexedDB.
2. Final heartbeat → also write on `visibilitychange:hidden` (red zone; Hard Rules 4/6).
3. `navigator.onLine` always true → low priority.
4. Bundle the Firebase SDK (a vendored copy of the pinned SDK; no new dependency).

**Recommendation: schedule 1, 2 and 4 as an "Android durability" project right after this release and before
Option B's B2; leave 3 at low priority.** None blocks this release, because all four are the same on live main.

### 4.4 Also open (no recommendation required now)
- D-3: is an explicit "send my local records" path wanted for pre-accounting devices? Until then: sync first.
- D-1, D-2: restore the daily-use assertions as required tests; migrate the wider-suite harness (tests only).
- The QUEUE-20261126 deferred housekeeping: the TASK-043 entry still says `approved`; the TASK-041 and TASK-042 entries
  still say `blocked` (their NO-GO/blockers are superseded by TASK-044..053 evidence and should be closed with the merge); local `main` is at `b0bbc6f`
  (behind origin; handled in §5(b) step 1); HANDOFF.md is stale; C: is full.

---

## 5. Your steps, in order (nothing here has been executed)

`main` is **live production**: GitHub Pages serves it directly, and a push to `main` is the web deploy. Never
force-push.

### (a) Physical-device checks
Run §6 first. Any "release blocker" outcome there means **stop**; do not merge.

### (b) Merge (local only; no push yet)
All in the main checkout `$M` (local `main` is at `b0bbc6f`, an ancestor of `0ff39ec`).

1. Bring local `main` to live production and confirm the base:
   ```
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit status --short
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit fetch origin
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit checkout main
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit merge --ff-only origin/main
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit rev-parse HEAD
   ```
   `status` must print nothing, and `rev-parse` must print `0ff39ec10508b283aa5bd2b3c608080a6b4fc08c`. If `origin/main`
   has moved past `0ff39ec`, **stop**: the candidate must be requalified on the new base.
2. Record the branch head and run the **docs-only guard**:
   ```
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit rev-parse refs/heads/task-044-durability-integration
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit diff --name-only 5da38db6a720d16c5ba99a252a0e4d8f8ea544c7 <printed SHA>
   ```
   The second command must list only `.md` files (root, `docs/`, `planning/`). If any other file appears, **stop**.
   (The worktree shares this repository, so the branch is visible here without a push.)
3. Merge that exact SHA with a merge commit. The merge commit gives a one-command rollback:
   ```
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit merge --no-ff <printed SHA> -m "merge: QUEUE-20261126 release (candidate 5da38db, hosted CI 46071074246)"
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit diff --quiet <printed SHA> HEAD && echo TREE-IDENTICAL
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit diff --name-only 5da38db6a720d16c5ba99a252a0e4d8f8ea544c7 HEAD
   ```
   It must print `TREE-IDENTICAL`, and the last command must list only `.md` files. Because `0ff39ec` is an ancestor
   of the candidate, the merge tree is the candidate tree.
   - Stricter alternative: merge `5da38db6a720d16c5ba99a252a0e4d8f8ea544c7` itself (exactly the hosted-CI commit). The
     docs-only commits then land in a later docs commit.

### (c) Deploy
1. Parity check (it mirrors/checks only; it never commits or pushes):
   ```
   C:/Users/DevLabs-Test/.t3/projects/Time-audit/sync.bat --check
   ```
   It must exit 0. Do **not** run plain `sync.bat` here: it writes `www/`, and `www/` must already match.
2. Automated check, in the qualified worktree (the main checkout has no `node_modules`). First confirm the worktree
   holds exactly the tree you just merged, then run the unit suite (PowerShell):
   ```
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit diff --quiet <printed SHA> main; if ($LASTEXITCODE -eq 0) { 'SAME-TREE' }
   cd C:/Users/DevLabs-Test/.t3/worktrees/Time-audit/task-044-durability-integration; git rev-parse HEAD; git status --porcelain
   $env:TMP='D:\t'; $env:TEMP='D:\t'; npm test; "npm test exit $LASTEXITCODE"
   ```
   **Pass:** `SAME-TREE` is printed, `rev-parse` prints the `<printed SHA>` from (b) step 2, `status --porcelain` prints nothing, and `npm test exit 0`.
   Anything else: **stop** and do not push. Do **not** run `npm run test:smoke`: it runs the whole Playwright suite,
   which fails by design on the 297 recorded known failures. The browser gates for this exact runtime already passed
   (hosted CI 46071074246, §2.1), and CI runs them again on the `main` push.
3. `SMOKETEST.md` manual sections 1 onward (page load, timer, quick-log, timeline, Focus, Settings, persistence, sync,
   console) in a desktop browser with the **test account**, before pushing, against the merged files served locally:
   ```
   python -m http.server 8000 --bind 127.0.0.1 --directory C:/Users/DevLabs-Test/.t3/projects/Time-audit/www
   ```
   then open `http://localhost:8000/` (Firebase authorizes `localhost` by default; if you see
   `auth/unauthorized-domain`, stop — do not add domains). **Pass:** every SMOKETEST item behaves as written and the
   console shows no uncaught error. Stop the server afterwards (Ctrl+C).
4. Deploy:
   ```
   git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit push origin main
   ```
   This is the web deploy (GitHub Pages, about 1–2 minutes), and CI runs on the `main` push. If the push is rejected,
   fix the cause; never force.
5. After Pages republishes: on the production URL in a desktop browser with the test account, repeat §6 step 6
   (Start, wait 2 minutes, Stop; reload instead of swipe) and step 10. Then tell Claude the
   merge SHA so TASK-044..056 can be marked `done`.
6. Android production release is separate. `scripts/deploy-release.ps1` refuses to run on `main`, so it runs from a
   release branch with `-Confirm`. Before installing on **your own** phone: §6 step 2 (D-3, sync first), and never
   uninstall a real-data install to get past a signing-key mismatch.

### (d) Rollback, if needed
- **Target:** `0ff39ec10508b283aa5bd2b3c608080a6b4fc08c` (live main today).
- **Web:** revert the merge commit (not later commits), then check that the only remaining differences from `0ff39ec`
  are documents. If later commits (for example marking tasks `done`) touched the same lines, the revert will
  stop with conflicts; the rule below covers that:
  ```
  git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit revert --no-edit -m 1 <merge commit from (b) step 3>
  git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit diff --name-only 0ff39ec10508b283aa5bd2b3c608080a6b4fc08c HEAD
  C:/Users/DevLabs-Test/.t3/projects/Time-audit/sync.bat --check
  git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit push origin main
  ```
  **If the revert reports conflicts:** run `git -C C:/Users/DevLabs-Test/.t3/projects/Time-audit revert --abort`, do **not**
  push, and ask Claude for a restore-to-tree commit (this is likely if TASK-044..056 were already marked `done` on `main`).
  **Before the push:** the `diff --name-only` output must list only `.md` files (or nothing). If any other file is listed
  (a later non-docs commit landed after the merge), **stop** and ask Claude for a restore-to-tree commit; do not reset or
  force-push `main`. `sync.bat --check` must exit 0.
  If `merge --ff-only` was used instead of a merge commit, there is no single commit to revert: ask Claude for a
  restore-to-tree commit.
- **Re-releasing after a rollback:** once the merge is reverted, merging this branch again does **nothing** (Git sees it as
  already merged). A re-release needs `git revert <the revert commit>` (a revert of the revert), then the same checks as
  §5(b)-(c). Ask Claude to prepare it.
- **Consequences:** §3.10. No logged time or RTDB data is lost, because there is no schema or rules change. The storage
  wall and the "kept safely" toast come back; archived history stays unread in IndexedDB; page-held changes are lost
  by the reload. Household stays, because it is in `0ff39ec`.
- **Android:** reinstall the previous APK only with the same signing key. Never uninstall or clear a real-data install.

---

## 6. Physical-device checklist: only the steps you must do yourself

**Already done on the emulator, no need to repeat** (signed out, API 35, `$E/task-053/android-emulator/`): clean
install `Success`, cold launch with no crash or ANR, bundled assets with no `server.url`, WebView inspectable over
CDP, localStorage wall 5,242,877 chars and filler cleanup, IndexedDB survives Back/swipe/kill/force-stop, no unload
event on swipe or force-stop, no false recovery modal after any exit, Household hidden on the APK, offline relaunch
from cache.

**Ground rules.**
- **Production Firebase writes come only from a dedicated test account, and only with your go-ahead (step 1).** The
  APK and the localhost web page talk to the production Firebase project.
- Use a test phone with **no** ChronaSense install in any user profile. Never uninstall, clear data or override a
  signing mismatch on a phone with real data.
- Storage-filling steps (7, 8) are for the **test phone's test install only**.
- For each step record PASS / FAIL / BLOCKED, the exact on-screen text, a screenshot name and the local time.
  Header: phone model, Android version, WebView version (`chrome://inspect` shows it), APK sha256 `15f0f778…f884`,
  candidate `5da38db`, test account alias.
- **Release blockers:** any "kept safely" or saved claim while storage is full; any duplicate entry; any lost entry
  other than the documented step 8 loss; a crash-recovery modal after a clean exit.

| # | Action | Expected | Record |
|---|---|---|---|
| 1 | **Go-ahead.** Decide that test writes to production RTDB under the test account are allowed. | Yes: continue. No: stop here. Steps 1–3 need no sign-in, but nothing after step 4 is meaningful without it. | your decision |
| 2 | **D-3 guard (your everyday phone, not the test phone).** If it has ChronaSense, open the existing app **online**, wait until it shows synced, and check that today's last entries appear on the web app. Do not install the test APK on it. | Last entries visible on web. If the old app shows unsynced or pending entries that do not clear, do **not** update that phone later; tell Claude. | synced yes/no; screenshot |
| 3 | **P0 on the test phone.** On the PC: `adb devices`; `adb shell pm list users`; then for **each** user id `adb shell pm list packages --user <id> com.timeaudit.app` | `adb devices` lists exactly one device, the test phone (unplug every other phone). Every listing is empty. **If any user lists `com.timeaudit.app`, STOP:** use another phone. | command output |
| 4 | **Install.** On the PC: `sha256sum D:/ChronaSenseQualificationEvidence/20261126-queue/task-052/release/chronasense-debug.apk` then `adb install D:/ChronaSenseQualificationEvidence/20261126-queue/task-052/release/chronasense-debug.apk`. Open the app **while online** (§3.6). | The hash is `15f0f7787510cfb0b1c51ea7e1adc2bc4fb3aa4085d39beba9280af10054f884`; then `Success`; the sign-in screen appears. | hash, adb output |
| 5 | **Sign in** with the test account ("Continue with Google"). | Signed in, My Day shown, no crash-recovery modal. **If you get `DEVELOPER_ERROR` / code 10, STOP the APK steps:** the debug SHA-1 `d2458c8b7ed318c55b821aa8b6b0ea47897b1913` is not registered in Firebase, and registering it is a separate production-config decision for you. | screenshot or error text |
| 6 | **Start/Stop.** Start a task, wait at least 2 minutes, Stop. Then swipe the app away and reopen it. | Exactly one entry with the right start and end; status settles to confirmed (no lasting "pending"/"unconfirmed"); after reopening, the entry is still there, with no modal and no duplicate. | entry times, status text |
| 7 | **Storage-full honesty (test install only).** Start a task and leave it running. On the PC open `chrome://inspect`, inspect the app's WebView, and paste in its console: `(()=>{let i=0,j=0;const b='x'.repeat(262144),s='x'.repeat(1024);try{for(;;)localStorage.setItem('zz-device-test-fill-'+(i++),b)}catch(e){}try{for(;;)localStorage.setItem('zz-device-test-fill-s'+(j++),s)}catch(e){}return{big:i-1,small:j-1}})()`. Then press **Stop**. Then clear the filler: `Object.keys(localStorage).filter(k=>k.startsWith('zz-device-test-fill-')).forEach(k=>localStorage.removeItem(k))` and press **Check now** (or wait about 30 s). | The app **never** says "kept safely" or that the change was saved. You see either a normal save (relief made room), or "1 accounting change is held in this page…" with a real count, or "This device's storage is full. Use Check now to retry accounting when space is available." After clearing: held count 0, and the Stop lands **exactly once** with its original time. | exact texts, count, entry times |
| 8 | **Page-held capture, then close (documented loss).** Start a task. Paste the fill snippet again, press Stop, and wait until "held in this page" shows a count of at least 1. Swipe the app away (there is no warning on Android, §3.3). Reopen. Clear the filler and press Check now. | The held Stop is **lost** (documented limit). On reopening: no claim that it was saved, no phantom or duplicate entry. The timer is still running from its original start (the Start was durable). A "Timer was running" prompt **may** appear here and is not a failure: a swipe-away with a running timer is not a clean exit, and the heartbeat could not be written while storage was full, so more than 2 minutes since the last heartbeat triggers it. If it appears, record its text and choose "No, it was accidental" (keeps the timer running from its original start). Then Stop it: one entry. If the Stop saved normally instead (relief made room), record that and repeat the fill and a Start/Stop once; if nothing ever becomes held, record BLOCKED (not a failure). | what was lost; any false claim |
| 9 | **Cross-device.** On the PC: `git -C C:/Users/DevLabs-Test/.t3/worktrees/Time-audit/task-044-durability-integration diff --quiet 5da38db6a720d16c5ba99a252a0e4d8f8ea544c7 -- www && python -m http.server 8000 --bind 127.0.0.1 --directory C:/Users/DevLabs-Test/.t3/worktrees/Time-audit/task-044-durability-integration/www`. Open `http://localhost:8000/` in desktop Chrome and sign in with the test account. Start a task on the **phone**. On the PC, tap **"Take over here"**, then **Stop**. (The PC does not offer Stop directly; that is by design.) | The PC shows the running timer within a few seconds and offers "Take over here". After Take over → Stop: **exactly one entry** with the phone's original start, on both devices, and the phone shows stopped. Reopening both shows no modal. | delay; entries on each device |
| 10 | **Household on web.** On the PC open `http://localhost:8000/?household=1`. Start and Stop a task there, mark one Done, reload. Then open `http://localhost:8000/` without the flag. | Household My Day shows today's tasks. The partner card is read-only (or "isn't sharing their full daily list"). Food reads "Meal Prep is not connected on this device yet." One entry, logged once; Done persists after reload. Without the flag: normal My Day. | screenshots, entry |
| 11 | **Cleanup.** In the phone's inspected console run the clear-filler snippet again. On the PC Chrome: localhost:8000 → site settings → clear data (this also unregisters its service worker). Stop `http.server` (Ctrl+C). Sign out of the test account on both. Leave the test APK installed, or uninstall it **only** from the dedicated test phone. | No `zz-device-test-fill-*` keys left; server stopped. | confirm |

**Owner-only step count: 11** (one go-ahead decision, one everyday-phone sync check, nine test-phone/PC steps).
Send the filled record to Claude; it goes into TASK-054 / TEST_REPORT.
