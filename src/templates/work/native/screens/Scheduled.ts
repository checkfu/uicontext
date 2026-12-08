import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { nextRun, ScheduleDraft, type ScheduledTask, scheduleSentence } from "../../../../domain/Schedule.ts"
import { Button } from "../../../../native/Button.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { ScheduleForm } from "../../../../native/ScheduleForm.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { Switch } from "../../../../native/Switch.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { isoDay } from "../../../../domain/Time.ts"
import { since, timeZone } from "../../../shared/clock.ts"
import { WatchOverview } from "../../queries/WatchOverview.ts"
import { WorkRoute } from "../../routes.ts"
import { ReloadWork } from "../../queries/ReloadWork.ts"
import { CreateSchedule, DeleteSchedule, PauseSchedule, RunSchedule } from "../../writes.ts"

// Scheduled tasks on a phone: what Work runs on its own, each with its schedule said as a sentence,
// when it runs next, a switch to pause it, Run now (which opens the task it starts) and Delete,
// confirmed first. New makes one from what to do and when.

const ScheduledMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	ToggledOn: { id: Schema.String, on: Schema.Boolean },
	PressedRun: { id: Schema.String },
	Started: { task: Schema.String },
	FailedRun: { reason: Schema.String },
	PressedDelete: { id: Schema.String },
	CancelledDelete: {},
	ConfirmedDelete: {},
	OpenedNew: { open: Schema.Boolean },
	SubmittedNew: { draft: ScheduleDraft },
	Created: { title: Schema.String },
	FailedCreate: { reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl },
	column: { gap: t.space.lg },
	// under a large title, which brings its own inset
	titled: { paddingHorizontal: 0, paddingTop: 0 },
	titledColumn: { paddingHorizontal: t.space.xl },
	intro: { ...t.type.body, color: t.color.muted, flexShrink: 1 },
	head: { gap: t.space.md, alignItems: "flex-start" },
	error: { ...t.type.meta, color: t.color.danger },
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	paused: { backgroundColor: t.color.raised },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	title: { ...t.type.cardTitle, color: t.color.fg, flex: 1 },
	sentence: { ...t.type.body, color: t.color.fg },
	instruction: { ...t.type.body, color: t.color.muted },
	when: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	actions: { flexDirection: "row", gap: t.space.sm, marginTop: t.space.sm },
} as const))

