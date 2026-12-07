import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { nextRun, type ScheduledTask, scheduleSentence } from "../../../../domain/Schedule.ts"
import { Button } from "../../../../native/Button.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { Switch } from "../../../../native/Switch.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { since, timeZone } from "../../../shared/clock.ts"
import { WatchOverview } from "../../queries/WatchOverview.ts"
import { WorkRoute } from "../../routes.ts"
import { DeleteSchedule, PauseSchedule, RunSchedule } from "../../writes.ts"

// Scheduled tasks on a phone: what Work runs on its own, each with its schedule said as a sentence,
// when it runs next, a switch to pause it, Run now (which opens the task it starts) and Delete,
// confirmed first. New ones are made from a task in the browser for now.

const ScheduledMessage = UiSchema.TaggedEnum({
	ToggledOn: { id: Schema.String, on: Schema.Boolean },
	PressedRun: { id: Schema.String },
	Started: { task: Schema.String },
	FailedRun: { reason: Schema.String },
	PressedDelete: { id: Schema.String },
	CancelledDelete: {},
	ConfirmedDelete: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg },
	intro: { ...t.type.body, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	paused: { backgroundColor: t.color.raised },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	title: { ...t.type.cardTitle, color: t.color.fg, flex: 1 },
	sentence: { ...t.type.body, color: t.color.fg },
	instruction: { ...t.type.body, color: t.color.muted },
	when: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	actions: { flexDirection: "row", gap: t.space.sm, marginTop: t.space.sm },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

export const ScheduledScreen = Native.component({
	name: "WorkScheduled",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ deleting: Schema.NullOr(Schema.String), error: Schema.NullOr(Schema.String) }),
	message: ScheduledMessage,
	reads: { theme: themeSource },
	queries: { overview: { query: WatchOverview, args: () => ({}) } },
}).make({
	init: () => ({ deleting: null, error: null }),
	update: {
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
		ConfirmedDelete: ($) => ($.model.deleting === null ? $.model : $.evolve({ deleting: null }).run(DeleteSchedule.make({ id: $.model.deleting }))),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.overview
		const { now } = h.props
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

		const body = AsyncResult.isInitial(result)
			? h.view.style(s.loading).children([0, 1].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 120 }))))
			: !AsyncResult.isSuccess(result)
				? EmptyState(h, { title: "Couldn't load your scheduled tasks", hint: "Check your connection and try again." })
				: scheduled.length === 0
					? EmptyState(h, { title: "Nothing scheduled", hint: "Make a task recurring by asking it to repeat." })
					: h.scroll.style(s.screen).contentContainerStyle(s.content).children(
						h.text.key("intro").style(s.intro).children("Work runs these on their own and tells you what it did."),
						model.error !== null && h.text.key("error").style(s.error).prop("accessibilityLiveRegion", "polite").children(model.error),
						...scheduled.map(card),
					)

		return h.view.style(s.screen).children(
			body,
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
