import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { checksSummary } from "../../../../domain/Checks.ts"
import type { ToolCall } from "../../../../domain/ToolCall.ts"
import { only } from "../../../../Emit.ts"
import { Approval } from "../../../../native/Approval.ts"
import { Button } from "../../../../native/Button.ts"
import { Checkpoints } from "../../../../native/Checkpoints.ts"
import { DiffReview } from "../../../../native/DiffReview.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { changedFiles, chatRunning, fileStats, modelName, running, statusOf, type Turn, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadStudio } from "../../queries/Reload.ts"
import { Pane, StudioRoute, workspaceRoute } from "../../routes.ts"
import { ActOnWorkspace, MarkSeen, PhoneAction } from "../commands.ts"
import { cost, statusTone, statusWords, tokens } from "../words.ts"

// One workspace on a phone, pushed over the list: its chat with the agent, then the files it
// changed, its pull request's checks and its terminal, one at a time under tabs. The chat answers
// an approval and sends the next message; the rest read, with the few actions a phone needs.

/** The tabs a phone shows; the browser's files and preview panes open the chat. */
const PhonePane = Schema.Literals(["chat", "changes", "checks", "terminal"])
type PhonePane = typeof PhonePane.Type

const WorkspaceScreenMessage = UiSchema.TaggedEnum({
	PickedPane: { pane: PhonePane },
	Acted: { action: PhoneAction },
	Succeeded: { what: Schema.String, opened: Schema.NullOr(Schema.String) },
	Failed: { reason: Schema.String },
	PressedRetry: {},
})

const phonePane = (pane: Pane | undefined): PhonePane => (pane === "changes" || pane === "checks" || pane === "terminal" ? pane : pane === "history" ? "changes" : "chat")

/** What a done action says in a toast; nothing for the ones whose result shows on screen. */
const doneWords = (action: PhoneAction): string | null => {
	switch (action._tag) {
		case "CreatePullRequest": return "Pull request opened"
		case "Merge": return "Merged"
		case "Archive": return action.archived ? "Archived" : "Restored"
		case "Restore": return "Files restored"
		case "SendReview": return "Review sent to the agent"
		case "FixChecks": return "Asked the agent to fix the checks"
		case "UpdateBranch": return "Updating the branch"
		default: return null
	}
}

const verbs = { read: "Read", search: "Searched", list: "Listed", edit: "Edited", create: "Created", delete: "Deleted", run: "Ran", fetch: "Fetched", browse: "Opened", think: "Thought", other: "Called" } as const

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	head: { paddingHorizontal: t.space.xl, paddingTop: t.space.md, paddingBottom: t.space.md, gap: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	meta: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	branch: { ...t.type.code, fontSize: t.font.sm, color: t.color.muted, flex: 1, minWidth: 0 },
	body: { flex: 1 },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	turn: { gap: t.space.md },
	prompt: { alignSelf: "flex-end", maxWidth: "88%", backgroundColor: t.color.selected, borderRadius: t.corner.card, paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	promptText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	answer: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	calls: { gap: 2, borderStartWidth: 2, borderColor: t.color.line, paddingStart: t.space.md },
	call: { flexDirection: "row", gap: t.space.sm, alignItems: "baseline" },
	callVerb: { ...t.type.meta, color: t.color.muted },
	callTarget: { ...t.type.code, fontSize: t.font.sm, color: t.color.fg, flex: 1, minWidth: 0 },
	callFailed: { color: t.color.danger },
	foot: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	queued: { ...t.type.body, color: t.color.muted, fontStyle: "italic" },
	composer: { paddingHorizontal: t.space.md, paddingTop: t.space.sm, paddingBottom: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app },
	section: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowText: { flex: 1, minWidth: 0, gap: 2 },
	path: { ...t.type.code, fontSize: t.font.sm, color: t.color.fg },
	small: { ...t.type.meta, color: t.color.muted },
	prTitle: { ...t.type.cardTitle, color: t.color.fg },
	terminal: { backgroundColor: t.color.raised, borderRadius: t.corner.card, padding: t.space.md, gap: t.space.sm },
	line: { ...t.type.code, fontSize: t.font.sm, color: t.color.fg },
	lineError: { color: t.color.danger },
	hint: { ...t.type.meta, color: t.color.faint },
	empty: { flex: 1, justifyContent: "center", padding: t.space.xl },
} as const))

