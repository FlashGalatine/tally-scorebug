# Install and recovery check

Use this alongside [Quick start](../README.md#quick-start) when installing Tally or updating a kit that embeds it. Do the first walkthrough on a spare Streamer.bot instance. Schedule changes to an existing profile off stream. A browser update, a pasted C# action and a running helper can each be at a different version.

## Identify the installation

- [ ] Confirm which Streamer.bot instance owns the WebSocket and HTTP ports, which OBS profile and scene collection are open and which other docks or buttons can write to this board. Check that streaming, recording and any output using the test scene are idle.
- [ ] Record the release, the folder each HTTP mapping serves, the actual dock URL and the widget's URL or local file. A generated dock must be rebuilt from its kit's source. Refreshing a tab cannot update the kit's copy.
- [ ] Save a private rollback copy of the current pages, actions and references, queues, trigger bindings, enabled flags, command permissions, helper configuration and roster. Record the source dimensions, position, scale, crop and visibility in each scene. Retain the actual launcher path and local port choices.
- [ ] Record persisted `sb.teams`, `sb.header`, `sb.subheader` and each slot's `sb.pNname`, `sb.pNflag` and `sb.pNscore` for N = 1–4. Distinguish an unset variable from a blank string. A visible “Player 1” can be a placeholder. Keep these backups outside the served directories and Git.

When profiles share ports, stop one before starting the next. Check the current listener and the installed helper path each time. Keep backups of each profile separate even when they share the same browser files.

## Install the matching parts

| Component | Clean install or upgrade |
| --- | --- |
| Tally files | Extract into a clean folder. Check the two HTTP mappings in Quick start. Open the [control panel](../README.md#the-control-panel) and the title and player strips at the documented sizes. Verify the HTTP responses against the intended release. |
| Streamer.bot | Install [Push](../actions/scoreboard-push.cs) and [Command](../actions/scoreboard-command.cs) under their exact names. On upgrade, compare each saved action with the release and replace only changed code. Compile and save each change. Record the compile result. Both actions belong in the same dedicated **blocking** queue. Leave Default alone. |
| Chat and buttons | Check that the enabled `!sb` command is restricted to moderators and the broadcaster before attaching its trigger to Command. Review any additional triggers. Keep existing action IDs so hotkeys and Stream Deck bindings continue to work. |
| Optional roster helper | Check the [launcher](../actions/streamerbot-roster-helper.cs), including `BUNDLE`, `System.dll` and its startup trigger. Stop only the old helper for this installation. Start the selected copy and check `GET /health` on its port for `tally-roster-helper`, API 2 or later and the expected release version. |
| OBS | Refresh the control dock **and** each widget. For a kit, follow its setup guide for the generated dock, roster mapping and widget placement. The standalone Tally dock uses `/tally-shared/control.html` and reads `roster.json` beside it. |

For the upgrade from 1.0.36 to the 1.0.52 runtime, Command changed and Push stayed the same. Older launchers may also need updating. Remove `legacy=1` after installing a Command that acknowledges requests. A saved source match alone cannot establish that it compiled or that the running application loaded it.

## Check a disposable board

Use a local action test or the dock. A public chat message is unnecessary for these checks. Keep any separate chat round trip marked pending until someone verifies it.

| Test | Expected result |
| --- | --- |
| Open the dock and overlay in either order | Both ask for current state and show the same scores. Blank or default names may hide the widget by design. |
| Enter two names and a flag such as `jp`, then press Set once | Both names and the flag appear. Confirmed boxes lose their edit markers. |
| Set a title and immediately set a different subtitle | Both values persist. A separate board update cannot confirm a pending Set. A newer typed value remains marked until submitted. |
| Start at zero and press player 1 **+** once | The persisted score and every view show 1. If the panel says the change was stored or timed out, read the current board before pressing again. |
| Run Command locally with `command=p1score`, `value=1o` (letter o) | The score stays at 1. Check the whole-number warning in the Streamer.bot log. |
| Swap | Both names, flags and scores trade sides exactly once. |
| Import a disposable two-player roster over HTTP | Pick a name and check its flag. Reload, then close and reopen the dock. Both entrants return without reimport. If using opponent lookup, check the event, entrant and suggested opponent before pressing Set. |
| Reconnect and restart | Verify the board returns without an extra point. After restarting Streamer.bot, check both queue assignments, command permissions, triggers and helper version again. Refresh the OBS sources and compare their placements to the recorded settings. |

For a visual check, preview a scene containing the widget while outputs are idle. An inactive source can return a fully transparent screenshot even when it has received the board. After refreshing the browser cache, wait for the fonts and flags to load. Compare a visible board before and after reconnect. Remove any temporary scene and restore the original preview and Studio Mode settings.

Restore the original board, roster and source settings. Request one **Scoreboard Push** and compare persisted values with both displays, including hidden slots and cleared flags. Record results for each profile separately.

## Recovery

If a check fails, stop the rollout. Preserve the error, then restore the matching pages, action code, references, queue assignments, triggers, helper configuration and roster together. Recompile changed actions, restart the correct helper, restore the saved variables and refresh the dock and widget. Confirm the original board, permissions and source placement before broadcasting.

## Panel corrections after 1.0.55

Install the [reviewed panel](https://github.com/FlashGalatine/tally-scorebug/commit/5b2f5e16b3184e82fa5195bc49b2b509c800c378) or the regenerated kit dock. Refresh the dock. The 1.0.52 and 1.0.55 action code and helper still match. The checks below used local test services and synthetic data. The off-stream installation record that follows covers the earlier files.

- Set one name, swap the players, then immediately set the title. Check both names and confirm hidden cards retain their saved values when shrinking the team count.
- Simulate a failed Push after saving a title. After recovery, change the title from a second controller. Setting the subtitle must preserve that newer title.
- Check a roster name that exceeds the action's limit. The saved and displayed names must agree even when the update precedes the acknowledgement.
- Change entrants while an opponent lookup is running. Only a current suggestion or a manual edit should appear in the next Set.
- Complete an import while an older roster read is pending. Verify the new event ID survives. A failed read must clear suggestions and disable lookup until a successful Reload.

## Verification record for 1.0.52

On 28 December 2026 a fresh archive of [1.0.52](https://github.com/FlashGalatine/tally-scorebug/commit/0192cfab5927b2d112177dcab160c033b91894da) passed 120 protocol checks, 49 roster tests, 3 compiled C# groups with a Streamer.bot test double and 131 browser checks on Windows. Dependencies were installed from the local cache.

The first rehearsal used the real helper with a two-player fixture and a mock scoreboard. A second run used a disposable Streamer.bot 1.0.7 installation with fresh settings, no connected accounts and a dedicated blocking queue. The test loaded the reviewed sources from the clean folder, supplied the action configuration directly and executed both C# actions in Streamer.bot. It did not exercise manual entry in the C# editor.

- All three Primetime sources, the standalone HTTP panel, the generated HTTP dock and the local-file scorebug ran in a headless browser. One POST saved both entrants. Reload and a fresh dock restored the list. The kit suite tested opponent lookup with a synthetic response.
- The batch, two title edits and one point produced four matching acknowledgements. Invalid numeric input left the board intact. Swap and reconnect preserved the correct player, score and flag associations.
- A cold restart retained both queue assignments, the moderator group binding and the board. The dock read the roster with the helper stopped. After restoring the original displayed values, the widget hid again. The test used no public chat or real bracket.

## Off-stream upgrade results · 28 December 2026

The two approved installations shared the same Tally files, HTTP and WebSocket ports. We ran them separately against the same OBS dock and widget. The test used the 1.0.52 actions and helper. Release 1.0.55 adds this record and updates package metadata. Its action sources, runtime and browser files match 1.0.52.

| Installation at the start | Changes and checks after restart |
| --- | --- |
| Blocking Tally queue, 1.0.36 Command | Retained the queue. Updated Command and Roster Helper. The original action IDs, references, startup trigger and `!sb` permissions survived restart. |
| Nonblocking Default queue, older Command without acknowledgements | Created a blocking Tally queue for Command and Push. Updated Command and Roster Helper. Verified the queue assignments, references, original IDs, startup trigger and permissions after restart. Default kept its original settings. |

In each installation, Push already matched. Streamer.bot compiled the two changed actions in its C# editor and ran them. The startup trigger started the API 2 helper. The enabled `!sb` command had only Moderators on the Allow list and no individual overrides.

- The HTTP dock and the 1920 × 64 local-file widget showed the same board. Both scene placements and the program scene were unchanged. A temporary Studio Mode preview verified the actual rendered image. The generated kit also corrected a sizing difference when fonts loaded after the first update.
- With the local fixture enabled for one run, the deployed helper imported two test entrants. Reload and a fresh dock document recovered both. One Set applied both names and flags. Two rapid title edits and one increment produced three separate acknowledgements. The score stayed at 1 after `1o`, with a whole-number warning in the log. Swap moved the names, flags and scores together. Reconnect added no point.
- On a separate test page we delayed delivery of one real acknowledgement. An independent Push did not confirm the pending edit, and the delayed reply preserved newer typing.
- After restoring the original roster and both boards, the ten saved keys in each profile matched the backup, including the two hidden scores. Previously absent keys stayed absent. The normal helper, dock and widget recovered after a cold restart. We removed each temporary scene and restored the original Studio Mode setting.

The off-stream checks did not send public chat, exercise physical controls, contact a real bracket or include an on-air match. The permission check covered the configured allow list. A role-by-role chat test remains separate.
