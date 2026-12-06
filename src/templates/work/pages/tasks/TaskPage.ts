import { Command, Component, Mount, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { BrowserPanel } from "../../../../Browser.ts"
import { Composer } from "../../../../Composer.ts"
import { ConversationViewport } from "../../../../ConversationViewport.ts"
import { deliverableDetail, deliverableKind, DeliverableViewer } from "../../../../Deliverable.ts"
import { ScheduleDraft, ScheduleForm } from "../../../../ScheduledTasks.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { WorkRail, type WorkRailCard } from "../../../../WorkRail.ts"
import { Sheet } from "../../../../Sheet.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { FrameIcon, type FrameIconName } from "../../../../AppFrame.ts"
import { TrackWidth } from "../../../shared/width.ts"
import { SamplePage } from "../../components/SamplePage.ts"
import { TaskStateBadge } from "../../components/TaskStateBadge.ts"
import { entryDomId, Transcript } from "../../components/Transcript.ts"
import { App, agentName, Task, type TaskDetail } from "../../domain/Work.ts"
import { ReloadWork } from "../../queries/ReloadWork.ts"
import { WatchTask } from "../../queries/WatchTask.ts"
import { Work, WorkLive } from "../../services/Work.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/tasks/:task`: one task. The conversation in the middle; beside it the rail (Progress, Outputs,
// Context), the agent's browser, or a file open in the viewer. A file can expand to fill the page.
// On a narrow frame the rail and the browser open as a sheet, and a file opens in place of the
// conversation.

export const TaskPageMessage = UiSchema.TaggedEnum({
	SentComposer: { text: Schema.String, request: Schema.optional(Schema.String) },
	/** an agent's shortcut to the composer */
	RequestedSend: { text: Schema.String },
	SucceededSendFollowUp: { request: Schema.String },
	FailedSendFollowUp: { request: Schema.String, reason: Schema.String },
	ChoseAsk: { entry: Schema.String, choice: Schema.String },
	SucceededAnswerAsk: { entry: Schema.String },
	FailedAnswerAsk: { entry: Schema.String, reason: Schema.String },
	ClickedGrant: { entry: Schema.String, allow: Schema.Boolean },
	SucceededGrantApps: { entry: Schema.String },
	FailedGrantApps: { entry: Schema.String, reason: Schema.String },
	ToggledRun: { entry: Schema.String, open: Schema.Boolean },
	ClickedOpenFile: { deliverable: Schema.String },
	ClickedDownload: { deliverable: Schema.String },
	SucceededDownloadFile: {},
	FailedDownloadFile: { reason: Schema.String },
	ToggledRailCard: { card: Schema.Literals(["progress", "outputs", "context"]), open: Schema.Boolean },
	ClickedPane: { pane: Schema.Literals(["rail", "browser"]) },
	RequestedCloseViewer: {},
	RequestedExpandViewer: { expanded: Schema.Boolean },
	RequestedCloseSheet: {},
	PickedBrowserTab: { tab: Schema.String },
	ClosedBrowserTab: { tab: Schema.String },
	ClickedStop: {},
	ClickedSchedule: {},
	SubmittedScheduleForm: { draft: ScheduleDraft },
	CancelledScheduleForm: {},
	SucceededScheduleTask: {},
	FailedScheduleTask: { reason: Schema.String },
	SawUnread: {},
	ChangedWidth: { wide: Schema.Boolean },
	ClickedRetry: {},
})
type TaskPageMessage = typeof TaskPageMessage.Type

export class SendFollowUp extends Command.Service<SendFollowUp>()("work/SendFollowUp", {
	args: { task: Schema.String, text: Schema.String, request: Schema.String },
	success: TaskPageMessage,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, text, request }) =>
		work.send(task, text).pipe(Effect.match({
			onSuccess: () => TaskPageMessage.SucceededSendFollowUp({ request }),
			onFailure: ({ reason }) => TaskPageMessage.FailedSendFollowUp({ request, reason }),
		}))))
}

