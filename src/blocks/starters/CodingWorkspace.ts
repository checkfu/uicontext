import { Command, Component, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { Button } from "../../Button.ts"
import { Dialog, DialogFooter, DialogHeader } from "../../Dialog.ts"
import { FormField, Input, Select, Textarea } from "../../FormControls.ts"
import { sx } from "../../Sx.ts"
import { Composer } from "../../kit/Composer.ts"
import { Diff } from "../../kit/Diff.ts"
import { Terminal } from "../../kit/Shell.ts"
import { StatusBadge } from "../../kit/Status.ts"
import { Steps } from "../../kit/Steps.ts"
import { Thread } from "../../kit/Thread.ts"
import { color, font, radius, shadow, space } from "../../tokens.stylex.ts"
import { CodingSession, ReviewSnapshot, engineer, initialSessions, owner, sessionActivity, workingSnapshot } from "./CodingWorkspace.data.ts"
import { StarterIcon, StarterLink, StarterShell, starter } from "./StarterShell.ts"

const Pane = Schema.Literals(["Changes", "Tests", "Terminal"])
const ReviewAction = Schema.Literals(["fix", "approve"])
const Target = Schema.Struct({ id: Schema.String, revision: Schema.Number })
const Result = UiSchema.TaggedEnum({ Fixed: { snapshot: ReviewSnapshot }, Approved: {}, Refused: { reason: Schema.String } })
const Message = UiSchema.TaggedEnum({
	SelectedSession: { id: Schema.String }, SelectedPane: { pane: Pane }, SelectedFile: { path: Schema.String },
	OpenedNewSession: {}, ClosedNewSession: {}, DraftedRepository: { repo: Schema.String }, DraftedTask: { task: Schema.String }, SubmittedTask: {},
	SessionStarted: { request: Schema.Number, session: CodingSession }, SessionRefused: { request: Schema.Number, reason: Schema.String },
	Noted: { text: Schema.String }, RequestedFix: {}, AskedToApprove: {}, CancelledApproval: {}, ConfirmedApproval: {},
	Finished: { ...Target.fields, action: ReviewAction, result: Result },
})
export { Message as CodingWorkspaceMessage, Result as CodingReviewResult }

/** Resolve a repository and submit a task to your runner. Return its stable session ID. */
export class StartCodingSession extends Command.Service<StartCodingSession>()("CodingWorkspace/StartSession", {
	args: { request: Schema.Number, repo: Schema.String, task: Schema.String }, success: Message,
}) {
	static readonly sample = this.toLayer(({ request, repo, task }) => Effect.sleep("360 millis").pipe(Effect.as(
		Message.SessionStarted({ request, session: {
			id: `session-${request}`, title: task.split("\n")[0] ?? task, repo, branch: `work/session-${request}`,
			revision: 0, state: "queued", snapshot: { files: [], tests: [], terminal: [] },
			messages: [{ id: "task", author: owner, at: "Just now", text: task }],
		} }),
	)))
}

/** Bind this command in your route to rerun an agent or record approval of an exact revision. */
export class ReviewWorkspace extends Command.Service<ReviewWorkspace>()("CodingWorkspace/ReviewWorkspace", {
	args: { ...Target.fields, action: ReviewAction, repo: Schema.String, branch: Schema.String }, success: Message, mode: "concurrent",
}) {
	static readonly sample = this.toLayer(({ id, revision, action }) => Effect.sleep("550 millis").pipe(Effect.map(() => {
		const snapshot = workingSnapshot(id)
		const result = action === "approve" ? Result.Approved() : snapshot === undefined
			? Result.Refused({ reason: "There is no sample repair for this session." }) : Result.Fixed({ snapshot })
		return Message.Finished({ id, revision, action, result })
	})))
}

const stacked = "@container (max-width: 880px)"
const styles = stylex.create({
	layout: { display: "grid", gridTemplateColumns: { default: "minmax(0, .83fr) minmax(0, 1.17fr)", [stacked]: "minmax(0, 1fr)" }, minWidth: 0, flexGrow: 1,
		borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: color.line },
	conversation: { display: "flex", flexDirection: "column", gap: space.xl, minWidth: 0, padding: space.xl },
	conversationBody: { display: "grid", alignContent: "start", gap: space.xl, minWidth: 0, maxHeight: 400, overflowY: "auto", paddingInlineEnd: space.xxs },
	workbench: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0, padding: space.xl, backgroundColor: color.app,
		borderInlineStartWidth: { default: 1, [stacked]: 0 }, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
		borderBlockStartWidth: { default: 0, [stacked]: 1 }, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	label: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em" },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, fontSize: font.sm, color: color.muted, minWidth: 0, overflowWrap: "anywhere" },
	branch: { fontSize: font.xs, fontFamily: font.mono },
	checks: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	check: { display: "grid", gap: space.xs, padding: space.lg, backgroundColor: color.panel, borderRadius: radius.md, borderWidth: 1, borderStyle: "solid", borderColor: color.line, boxShadow: shadow.sm },
	checkName: { fontSize: font.sm, fontWeight: 600, margin: 0 },
	panel: { display: "grid", gap: space.md, minWidth: 0 },
	message: { color: color.danger, fontSize: font.sm },
	fileSelect: { width: "100%", minWidth: 0, fontFamily: font.mono, fontSize: font.xs },
})

const failing = (session: CodingSession) => session.snapshot.tests.filter((test) => !test.passed).length
const busy = (session: CodingSession) => session.state === "fixing" || session.state === "approving"
const feedback = (session: CodingSession) => {
	if (session.state === "approved") return { label: "Approved", tone: "success" } as const
	if (session.state === "queued") return { label: "Queued", tone: "neutral" } as const
	if (busy(session)) return { label: session.state === "fixing" ? "Fix in progress" : "Recording approval", tone: "info" } as const
	return failing(session) > 0 ? { label: "Needs a fix", tone: "warning" } as const : { label: "Ready for review", tone: "neutral" } as const
}

/** Supply ReviewWorkspace in your route to use a runner and review service. */
export const CodingWorkspaceApp = Html.component({
	name: "CodingWorkspace",
	model: Schema.Struct({
		sessions: Schema.Array(CodingSession), active: Schema.String, pane: Pane, file: Schema.String,
		approval: Schema.NullOr(Target), errors: Schema.Record(Schema.String, Schema.String),
		newSession: Schema.Boolean, request: Schema.Number, starting: Schema.NullOr(Schema.Number),
		repoDraft: Schema.String, taskDraft: Schema.String, startError: Schema.NullOr(Schema.String),
	}),
	message: Message,
	restore: false,
}).make({
	init: () => ({ sessions: initialSessions, active: "reminders", pane: "Changes", file: "", approval: null, errors: {},
		newSession: false, request: 0, starting: null, repoDraft: "", taskDraft: "", startError: null }),
	update: ($, message) => {
		const active = $.model.sessions.find(({ id }) => id === $.model.active)
		const start = (session: CodingSession, action: typeof ReviewAction.Type) => $.evolve({
			sessions: (sessions) => sessions.map((row) => row.id === session.id
				? { ...row, state: action === "fix" ? "fixing" : "approving" } : row),
			approval: null, errors: (errors) => ({ ...errors, [session.id]: "" }),
		}).run(ReviewWorkspace.make({ id: session.id, revision: session.revision, action, repo: session.repo, branch: session.branch }))
		switch (message._tag) {
			case "SelectedSession": return $.evolve({ active: message.id, pane: "Changes", file: "", approval: null })
			case "SelectedPane": return $.evolve({ pane: message.pane })
			case "SelectedFile": return $.evolve({ file: message.path })
			case "OpenedNewSession": return $.model.starting === null
				? $.evolve({ newSession: true, repoDraft: active?.repo ?? "", taskDraft: "", startError: null }) : $.model
			case "ClosedNewSession": return $.evolve({ newSession: false })
			case "DraftedRepository": return $.evolve({ repoDraft: message.repo })
			case "DraftedTask": return $.evolve({ taskDraft: message.task })
			case "SubmittedTask": {
				const repo = $.model.repoDraft.trim()
				const task = $.model.taskDraft.trim()
				if (!$.model.newSession || $.model.starting !== null || repo === "" || task === "") return $.model
				const request = $.model.request + 1
				return $.evolve({ request, starting: request, startError: null }).run(StartCodingSession.make({ request, repo, task }))
			}
			case "SessionStarted": {
				if ($.model.starting !== message.request) return $.model
				return $.evolve({ starting: null, newSession: false,
					sessions: (sessions) => sessions.some(({ id }) => id === message.session.id) ? sessions : [message.session, ...sessions],
					active: $.model.newSession ? message.session.id : $.model.active,
					pane: $.model.newSession ? "Changes" : $.model.pane,
					file: $.model.newSession ? "" : $.model.file,
				})
			}
			case "SessionRefused": return $.model.starting === message.request ? $.evolve({ starting: null, startError: message.reason }) : $.model
			case "Noted": return $.evolve({ sessions: (sessions) => sessions.map((row) => row.id === $.model.active
				? { ...row, messages: [...row.messages, { id: `note-${row.messages.length}`, author: owner, at: "Just now", text: message.text }] } : row) })
			case "RequestedFix": return active?.state === "review" && failing(active) > 0 ? start(active, "fix") : $.model
			case "AskedToApprove": return active?.state === "review" && failing(active) === 0
				? $.evolve({ approval: { id: active.id, revision: active.revision } }) : $.model
			case "CancelledApproval": return $.evolve({ approval: null })
			case "ConfirmedApproval": return active?.state === "review" && failing(active) === 0 &&
				active.id === $.model.approval?.id && active.revision === $.model.approval.revision ? start(active, "approve") : $.model
			case "Finished": {
				const { id, revision, action } = message
				const result = (message.result._tag === "Approved" && action !== "approve") || (message.result._tag === "Fixed" && action !== "fix")
					? Result.Refused({ reason: "The runner returned the wrong kind of result for this review action." }) : message.result
				const session = $.model.sessions.find((row) => row.id === id)
				if (session?.revision !== revision || session.state !== (action === "fix" ? "fixing" : "approving")) return $.model
				return $.evolve({
					sessions: (sessions) => sessions.map((row) => {
						if (row.id !== session.id) return row
						if (result._tag === "Approved") return { ...row, state: "approved" }
						if (result._tag === "Refused") return { ...row, state: "review" }
						return { ...row, snapshot: result.snapshot, state: "review", revision: row.revision + 1,
							messages: [...row.messages, { id: `fix-${revision}`, author: engineer, at: "Just now",
								text: "The revised patch is ready. Review the updated files and test results." }] }
					}),
					errors: (errors) => ({ ...errors, [id]: result._tag === "Refused" ? result.reason : "" }),
				})
			}
		}
	},
	view: (h, model) => {
		const active = model.sessions.find(({ id }) => id === model.active)
		if (active === undefined) return h.p.children("Choose a session to review its changes.")
		const failed = failing(active)
		const selected = active.snapshot.files.find(({ path }) => path === model.file) ?? active.snapshot.files[0]
		const error = model.errors[active.id]
		return StarterShell(h, {
			name: "Workbench", navLabel: "Sessions", breadcrumb: active.repo, current: "Review", tone: "ink",
			nav: model.sessions.map((session) => StarterLink(h, { id: session.id, label: session.title, icon: "branch",
				active: active.id === session.id, select: Message.SelectedSession({ id: session.id }) })),
			actions: [Button(h, { size: "sm", emphasis: "outline" }).disabled(model.starting !== null)
				.on("click", Message.OpenedNewSession()).children(StarterIcon(h, "plus"), "New session"),
				Button(h, { size: "sm", tone: "primary" }).disabled(active.state !== "review" || failed > 0)
					.on("click", Message.AskedToApprove()).children("Approve changes")],
			children: [
				h.div.attrs(sx(starter.heading)).children(
					h.div.children(h.h2.attrs(sx(starter.title)).children(active.title), h.div.attrs(sx(styles.meta)).children(
						StarterIcon(h, "branch"), h.code.attrs(sx(styles.branch)).children(active.branch), `Revision ${active.revision}`,
						StatusBadge(h, feedback(active)),
					)),
					failed > 0 && Button(h, { size: "sm", emphasis: "outline" }).disabled(busy(active))
						.on("click", Message.RequestedFix()).children(active.state === "fixing" ? "Fixing…" : "Request fix"),
				),
				h.div.attrs(sx(styles.layout)).children(
					h.section.attrs({ "aria-label": "Task conversation", ...sx(styles.conversation) }).children(
						h.h3.attrs(sx(styles.label)).children("Task & activity"),
						h.div.attrs(sx(styles.conversationBody)).children(
							Thread(h, { label: "Session messages", messages: active.messages, me: owner.id }),
							active.state === "queued" ? h.p.attrs(sx(starter.hint)).children("Task queued. A connected runner can post its patch and test results here.")
								: Steps(h, { label: "Agent activity", steps: sessionActivity(active) }),
						),
						Composer(h, { key: active.id, props: { label: "Add a review note", placeholder: "Add a review note…" },
							onEmit: (event) => event._tag === "Sent" ? Message.Noted({ text: event.text }) : undefined }),
					),
					h.section.attrs({ "aria-label": "Code review", ...sx(styles.workbench) }).children(
						h.div.attrs({ role: "group", "aria-label": "Review panes", ...sx(starter.segmented) }).children(Pane.literals.map((pane) =>
							h.button.key(pane).attrs({ type: "button", ...sx(starter.segment, pane === model.pane && starter.segmentOn) })
								.attr("aria-pressed", String(pane === model.pane)).on("click", Message.SelectedPane({ pane }))
								.children(pane === "Tests" && failed > 0 ? `Tests · ${failed} failed` : pane),
						)),
						h.div.attrs({ role: "status", ...sx(starter.hint) }).children(active.state === "queued"
							? "Waiting for runner results" : busy(active) ? feedback(active).label : `${active.snapshot.tests.length - failed} passed · ${failed} failed`),
						error !== undefined && error !== "" && h.p.attrs({ role: "alert", ...sx(styles.message) }).children(error),
						model.pane === "Changes" && h.div.attrs(sx(styles.panel)).children(selected === undefined
							? h.p.attrs(sx(starter.hint)).children("There are no changed files in this revision.") : [
								Select(h, { style: styles.fileSelect }).attr("aria-label", "Changed file").value(selected.path)
									.on("change", ({ value }) => Message.SelectedFile({ path: value })).children(active.snapshot.files.map(({ path }) =>
										h.option.key(path).attr("value", path).children(path))),
								Diff(h, { key: `${active.id}:${selected.path}`, props: { id: `${active.id}:${selected.path}`, kind: "code",
									before: selected.before, after: selected.after, title: selected.path.split("/").at(-1), context: 3 } }),
							]),
						model.pane === "Tests" && h.ul.attrs({ "aria-label": "Test results", ...sx(styles.checks) }).children(active.snapshot.tests.map((test) =>
							h.li.key(test.title).attrs(sx(styles.check)).children(h.div.attrs(sx(starter.row)).children(
								StatusBadge(h, { tone: test.passed ? "success" : "danger", label: test.passed ? "Passed" : "Failed" }),
								h.h4.attrs(sx(styles.checkName)).children(test.title)), h.p.attrs(sx(starter.hint)).children(test.detail)))),
						model.pane === "Terminal" && Terminal(h, { label: "Session terminal", entries: active.snapshot.terminal, streaming: active.state === "fixing" }),
					),
				),
				Dialog(h, { open: model.approval !== null, label: "Approve this revision?", size: "sm", onClose: Message.CancelledApproval(), children: [
					DialogHeader(h, { title: "Approve this revision?", description: `Mark revision ${model.approval?.revision ?? active.revision} of ${active.title} as approved.` }),
					DialogFooter(h, [Button(h).on("click", Message.CancelledApproval()).children("Cancel"),
						Button(h, { tone: "primary" }).on("click", Message.ConfirmedApproval()).children("Approve revision")]),
				] }),
				Dialog(h, { open: model.newSession, label: "New session", size: "sm", onClose: Message.ClosedNewSession(), children: [
					h.form.attrs(sx(starter.modal)).on("submit", Message.SubmittedTask()).children(
						DialogHeader(h, { title: "New session", description: "Choose a repository and describe the change you want." }),
						model.startError !== null && h.p.attrs({ role: "alert", ...sx(styles.message) }).children(model.startError),
						FormField(h, { id: h.id("repository"), label: "Repository" }, (attrs) => Input(h).attrs({ ...attrs, required: "" })
							.value(model.repoDraft).on("input", ({ value }) => Message.DraftedRepository({ repo: value }))),
						FormField(h, { id: h.id("task"), label: "Task" }, (attrs) => Textarea(h).attrs({ ...attrs, required: "", autofocus: "" })
							.value(model.taskDraft).on("input", ({ value }) => Message.DraftedTask({ task: value }))),
						DialogFooter(h, [Button(h).on("click", Message.ClosedNewSession()).children("Cancel"),
							Button(h, { tone: "primary" }).attr("type", "submit").disabled(model.starting !== null)
								.children(model.starting === null ? "Start session" : "Starting…")]),
					),
				] }),
			],
		})
	},
})

export const CodingWorkspace = CodingWorkspaceApp.pipe(Component.provide(Layer.mergeAll(StartCodingSession.sample, ReviewWorkspace.sample)))
