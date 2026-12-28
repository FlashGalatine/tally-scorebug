# Install and recovery check

Use this alongside [Quick start](../README.md#quick-start) when installing Tally or updating a kit that embeds it. Do the first walkthrough on a spare Streamer.bot instance. Schedule changes to an existing profile off stream. A browser update, a pasted C# action and a running helper can each be at a different version.

## Identify the installation

- [ ] Confirm which Streamer.bot instance owns the WebSocket and HTTP ports, which OBS profile and scene collection are open and which other docks or buttons can write to this board. Check that streaming, recording and any output using the test scene are idle.
- [ ] Record the release, the folder each HTTP mapping serves, the actual dock URL and the widget's URL or local file. A generated dock must be rebuilt from its kit's source. Refreshing a tab cannot update the kit's copy.
- [ ] Save a private rollback copy of the current pages, actions and references, queues, trigger bindings, enabled flags, command permissions, helper configuration and roster. Record the source dimensions, position, scale, crop and visibility in each scene. Retain the actual launcher path and local port choices.
- [ ] Record persisted `sb.teams`, `sb.header`, `sb.subheader` and each slot's `sb.pNname`, `sb.pNflag` and `sb.pNscore` for N = 1–4. Distinguish an unset variable from a blank string. A visible “Player 1” can be a placeholder. Keep these backups outside the served directories and Git.

## Install the matching parts

| Component | Clean install or upgrade |
| --- | --- |
| Tally files | Extract into a clean folder. Check the two HTTP mappings in Quick start. Open the [control panel](../README.md#the-control-panel) and the title and player strips at the documented sizes. Verify the HTTP responses against the intended release. |
| Streamer.bot | Install [Push](../actions/scoreboard-push.cs) and [Command](../actions/scoreboard-command.cs) under their exact names. On upgrade, compare each saved action with the release and replace only changed code. Compile and save each change. Record the compile result. Both actions belong in the same dedicated **blocking** queue. Leave Default alone. |
| Chat and buttons | Check that the enabled `!sb` command is restricted to moderators and the broadcaster before attaching its trigger to Command. Review any additional triggers. Keep existing action IDs so hotkeys and Stream Deck bindings continue to work. |
| Optional roster helper | Check the [launcher](../actions/streamerbot-roster-helper.cs), including `BUNDLE`, `System.dll` and its startup trigger. Stop only the old helper for this installation. Start the selected copy and check `GET /health` on its port for `tally-roster-helper`, API 2 or later and the expected release version. |
| OBS | Refresh the control dock **and** each widget. For a kit, follow its setup guide for the generated dock, roster mapping and widget placement. The standalone Tally dock uses `/tally-shared/control.html` and reads `roster.json` beside it. |

For the 1.0.36 → 1.0.52 upgrade, Command changed and Push stayed the same. Older launchers may also need updating. Remove `legacy=1` after installing a Command that acknowledges requests. A saved source match alone cannot establish that it compiled or that the running application loaded it.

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

Restore the original board, roster and source settings. Request one **Scoreboard Push** and compare persisted values with both displays, including hidden slots and cleared flags. Record results for each profile separately.

## Recovery

If a check fails, stop the rollout. Preserve the error, then restore the matching pages, action code, references, queue assignments, triggers, helper configuration and roster together. Recompile changed actions, restart the correct helper, restore the saved variables and refresh the dock and widget. Confirm the original board, permissions and source placement before broadcasting.

## Verification record for 1.0.52

On 28 December 2026 a fresh archive of [1.0.52](https://github.com/FlashGalatine/tally-scorebug/commit/0192cfab5927b2d112177dcab160c033b91894da) passed 120 protocol checks, 49 roster tests, 3 compiled C# groups with a Streamer.bot test double and 131 browser checks on Windows. Dependencies were installed from the local cache.

The first rehearsal used the real helper with a two-player fixture and a mock scoreboard. A second run used a disposable Streamer.bot 1.0.7 installation with fresh settings, no connected accounts and a dedicated blocking queue. The test loaded the reviewed sources from the clean folder, supplied the action configuration directly and executed both C# actions in Streamer.bot. It did not exercise manual entry in the C# editor.

- All three Primetime sources, the standalone HTTP panel, the generated HTTP dock and the local-file scorebug ran in a headless browser. One POST saved both entrants. Reload and a fresh dock restored the list. The kit suite tested opponent lookup with a synthetic response.
- The batch, two title edits and one point produced four matching acknowledgements. Invalid numeric input left the board intact. Swap and reconnect preserved the correct player, score and flag associations.
- A cold restart retained both queue assignments, the moderator group binding and the board. The dock read the roster with the helper stopped. After restoring the original displayed values, the widget hid again. The test used no public chat or real bracket.

**Pending before sign-off** — verify the selected installation off stream. Compile changed actions in its editor, check effective command permissions and helper startup, and verify the actual OBS dock and sources after restart. Restore the original variables and placements and compare them with the backup. Keep machine settings, rosters and credentials private.
