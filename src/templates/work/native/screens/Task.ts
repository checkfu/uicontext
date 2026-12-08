import { Modal } from "@effect/ui-native/kit/Modal"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Approval } from "../../../../native/Approval.ts"
import { Button } from "../../../../native/Button.ts"
import { Composer } from "../../../../native/Composer.ts"
import { DeliverableCard, DeliverableViewer } from "../../../../native/Deliverable.ts"
import { PermissionRequest } from "../../../../native/PermissionSheet.ts"
import { ScheduleForm } from "../../../../native/ScheduleForm.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { ScheduleDraft } from "../../../../domain/Schedule.ts"
import { isoDay } from "../../../../domain/Time.ts"
import { timeZone } from "../../../shared/clock.ts"
import { Icon } from "../../../../native/Icon.ts"
import { layoutOf, layoutSource } from "../../../../native/Layout.ts"
import { WorkRail, type WorkRailCard } from "../../../../native/WorkRail.ts"
import { deliverableDetail } from "../../../../native/Deliverable.ts"
import { deliverableKind } from "../../../../domain/Deliverable.ts"
import { localeSource } from "../../../../locale/key.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { agentName, type App, type Entry, type TaskDetail } from "../../domain/Work.ts"
import { WatchOverview } from "../../queries/WatchOverview.ts"
import { WatchTask } from "../../queries/WatchTask.ts"
import { ReloadWork } from "../../queries/ReloadWork.ts"
import { AnswerAsk, CreateSchedule, GrantApps, MarkTaskRead, SendFollowUp, StopTask } from "../../writes.ts"
import { a11yState } from "../../../../native/AccessibilityState.ts"

// One task on a phone, pushed over the list: your request, the job said back, each stretch of work
// folded into "Worked for 2m 30s", the file it made (a tap opens it across the screen), its reply, and
// anything waiting on you: apps it wants to use, or an action with outside impact, answered here. A
// follow-up goes in the composer; while the task runs, its Stop stops it. A strip on top says where
// the plan stands and opens the rail (progress, outputs, context) in a sheet; a wide tablet shows the
// rail beside the conversation.

const TaskMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	ToggledRun: { entry: Schema.String },
	PressedChoice: { entry: Schema.String, choice: Schema.String },
	PressedGrant: { entry: Schema.String, allow: Schema.Boolean },
	Answered: { entry: Schema.String },
	Refused: { entry: Schema.String, reason: Schema.String },
	Sent: { text: Schema.String },
	PressedStop: {},
	OpenedFile: { deliverable: Schema.NullOr(Schema.String) },
	OpenedRail: { open: Schema.Boolean },
	ToggledRailCard: { card: Schema.Literals(["progress", "outputs", "context"]), open: Schema.Boolean },
	OpenedRepeat: { open: Schema.Boolean },
	SubmittedRepeat: { draft: ScheduleDraft },
	Scheduled: { title: Schema.String },
	FailedRepeat: { reason: Schema.String },
})

const TaskModel = Schema.Struct({
	/** runs the person opened or folded, by entry id */
	runs: Schema.Record(Schema.String, Schema.Boolean),
	/** answers on their way, or refused with a reason, by entry id */
	answering: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
	/** the Repeat sheet: open, saving, and why the last save failed */
	repeating: Schema.Boolean,
	saving: Schema.Boolean,
	repeatError: Schema.NullOr(Schema.String),
	/** the file open in the viewer */
	viewing: Schema.NullOr(Schema.String),
	/** the rail's sheet, on a phone */
	railOpen: Schema.Boolean,
	/** the rail's cards shown open */
	rail: Schema.Array(Schema.Literals(["progress", "outputs", "context"])),
})

