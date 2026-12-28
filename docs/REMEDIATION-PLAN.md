# Tally remediation plan

Reviewed 28 December 2026 against [Tally 1.0.36](../CHANGELOG.md) at `9bf706c`. Sprints 11–12 cover Tally, 13–14 cover NFC StreamKit and 15 covers off-stream verification.

**Sprints 11–15 passed off stream.** This branch contains the Tally fixes and [installation record](INSTALL-CHECK.md). The generated dock and widget changes live in NFC StreamKit. The December evidence below records the original failures. TAL-20 remains with the shared authentication review.

## What shipped in November

The 18 November review covered 21 findings at `ee1a794`. PRs #2–#12 merged into main. Twenty findings received code or documentation changes, including the moderator setup guidance for TAL-03. TAL-20 remains deferred. The December review reopened the confirmation part of TAL-05 and extended the error handling work from TAL-09 under TAL-22. Sprint 12 addressed both.

| Sprint | Merged PR | Version | Findings | Original scope |
| --- | --- | --- | --- | --- |
| 0 and 0b | [#2][pr2], [#3][pr3] | 1.0.16, 1.0.18 | TAL-03 | Document chat restrictions and a shared blocking queue |
| 1 | [#4][pr4] | 1.0.20 | TAL-11 | Isolate roster fixtures and improve the mock |
| 2 | [#5][pr5] | 1.0.22 | TAL-01, TAL-02, TAL-08, TAL-17, TAL-18 | Roster flags, unsaved fields and port handling |
| 3 | [#6][pr6] | 1.0.24 | TAL-05, TAL-09 | Serialize sends and surface failures in the panel |
| 5 and 6 | [#7][pr7], [#8][pr8] | 1.0.26, 1.0.28 | TAL-04, TAL-10, TAL-12 to TAL-16 | Helper lifecycle, event selection, imports and flag parity |
| 7 | [#9][pr9] | 1.0.30 | TAL-19 | Offline fonts and flags |
| 4 | [#10][pr10] | 1.0.32 | TAL-06, TAL-07, TAL-09 | C# validation, error reporting and launcher checks |
| 9 | [#11][pr11] | 1.0.34 | TAL-21 | Setup, packaging and opponent selection |
| 10 | [#12][pr12] | 1.0.36 | Follow-up review | Per-command acknowledgements, flag coverage, helper feedback and swap |

Keep the November decisions on permitted helper origins and POST imports, 64-character names, 80-character titles, bundled assets and explicit event selection for multi-event tournaments. Keep one command in flight per panel. Use the release and PR process below. Sprint 8 (TAL-20) stays with the shared Streamer.bot authentication review.

## December evidence

### TAL-05 reopened · An unrelated update can confirm the wrong Set

Use a mock socket and the real [control panel](../tally-shared/control.html). Start at `Cup` and record outgoing **Scoreboard Command** requests separately from **Scoreboard Push**.

1. On a fresh connection, set the header to `Edited Title`. Capture the request's WebSocket `id` and its command argument `rid`.
2. Return a successful `DoAction` reply for that `id`. This means the action was queued. Click `p1+` while the Set is pending.
3. Send a `scoreboard:update` from a different operation with the old title and a changed player 2 score. Inspect the outgoing commands **before** the next step.
4. Reject the title with `scoreboard:ack`, its original `rid`, `ok: false` and a reason. Inspect the title, unsaved marker and message.

| Condition in 1.0.36 | Outgoing commands at step 3 | After rejection |
| --- | --- | --- |
| Fresh connection | `header`, `p1+` | Reverted to `Cup`. Unsaved marker and reason missing. |
| One previous acknowledged command | `header` only | Kept the edit, marker and rejection reason. |
| Previous acknowledgement followed by a timed-out command | `header`, `p1+` | Same loss as the fresh connection. |

The [send queue test](../verify-render.mjs) completes a score click before it tries this interleaving. That primes `ackSeen`. The panel clears this flag on connection and on the 800 ms timeout. Until it sees an acknowledgement, the next update after a queue reply calls `finish` as a success. The late rejection then belongs to a request the panel has already discarded. A direct failed request, matched by WebSocket `id`, correctly retained the edit in 1.0.36.

### TAL-22 · A general error can release another command

Repeat steps 1–2, then deliver a `scoreboard:error` without a request ID before rejecting the title. The panel sent `p1+` immediately and kept the unrelated error instead of the title rejection. Both [Command](../actions/scoreboard-command.cs) and [Push](../actions/scoreboard-push.cs) can report errors. The panel cannot infer which request failed from arrival order.

### TAL-23 and TAL-24 · NFC StreamKit has a separate copy and roster path

The NFC dock tested here bundled the 1.0.10 panel, nation table and transport from `a267093`. It sent both commands immediately with WebSocket IDs but no `rid`. The next update silently replaced the pending edit with `Cup`. A failed request followed by an update also lost the edit. Upgrading only the installed C# leaves this behavior in the dock.

The generated page rewrites the path to `nations.js` but still fetches `roster.json` relative to the page. The [helper's default output](../roster-lib.mjs) is in `tally-shared`. With a two-player fixture available there, both panels showed the import immediately. After reload the generated dock showed no players and the upstream HTTP panel showed both. The older dock used GET for import. The current panel checks the helper API and uses POST.

### TAL-25 · Installation versions differ

The review found a current action pair on a dedicated blocking queue and an older Command without acknowledgements paired with Push on a nonblocking queue. The saved helper launchers predated the startup checks in 1.0.32. Confirm which installations are in use before changing them. These observations come from saved configuration. They do not establish which actions are compiled and running.

## Delivery order

### Sprint 11 · Reproduce the failures in the Tally test suite

**Harness complete.** The [browser sequences](../tools/panel-sequences.mjs) reproduced the lost title on a fresh connection and after timeout, and early dispatch on a general error. The passing controls cover prior success, failed requests, newer edits, disconnects, timeouts and a second panel. Sprint 12 adds the failing assertions with their fixes.

Extend [the browser suite](../verify-render.mjs) and [mock](../mock-sb-server.mjs) with deterministic control of queue replies, updates, errors, timeouts and acknowledgements. Assert the exact outgoing order, the submitted and displayed values, the unsaved marker and the visible reason. Test fresh, previously acknowledged, timed-out and reconnected clients. Repeat with a second client.

The mock's `oldCs` switch disables both `setmany` and acknowledgements. The older bundled Command supports `setmany` but sends no acknowledgements. The new `/mock/capabilities` switches cover all four combinations.

**Exit check.** Capture the failing sequences at `9bf706c` and keep the prior-success and failed-request controls green. Land the harness with passing controls. Carry the failing assertions into Sprint 12 with their fixes. Preserve real roster files and isolate every test socket.

### Sprint 12 · Match replies to commands (TAL-05, TAL-22)

**Implemented.** The pre-merge review added regression checks for queued edits across swaps and team changes, stored fields after a failed Push and long names in either message order. The default panel waits for a matching command ID. Only explicit `legacy=1` permits a queue receipt followed by matching board values. A negative acknowledgement with `stored: true` triggers one Push for readback. The panel also recognizes the 1.0.36 stored-change diagnostic. Re-paste and compile Command and refresh the dock. Push is unchanged.

- Treat a successful queue reply as receipt only. A failed request for the matching `id` can fail immediately. For modern actions, only the matching `scoreboard:ack` can confirm execution. An unrelated update can refresh other fields. A general error can be visible without ending a pending Set.
- Establish legacy compatibility explicitly. Use an explicit compatibility setting or a positive capability signal. A fresh socket, a timeout or another panel's reply cannot identify an older action. Keep pre-acknowledgement installations usable for the transition, test them with and without `setmany`, and show how to upgrade when a result cannot be confirmed.
- On rejection, timeout or disconnect, retain edits and show the reason. On success clear only the submitted values that still match. Test a second edit during a save, both orders of update and acknowledgement, stale and duplicate replies, and a late reply after reconnect. Discard unsent commands on disconnect. Never replay an increment automatically.
- Test a failed Push after a stored score. Command can return `ok: false` even though the change was saved. Surface that distinction, request fresh state and verify that only one point was recorded. Keep chat and button calls without `rid` working.

**Exit check.** The score stays queued through the unrelated update or error. The matching refusal preserves the title and reason. Each allowed subsequent command runs once. Add the assertions to the normal suites. If the action protocol changes, update the [compiled tests](../verify-cs.test.mjs), mock and upgrade instructions together. Remove the README warning only when its cases pass.

### Sprint 13 · Sync the NFC StreamKit scorebug (TAL-23)

**Verified in StreamKit.** The kit originally pinned 1.0.52 and now uses [the reviewed panel and its browser cases](https://github.com/FlashGalatine/tally-scorebug/commit/5b2f5e16b3184e82fa5195bc49b2b509c800c378). The generated dock passed the command sequences and the 1920 × 64 widget passed both HUD fixtures. The existing `scripts/test-scorebug.mjs` suite passed 30/30 with its older bundle. In a disposable copy, replacing the three shared files with 1.0.36 and regenerating the dock produced 29/30. The mock accepted the first score request but never sent a command acknowledgement. The test checked for the next name Set before the panel's timeout expired. Adding a matching success acknowledgement to the mock alone restored 30/30. This experiment does not resolve TAL-05 or TAL-22.

1. Teach the downstream mock the queue, state and acknowledgement sequence, including refusals. Wait for observable events. Run the Sprint 11 cases against the generated page.
2. Pin one reviewed Tally revision. Sync `control.html`, `nations.js`, `panel-core.js`, both scoreboard actions and the optional Roster Helper launcher to it. Preserve the license. Regenerate `scorebug-control.html` with `scripts/gen-kit.mjs`. Verify the generated output and file hashes from a clean export.
3. Confirm the 1920 × 64 widget still requests **Scoreboard Push**, hides default names, shows the right flags, fits the game HUD and recovers after reconnect. Retain the existing layout and debug preview.

**Exit check.** Pass the downstream scorebug suite, the new command cases and all StreamKit regression suites. Use the kit’s local HUD fixtures for compositing checks. Include the pinned source revision and required operator updates in the release notes.

### Sprint 14 · Restore rosters after reload (TAL-24)

**Verified in StreamKit.** The follow-up browser cases cover replacing a staged opponent, an older Reload finishing after an import, and failed roster reads. The HTTP dock reads the helper's `/tally-shared/roster.json` mapping. The two-player fixture survived Reload and reopening in OBS. Keep the upstream page's default relative path working. Use the existing permitted HTTP origin for imports, check helper compatibility, and exercise POST import, autocomplete, flags, opponent selection, Reload and a full dock reopen. Test the local-file widget and document what a local-file dock supports. Keep generated assets free of operator rosters and credentials.

**Exit check.** A two-player import survives Reload and reopening over HTTP without reimporting. A missing or outdated helper shows an actionable message and preserves manual scoring. Rebuilding the kit retains the path fix. Run the kit suites again.

### Sprint 15 · Verify installation and recovery (TAL-25)

**Complete.** The [installation checklist and verification record](INSTALL-CHECK.md) cover a fresh archive, a disposable Streamer.bot 1.0.7 instance and two approved off-stream upgrades. Both installations passed compilation, queue, permission, startup, roster and OBS checks. Original board values, roster and source placements were verified after restart. A public chat round trip and an on-air tournament were outside the walkthrough.

Treat the checkout, generated pages, saved actions and running applications as separate checks. A saved action can be older than the files on disk. A matching source alone does not demonstrate compilation.

- Before changes, identify the active profile, dock URL, widget file and helper location. Back up the actions, bindings, current scores, roster, helper settings and OBS source settings. Keep machine-specific launcher paths. Record which files each installation actually needs.
- Follow [Quick start](../README.md#quick-start) off stream. Compile any changed actions, put **Scoreboard Command** and **Scoreboard Push** together on a dedicated blocking queue and verify the moderator restriction on `!sb`. Leave the global Default queue unchanged. Refresh both the dock and the overlay. Restart a changed helper and check its version.
- Use a test board to verify a name and flag, rapid distinct edits, one score change, invalid numeric input with no score change, swap, roster reload and reconnect. Verify both queue assignments after restart. Complete the outstanding clean-folder walkthrough from Sprint 9. Record which steps used mocks and which ran in Streamer.bot and OBS.

**Exit check.** Confirm the saved state, displayed score and placements agree. Restore the original board. If verification fails, restore the backed-up pages, actions and helper configuration together, recompile changed actions and verify the restored state before broadcast.

## Verification and releases

| Baseline on 28 December | Result |
| --- | --- |
| `npm run verify` | 115 passed |
| `npm run verify:opponent` | 49 passed |
| `npm run verify:cs` on Windows | 3 groups passed using a Streamer.bot test double |
| `npm run verify:render` | 105 passed with Playwright Core 1.65.1 |

These are the existing suites. The focused failures above were reproduced separately with synthetic messages and roster data. No on-air incident is inferred. Run all four commands for Tally changes using the [test setup](../README.md#try-it-without-streamerbot). Record any skips and require a Windows run for the C# check.

Keep one PR per implementation sprint in the repository that owns the change. Stack dependent work in order and merge with merge commits after review. Keep the existing tagged release process for Tally releases. The tagged Sprint 15 release (1.0.55) adds verification guidance and package metadata. Its runtime matches 1.0.52. The panel fixes after that tag are listed in the [installation checklist](INSTALL-CHECK.md#panel-corrections-after-1055).

[pr2]: https://github.com/FlashGalatine/tally-scorebug/pull/2
[pr3]: https://github.com/FlashGalatine/tally-scorebug/pull/3
[pr4]: https://github.com/FlashGalatine/tally-scorebug/pull/4
[pr5]: https://github.com/FlashGalatine/tally-scorebug/pull/5
[pr6]: https://github.com/FlashGalatine/tally-scorebug/pull/6
[pr7]: https://github.com/FlashGalatine/tally-scorebug/pull/7
[pr8]: https://github.com/FlashGalatine/tally-scorebug/pull/8
[pr9]: https://github.com/FlashGalatine/tally-scorebug/pull/9
[pr10]: https://github.com/FlashGalatine/tally-scorebug/pull/10
[pr11]: https://github.com/FlashGalatine/tally-scorebug/pull/11
[pr12]: https://github.com/FlashGalatine/tally-scorebug/pull/12