export const ScheduledScreen = Native.component({
	name: "WorkScheduled",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		deleting: Schema.NullOr(Schema.String),
		error: Schema.NullOr(Schema.String),
		creating: Schema.Boolean,
		saving: Schema.Boolean,
		createError: Schema.NullOr(Schema.String),
	}),
	message: ScheduledMessage,
	reads: { theme: themeSource },
	queries: { overview: { query: WatchOverview, args: () => ({}) } },
}).make({
	init: () => ({ deleting: null, error: null, creating: false, saving: false, createError: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadWork.make()),
		ToggledOn: ($, { id, on }) => $.run(PauseSchedule.make({ id, paused: !on })),
		PressedRun: ($, { id }) =>
			$.evolve({ error: null }).run(RunSchedule.make({ id }).pipe(Command.match({
				onSuccess: (task) => ScheduledMessage.Started({ task: task.id }),
				onFailure: (e) => ScheduledMessage.FailedRun({ reason: e.reason }),
			}))),
		Started: ($, { task }) => $.run(Router.push(WorkRoute, WorkRoute.Task({ params: { task } })).pipe(Command.asNoop)),
		FailedRun: ($, { reason }) => $.evolve({ error: reason }),
		PressedDelete: ($, { id }) => $.evolve({ deleting: id }),
		CancelledDelete: ($) => $.evolve({ deleting: null }),
		OpenedNew: ($, { open }) => $.evolve({ creating: open, createError: null }),
		SubmittedNew: ($, { draft }) =>
			$.model.saving ? $.model : $.evolve({ saving: true, createError: null }).run(CreateSchedule.make({ draft, from: null }).pipe(Command.match({
				onSuccess: (task) => ScheduledMessage.Created({ title: task.title }),
				onFailure: ({ reason }) => ScheduledMessage.FailedCreate({ reason }),
			}))),
		Created: ($, { title }) =>
			$.evolve({ creating: false, saving: false }).send(ToastProvider, showToast({ id: `scheduled:${title}`, title: `Scheduled ${title}`, variant: "success" })),
		FailedCreate: ($, { reason }) => $.evolve({ saving: false, createError: reason }),
		ConfirmedDelete: ($) => ($.model.deleting === null ? $.model : $.evolve({ deleting: null }).run(DeleteSchedule.make({ id: $.model.deleting }))),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.overview
		const { now, page } = h.props
		const titled = drawsLargeTitle(h, page)
		const scheduled = AsyncResult.isSuccess(result) ? result.value.scheduled : []
		const deleting = scheduled.find((t) => t.id === model.deleting)

		const card = (task: ScheduledTask) => {
			const next = nextRun(task.schedule, now, timeZone)
			const last = task.lastRun === undefined ? "Hasn't run yet" : `Ran ${since(task.lastRun, now)}`
			const upcoming = task.paused ? "Paused" : next === undefined ? "Won't run again" : `Next ${since(next, now)}`
			return h.view.key(task.id).style({ ...s.card, ...(task.paused ? s.paused : {}) }).prop("testID", `scheduled-${task.id}`).children(
				h.view.style(s.top).children(
					h.text.style(s.title).prop("role", "heading").children(task.title),
					Switch(h, { checked: !task.paused, ariaLabel: `Run ${task.title} on schedule`, onToggle: (on) => ScheduledMessage.ToggledOn({ id: task.id, on }) }),
				),
				h.text.style(s.sentence).children(scheduleSentence(task.schedule)),
				h.text.style(s.instruction).prop("numberOfLines", 4).children(task.instruction),
				h.text.style(s.when).children(`${last} · ${upcoming}`),
				h.view.style(s.actions).children(
					Button(h, { label: "Run now", size: "sm", emphasis: "outline", onPress: ScheduledMessage.PressedRun({ id: task.id }) }),
					Button(h, { label: "Delete", size: "sm", emphasis: "ghost", tone: "danger", onPress: ScheduledMessage.PressedDelete({ id: task.id }) }),
				),
			)
		}

		const newButton = Button(h, { label: "New scheduled task", size: "sm", tone: "accent", onPress: ScheduledMessage.OpenedNew({ open: true }), testID: "schedule-new" })
		const body = !AsyncResult.isSuccess(result)
			? QueryView(h, result, { label: "Loading scheduled tasks", retry: ScheduledMessage.PressedRetry(), ready: () => null })
			: scheduled.length === 0
				? EmptyState(h, { title: "Nothing scheduled", hint: "Work can do something on its own, on a schedule.", actions: newButton })
				: h.scroll.style(s.screen).contentContainerStyle({ ...s.content, ...(titled ? s.titled : {}) }).pipe(pageScroll(h, page)).children(
					LargeTitle(h, page),
					h.view.style({ ...s.column, ...(titled ? s.titledColumn : {}) }).children(
						h.view.key("intro").style(s.head).children(
							h.text.style(s.intro).children("Work runs these on their own and tells you what it did."),
							newButton,
						),
						model.error !== null && h.text.key("error").style(s.error).prop("accessibilityLiveRegion", "polite").children(model.error),
						...scheduled.map(card),
					),
				)

		return h.view.style(s.screen).children(
			// loading and empty have no scroll: the title waits above them
			!(AsyncResult.isSuccess(result) && scheduled.length > 0) && LargeTitle(h, page),
			body,
			h.view.children(Sheet(h, {
				key: "new",
				open: model.creating,
				title: "New scheduled task",
				onOpenChange: (open) => ScheduledMessage.OpenedNew({ open }),
				children: ScheduleForm(h, {
					key: "form",
					props: { saving: model.saving, error: model.createError, timeZone, today: isoDay(now, timeZone).slice(0, 10) },
					onEmit: { RequestedSubmit: ({ draft }) => ScheduledMessage.SubmittedNew({ draft }), RequestedCancel: () => ScheduledMessage.OpenedNew({ open: false }) },
				}),
			})),
			ConfirmDialog(h, {
				open: deleting !== undefined,
				title: `Delete ${deleting?.title ?? "this scheduled task"}?`,
				description: "It stops running. Tasks it already started stay.",
				confirmLabel: "Delete",
				onCancel: ScheduledMessage.CancelledDelete(),
				onConfirm: ScheduledMessage.ConfirmedDelete(),
			}),
		)
	},
})
