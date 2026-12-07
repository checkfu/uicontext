import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { deliverableKind, pageCount } from "../../../../domain/Deliverable.ts"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { Composer } from "../../../../native/Composer.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import type { App, Deliverable, Entry, TaskDetail } from "../../domain/Work.ts"
import { WatchOverview } from "../../queries/WatchOverview.ts"
import { WatchTask } from "../../queries/WatchTask.ts"
import { AnswerAsk, GrantApps, MarkTaskRead, SendFollowUp, StopTask } from "../commands.ts"

// One task on a phone, pushed over the list: your request, the job said back, each stretch of work
// folded into "Worked for 2m 30s", the file it made, its reply, and anything waiting on you: apps it
// wants to use, or an action with outside impact, answered here. A follow-up goes in the composer;
// while the task runs, its Stop stops it.

const TaskMessage = UiSchema.TaggedEnum({
	ToggledRun: { entry: Schema.String },
	PressedChoice: { entry: Schema.String, choice: Schema.String },
	PressedGrant: { entry: Schema.String, allow: Schema.Boolean },
	Answered: { entry: Schema.String },
	Refused: { entry: Schema.String, reason: Schema.String },
	Sent: { text: Schema.String },
	PressedStop: {},
})

const TaskModel = Schema.Struct({
	/** runs the person opened or folded, by entry id */
	runs: Schema.Record(Schema.String, Schema.Boolean),
	/** answers on their way, or refused with a reason, by entry id */
	answering: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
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
	field: { gap: 2 },
	fieldLabel: { ...t.type.meta, color: t.color.faint },
	fieldValue: { ...t.type.body, color: t.color.fg },
	choices: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	answer: { ...t.type.meta, color: t.color.muted },
	refusal: { ...t.type.meta, color: t.color.danger },
	file: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	event: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	composer: { paddingHorizontal: t.space.md, paddingBottom: t.space.md, paddingTop: t.space.xs, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	loading: { padding: t.space.xl, gap: t.space.lg },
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
	init: ($) => $.set({ runs: {}, answering: {} }).run(MarkTaskRead.make({ task: $.props.task })),
	update: {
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
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.detail
		if (AsyncResult.isInitial(result)) {
			return h.view.style(s.screen).children(h.view.style(s.loading).children(Skeleton(h, { lines: 3 }), Skeleton(h, { shape: "rect", height: 120 })))
		}
		if (!AsyncResult.isSuccess(result)) {
			const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "TaskNotFound")
			return h.view.style(s.screen).children(
				EmptyState(h, missing ? { title: "This task doesn't exist", hint: "It may have been deleted, or the link is mistyped." } : { title: "Couldn't load this task", hint: "Check your connection and go back." }),
			)
		}
		const detail: TaskDetail = result.value
		const overview = AsyncResult.isSuccess(h.queries.overview) ? h.queries.overview.value : undefined
		const apps: ReadonlyArray<App> = overview?.apps ?? []
		const state = overview?.tasks.find((t) => t.id === h.props.task)?.state
		const running = detail.running || state === "planning" || state === "working"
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
							.prop("accessibilityState", { expanded: open })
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
					const answered = e.state._tag === "Answered" ? e.state : undefined
					const choice = answered === undefined ? undefined : e.choices.find((c) => c.id === answered.choice)
					return h.view.key(e.id).style(s.card).prop("testID", `ask-${e.id}`).children(
						h.text.style(s.cardTitle).prop("role", "heading").children(e.title),
						...e.fields.map((f, i) => h.view.key(`f${i}`).style(s.field).children(
							h.text.style(s.fieldLabel).children(f.label),
							h.text.style(s.fieldValue).prop("selectable", true).prop("numberOfLines", f.kind === "long" ? 8 : 3).children(f.value),
						)),
						e.state._tag === "Pending"
							? h.view.style(s.choices).children(e.choices.map((c) =>
								h.view.key(c.id).children(Button(h, {
									label: c.label,
									...(c.primary === true ? { tone: "primary" as const } : { emphasis: "outline" as const }),
									busy: c.primary === true && busy(e.id),
									disabled: busy(e.id),
									onPress: TaskMessage.PressedChoice({ entry: e.id, choice: c.id }),
								})),
							))
							: h.text.style(s.answer).prop("accessibilityLiveRegion", "polite").children(
								answered !== undefined ? `${choice?.answered ?? choice?.label ?? answered.choice} · ${answered.actor.name} · ${since(answered.at, h.props.now)}`
								: e.state._tag === "Expired" ? "Expired" : e.state._tag === "Retired" ? e.state.reason : "",
							),
						refusal(e.id),
					)
				}
				case "Scheduled":
					return h.view.key(e.id).style(s.event).prop("accessible", true).prop("accessibilityLabel", `Created scheduled task: ${e.title}, ${e.sentence}`).children(
						Icon(h, "clock", { size: 16, color: theme.color.faint }),
						h.text.style({ ...s.cardMeta, flex: 1 }).children(`Created scheduled task: ${e.title} · ${e.sentence}`),
					)
			}
		}

		return h.view.style(s.screen).children(
			h.scroll.style(s.list).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(detail.entries.map(entry)),
			h.view.style(s.composer).children(
				refusal("follow-up"),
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
