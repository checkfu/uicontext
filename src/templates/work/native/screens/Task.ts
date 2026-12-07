import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { deliverableKind, pageCount } from "../../../../domain/Deliverable.ts"
import { only } from "../../../../Emit.ts"
import { Approval } from "../../../../native/Approval.ts"
import { Button } from "../../../../native/Button.ts"
import { Composer } from "../../../../native/Composer.ts"
import { ScheduleForm } from "../../../../native/ScheduleForm.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { ScheduleDraft } from "../../../../domain/Schedule.ts"
import { isoDay } from "../../../../domain/Time.ts"
import { timeZone } from "../../../shared/clock.ts"
import { Icon } from "../../../../native/Icon.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { agentName, type App, type Deliverable, type Entry, type TaskDetail } from "../../domain/Work.ts"
import { WatchOverview } from "../../queries/WatchOverview.ts"
import { WatchTask } from "../../queries/WatchTask.ts"
import { ReloadWork } from "../../queries/ReloadWork.ts"
import { AnswerAsk, CreateSchedule, GrantApps, MarkTaskRead, SendFollowUp, StopTask } from "../../writes.ts"
import { a11yState } from "../../../../native/AccessibilityState.ts"

// One task on a phone, pushed over the list: your request, the job said back, each stretch of work
// folded into "Worked for 2m 30s", the file it made, its reply, and anything waiting on you: apps it
// wants to use, or an action with outside impact, answered here. A follow-up goes in the composer;
// while the task runs, its Stop stops it.

const TaskMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	ToggledRun: { entry: Schema.String },
	PressedChoice: { entry: Schema.String, choice: Schema.String },
	PressedGrant: { entry: Schema.String, allow: Schema.Boolean },
	Answered: { entry: Schema.String },
	Refused: { entry: Schema.String, reason: Schema.String },
	Sent: { text: Schema.String },
	PressedStop: {},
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
})

/** "45s", "2m 30s", "1h 4m". */
const worked = (seconds: number) => {
	const s = Math.max(0, Math.round(seconds))
	if (s < 60) return `${s}s`
	const m = Math.floor(s / 60)
	if (m < 60) return s % 60 === 0 ? `${m}m` : `${m}m ${s % 60}s`
	return m % 60 === 0 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 60)}h ${m % 60}m`
}

const fileDetail = (file: Deliverable) => {
	const n = file.content._tag === "Sheet" ? file.content.sheets.length : pageCount(file.content)
	const unit = file.content._tag === "Slides" ? "slide" : file.content._tag === "Document" ? "page" : "sheet"
	return `${deliverableKind(file.content)} · ${n} ${unit}${n === 1 ? "" : "s"}`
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
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	cardTitle: { ...t.type.cardTitle, color: t.color.fg },
	cardMeta: { ...t.type.meta, color: t.color.muted },
	choices: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	answer: { ...t.type.meta, color: t.color.muted },
	refusal: { ...t.type.meta, color: t.color.danger },
	file: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	event: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	repeat: { alignItems: "flex-start", paddingTop: t.space.md },
	composer: { paddingHorizontal: t.space.md, paddingBottom: t.space.md, paddingTop: t.space.xs, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

export const TaskScreen = Native.component({
	name: "WorkTask",
	props: Schema.Struct({ task: Schema.String, now: Schema.String }),
	model: TaskModel,
	message: TaskMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: WatchTask, args: ({ props }) => ({ task: props.task }) },
		overview: { query: WatchOverview, args: () => ({}) },
	},
}).make({
	init: ($) => $.set({ runs: {}, answering: {}, repeating: false, saving: false, repeatError: null }).run(MarkTaskRead.make({ task: $.props.task })),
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
					return file === undefined ? null : h.view.key(e.id).style({ ...s.card, ...s.file }).prop("accessible", true).prop("accessibilityLabel", `${file.name}, ${fileDetail(file)}${file.generating === true ? ", being made" : ""}`).children(
						Icon(h, "doc", { size: 20, color: theme.color.muted }),
						h.view.style({ flex: 1, minWidth: 0 }).children(
							h.text.style(s.cardTitle).prop("numberOfLines", 1).children(file.name),
							h.text.style(s.cardMeta).children(file.generating === true ? "Making it…" : fileDetail(file)),
						),
					)
				}
				case "Permission": {
					const names = e.apps.map((id) => apps.find((a) => a.id === id)?.name ?? id)
					return h.view.key(e.id).style(s.card).children(
						h.text.style(s.cardTitle).prop("role", "heading").children(`Use ${names.join(", ")}?`),
						e.state === "pending"
							? h.view.style(s.choices).children(
								Button(h, { label: "Allow", tone: "primary", busy: busy(e.id), onPress: TaskMessage.PressedGrant({ entry: e.id, allow: true }) }),
								Button(h, { label: "Don't allow", emphasis: "outline", disabled: busy(e.id), onPress: TaskMessage.PressedGrant({ entry: e.id, allow: false }) }),
							)
							: h.text.style(s.answer).children(e.state === "allowed" ? "Allowed for this task" : "Not allowed"),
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

		return h.view.style(s.screen).children(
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
		)
	},
})