export class AnswerAsk extends Command.Service<AnswerAsk>()("work/AnswerAsk", {
	args: { task: Schema.String, entry: Schema.String, choice: Schema.String },
	success: TaskPageMessage,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, entry, choice }) =>
		work.answer(task, entry, choice).pipe(Effect.match({
			onSuccess: () => TaskPageMessage.SucceededAnswerAsk({ entry }),
			onFailure: ({ reason }) => TaskPageMessage.FailedAnswerAsk({ entry, reason }),
		}))))
}

export class GrantApps extends Command.Service<GrantApps>()("work/GrantApps", {
	args: { task: Schema.String, entry: Schema.String, allow: Schema.Boolean },
	success: TaskPageMessage,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, entry, allow }) =>
		work.grant(task, entry, allow).pipe(Effect.match({
			onSuccess: () => TaskPageMessage.SucceededGrantApps({ entry }),
			onFailure: ({ reason }) => TaskPageMessage.FailedGrantApps({ entry, reason }),
		}))))
}

export class ScheduleTask extends Command.Service<ScheduleTask>()("work/ScheduleTask", {
	args: { draft: ScheduleDraft, task: Schema.String },
	success: TaskPageMessage,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ draft, task }) =>
		work.schedule(draft, task).pipe(Effect.match({
			onSuccess: () => TaskPageMessage.SucceededScheduleTask(),
			onFailure: ({ reason }) => TaskPageMessage.FailedScheduleTask({ reason }),
		}))))
}

/** Fetches the file and hands it to the browser to save. */
export class DownloadFile extends Command.Service<DownloadFile>()("work/DownloadFile", {
	args: { deliverable: Schema.String },
	success: TaskPageMessage,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ deliverable }) =>
		work.download(deliverable).pipe(
			Effect.flatMap((file) => HtmlFiles.download(new File([file.text], file.name, { type: file.type }))),
			Effect.match({ onSuccess: () => TaskPageMessage.SucceededDownloadFile(), onFailure: ({ reason }) => TaskPageMessage.FailedDownloadFile({ reason }) }),
		)))
}

export class StopTask extends Command.Service<StopTask>()("work/StopTask", { args: { task: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task }) => work.stop(task)))
}
export class MarkTaskRead extends Command.Service<MarkTaskRead>()("work/MarkTaskRead", { args: { task: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task }) => work.markRead(task)))
}
export class SelectTab extends Command.Service<SelectTab>()("work/SelectTab", { args: { task: Schema.String, tab: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, tab }) => work.selectTab(task, tab)))
}
export class CloseTab extends Command.Service<CloseTab>()("work/CloseTab", { args: { task: Schema.String, tab: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, tab }) => work.closeTab(task, tab)))
}

const narrow = "@container task (max-width: 639px)"
const fine = "@media (hover: hover) and (pointer: fine)"
const coarse = "@media (pointer: coarse)"