export const WorkspaceScreen = Native.component({
	name: "WorkspaceScreen",
	props: Schema.Struct({ id: Schema.String, pane: Schema.optional(Pane), now: Schema.String }),
	model: Schema.Struct({ busy: Schema.NullOr(Schema.String) }),
	message: WorkspaceScreenMessage,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: ($) => $.set({ busy: null }).run(MarkSeen.make({ id: $.props.id })),
	update: {
		PickedPane: ($, { pane }) => $.run(Router.replace(StudioRoute, workspaceRoute($.props.id, pane === "chat" ? undefined : pane)).pipe(Command.asNoop)),
		Acted: ($, { action }) => {
			if ($.model.busy !== null && action._tag !== "Send" && action._tag !== "Stop" && action._tag !== "AddComment" && action._tag !== "DeleteComment") return $.model
			const what = doneWords(action) ?? ""
			// a checkpoint's request is named by it, so its row shows the wait
			const busy = action._tag === "Restore" ? `restore:${action.checkpoint}` : action._tag === "Fork" ? `fork:${action.checkpoint}` : action._tag
			return $.evolve({ busy }).run(ActOnWorkspace.make({ id: $.props.id, action }).pipe(Command.match({
				onSuccess: (opened) => WorkspaceScreenMessage.Succeeded({ what, opened }),
				onFailure: (e) => WorkspaceScreenMessage.Failed({ reason: e._tag === "WorkspaceRefused" ? e.reason : "This workspace no longer exists." }),
			})))
		},
		Succeeded: ($, { what, opened }) => {
			// a fork opens the workspace it started
			if (opened !== null) return $.evolve({ busy: null }).run(Router.push(StudioRoute, workspaceRoute(opened)).pipe(Command.asNoop))
			const done = $.evolve({ busy: null })
			return what === "" ? done : done.send(ToastProvider, showToast({ id: `done:${$.props.id}:${what}`, title: what, variant: "success" }))
		},
		Failed: ($, { reason }) =>
			$.evolve({ busy: null }).send(ToastProvider, showToast({ id: `failed:${$.props.id}`, title: "That didn't work", description: reason, variant: "danger" })),
		PressedRetry: ($) => $.run(ReloadStudio.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.workspace
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the workspace", fill: true, retry: WorkspaceScreenMessage.PressedRetry(), copy: { WorkspaceNotFound: { sentence: "This workspace is gone.", nextStep: "It may have been archived elsewhere." } }, ready: () => null }),
			)
		}
		const w: Workspace = result.value
		const pane = phonePane(h.props.pane)
		const act = (action: PhoneAction) => WorkspaceScreenMessage.Acted({ action })
		const status = statusOf(w)
		const changed = fileStats(w)
		const pr = w.pullRequest

		const callRow = (call: ToolCall) => {
			const failed = call.status === "failed"
			const live = call.status === "running" || call.status === "queued"
			return h.view.key(call.id).style(s.call).prop("accessible", true).prop("accessibilityLabel", `${call.label ?? verbs[call.kind]} ${call.target}${failed ? ", failed" : live ? ", running" : ""}`).children(
				h.text.style({ ...s.callVerb, ...(failed ? s.callFailed : {}) }).children(live ? "…" : call.label ?? verbs[call.kind]),
				h.text.style({ ...s.callTarget, ...(failed ? s.callFailed : {}) }).prop("numberOfLines", 1).children(call.target),
			)
		}

		const turnView = (turn: Turn) =>
			h.view.key(turn.id).style(s.turn).children(
				h.view.style(s.prompt).children(h.text.style(s.promptText).prop("selectable", true).children(turn.prompt)),
				...turn.items.map((item) => item._tag === "Text"
					? h.text.key(item.id).style(s.answer).prop("selectable", true).children(item.body)
					: h.view.key(item.id).style(s.calls).children(item.calls.map(callRow))),
				h.text.style(s.foot).prop("accessibilityLiveRegion", turn.state === "running" ? "polite" : "none").children(
					turn.state === "running" ? "Working…"
						: [modelName(turn.model), `${tokens(turn.tokens)} tokens`, cost(turn.cost), turn.state === "stopped" ? "Stopped" : turn.state === "failed" ? "Failed" : ""].filter((x) => x !== "").join(" · "),
				),
			)

		const gate = w.gate
		const chat = [
			h.scroll.key("chat").style(s.body).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
				w.turns.length === 0 && w.setup.length > 0 && h.view.key("setup").style(s.turn).children(
					h.text.style(s.section).prop("role", "heading").children("Setting up"),
					...w.setup.map((step, i) => h.text.key(`setup-${i}`).style(s.line).children(`${step.state === "done" ? "✓" : step.state === "failed" ? "✕" : "…"} ${step.command}`)),
				),
				...w.turns.map(turnView),
				gate !== null && h.view.key(`gate-${gate.id}`).prop("testID", "gate").children(Approval(h, {
					key: `${w.id}:${gate.id}`,
					props: {
						id: `${w.id}:${gate.id}`, title: gate.title, tool: "shell.run", actor: { id: "agent", name: "Agent", kind: "agent" },
						fields: [{ label: "Command", value: gate.command, kind: "code" }, { label: "Why", value: gate.reason }],
						digest: `${w.id}:${gate.id}:${gate.command}`,
						choices: [{ id: "approve", label: "Run it", primary: true }, { id: "deny", label: "Don’t run", dismiss: true }],
						can: ["answer"], state: { _tag: "Pending" },
						outcome: model.busy === "AnswerGate" ? { _tag: "Pending", request: `${w.id}:${gate.id}` } : null,
					},
					onEmit: only({ RequestedPick: ({ choice }) => act({ _tag: "AnswerGate", approve: choice === "approve" }) }),
				})),
				...w.queued.map((text, i) => h.text.key(`q-${i}`).style(s.queued).children(`Queued: ${text}`)),
			),
			h.view.key("composer").style(s.composer).children(Composer(h, {
				key: `composer-${w.id}`,
				props: {
					label: "Message the agent",
					placeholder: chatRunning(w) ? "Queue a follow-up" : "Ask for a change",
					running: chatRunning(w),
					modes: [{ id: "code", label: "Code" }, { id: "ask", label: "Ask" }],
				},
				onEmit: only({
					RequestedSend: ({ text, mode }) => act({ _tag: "Send", text, mode: mode === "ask" ? "ask" : "code", model: w.model, effort: w.effort }),
					RequestedStop: () => act({ _tag: "Stop" }),
				}),
			})),
		]

		const changes = h.scroll.key("changes").style(s.body).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			changed.length === 0
				? EmptyState(h, { title: "No changes yet", hint: "Files the agent changes show here." })
				: DiffReview(h, {
					key: `review-${w.id}`,
					props: {
						id: w.id, label: `Changes on ${w.branch}`,
						files: changedFiles(w).map((f) => ({ path: f.path, before: f.before ?? "", after: f.after, ...(f.before === null ? { status: "added" as const } : {}) })),
						comments: w.comments, can: w.archived || pr?.state === "merged" ? [] : ["comment", "send"],
						outcome: model.busy === "SendReview" ? { _tag: "Pending", request: "send" } : null,
						sendLabel: running(w) ? "Send when the agent is done" : "Send to agent",
					},
					onEmit: only({
						RequestedAddComment: ({ path, side, line, body }) => act({ _tag: "AddComment", path, side, line, body }),
						RequestedDeleteComment: ({ comment }) => act({ _tag: "DeleteComment", comment }),
						RequestedSend: () => act({ _tag: "SendReview" }),
					}),
				}),
			h.view.style(s.actions).children(
				pr === null && changed.length > 0 && Button(h, { label: "Create pull request", tone: "accent", busy: model.busy === "CreatePullRequest", onPress: act({ _tag: "CreatePullRequest" }) }),
				w.behind > 0 && Button(h, { label: `Update from ${w.base}`, emphasis: "outline", busy: model.busy === "UpdateBranch", onPress: act({ _tag: "UpdateBranch" }) }),
			),
			(w.checkpoints ?? []).length > 0 && h.view.key("checkpoints").style(s.turn).children(
				h.text.style(s.section).prop("role", "heading").children("Checkpoints"),
				Checkpoints(h, {
					key: `checkpoints-${w.id}`,
					props: {
						id: w.id, checkpoints: w.checkpoints ?? [], current: w.checkpoint ?? null, dirty: w.dirty === true,
						can: w.archived ? [] : ["restore", "fork"],
						...(running(w) || w.gate !== null ? { blocked: "The agent is working. Stop it to restore or fork." } : {}),
						outcome: model.busy !== null && (model.busy.startsWith("restore:") || model.busy.startsWith("fork:")) ? { _tag: "Pending", request: model.busy } : null,
					},
					onEmit: only({
						RequestedRestore: ({ checkpoint }) => act({ _tag: "Restore", checkpoint }),
						RequestedFork: ({ checkpoint }) => act({ _tag: "Fork", checkpoint }),
					}),
				}),
			),
		)

		const summary = pr === null ? null : checksSummary(pr.checks)
		const checks = h.scroll.key("checks").style(s.body).contentContainerStyle(s.content).children(
			pr === null
				? EmptyState(h, {
						title: "No pull request yet",
						hint: changed.length === 0 ? "Once the agent changes files, open one to run the checks." : "Open one to run the checks.",
						...(changed.length > 0 ? { actions: Button(h, { label: "Create pull request", tone: "accent", busy: model.busy === "CreatePullRequest", onPress: act({ _tag: "CreatePullRequest" }) }) } : {}),
					})
				: h.view.style(s.turn).children(
						h.text.style(s.prTitle).prop("role", "heading").children(`#${pr.number} ${pr.title}`),
						h.view.style(s.meta).children(
							StatusBadge(h, { tone: pr.state === "merged" ? "neutral" : pr.state === "closed" ? "danger" : "success", label: { draft: "Draft", open: "Open", merged: "Merged", closed: "Closed" }[pr.state] }),
							pr.autoMerge && h.text.style(s.small).children("Merges when checks pass"),
						),
						h.view.style({}).children(pr.checks.map((c) =>
							h.view.key(c.name).style(s.row).prop("accessible", c.status !== "failed").prop("accessibilityLabel", `${c.name}, ${c.status}`).children(
								h.view.style(s.rowText).children(
									h.text.style(s.path).prop("numberOfLines", 1).children(c.name),
									c.description !== undefined && h.text.style(s.small).prop("numberOfLines", 2).children(c.description),
								),
								StatusBadge(h, { tone: c.status === "passed" ? "success" : c.status === "failed" ? "danger" : c.status === "pending" ? "info" : "neutral", label: { passed: "Passed", failed: "Failed", pending: "Running", skipped: "Skipped" }[c.status] }),
								c.status === "failed" && Button(h, { label: `Re-run ${c.name}`, size: "sm", emphasis: "ghost", onPress: act({ _tag: "RerunCheck", check: c.name }) }),
							))),
						h.view.style(s.actions).children(
							summary?.state === "failed" && Button(h, { label: "Fix failing checks", tone: "accent", busy: model.busy === "FixChecks", onPress: act({ _tag: "FixChecks" }) }),
							status === "ready" && Button(h, { label: "Merge", tone: "accent", busy: model.busy === "Merge", onPress: act({ _tag: "Merge" }) }),
						),
					),
		)

		const terminal = h.scroll.key("terminal").style(s.body).contentContainerStyle(s.content).children(
			w.terminal.length === 0
				? EmptyState(h, { title: "Nothing run yet", hint: "Commands the agent runs show here." })
				: h.view.style(s.terminal).prop("accessibilityLabel", "Terminal").children(
						w.terminal.slice(-12).map((entry) => h.view.key(entry.id).style({ gap: 2 }).children(
							entry.command !== undefined && h.text.style({ ...s.line, ...s.callVerb }).children(`$ ${entry.command}`),
							...entry.output.slice(-20).map((o, i) => h.text.key(`${entry.id}-${i}`).style({ ...s.line, ...(o.error === true ? s.lineError : {}) }).prop("selectable", true).children(o.text)),
						)),
					),
			w.terminal.length > 0 && h.text.style(s.hint).children("The latest output. Type commands on a computer."),
		)

		return h.view.style(s.screen).prop("testID", `workspace-${w.id}`).children(
			h.view.style(s.head).children(
				h.view.style(s.meta).children(
					StatusBadge(h, { tone: statusTone(status), label: statusWords[status] }),
					h.text.style(s.branch).prop("numberOfLines", 1).children(w.branch),
					Button(h, { label: w.archived ? "Restore" : "Archive", size: "sm", emphasis: "ghost", onPress: act({ _tag: "Archive", archived: !w.archived }) }),
				),
				SegmentedControl(h, {
					value: pane,
					label: "Workspace",
					fullWidth: true,
					options: [
						{ value: "chat", label: "Chat" },
						{ value: "changes", label: changed.length > 0 ? `Changes ${changed.length}` : "Changes" },
						{ value: "checks", label: "Checks" },
						{ value: "terminal", label: "Terminal" },
					],
					onChange: (value) => WorkspaceScreenMessage.PickedPane({ pane: value === "changes" || value === "checks" || value === "terminal" ? value : "chat" }),
				}),
			),
			...(pane === "chat" ? chat : [pane === "changes" ? changes : pane === "checks" ? checks : terminal]),
		)
	},
})