/** "45s", "2m 30s", "1h 4m". */
const worked = (seconds: number) => {
	const s = Math.max(0, Math.round(seconds))
	if (s < 60) return `${s}s`
	const m = Math.floor(s / 60)
	if (m < 60) return s % 60 === 0 ? `${m}m` : `${m}m ${s % 60}s`
	return m % 60 === 0 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 60)}h ${m % 60}m`
}

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	list: { flex: 1 },
	content: { padding: t.space.xl, gap: t.space.xl },
	mine: { alignSelf: "flex-end", maxWidth: "85%", backgroundColor: t.color.selected, borderRadius: t.corner.card, paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	command: { ...t.type.meta, color: t.color.faint, alignSelf: "flex-end" },
	text: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	run: { gap: t.space.sm },
	runHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control },
	runLabel: { ...t.type.control, color: t.color.muted },
	receipt: { flexDirection: "row", gap: t.space.sm, paddingStart: t.space.md },
	receiptText: { ...t.type.body, color: t.color.muted, flex: 1 },
	problem: { color: t.color.warning },
	cardMeta: { ...t.type.meta, color: t.color.muted },
	refusal: { ...t.type.meta, color: t.color.danger },
	viewer: { flex: 1, backgroundColor: t.color.panel },
	event: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	repeat: { alignItems: "flex-start", paddingTop: t.space.md },
	body: { flex: 1, flexDirection: "row" },
	conversation: { flex: 1, minWidth: 0 },
	side: { width: 304, borderStartWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app },
	sideContent: { padding: t.space.lg },
	strip: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, paddingHorizontal: t.space.xl, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	stripPressed: { backgroundColor: t.color.hover },
	stripNow: { ...t.type.control, color: t.color.fg, flex: 1, minWidth: 0 },
	stripMeta: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	composer: { paddingHorizontal: t.space.md, paddingBottom: t.space.md, paddingTop: t.space.xs, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

export const TaskScreen = Native.component({
	name: "WorkTask",
	props: Schema.Struct({ task: Schema.String, now: Schema.String }),
	model: TaskModel,
	message: TaskMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: {
		detail: { query: WatchTask, args: ({ props }) => ({ task: props.task }) },
		overview: { query: WatchOverview, args: () => ({}) },
	},
}).make({
	init: ($) => $.set({ runs: {}, answering: {}, repeating: false, saving: false, repeatError: null, viewing: null, railOpen: false, rail: ["progress", "outputs", "context"] }).run(MarkTaskRead.make({ task: $.props.task })),
	update: {
		PressedRetry: ($) => $.run(ReloadWork.make()),
		ToggledRun: ($, { entry }) => $.evolve({ runs: (runs) => ({ ...runs, [entry]: !(runs[entry] ?? false) }) }),
		PressedChoice: ($, { entry, choice }) =>
			$.evolve({ answering: (a) => ({ ...a, [entry]: null }) }).run(AnswerAsk.make({ task: $.props.task, entry, choice }).pipe(Command.match({
				onSuccess: () => TaskMessage.Answered({ entry }),
				onFailure: (e) => TaskMessage.Refused({ entry, reason: e.reason }),
			}))),
		PressedGrant: ($, { entry, allow }) =>
			$.evolve({ answering: (a) => ({ ...a, [entry]: null }) }).run(GrantApps.make({ task: $.props.task, entry, allow }).pipe(Command.match({
				onSuccess: () => TaskMessage.Answered({ entry }),
				onFailure: (e) => TaskMessage.Refused({ entry, reason: e.reason }),
			}))),
		// the live task has the answer now
		Answered: ($, { entry }) => $.evolve({ answering: (a) => Object.fromEntries(Object.entries(a).filter(([id]) => id !== entry)) }),
		Refused: ($, { entry, reason }) => $.evolve({ answering: (a) => ({ ...a, [entry]: reason }) }),
		Sent: ($, { text }) =>
			$.run(SendFollowUp.make({ task: $.props.task, text }).pipe(Command.match({
				onSuccess: () => TaskMessage.Answered({ entry: "follow-up" }),
				onFailure: (e) => TaskMessage.Refused({ entry: "follow-up", reason: e.reason }),
			}))),
		PressedStop: ($) => $.run(StopTask.make({ task: $.props.task })),
		// a file opened from the rail's sheet takes the sheet's place
		OpenedFile: ($, { deliverable }) => $.evolve({ viewing: deliverable, railOpen: (open) => open && deliverable === null }),
		OpenedRail: ($, { open }) => $.evolve({ railOpen: open }),
		ToggledRailCard: ($, { card, open }) => $.evolve({ rail: (all) => (open ? [...all.filter((c) => c !== card), card] : all.filter((c) => c !== card)) }),
		OpenedRepeat: ($, { open }) => $.evolve({ repeating: open, repeatError: null }),
		SubmittedRepeat: ($, { draft }) =>
			$.model.saving ? $.model : $.evolve({ saving: true, repeatError: null }).run(CreateSchedule.make({ draft, from: $.props.task }).pipe(Command.match({
				onSuccess: (task) => TaskMessage.Scheduled({ title: task.title }),
				onFailure: ({ reason }) => TaskMessage.FailedRepeat({ reason }),
			}))),
		Scheduled: ($, { title }) =>
			$.evolve({ repeating: false, saving: false }).send(ToastProvider, showToast({ id: `scheduled:${title}`, title: `Scheduled ${title}`, variant: "success" })),
		FailedRepeat: ($, { reason }) => $.evolve({ saving: false, repeatError: reason }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the task", fill: true, retry: TaskMessage.PressedRetry(), copy: { TaskNotFound: { sentence: "This task doesn't exist.", nextStep: "It may have been deleted, or the link is mistyped." } }, ready: () => null }),
			)
		}
		const detail: TaskDetail = result.value
		const overview = AsyncResult.isSuccess(h.queries.overview) ? h.queries.overview.value : undefined
		const apps: ReadonlyArray<App> = overview?.apps ?? []
		const state = overview?.tasks.find((t) => t.id === h.props.task)?.state
		const running = detail.running || state === "planning" || state === "working"
		const task = overview?.tasks.find((t) => t.id === h.props.task)
		const scheduledFrom = task?.scheduled
		const firstAsk = detail.entries.find((e) => e._tag === "Person")?.text
		const refusal = (id: string) => {
			const reason = model.answering[id]
			return reason !== undefined && reason !== null && h.text.style(s.refusal).prop("accessibilityLiveRegion", "polite").children(reason)
		}
		const busy = (id: string) => model.answering[id] === null

		const entry = (e: Entry) => {
			switch (e._tag) {
				case "Person":
					return h.view.key(e.id).style({ gap: theme.space.xs }).children(
						e.command !== undefined && h.text.style(s.command).children(`/${e.command}`),
						h.view.style(s.mine).children(h.text.style(s.text).prop("selectable", true).children(e.text)),
					)
				case "Plan":
				case "Reply":
					return h.text.key(e.id).style(s.text).prop("selectable", true).children(e.text)
				case "Run": {
					const open = model.runs[e.id] ?? e.running
					const label = e.running ? `Working · ${worked(e.seconds)}` : `Worked for ${worked(e.seconds)}`
					return h.view.key(e.id).style(s.run).children(
						Pressable(h, { onPress: TaskMessage.ToggledRun({ entry: e.id }) })
							.style(s.runHead)
							.prop("role", "button")
							.prop("accessibilityLabel", `${label}, ${e.receipts.length} steps`)
							.prop("accessibilityState", a11yState({ expanded: open }))
							.children(
								h.text.style(s.runLabel).children(label),
								Icon(h, "chevronDown", { size: 14, color: theme.color.muted }),
							),
						open && e.current !== undefined && h.text.style(s.receiptText).children(e.current),
						...(open ? e.receipts.map((r) => h.view.key(r.id).style(s.receipt).children(
							h.text.style({ ...s.receiptText, ...(r.problem === undefined ? {} : s.problem) }).children(r.problem === undefined ? r.text : `${r.text}: ${r.problem}`),
						)) : []),
					)
				}
				case "Output": {
					const file = detail.deliverables.find((d) => d.id === e.deliverable)
					return file === undefined ? null : h.view.key(e.id).children(DeliverableCard(h, {
						name: file.name, content: file.content, generating: file.generating === true, open: model.viewing === file.id,
						onOpen: TaskMessage.OpenedFile({ deliverable: file.id }), testID: `file-${file.id}`,
					}))
				}
				case "Permission": {
					const asked = e.apps.map((id) => {
						const app = apps.find((a) => a.id === id)
						return app === undefined
							? { id, name: id, mark: { letter: id.slice(0, 1).toUpperCase(), tone: "gray" as const }, scope: "full" as const }
							: { id, name: app.name, mark: app.mark, scope: app.scope, ...(app.warning === undefined ? {} : { warning: app.warning }) }
					})
					return h.view.key(e.id).style({ gap: theme.space.sm }).children(
						PermissionRequest(h, {
							agent: agentName, apps: asked, state: e.state, answering: busy(e.id), testID: `grant-${e.id}`,
							note: "You'll be asked again next task. Change this for good in Permissions.",
							onAllow: TaskMessage.PressedGrant({ entry: e.id, allow: true }),
							onDeny: TaskMessage.PressedGrant({ entry: e.id, allow: false }),
						}),
						refusal(e.id),
					)
				}
				case "Ask": {
					const reason = model.answering[e.id]
					return h.view.key(e.id).children(Approval(h, {
						key: e.id,
						props: {
							id: e.id, title: e.title, fields: e.fields, digest: e.id, actor: { id: "work", name: agentName, kind: "agent" }, choices: e.choices,
							...(e.tool === undefined ? {} : { tool: e.tool }),
							can: ["answer"], state: e.state,
							outcome: reason === undefined ? null : reason === null ? { _tag: "Pending", request: e.id } : { _tag: "Refused", request: e.id, reason },
						},
						onEmit: only({ RequestedPick: ({ choice }) => TaskMessage.PressedChoice({ entry: e.id, choice }) }),
					}))
				}
				case "Scheduled":
					return h.view.key(e.id).style(s.event).prop("accessible", true).prop("accessibilityLabel", `Created scheduled task: ${e.title}, ${e.sentence}`).children(
						Icon(h, "clock", { size: 16, color: theme.color.faint }),
						h.text.style({ ...s.cardMeta, flex: 1 }).children(`Created scheduled task: ${e.title} · ${e.sentence}`),
					)
			}
		}

		const file = detail.deliverables.find((d) => d.id === model.viewing)
		const viewer = file === undefined
			? null
			: Modal(h, { onRequestClose: () => TaskMessage.OpenedFile({ deliverable: null }), animationType: "slide", statusBarTranslucent: true }).key(`viewer-${file.id}`).children(
				SafeArea(h).style(s.viewer).prop("accessibilityViewIsModal", true).children(
					DeliverableViewer(h, {
						key: file.id,
						props: { id: file.id, name: file.name, content: file.content },
						onEmit: { RequestedClose: () => TaskMessage.OpenedFile({ deliverable: null }) },
					}),
				),
			)

		const locale = h.reads.locale?.locale
		const rail = () => WorkRail(h, {
			progress: detail.progress,
			outputs: detail.deliverables.map((d) => ({
				id: d.id, name: d.name, detail: `${deliverableKind(d.content)} · ${deliverableDetail(h, d.content, locale)}`,
				current: model.viewing === d.id, generating: d.generating === true, onOpen: TaskMessage.OpenedFile({ deliverable: d.id }),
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
			label: "Task details",
			onToggle: (card: WorkRailCard, open) => TaskMessage.ToggledRailCard({ card, open }),
		})
		const beside = layoutOf(h).size === "expanded"
		// where the plan stands, in one line: the step it's on, else the last one done
		const done = detail.progress.filter((p) => p.status === "done").length
		const now = detail.progress.find((p) => p.status === "in-progress") ?? detail.progress.findLast((p) => p.status === "done")
		const files = detail.deliverables.length
		const stripMeta = [detail.progress.length > 0 ? `${done} of ${detail.progress.length}` : undefined, files > 0 ? (files === 1 ? "1 file" : `${files} files`) : undefined].filter((x) => x !== undefined).join(" · ")
		const strip = !beside && Pressable(h, { onPress: TaskMessage.OpenedRail({ open: true }), props: { ...pressFeedback(s.stripPressed) } })
			.style(s.strip)
			.prop("role", "button")
			.prop("accessibilityLabel", ["Progress", now?.label, stripMeta].filter((x) => x !== undefined && x !== "").join(", "))
			.prop("testID", `task-rail-${h.props.task}`)
			.children(
				Icon(h, "panel", { size: 16, color: theme.color.muted }),
				h.text.style(s.stripNow).prop("numberOfLines", 1).children(now?.label ?? "Progress"),
				stripMeta !== "" && h.text.style(s.stripMeta).children(stripMeta),
				Icon(h, "forward", { size: 14, color: theme.color.faint }),
			)

		return h.view.style(s.screen).children(
			viewer,
			strip,
			!beside && h.view.children(Sheet(h, {
				key: "rail",
				open: model.railOpen,
				size: "lg",
				title: "Task details",
				onOpenChange: (open) => TaskMessage.OpenedRail({ open }),
				children: rail(),
			})),
			h.view.style(s.body).children(
				h.view.style(s.conversation).children(
					h.scroll.style(s.list).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
						...detail.entries.map(entry),
						// a task that came from a schedule already repeats
						scheduledFrom === undefined && h.view.key("repeat").style(s.repeat).children(
							Button(h, { label: "Repeat on a schedule", size: "sm", emphasis: "ghost", icon: Icon(h, "clock", { size: 16, color: theme.color.muted }), onPress: TaskMessage.OpenedRepeat({ open: true }), testID: "task-repeat" }),
						),
					),
					h.view.style(s.composer).children(
						refusal("follow-up"),
						h.view.children(Sheet(h, {
							key: "repeat",
							open: model.repeating,
							title: "Repeat on a schedule",
							onOpenChange: (open) => TaskMessage.OpenedRepeat({ open }),
							children: ScheduleForm(h, {
								key: "form",
								props: {
									initial: { title: task?.title ?? "", instruction: firstAsk ?? task?.title ?? "" },
									saving: model.saving,
									error: model.repeatError,
									timeZone,
									today: isoDay(h.props.now, timeZone).slice(0, 10),
								},
								onEmit: { RequestedSubmit: ({ draft }) => TaskMessage.SubmittedRepeat({ draft }), RequestedCancel: () => TaskMessage.OpenedRepeat({ open: false }) },
							}),
						})),
						Composer(h, {
							key: "composer",
							props: { label: "Reply", placeholder: "Ask for a change or a follow-up", running },
							onEmit: only({
								RequestedSend: ({ text }) => TaskMessage.Sent({ text }),
								RequestedStop: () => TaskMessage.PressedStop(),
							}),
						}),
					),
				),
				beside && h.scroll.style(s.side).contentContainerStyle(s.sideContent).children(rail()),
			),
		)
	},
})