const styles = stylex.create({
	root: { containerName: "task", containerType: "inline-size", display: "flex", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%" },
	main: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: 52, paddingInline: { default: space.lg, [narrow]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	titleBox: { display: "flex", alignItems: "center", gap: space.md, flexGrow: 1, minWidth: 0 },
	title: { margin: 0, minWidth: 0, fontSize: font.base, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	iconButton: {
		position: "relative", display: "grid", placeItems: "center", flexShrink: 0,
		width: density.control, height: density.control,
		padding: 0, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		color: { default: color.muted, [fine]: { default: color.muted, ":hover": color.fg } }, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "background-color, color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	on: { backgroundColor: { default: color.selected, [fine]: { default: color.selected, ":hover": color.selected } }, color: color.fg },
	live: { position: "absolute", top: 6, insetInlineEnd: 6, width: 7, height: 7, borderRadius: corner.pill, backgroundColor: color.info, boxShadow: `0 0 0 2px ${color.panel}` },
	stop: {
		display: "inline-flex", alignItems: "center", gap: space.sm, flexShrink: 0, height: { default: 30, [coarse]: density.control }, paddingInline: space.md,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control, backgroundColor: color.panel, color: color.fg,
		fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
	},
	stopMark: { width: 8, height: 8, borderRadius: `calc(${corner.tag} - 4px)`, backgroundColor: "currentColor" },
	thread: { display: "grid", flexGrow: 1, minHeight: 0 },
	composer: { flexShrink: 0, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box",
		paddingInline: { default: space.xxl, [narrow]: space.md }, paddingBottom: space.lg, paddingTop: space.xs },
	rail: { flexShrink: 0, width: 304, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.lg, boxSizing: "border-box",
		borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, backgroundColor: color.raised },
	pane: { display: "flex", flexDirection: "column", flexShrink: 0, width: "clamp(420px, 54%, 900px)", minHeight: 0,
		borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, backgroundColor: color.panel },
	// the agent is driving the browser: a dashed frame says so
	driving: { outlineWidth: 2, outlineStyle: "dashed", outlineColor: color.info, outlineOffset: -4 },
	drivingBar: { display: "flex", alignItems: "center", gap: space.md, flexShrink: 0, minHeight: 36, paddingInline: space.lg, color: color.info, fontSize: font.sm,
		backgroundColor: `color-mix(in srgb, ${color.info} 8%, ${color.panel})` },
	drivingText: { flexGrow: 1, minWidth: 0 },
	full: { flexGrow: 1, width: "auto", borderInlineStartWidth: 0 },
	sheetBody: { display: "flex", flexDirection: "column", height: "72dvh", minHeight: 0 },
	sheetRail: { overflowY: "auto", overscrollBehavior: "contain", paddingBottom: space.xl },
	loading: { padding: space.xl },
})

const TaskPageProps = Schema.Struct({
	task: Task,
	apps: Schema.Array(App),
	now: Schema.String,
	/** the sidebar's id: the header's menu button opens it on a phone */
	sidebarId: Schema.String,
})
type TaskPageProps = typeof TaskPageProps.Type

const Pane = Schema.Literals(["rail", "browser", "viewer"])
const TaskPageModel = Schema.Struct({
	wide: Schema.Boolean,
	/** what the end column shows: the rail, the browser, or a file */
	pane: Pane,
	/** the end column is shown, on a wide frame */
	paneOpen: Schema.Boolean,
	/** the file open in the viewer */
	viewing: Schema.NullOr(Schema.String),
	expanded: Schema.Boolean,
	sheetOpen: Schema.Boolean,
	rail: Schema.Array(Schema.Literals(["progress", "outputs", "context"])),
	runs: Schema.Record(Schema.String, Schema.Boolean),
	send: Schema.NullOr(Outcome),
	answers: Schema.Record(Schema.String, Outcome),
	seq: Schema.Number,
	scheduling: Schema.Boolean,
	scheduleSaving: Schema.Boolean,
	scheduleError: Schema.NullOr(Schema.String),
	notice: Schema.NullOr(Schema.String),
})
type TaskPageModel = typeof TaskPageModel.Type

const TaskAgent = Agent.contract({
	component: "TaskPage",
	message: TaskPageMessage,
	id: (props: TaskPageProps) => `work-task:${props.task.id}`,
	label: (_model: TaskPageModel, props: TaskPageProps) => props.task.title,
	snapshot: {
		schema: Schema.Struct({ task: Schema.String, state: Schema.String, pane: Schema.String, viewing: Schema.NullOr(Schema.String) }),
		from: (model, props) => ({ task: props.task.title, state: props.task.state, pane: model.pane, viewing: model.viewing }),
	},
	actions: {
		RequestedSend: { description: "Add a message to this task, as the person would" },
		ClickedPane: { description: "Show the rail (progress, outputs, context) or the agent's browser" },
		ClickedOpenFile: { description: "Open one of the task's files in the viewer, by its id" },
		ClickedSchedule: { description: "Open the form that makes this task recurring" },
		ClickedStop: { description: "Stop the agent while it works", enabled: (_model, props) => props.task.state === "working" },
	},
})

const send = ($: { readonly model: TaskPageModel; readonly props: TaskPageProps }, text: string, request?: string) => {
	const id = request ?? `send-${$.model.seq + 1}`
	return { id, run: SendFollowUp.make({ task: $.props.task.id, text, request: id }) }
}

const without = (all: Readonly<Record<string, Outcome>>, key: string) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key))

/** Opens an unread task at what came in since the person last wrote: the first entry after theirs. */
const firstUnread = (unread: boolean, entries: ReadonlyArray<{ readonly _tag: string; readonly id: string }>) => {
	const first = unread ? entries[entries.findLastIndex((e) => e._tag === "Person") + 1] : undefined
	return first === undefined ? {} : { unread: entryDomId(first.id), unreadLabel: "Jump to what's new" }
}

export const TaskPageNoDeps = Html.component({
	name: "TaskPage",
	props: TaskPageProps,
	model: TaskPageModel,
	message: TaskPageMessage,
	reads: { locale: localeSource },
	queries: { detail: { query: WatchTask, args: ({ props }) => ({ task: props.task.id }) } },
	restore: (model) => ({ ...model, send: null, answers: {}, sheetOpen: false, scheduling: false, scheduleSaving: false, scheduleError: null, notice: null }),
}).make({
	init: ($) => ({
		wide: true, pane: $.props.task.state === "working" ? "browser" : "rail", paneOpen: true, viewing: null, expanded: false, sheetOpen: false,
		rail: ["progress", "outputs", "context"], runs: {}, send: null, answers: {}, seq: 0,
		scheduling: false, scheduleSaving: false, scheduleError: null, notice: null,
	}),
	subscriptions: ($) => [
		TaskAgent($),
		// once it shows, so the task opens on what's new first
		$.props.task.unread && AsyncResult.isSuccess($.queries.detail) && Subscription.make("work-seen", $.props.task.id, () => Stream.make(TaskPageMessage.SawUnread())),
	],
	update: {
		SentComposer: ($, { text, request }) => {
			const { id, run } = send($, text, request)
			return $.evolve({ send: pending(id), seq: (n) => n + 1 }).run(run)
		},
		RequestedSend: ($, { text }) => {
			const { id, run } = send($, text)
			return $.evolve({ send: pending(id), seq: (n) => n + 1 }).run(run)
		},
		SucceededSendFollowUp: ($, { request }) => $.evolve({ send: accepted(request) }),
		FailedSendFollowUp: ($, { request, reason }) => $.evolve({ send: refused(request, reason) }),
		ChoseAsk: ($, { entry, choice }) => $.evolve({ answers: (all) => ({ ...all, [entry]: pending(choice) }) }).run(AnswerAsk.make({ task: $.props.task.id, entry, choice })),
		SucceededAnswerAsk: ($, { entry }) => $.evolve({ answers: (all) => without(all, entry) }),
		FailedAnswerAsk: ($, { entry, reason }) => $.evolve({ answers: (all) => ({ ...all, [entry]: refused(entry, reason) }) }),
		ClickedGrant: ($, { entry, allow }) => ($.model.answers[entry]?._tag === "Pending"
			? $.model
			: $.evolve({ answers: (all) => ({ ...all, [entry]: pending(entry) }) }).run(GrantApps.make({ task: $.props.task.id, entry, allow }))),
		SucceededGrantApps: ($, { entry }) => $.evolve({ answers: (all) => without(all, entry) }),
		FailedGrantApps: ($, { entry, reason }) => $.evolve({ answers: (all) => without(all, entry), notice: reason }),
		ToggledRun: ($, { entry, open }) => $.evolve({ runs: (all) => ({ ...all, [entry]: open }) }),
		ClickedOpenFile: ($, { deliverable }) => ($.model.viewing === deliverable && $.model.pane === "viewer" && $.model.paneOpen
			? $.model
			: $.evolve({ viewing: deliverable, pane: "viewer", paneOpen: true, sheetOpen: false })),
		ClickedDownload: ($, { deliverable }) => $.evolve({ notice: null }).run(DownloadFile.make({ deliverable })),
		SucceededDownloadFile: ($) => $.evolve({ notice: null }),
		FailedDownloadFile: ($, { reason }) => $.evolve({ notice: reason }),
		ToggledRailCard: ($, { card, open }) => $.evolve({ rail: (all) => (open ? [...all.filter((c) => c !== card), card] : all.filter((c) => c !== card)) }),
		ClickedPane: ($, { pane }) => {
			if (!$.model.wide) return $.evolve({ pane, sheetOpen: true })
			// the button for the pane that's showing hides the column
			const showing = $.model.paneOpen && $.model.pane === pane
			return $.evolve({ pane, paneOpen: !showing, expanded: false })
		},
		RequestedCloseViewer: ($) => $.evolve({ viewing: null, pane: "rail", expanded: false }),
		RequestedExpandViewer: ($, { expanded }) => $.evolve({ expanded }),
		RequestedCloseSheet: ($) => $.evolve({ sheetOpen: false }),
		PickedBrowserTab: ($, { tab }) => $.run(SelectTab.make({ task: $.props.task.id, tab })),
		ClosedBrowserTab: ($, { tab }) => $.run(CloseTab.make({ task: $.props.task.id, tab })),
		ClickedStop: ($) => $.run(StopTask.make({ task: $.props.task.id })),
		ClickedSchedule: ($) => $.evolve({ scheduling: true, scheduleError: null }),
		SubmittedScheduleForm: ($, { draft }) => ($.model.scheduleSaving
			? $.model
			: $.evolve({ scheduleSaving: true, scheduleError: null }).run(ScheduleTask.make({ draft, task: $.props.task.id }))),
		CancelledScheduleForm: ($) => $.evolve({ scheduling: false, scheduleError: null }),
		SucceededScheduleTask: ($) => $.evolve({ scheduling: false, scheduleSaving: false }),
		FailedScheduleTask: ($, { reason }) => $.evolve({ scheduleSaving: false, scheduleError: reason }),
		SawUnread: ($) => $.run(MarkTaskRead.make({ task: $.props.task.id })),
		ChangedWidth: ($, { wide }) => $.evolve({ wide, sheetOpen: false }),
		ClickedRetry: ($) => $.run(ReloadWork.make()),
	},
	view: (h, model) => {
		const { task, apps } = h.props
		const result = h.queries.detail
		const detail: TaskDetail | undefined = AsyncResult.isSuccess(result) ? result.value : undefined
		const working = task.state === "working" || detail?.running === true
		const file = detail?.deliverables.find((d) => d.id === model.viewing)
		const viewing = model.pane === "viewer" && file !== undefined
		// a file fills the page when expanded, and on a narrow frame
		const fileFills = viewing && (model.expanded || !model.wide)
		const showPane = model.wide && model.paneOpen && !fileFills
		const icon = (name: FrameIconName) => FrameIcon(h, name, 18)
		const headButton = (label: string, name: FrameIconName, message: TaskPageMessage, on: boolean, dot = false) =>
			h.button.attrs({ type: "button", "aria-label": label, title: label, "aria-pressed": model.wide ? `${on}` : undefined, ...sx(styles.iconButton, on && styles.on) })
				.on("click", message).children(icon(name), dot && h.span.attrs({ "aria-hidden": "true", ...sx(styles.live) }))
		const rail = (key: string) => detail === undefined
			? SkeletonList(h, { label: "Loading", shape: "rows", count: 3 })
			: WorkRail(h, {
				progress: detail.progress,
				outputs: detail.deliverables.map((d) => ({
					id: d.id, name: d.name, detail: `${deliverableKind(d.content)} · ${deliverableDetail(d.content, localeOf(h, undefined) ?? "en-US")}`,
					current: model.viewing === d.id && viewing, generating: d.generating === true, onOpen: TaskPageMessage.ClickedOpenFile({ deliverable: d.id }),
				})),
				context: {
					connectors: detail.context.apps.flatMap((id) => {
						const app = apps.find((a) => a.id === id)
						return app === undefined ? [] : [{ id, name: app.name, mark: app.mark, access: app.access === "always" ? "Allowed" : app.access === "never" ? "Never" : "Asks first" }]
					}),
					files: detail.context.files,
					...(detail.context.folder === undefined ? {} : { folder: detail.context.folder }),
				},
				open: model.rail,
				label: key === "sheet" ? "Progress, outputs and context" : "Task details",
				onToggle: (card: WorkRailCard, open) => TaskPageMessage.ToggledRailCard({ card, open }),
			})
		const browser = () => detail === undefined
			? SkeletonList(h, { label: "Loading", shape: "block" })
			: h.div.attrs(sx(styles.main, detail.running && styles.driving)).children(
				detail.running && h.div.attrs({ role: "status", ...sx(styles.drivingBar) }).children(
					FrameIcon(h, "globe", 15),
					h.span.attrs(sx(styles.drivingText)).children(`${agentName} is using the browser`),
					h.button.attrs({ type: "button", ...sx(styles.stop) }).on("click", TaskPageMessage.ClickedStop()).children("Take over"),
				),
				BrowserPanel(h, {
					label: `${agentName}'s browser`,
					tabs: detail.tabs.map(({ id, title, url, mark }) => ({ id, title, url, mark })),
					current: detail.active ?? undefined,
					onCurrentChange: (tab) => TaskPageMessage.PickedBrowserTab({ tab }),
					onClose: (tab) => TaskPageMessage.ClosedBrowserTab({ tab }),
					canBack: false, canForward: false,
					empty: "Pages the agent opens show here.",
					children: (() => {
						const tab = detail.tabs.find((t) => t.id === detail.active) ?? detail.tabs[0]
						return tab === undefined ? [] : [SamplePage(h, tab.page)]
					})(),
				}),
			)
		const viewer = () => file === undefined ? null : DeliverableViewer(h, {
			key: file.id,
			props: {
				id: file.id, name: file.name, content: file.content, expanded: fileFills, expandable: model.wide, agentId: `work-file:${file.id}`,
				...(file.changed === undefined ? {} : { changed: file.changed, initialPage: file.changed[0] ?? 0 }),
			},
			onEmit: {
				RequestedClose: () => TaskPageMessage.RequestedCloseViewer(),
				RequestedExpand: ({ expanded }) => (model.wide ? TaskPageMessage.RequestedExpandViewer({ expanded }) : TaskPageMessage.RequestedCloseViewer()),
				RequestedDownload: ({ id }) => TaskPageMessage.ClickedDownload({ deliverable: id }),
			},
		})
		const body = AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "TaskNotFound")
			? EmptyState(h, { heading: "h2", title: "This task isn't available", hint: "It may have been deleted." })
			: detail === undefined
				? h.div.attrs(sx(styles.loading)).children(QueryView(h, result, {
					label: "Loading the task",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading the task", shape: "rows", count: 4 }),
					copy: { Unreachable: "Couldn’t load this task." },
					retry: TaskPageMessage.ClickedRetry(),
					ready: () => null,
				}))
				: ConversationViewport(h, {
					key: task.id,
					props: { label: task.title, latest: detail.entries.findLast((e) => e._tag === "Person")?.id ?? "", ...firstUnread(task.unread, detail.entries) },
					slots: {
						content: Transcript(h, {
							task, detail, apps, viewing: viewing ? model.viewing : null, runs: model.runs, outcomes: model.answers,
							onRun: (entry, open) => TaskPageMessage.ToggledRun({ entry, open }),
							onOpenFile: (deliverable) => TaskPageMessage.ClickedOpenFile({ deliverable }),
							onDownload: (deliverable) => TaskPageMessage.ClickedDownload({ deliverable }),
							onAnswer: (entry, choice) => TaskPageMessage.ChoseAsk({ entry, choice }),
							onGrant: (entry, allow) => TaskPageMessage.ClickedGrant({ entry, allow }),
						}),
					},
				})
		const firstAsk = detail?.entries.find((e) => e._tag === "Person")
		return h.div.attrs(sx(styles.root)).onMount(TrackWidth({ at: 1080 }).pipe(Mount.map((wide) => TaskPageMessage.ChangedWidth({ wide })))).children(
			!fileFills && h.section.attrs({ "aria-label": task.title, ...sx(styles.main) }).children(
				h.header.attrs(sx(styles.head)).children(
					SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show tasks" }),
					h.div.attrs(sx(styles.titleBox)).children(
						h.h1.attrs(sx(styles.title)).children(task.title),
						TaskStateBadge(h, task.state),
					),
					working && h.button.attrs({ type: "button", ...sx(styles.stop) }).on("click", TaskPageMessage.ClickedStop()).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.stopMark) }), "Stop",
					),
					headButton("Make it recurring", "clock", TaskPageMessage.ClickedSchedule(), false),
					headButton("Browser", "globe", TaskPageMessage.ClickedPane({ pane: "browser" }), showPane && model.pane === "browser", working),
					headButton("Progress, outputs and context", "panel", TaskPageMessage.ClickedPane({ pane: "rail" }), showPane && model.pane === "rail"),
				),
				model.notice !== null && h.p.attrs({ role: "alert", ...sx(styles.drivingBar) }).children(model.notice),
				h.div.attrs(sx(styles.thread)).children(body),
				h.div.attrs(sx(styles.composer)).children(Composer(h, {
					key: task.id,
					props: {
						label: `Message ${agentName}`, placeholder: working ? "Add to the task; it reads it after this step" : "Ask for a change, or a follow-up",
						outcome: model.send, busy: working, agentId: `work-composer:${task.id}`, attachments: true,
					},
					onEmit: only({
						RequestedSend: ({ text, request }) => TaskPageMessage.SentComposer(request === undefined ? { text } : { text, request }),
						RequestedStop: () => TaskPageMessage.ClickedStop(),
					}),
				})),
			),
			showPane && (model.pane === "rail" || (model.pane === "viewer" && file === undefined))
				&& h.div.attrs(sx(styles.rail)).children(rail("panel")),
			showPane && model.pane === "browser" && h.aside.attrs({ "aria-label": `${agentName}'s browser`, ...sx(styles.pane) }).children(browser()),
			viewing && (showPane || fileFills) && h.div.attrs(sx(styles.pane, fileFills && styles.full)).children(viewer()),
			Sheet(h, {
				key: "work",
				open: !model.wide && model.sheetOpen,
				side: "bottom",
				title: model.pane === "browser" ? "Browser" : "Progress",
				onOpenChange: () => TaskPageMessage.RequestedCloseSheet(),
				children: !model.wide && model.sheetOpen
					? [h.div.attrs(sx(styles.sheetBody, model.pane !== "browser" && styles.sheetRail)).children(model.pane === "browser" ? browser() : rail("sheet"))]
					: [],
			}),
			Dialog(h, {
				key: "schedule",
				open: model.scheduling,
				title: "Make it recurring",
				description: `${agentName} runs it on its own and tells you what it did.`,
				onOpenChange: () => TaskPageMessage.CancelledScheduleForm(),
				children: model.scheduling ? [
					DialogBody(h, [ScheduleForm(h, {
						key: task.id,
						props: {
							initial: { title: task.title, instruction: firstAsk?._tag === "Person" ? firstAsk.text : task.title },
							saving: model.scheduleSaving, error: model.scheduleError, timeZone, today: h.props.now.slice(0, 10),
						},
						onEmit: { RequestedSubmit: ({ draft }) => TaskPageMessage.SubmittedScheduleForm({ draft }), RequestedCancel: () => TaskPageMessage.CancelledScheduleForm() },
					})]),
				] : [],
			}),
		)
	},
})

export const TaskPage = TaskPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(WatchTask.layer, SendFollowUp.layer, AnswerAsk.layer, GrantApps.layer, ScheduleTask.layer, DownloadFile.layer, StopTask.layer, MarkTaskRead.layer, SelectTab.layer, CloseTab.layer)
		.pipe(Layer.provide(WorkLive)),
))
