# zxtra fork of T3 Code

A personal fork of [pingdotgg/t3code](https://github.com/pingdotgg/t3code) (MIT) that adds
a few things upstream does not have. Upstream is not accepting feature contributions
(see `CONTRIBUTING.md`), and its README explicitly encourages forking, so these live here
instead of in a PR.

Everything sits on the **`zxtra`** branch. `main` tracks upstream untouched, so it is
always a clean base to rebase onto.

## What this fork adds

### 1. Chat font size

`Settings → Appearance → Chat font size` (12–20px, default 14).

Sizes the chat transcript independently of the interface font, so message prose can be
enlarged for reading without inflating every surrounding control. Code blocks inside a
message keep following the existing _Code font size_, so they do not move with it.

The row shows in both of upstream's typography layouts, with and without _Separate
fonts_, and the size applies in both; that toggle gates only the prompt font.

### 2. Model profiles

A single dropdown in the composer footer, next to the model picker.

A profile is a named snapshot of a **provider instance + model + every trait** (reasoning
effort, fast mode, context window, …). Picking one restores the whole combination instead
of walking three menus — e.g. "GPT Luna · low · fast".

The control is a dropdown rather than a row of chips because names derive from the model
and its traits, so three of them spelled out side by side crowded the footer and pushed
the traits and mode controls into an invisible horizontal scroll.

- **Trigger** shows the profile the composer currently sits on, or "Profiles" when the
  setup matches none of them.
- **Apply** by picking a row; the active row is checked.
- **Save** the current setup from the field at the bottom of the same popup (it pre-fills
  from the model and its traits).
- **Delete** with the trash button on the row.

Applying a profile replaces traits outright rather than merging them, so a profile with
no traits resets to provider defaults instead of inheriting whatever was set before.

Profiles are client-local (stored in client settings, not on the server), capped at 24.

### 3. No cite button on selected text

Removed. Selecting text in an assistant message popped up a floating **Cite** button
that attached the selection to the composer as a quoted citation — an affordance that
appears on every selection, including the ones made to copy a line or just to read.

Only the button is gone: its mount point in `MessagesTimeline` and its component,
`AssistantSelectionToolbar.tsx`. Its selection helpers in `selectionActions.ts` stay, since
upstream's Files viewer toolbar (quote selected lines, v0.1.16) uses them too; if a later
release leaves one of them used only by the deleted toolbar, knip fails the pre-commit hook
until it goes. The rest of upstream's citation machinery — the composer
chip, the citation node, the anchors that mark assistant text as citable — is left
untouched and simply has nothing left to trigger it. Removing that too would mean
editing the composer, the prompt editor, and the timeline plumbing, which is a large
fork surface for no visible gain. If upstream edits the deleted component, the rebase
stops on a modify/delete conflict: keep it deleted. Upstream tests of the button or its helpers
(in `MessagesTimeline.browser.test.tsx`) are deleted with it.

`MessagesTimeline` still declares `onCiteAssistantText` and `onAskAssistantTextInSideChat`
so its callers upstream keep compiling unchanged. Neither is read: the row context gets
`undefined` for both.

Since v0.1.18 upstream shows the same popup on a selection inside an HTML preview in the chat
(#64466), fed from `MessagesTimeline`'s cite and side-chat callbacks through the row context;
the fork passes neither there, so previews get no popup either (the Files viewer keeps its own).

Since v0.1.15 upstream's popup also offers **Ask in side chat** and, with read aloud on,
**Read from here**. The fork deletes the popup with those actions too, so nothing appears on
a selection; `/side` and each reply's read-aloud button still reach both. The popup's
read-from-here plumbing in `MessagesTimeline` goes with it. Since v0.1.16 upstream also has
a **Chat: Cite Selection** keybinding command (unbound by default), which presses the popup's
Cite button; with the popup gone it does nothing, though Settings → Keybindings still lists it.

Web and desktop only. Since v0.1.11 the mobile app can cite selected assistant text too
(upstream #35306), from the native selection menu rather than a button that appears on
every selection, so the fork leaves it in.

### 4. An empty list marker that starts a list stays

In the composer, Enter on an empty item continues or exits a list. Upstream removes the
marker when the item is empty, which is right for an item continuation just inserted, but
wrong for a `1. ` or `- ` typed on purpose at the top of a list. The marker is now removed
only when the line above is also a list item; otherwise Enter is a plain newline. Upstream
covers the no-space case (`1.`) since v0.1.1; this covers the rest. Since v0.1.17 the logic
lives in `client-runtime` (`composerEditor/listContinuation.ts`), though only the web composer
uses it.

### 5. Per-thread notification muting

A thread's menu has **Mute notifications** / **Unmute notifications**, also for a
multi-selection on web and desktop, and through the MCP thread-metadata tools for
agents. A muted thread plays no sound, raises no alert or badge, and sends no mobile
push or live activity; its work continues. Unmuting does not replay a completion that
finished while muted. See [Thread sidebar](docs/user/thread-sidebar.md#mute-thread-notifications).

The flag is `notificationsMuted` on the thread, set through `thread.metadata.update` and
advertised to clients through the `threadNotificationMuting` environment capability.
Clients suppress their own sound and badge in `ThreadNotificationCoordinator`; the
server's `AgentAwarenessRelay` withholds push and live activity. The relay reads a
narrowed thread record (`AgentAwarenessThread` in `ProjectionStore.ts`), so the flag
has to be carried there too: without it, muted threads alert the phone again with no
type error.

### 6. Snooze until threads settle

A thread's snooze menu has **Until threads settle…**, on web and desktop (row button,
context menu, chat header menu, multi-selection) and mobile (long-press and swipe menus).
It opens a picker with a search box (titles, project names, and message text through the
thread search), a project filter and a status filter (Working / Needs attention / Idle).
Pick one or more threads; the snoozed thread wakes once **all** of them are settled. An
archived or deleted thread counts as settled. The snooze also carries a 30-day timer, so
it wakes then at the latest. Agents set it through `t3_thread_organize`
(`untilSettledThreadIds`, `untilSettledLinkedThreads`); there a missing `snoozedUntil` means the
30-day cap, while one with no threads to wait on keeps upstream's meaning (never wake, since
v0.1.17). Requested upstream in
[discussion #36745](https://github.com/pingdotgg/t3code/discussions/36745).

The list is `snoozeUntilSettledThreadIds` on the thread (thread JSON, no migration), set
by `thread.snooze { untilSettledThreadIds }`, where `snoozedUntil` is the 30-day cap, and
advertised through the `threadSnoozeUntilSettled` environment capability. The server
rejects the thread itself, unknown threads, a list that is all done already, and cycles;
the pickers hide threads that would form a cycle. Every path that clears `snoozedUntil`
also clears the list. `SnoozeUntilSettledWorker` reacts to settled, archived and deleted
events, to new snoozes and unarchived waiters (plus a startup sweep), and dispatches
`thread.unsnooze { reason: "threads_settled" }`, which sets `snoozedUntil` to now instead of
clearing it. Clients therefore see an expired timer and show the usual woke indicator,
labelled "Threads settled".

Since v0.1.12 upstream queues settle and snooze on the device while a thread's machine is
offline (`threadTriageOutbox.ts`). A queued entry stores only the wake time, so a snooze that
waits on threads bypasses the queue (`snoozeQueuedWhenOffline` in `threadCommands.ts`) and,
as before, fails while offline; for the same reason "Until threads settle…" needs the operate
grant rather than upstream's triage check (`isThreadTriageAction`).

**Across machines.** A snooze can also wait on threads in environments its server links
to (upstream's Linked environments beta): `snoozeUntilSettledLinkedThreads` on the thread,
`{ environmentId, threadId }` pairs set by `thread.snooze { untilSettledLinkedThreads }`,
advertised through `threadSnoozeUntilSettledLinked`. The 50-thread cap counts both lists.
The pickers add a machine filter and list threads of machines the waiter's server links to
that the client is also connected to; a linked thread the client has no state for counts
as open in the row and header, never as done. The orchestrator checks only that a link
to each environment is stored (it must not wait on a peer); `t3_thread_organize` reads
each linked thread once through `PeerForwarding` and refuses a missing one, an
unreachable machine, or a list already all done. The worker, which runs beside
`RemoteDelegation` in `server.ts` because it needs `PeerForwarding`, reads linked threads
with `t3_thread_read` (forked off the event path, four reads at once, 30 s timeout) after
local events and on a 60-second poll, backing off per environment up to 5 minutes while
one fails. Settled, archived, and not found count as done; so does a link that is gone
for good (forgotten here, or past its stored expiry), with a warning, since waking is the
fail-safe. An unreachable machine never wakes it, and neither does a refusal over a link
still stored here (revoked there, or a peer on an older build): relinking or updating the
peer resumes the wait, and the cap bounds it. `t3_thread_organize` bounds each linked read
to 30 s too. The wake names the `snoozedAt` it
checked, and the decider refuses it when a newer snooze has replaced that one, since the
decider cannot re-check the new snooze's linked threads itself.

Known limitations, as the checks span threads without a cross-thread lock: a thread that
reopens between the wake's check and its commit can wake the waiter early (it fails safe:
the thread resurfaces); and two snoozes decided at once, A waiting on B and B on A, can both
pass the cycle check, so both stay snoozed until Wake now or the 30-day cap. Across
machines: the wait needs a link from the waiter's machine to the dependency's machine (a
link the other way does not help); a linked thread is seen settling up to a minute late,
longer while its machine is failing; and cycles through another machine are not detected,
so Wake now or the cap ends them.

### 7. Ports this computer already forwards

Desktop only. A saved environment's **More actions** menu (`Settings → Environments`) has
**Ports already forwarded here**. Turn it on when something on this computer already
forwards that environment's ports to the same ports on its own `localhost`, such as an SSH
`-L` loop or a forwarder that mirrors every listening port. Clicking a `localhost:<port>`
link from that environment, in chat, the terminal or the Servers panel (⌘-click), then
opens the URL as is instead of starting T3's own forward. Without it, T3's forward finds the
port taken by the other forwarder and opens `localhost:<random>`. A wildcard or IPv6 host
(`0.0.0.0`, `[::]`, `[::1]`) opens on `localhost`, as T3's forwards do.

In-app preview tabs still go through the preview tunnel, and the Servers panel's
**Forward…** and the command palette still start a forward when asked. The list is
`externallyForwardedEnvironmentIds` in client settings, so it is per device; the decision is
`externallyForwardedUrl` in `useOpenInSystemBrowser.ts`, which `ThreadServersPanel.tsx` also
calls because it repeats the open logic for ⌘-click.

### 8. Background (hidden-until-attention) mode for scheduled tasks and threads

Scheduled automations and autonomous background threads can run hidden in a collapsed
**Background** shelf at the bottom of the sidebar (web, desktop, and mobile) and stay silent
across desktop notifications, sounds, badges, mobile push, and Live Activities until they
need human attention.

The fields on thread state and `OrchestrationV2ThreadShell` are `background?: boolean`,
`backgroundHiddenAt?: DateTimeUtc | null`, and `attentionRequestedAt?: DateTimeUtc | null`
(with `"keep"` in `THREAD_SHELL_WIRE_POLICY`, included in `OrchestrationV2ThreadShellPatch`,
carried on `AgentAwarenessThread` in `ProjectionStore.ts`, and advertised via the
`threadBackgroundMode` capability). A background thread surfaces when `attentionRequestedAt`
is set, a run fails after `backgroundHiddenAt`, a `user_input` question arrives after
`backgroundHiddenAt`, or there is a pending approval, subagent request, or guest message.
Scheduled task sends (`scheduledTaskId !== undefined`) and routine completions keep it
hidden; a direct user message from web/desktop/mobile surfaces it until settled. Settling a
surfaced background thread (`thread.settle` / **Settle**) clears `attentionRequestedAt` and
updates `backgroundHiddenAt = now`, returning it automatically to Background.

- **Scheduled tasks:** `ScheduledTask.background?: boolean` is stored in a fork-local SQLite
  table (`zxtra_scheduled_task_options` in `apps/server/src/scheduledTasks/scheduledTaskBackground.ts`)
  so it never touches upstream's numbered migrations or `scheduled_tasks` columns. Editable
  in Settings (web & mobile) and via `schedule_task` / reported in `list_scheduled_tasks`.
  When `background: true`, both newly launched and existing bound threads are marked
  `background: true`.
- **MCP tools:** `t3_thread_launch` accepts `background?: boolean`; `t3_thread_organize`
  adds `"request_attention"` (surfaces the thread with unread/alert) and
  `"return_to_background"` (re-hides it).
- **Suppression:** Client notifications check `effectiveBackground`
  (`packages/client-runtime/src/state/threadBackground.ts`) in
  `ThreadNotificationCoordinator.tsx`; mobile push and Live Activity check
  `isAgentAwarenessThreadBackgroundHidden` (`apps/server/src/relay/backgroundSuppression.ts`)
  in `AgentAwarenessRelay.ts`.

### 9. `gateScript` on `schedule_task` MCP tool

Exposes upstream's existing `ScheduledTask.gateScript` on `schedule_task` (create and update,
accepting `string | null` where `null` clears) and reports it in `list_scheduled_tasks`.

### 10. One-click copy from `html_render` iframes (`t3/copy-text`)

Keeps `sandbox="allow-scripts allow-forms"` (never `allow-same-origin`) and adds a focus +
user-activation-gated `t3/copy-text` JSON-RPC postMessage method in
`packages/shared/src/htmlRender/protocol.ts` and `readHtmlRenderCopyTextRequest` in
`packages/shared/src/htmlRender.ts` (string only, capped to 64 KiB UTF-8). Handled in
`BrowserDocumentFrame.tsx` via `navigator.clipboard.writeText` (mirroring `ui/open-link`'s
focus and user-activation guard) and in `HtmlRenderWebView.tsx` via `tryCopyTextWithHaptic`.

### 11. Fast `t3 thread list` without subagent fan-out

Upstream's `t3 thread list` passes `includeSubagents: true` to `t3_thread_list` so
remote-delegated threads (`delegatedFrom`) appear, then discards `relationshipToParent === "subagent"`
rows client-side. On projects with thousands of accumulated subagent threads, `t3_thread_list`'s
30 KB result budget forces hundreds of serial pages, each rescanning all project threads and
building 100 shells only to drop ~75% of them. The fork adds `includeDelegated?: boolean` on
`OrchestratorMcpThreadListInput` (and `listProjectThreads`), filters subagents in SQL via
`orchestration_v2_projection_threads_active_shell_idx` inside `ProjectionStore.listActiveThreads`,
loads shells in 25-row batches until the 30 KB budget fills inside `OrchestratorMcpService.listThreads`,
and runs `withAllPullRequests` in `apps/server/src/cli/thread.ts` with concurrency 8. Since
v0.1.18 upstream pages an unfiltered list in SQL (`listActiveThreadPage`, #64640), but the CLI's
list (subagents out, delegated threads in) is filtered, so it takes the `listProjectThreads` path
where the fork's SQL filter and batching apply; the batching covers both paths.

### Dropped: Claude and Codex quota reserves

Until v0.1.8 the fork could stop a provider's turns once its five-hour quota reached a set
percentage, with `/reserve` to spend the rest. It went unused and was the fork's largest
server-side patch, so it was dropped on that rebase. Its commits are on
`zxtra-with-quota-v0.1.8` should it be wanted back.

### Dropped: math (LaTeX) in chat

The fork rendered LaTeX with KaTeX behind a three-way setting until v0.1.1, when
upstream shipped its own (`Settings → Appearance → Render math`, off by default, saved per
device). Upstream's reads every delimiter the fork did, keeps prices such as `$5 and $10`
as text, and also renders on mobile, so the fork's version was removed on that rebase
rather than kept as a second math pipeline.

## Updating from upstream

This fork is not auto-updated — that is the trade for it not silently reverting to an
upstream release (see [Why there is no auto-update](#why-there-is-no-auto-update)).
Updating is: rebase, rebuild, reinstall.

On epsilon a timer does this by itself for each stable release, in a thread you
answer when it needs a decision — see
[Updating on each stable release](#updating-on-each-stable-release). By hand, with the
release's tag (here `v0.1.8`):

```fish
cd ~/Projects/zxtra/t3code
git fetch upstream --tags
ZXTRA_UPSTREAM_REF=v0.1.8 ./zxtra/check-upstream.fish   # pre-flight: read this before deciding
git branch zxtra-pre-v0.1.8 zxtra                        # backup
git rebase v0.1.8 zxtra
pnpm install                     # only when the lockfile moved
pnpm check                       # format, lint and typecheck the rebase before building
./zxtra/build-and-install.fish   # build, sign, back up, install
```

Then rebuild every Linux server that runs the fork — see
[Running the fork's server on Linux](#running-the-forks-server-on-linux). The desktop app
and the servers it connects to must come from the same fork.

### Updating on each stable release

On epsilon, the `t3code-fork-watch` timer runs `zxtra/watch-stable-release.fish` every
day at 4:00; a run missed while epsilon was off happens at its next boot. It asks GitHub for upstream's latest stable release (drafts, nightlies and previews
don't count), and when `origin/zxtra` does not contain that tag it starts a thread on
epsilon's T3 Code server, in the `t3code` project, with the instructions in
`zxtra/update-thread-prompt.md`. When nothing is new it starts no agent.

The thread rebases `zxtra` onto the tag, fixes what the rebase broke, force-pushes, and
installs on epsilon. It asks in the thread only for real decisions, such as an upstream
feature that overlaps one of the fork's, so answer it whenever you see it. The install
restarts the server the thread runs on, so `zxtra/install-linux-detached.fish` runs
it in a transient systemd unit and reports the outcome to the thread as its next turn.
The thread ends by starting a thread on tiramisu, through epsilon's link to it
(`t3_environment_links`), in the project rooted at tiramisu's home directory. That thread
resets tiramisu's checkout to `origin/zxtra` and runs `zxtra/build-and-install.fish`;
quit and relaunch the app when it says so. When tiramisu is off or unlinked, the update
thread posts the same instructions as a message to paste to an agent there.

One release at a time: the script records each thread's id in
`~/.local/state/t3code-fork-update/<tag>`, and starts no new thread while one whose tag
`zxtra` does not contain yet is open. To start one again, for example after deleting
the thread, delete its file. Logs: `journalctl --user -u t3code-fork-watch`.

Setting it up on a new machine, once the fork's checkout is at `~/Projects/t3code`:

```fish
t3 project add ~/Projects/t3code
mkdir -p ~/.config/systemd/user
cp ~/Projects/t3code/zxtra/systemd/t3code-fork-watch.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now t3code-fork-watch.timer
loginctl enable-linger $USER   # keeps the timer running while you are logged out
```

### The pre-flight check

`zxtra/check-upstream.fish` fetches and reports; it changes nothing. Run it — or hand
it to an agent — before committing to an update. Takes a second or two.

A clean rebase is not the same as a working one. Everything the fork adds is small and
self-contained, so git will usually merge it without complaint; what actually breaks it
is upstream _renaming a field the fork reads_ or _changing a helper it calls_. That
produces no conflict and often no type error in the files the fork touched — the
feature just quietly stops working. So the check verifies those assumptions by name:

1. **What upstream did** — commit count, date span, which areas moved.
2. **Collision risk** — upstream commits to the files the fork also edits, with
   subjects, so you can see whether they are near the fork's hunks.
3. **Path collisions** — upstream adding a file the fork also adds.
4. **Load-bearing assumptions** — every upstream symbol the fork depends on, checked
   against the upstream tree. A miss names the symbol, the file, and what it holds up.
5. **Did upstream build it themselves?** — a hit means the fork's patch may now be
   redundant, and carrying it forward could conflict in behaviour rather than in text.

Exit codes: `0` proceed, `2` stop and read section 4 or 3 first.

**A pass is not a promise.** It confirms the things the fork knows it depends on still
exist — it cannot see a field that kept its name but changed meaning, or a turn state
that gained a new value. Sections 1 and 2 are there to be read by a human or an agent,
not just skimmed for the verdict. After any non-trivial rebase, run the suites and
actually exercise the fork's features before trusting the build.

Run the test suites too if the rebase touched anything the fork edits — see
[Checks](#building-and-running).

Then quit T3 Code fully (Cmd-Q) and relaunch.

**Confirm you are on the fork:** `Settings → Appearance` shows **Chat font size**, which
does not exist upstream. The version string still reads
whatever upstream's does — the fork is not separately versioned, so do not use it to
tell the builds apart.

`zxtra/build-and-install.fish` refuses to install a bundle that is missing the fork's
own code, or one that arrived carrying an update feed, so a botched build cannot
quietly replace a working app. It replaces the installed app in place and keeps no
backup: it copies the new bundle next to it first, so a failed copy leaves the old app
working. To go back, check out `zxtra-pre-<tag>` and run the script again.

### What tends to conflict

The changes are deliberately small and concentrated. Most of the new code lives in
files upstream does not have, which never conflict:

- `apps/web/src/modelProfiles.ts`
- `apps/web/src/components/chat/ModelProfilesBar.tsx`
- `evals/mcp-tool-use/cases/thread-notifications.ndjson`
- `packages/client-runtime/src/state/threadBackground.ts`
- `apps/server/src/scheduledTasks/scheduledTaskBackground.ts`
- `apps/server/src/relay/backgroundSuppression.ts`

Only these upstream files are modified, each in one or two spots:

| File                                                             | Why                                  |
| ---------------------------------------------------------------- | ------------------------------------ |
| `packages/contracts/src/settings.ts`                             | new settings + `ModelProfile` schema |
| `apps/web/src/appearanceFonts.ts`                                | `--font-size-chat` variable          |
| `apps/web/src/index.css`, `apps/web/src/lib/utils.ts`            | `text-chat` size token               |
| `apps/web/src/appInit.tsx`                                       | applies the chat size                |
| `apps/web/src/components/ChatMarkdown.tsx`                       | applies the chat size                |
| `apps/web/src/components/settings/TypographySettings.tsx`        | Appearance rows                      |
| `apps/web/src/components/settings/SettingsPanels.tsx`            | restores the chat size to default    |
| `apps/web/src/components/settings/SettingsFontPreviews.tsx`      | chat font preview                    |
| `apps/web/src/components/settings/settingsSearch.ts`             | makes the rows searchable            |
| `apps/web/src/components/chat/ChatComposer.tsx`                  | passes profiles to the footer        |
| `apps/web/src/components/chat/ComposerControlsBar.tsx`           | renders the profiles dropdown        |
| `apps/web/src/components/chat/useComposerSelection.ts`           | applies a profile                    |
| `apps/web/src/components/ChatView.tsx`                           | wires the apply callback             |
| `apps/web/src/components/chat/MessagesTimeline.tsx`              | drops the cite-selection button      |
| `apps/web/src/components/chat/AssistantSelectionToolbar.tsx`     | deleted with the cite button         |
| `packages/client-runtime/src/composerEditor/listContinuation.ts` | keeps a list-starting empty marker   |
| `apps/web/src/browser/useOpenInSystemBrowser.ts`                 | opens forwarded ports as is          |
| `apps/web/src/components/chat/ThreadServersPanel.tsx`            | same, for ⌘-click on a server        |
| `apps/web/src/components/settings/SavedEnvironmentRows.tsx`      | the per-environment menu switch      |

Notification muting touches many more, in one or two lines each: the thread
contracts (`orchestrationV2.ts`, `environment.ts`, `orchestratorMcp.ts`,
`threadMetadataMcp.ts`), the orchestrator, projection store, relay and MCP services
on the server, the web sidebar, thread menu and notification coordinator, the mobile
thread list and `AppSymbol.android.tsx`, and `client-runtime` commands and models. Which
servers support it (and snooze until threads settle) the mobile list reads from
`client-runtime`'s `threadListEnvironments.ts`, where upstream moved that code in v0.1.14.
Since v0.1.15 that file keeps each set's identity across config updates, so each fork
capability is a boolean on `ListEnvironment` plus a set compared with `sameSet`. Since
v0.1.15 the thread shell also has a compact wire form: each fork field on the shell needs an
entry in `THREAD_SHELL_WIRE_POLICY` (`orchestrationV2ShellWire.ts`, `"keep"`) and in
`OrchestrationV2ThreadShellPatch`, which the typecheck enforces.
`git show <muting commit> --stat` lists them.

Since v0.1.18 the mobile thread list's logic lives in `client-runtime`'s `threadListLayout.ts`
(shared with `apps/mobile-nitro`), so the woke reason (`wokeLabel`), the waiting-thread count and
the Background shelf rows are there, optional so the Nitro client compiles without them; the
row's snooze submenu is built inline in `thread-list-items.tsx`. The web sidebar's
`serverConfigs` is a set of environment ids since v0.1.18, so the sidebar reads the fork's
capabilities through `readEnvironmentSupports…` in `entities.ts`.

Snooze until threads settle keeps its logic in new files
(`apps/server/src/orchestration-v2/SnoozeUntilSettledWorker.ts`, `snoozeUntilSettled.ts`,
`packages/client-runtime/src/state/threadSnoozeUntilSettled.ts`,
`apps/web/src/components/SnoozeUntilSettledDialog.tsx`, `snoozeUntilSettled.logic.ts`,
`apps/mobile/src/features/threads/SnoozeUntilSettledSheet.tsx`,
`snoozeUntilSettledPicker.ts`, `apps/mobile/src/state/snooze-until-settled.ts`). Its hunks
in upstream files are the snooze validation, the list clearing and a `SqlClient` dependency
(which reads the peer links table) in `Orchestrator.ts`, the picker's host in
`LazyRootDialogs.tsx` (loaded on first open, as upstream does for its custom snooze; callers
import `snoozeUntilSettledDialogStore.ts`), two shell lines in `ProjectionStore.ts`, the worker's
layer in `server.ts`, the snooze contracts and capabilities (`ServerEnvironment.ts`), the
MCP organize tool and thread detail (whose fields grow the tool list budget in
`apps/server/src/provider/agentContextBudget.json`), client-runtime commands, undo and the
optimistic shell updates (`threadShellUpdates.ts`, since v0.1.17),
the web `entities.ts` lookups, and the web and mobile snooze menus, rows and undo
notices. `git show <commit> --stat` lists them. After a rebase, grep `Orchestrator.ts` for new places
that clear `snoozedUntil`: each must clear `snoozeUntilSettledThreadIds` and
`snoozeUntilSettledLinkedThreads` too. Undo of a snooze restores the previous snooze with
its lists (`planThreadUndo` in `threadUndo.ts`). Upstream's mobile multi-selection (since
v0.1.15) snoozes with its own presets only; the fork adds neither mute nor "Until threads
settle…" to it.

If a rebase conflicts, it will almost always be one of these small hunks.

`apps/mobile-nitro` (since v0.1.14) is upstream's trial port of the mobile app. The fork
does not add its features there; it only keeps it compiling, which is why
`executeThreadUndo`'s `isThreadDone` is optional.

Since v0.1.11 upstream translates the whole app (see
[Translating the UI](docs/internals/i18n.md)), and lint rejects English copy that is not
wrapped. The fork's copy follows the same rules: `<T>`, ``gt`…` `` or `msg`, and shared
helpers in `client-runtime` take a `resolve` argument instead of building a sentence from
English fragments (`snoozedUntilSettledLabel`, not `"Snoozed " + phrase`). Since v0.1.14
(General Translation v12) messages are tagged templates: ``gt({ context })`Snoozed` ``,
values as `${{ count }}` and plurals through `plural()` and `part`; the old call form
`gt("…", { … })` no longer typechecks, so a rebase that brings back fork copy written
that way fails the typecheck rather than misrendering. After adding or
changing copy, run `vp run i18n:generate` in `apps/web` and `apps/mobile`, then
`node scripts/i18n-check.ts`. The fork's keys are left English in every locale; untranslated
keys render in English.

Since v0.1.18 `@t3tools/contracts` has no barrel (#64051): import each contract from its module
(`@t3tools/contracts/settings`, `/orchestrationV2`, …). A rebase that brings back a fork import
from `"@t3tools/contracts"` fails the typecheck; the module that exports a name is in
`packages/contracts/package.json`'s `exports`.

Upstream's lint and Effect diagnostics also tighten between releases (comment length,
arbitrary Tailwind values, em dashes in copy, `Effect.fn` over `Effect.gen` wrappers),
and the pre-commit hook enforces them, so after a rebase run `pnpm check` before
committing fixes. Since v0.1.16 lint bans `Layer.mock` and `vi.mock` in tests outside a
legacy allowlist (`oxlint-plugin-t3code/legacy-mock-soup-allowlist.json`); the fork's
`SnoozeUntilSettledWorker` tests are on it. Upstream moved its own server tests off that list in
v0.1.17, so a rebase that conflicts there keeps upstream's list plus those two entries.

## Toolchain

Two pinned versions, both via asdf:

|      | version | why                                                                 |
| ---- | ------- | ------------------------------------------------------------------- |
| Node | 24.19.0 | builds and tests; the Linux executable alone uses `engines.node`    |
| Rust | 1.98.0  | the native resource monitor needs >= 1.95 (`sysinfo` refuses older) |

They are pinned in `.tool-versions`, which is deliberately kept out of the fork's git
diff via `.git/info/exclude`. **Neither file survives a fresh clone**, so after
re-cloning, recreate them:

```fish
printf 'nodejs 24.19.0\nrust 1.98.0\n' > .tool-versions
printf '\n# zxtra-local: keep local toolchain pin out of the fork diff\n.tool-versions\n' >> .git/info/exclude
```

### Two things that break the desktop build on this machine

Both are handled by `zxtra/build-and-install.fish`; they are written down here because
they are invisible failures if you ever build by hand.

**`~/.cargo/config.toml` sets a relative `target-dir`.** Cargo resolves it against the
home directory, so the resource monitor builds into `~/target` while the packaging step
looks in `native/resource-monitor/target` — and fails with
`ResourceMonitorBuildOutputMissingError` even though the binary compiled fine. The
script overrides `CARGO_TARGET_DIR` for the build only; the global config is untouched.

**electron-builder leaves an invalid signature.** With no Apple signing identity on the
machine it produces a bundle that fails `codesign --verify` with _"code has no resources
but signature indicates they must be present"_, which macOS refuses to launch on arm64.
The fix is an ad-hoc re-sign of the staged bundle before installing:
`codesign --force --deep --sign - "<app>"`.

### Why there is no auto-update

The release build ships `Contents/Resources/app-update.yml` pointing at
`pingdotgg/t3code`, and electron-updater will happily replace the app with an upstream
release. A local build never gets that file: the packaging script only writes a publish
config when `T3CODE_DESKTOP_UPDATE_REPOSITORY` or `GITHUB_REPOSITORY` is set, and
neither is set locally. So this fork cannot be overwritten by upstream — and equally,
it will never update itself. The install script asserts the file is absent rather than
trusting that.

Because the bundle id is unchanged (`com.t3tools.t3code`), the fork shares the release
app's data directory, so threads and projects carry over. Secrets held by Electron's
`safeStorage` (saved SSH/connection credentials) are keyed to the code signature, which
changes from Apple-signed to ad-hoc — expect to re-enter those once. Local environments
are unaffected.

### T3 Connect in a local build

Upstream's release workflow injects T3 Connect's public configuration at build time: the
relay URL, the Clerk publishable key and JWT template, and the CLI's OAuth client ID. A
local build gets none of it, so the app hides T3 Connect sign-in and `t3 connect` prints
_"T3 Connect is unavailable in builds without public configuration"_. That matters for
more than remote access: the mobile app's push notifications only reach a server linked
to T3 Connect, whatever route — Tailscale included — the app otherwise uses.

`zxtra/t3-connect.env` holds those values, read out of the v0.1.0 release, and both
build-and-install scripts export them before building, then refuse to install a build
that lacks the relay URL. None of them is a secret; every official binary carries them
in plain text. If T3 Connect sign-in starts failing after an upstream update, compare
them against the latest release first.

## Running the fork's server on Linux

The desktop app also connects to a Linux server (epsilon) over Tailscale, and that server
runs this fork too. Mixing builds breaks in two ways:

- **"Client not supported"**: the app and server speak different orchestration protocol
  versions (`ORCHESTRATION_PROTOCOL_VERSION` in `packages/contracts/src/environment.ts`).
- **"The authenticated token is missing required scope"**: when pairing, the app requests
  the scopes it knows about, and a session keeps the scopes it was issued with. After the
  app gains a scope, pair again (`t3 pair --tailscale` on the server, then remove and re-add
  the environment in the app).

The fork's checkout on epsilon lives in `~/Projects/t3code`. Updating it after a rebase:

```fish
cd ~/Projects/t3code
git fetch origin; and git reset --hard origin/zxtra   # the rebase was force-pushed
pnpm install
./zxtra/build-and-install-linux.fish
```

`zxtra/build-and-install-linux.fish` follows the steps upstream's release workflow uses for
the Linux CLI archive:

1. Stamps the version `<upstream version>-zxtra.g<commit>` into the release manifests, and
   restores them when the build ends. Like upstream's workflow, it takes the upstream
   version from the newest release tag under `HEAD`, not from `package.json`, which lags
   the tag (`v0.1.6` ships `0.1.5`), so the checkout needs upstream's tags. The service keys its runtime folder on the version
   the binary reports, so the fork needs a version of its own.
2. Builds the web client and server bundle, the Rust resource monitor, and the single
   executable. The executable step runs on `engines.node` from the root `package.json`
   (26.15.1 at v0.1.18, installed through mise), because `vp pack` needs a Node 25.7+ host
   and `apps/server/vite.config.ts` refuses any other version.
3. Packs the CLI archive, then refuses to install it if it lacks the fork's markers or
   reports the wrong version.
4. Unpacks it into `~/.t3/runtime/versions/<version>`, where `t3 service install` looks
   for a pinned runtime, and switches the service with `--allow-downgrade`: a semver
   prerelease such as `0.0.45-zxtra.g…` sorts below `0.0.45`.

`t3 service install` prunes the previous runtime from `~/.t3/runtime/versions`, so
rolling back means checking out `zxtra-pre-<tag>` and running the script again. **Don't run `t3 update` on the server**: it would replace the
fork with an upstream release.

Linux toolchain: Node and Rust from `.tool-versions` through mise (recreate it as in
[Toolchain](#toolchain)), pnpm from `packageManager`, plus `libsecret-1-dev`,
`pkg-config` and `patchelf` from apt. Without sudo, `uv tool install patchelf` works too:
since v0.1.6 the CLI archive bundles libatomic and patches `t3`'s rpath with it.

## Building and running

Toolchain first (see above). Then:

```fish
pnpm install
pnpm dev     # web + server; prints a pairing URL — open it to pair the dev instance
```

`pnpm dev` runs against `~/.t3/dev`, isolated from the installed app's data, so it
cannot disturb your real threads. Auto-update is off in dev builds regardless.

To produce and install the desktop app, use `./zxtra/build-and-install.fish` rather
than calling `pnpm dist:desktop:dmg:arm64` directly — on its own that build fails, and
when it succeeds it produces a bundle macOS will not launch. See
[Two things that break the desktop build](#two-things-that-break-the-desktop-build-on-this-machine).

Checks:

```fish
pnpm check                                  # format, lint and typecheck (whole repo)
for p in apps/web packages/contracts packages/client-runtime apps/mobile apps/server
    cd $p; and pnpm exec vp test run; cd -
end
```

Since v0.1.18 only `apps/server` keeps a `test` script, so the suites run through `vp test run`
in each package.

On the pinned Node 24, some server tests fail upstream too, because they call APIs only
Node 25+ has (`StatementSync.stat`, `Uint8Array.fromBase64`): at v0.1.15, the turn-item
window test in `ProjectionStore.test.ts`, two in `Orchestrator.control-reads.test.ts` and
the recording tests in `ServerBrowser.test.ts`. Rerun them with
`mise exec node@<engines.node> -- pnpm exec vp test run <files>` before suspecting the fork.

The web suite's browser tests can time out under the load of a full run; re-run a failing
file alone before suspecting it, and run what still fails on the release tag itself.
