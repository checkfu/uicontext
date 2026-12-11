import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { contract } from "./agent/Agent.ts"
import { noProblems, repeatLabels, scheduleOf, ScheduleFormEvents, ScheduleFormLogic, ScheduleFormMessage, type ScheduleFormModel, ScheduleFormProps, scheduleProblems } from "./ScheduledTasks.core.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { relativeTime } from "./domain/Time.ts"
import { Schedule, ScheduleDraft, ScheduledTask, ScheduleRepeat, formatClock, nextRun, ordinal, scheduleSentence, scheduleShort, weekdays } from "./domain/Schedule.ts"
import { FormField, Input, Select, Textarea } from "./FormControls.ts"
import { Switch } from "./Switch.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, leading, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { given, labels, localeOf, timeZoneOf } from "./Locale.ts"
import { scheduledTasksLabels } from "./locale/en/scheduledTasks.ts"

const { t } = labels(scheduledTasksLabels)

// Scheduled Tasks: work an agent does on its own, on a schedule, written as plain sentences.
//
// - `Schedule` is the data: once on a date, every day, every weekday, every week on a day, or every
//   month on a date, at a time in the reader's time zone. `scheduleSentence` says it ("Every Friday
//   at 9:00 AM"), `scheduleShort` labels it ("Weekly"), and `nextRun` finds the next time it runs.
// - `ScheduledTaskCard`: one scheduled task: its label, title and instruction, when it last ran and
//   runs next, a switch to pause it, Run now and Delete.
// - `ScheduleForm`: make one: what to do, how often, when. It says the schedule back as a sentence
//   while you choose, and hands over a `ScheduleDraft` on submit.
//
//   ScheduledTaskCard(h, { task, now, timeZone, onPause: (on) => ..., onRunNow: ..., onDelete: ... })
//   ScheduleForm(h, { props: { initial: { title, instruction } }, onEmit: { RequestedSubmit: ({ draft }) => ..., RequestedCancel: () => ... } })

export { Schedule, ScheduleDraft, ScheduledTask, ScheduleRepeat, formatClock, nextRun, scheduleSentence, scheduleShort }
export { ScheduleFormEvents, ScheduleFormLogic, ScheduleFormMessage, ScheduleFormProps }

const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	card: {
		display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0, padding: space.xl, borderRadius: `calc(${corner.card} + 4px)`,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel,
	},
	paused: { backgroundColor: color.raised },
	top: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	label: { flexGrow: 1, margin: 0, color: color.muted, fontSize: font.meta, fontWeight: weight.medium },
	labelPaused: { color: color.faint },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: tracking.title, lineHeight: leading.label, overflowWrap: "anywhere" },
	instruction: { margin: 0, color: color.muted, fontSize: font.base, lineHeight: leading.body, overflowWrap: "anywhere",
		display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" },
	foot: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md, marginTop: space.sm, paddingTop: space.md,
		borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	when: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	sentence: { color: color.fg },
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
	danger: { color: { default: color.danger, [fine]: { default: color.danger, ":hover": color.danger } } },
	// form
	form: { display: "flex", flexDirection: "column", gap: space.xl, minWidth: 0 },
	row: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))", gap: space.lg },
	preview: { display: "flex", alignItems: "center", gap: space.md, margin: 0, paddingBlock: space.md, paddingInline: space.lg, borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.raised, color: color.fg, fontSize: font.sm },
	previewIcon: { display: "grid", color: color.muted },
	formActions: { display: "flex", justifyContent: "flex-end", gap: space.sm },
})

const Svg = <M>(h: Html.H<M>, d: string, size = 16) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8",
		"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).children(h.path.attr("d", d))
const clock = "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2"

export interface ScheduledTaskCardOptions<M> {
	readonly task: ScheduledTask
	/** ISO 8601: the app's clock, for "Ran 36m ago" and the next run */
	readonly now: string
	readonly timeZone?: string | undefined
	readonly locale?: string | undefined
	/** the switch: true asks to pause it */
	readonly onPause: (paused: boolean) => M
	readonly onRunNow?: M | undefined
	readonly onDelete?: M | undefined
	/** a Run now is on its way */
	readonly running?: boolean | undefined
	readonly style?: Style | undefined
}

/** One scheduled task as a card: label, title, instruction, last and next run, pause, Run now, Delete. */
export const ScheduledTaskCard = <M>(h: Html.H<M>, options: ScheduledTaskCardOptions<M>) => {
	const { task, now } = options
	const format = { locale: localeOf(h, options.locale) ?? "en-US", ...given("timeZone", timeZoneOf(h, options.timeZone)) }
	const next = task.paused ? undefined : nextRun(task.schedule, now, timeZoneOf(h, options.timeZone) ?? "UTC")
	const last = task.lastRun === undefined ? "Hasn't run yet" : `Ran ${relativeTime(task.lastRun, now, format)}`
	const upcoming = task.paused ? "Paused" : next === undefined ? "Won't run again" : `Next ${relativeTime(next, now, format)}`
	return h.article.attrs({ "aria-label": task.title, ...sx(styles.card, task.paused && styles.paused, options.style) }).children(
		h.div.attrs(sx(styles.top)).children(
			h.p.attrs(sx(styles.label, task.paused && styles.labelPaused)).children(scheduleShort(task.schedule)),
			Switch(h, { key: `pause-${task.id}`, checked: !task.paused, size: "sm", ariaLabel: `Run ${task.title} on its schedule`, onToggle: (on) => options.onPause(!on) }),
		),
		h.h3.attrs(sx(styles.title)).children(task.title),
		h.p.attrs(sx(styles.instruction)).children(task.instruction),
		h.div.attrs(sx(styles.foot)).children(
			h.span.attrs(sx(styles.when)).children(
				h.span.attrs(sx(styles.sentence)).children(scheduleSentence(task.schedule, format.locale)),
				h.span.children(`${last} · ${upcoming}`),
			),
			h.span.attrs(sx(styles.actions)).children(
				options.onRunNow !== undefined && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
					.disabled(options.running === true).on("click", options.onRunNow).children(ButtonLabel(h, options.running === true, t(h, "scheduledTasks.runNow"), t(h, "scheduledTasks.starting"))),
				options.onDelete !== undefined && h.button.attrs({ type: "button", "aria-label": t(h, "scheduledTasks.deleteTitle", { title: task.title }), title: t(h, "scheduledTasks.delete"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: styles.danger })) })
					.on("click", options.onDelete).children(Svg(h, "M4 7h16M9.5 7V4.5h5V7M6.5 7l.9 13h9.2l.9-13M10 11v5m4-5v5", 15)),
			),
		),
	)
}

// ---------------------------------------------------------------------------
// Form
// ---------------------------------------------------------------------------

const ScheduleFormAgent = contract({
	component: "ScheduleForm",
	message: ScheduleFormMessage,
	id: () => "schedule-form",
	label: () => "New scheduled task",
	snapshot: {
		schema: Schema.Struct({ title: Schema.String, instruction: Schema.String, schedule: Schema.String }),
		from: (model: ScheduleFormModel) => ({ title: model.title, instruction: model.instruction, schedule: scheduleSentence(scheduleOf(model)) }),
	},
	actions: {
		UpdatedTitle: { description: "Set the scheduled task's name" },
		UpdatedInstruction: { description: "Set what the agent does each time" },
		PickedRepeat: { description: "How often: once, daily, weekdays, weekly or monthly" },
		PickedDay: { description: "Weekly: the weekday, 0 for Sunday; monthly: the date, 1 to 28" },
		UpdatedDate: { description: "Once: the date, YYYY-MM-DD" },
		UpdatedTime: { description: "The time, HH:MM, 24-hour" },
		SubmittedForm: { description: "Schedule it" },
	},
})

export const ScheduleForm = /* @__PURE__ */ Html.component(ScheduleFormLogic).make({
	subscriptions: ($) => [ScheduleFormAgent($)],
	view: (h, model) => {
		const shown = model.tried ? scheduleProblems(model) : noProblems
		const saving = h.props.saving === true
		const error = (field: string | undefined) => (field === undefined ? {} : { error: field })
		return h.form.attrs({ "aria-label": t(h, "scheduledTasks.scheduledTask"), novalidate: "", ...sx(styles.form) }).on("submit", () => ScheduleFormMessage.SubmittedForm()).children(
			FormField(h, { id: "schedule-title", label: t(h, "scheduledTasks.name"), required: true, ...error(shown.title) }, (attrs) =>
				Input(h, { invalid: shown.title !== undefined }).attrs({ ...attrs, autocomplete: "off", placeholder: t(h, "scheduledTasks.weeklyPipelineReview") })
					.value(model.title).on("input", ({ value }) => ScheduleFormMessage.UpdatedTitle({ value }))),
			FormField(h, { id: "schedule-instruction", label: t(h, "scheduledTasks.whatToDoEach"), required: true, ...error(shown.instruction) }, (attrs) =>
				Textarea(h, { invalid: shown.instruction !== undefined }).attrs({ ...attrs, rows: "4", placeholder: t(h, "scheduledTasks.everyFridayRefreshThe") })
					.value(model.instruction).on("input", ({ value }) => ScheduleFormMessage.UpdatedInstruction({ value }))),
			h.div.attrs(sx(styles.row)).children(
				FormField(h, { id: "schedule-repeat", label: t(h, "scheduledTasks.repeats") }, (attrs) =>
					Select(h).attrs(attrs).value(model.repeat).on("change", ({ value }) => ScheduleFormMessage.PickedRepeat({ value })).children(
						(["once", "daily", "weekdays", "weekly", "monthly"] as const).map((r) => h.option.key(r).attrs({ value: r }).children(repeatLabels[r])),
					)),
				model.repeat === "weekly" && FormField(h, { id: "schedule-weekday", label: t(h, "scheduledTasks.on") }, (attrs) =>
					Select(h).attrs(attrs).value(String(model.day)).on("change", ({ value }) => ScheduleFormMessage.PickedDay({ value })).children(
						weekdays.map((d, i) => h.option.key(d).attrs({ value: String(i) }).children(d)),
					)),
				model.repeat === "monthly" && FormField(h, { id: "schedule-date-of-month", label: t(h, "scheduledTasks.onThe") }, (attrs) =>
					Select(h).attrs(attrs).value(String(model.day)).on("change", ({ value }) => ScheduleFormMessage.PickedDay({ value })).children(
						Array.from({ length: 28 }, (_, i) => h.option.key(`d${i + 1}`).attrs({ value: String(i + 1) }).children(ordinal(i + 1))),
					)),
				model.repeat === "once" && FormField(h, { id: "schedule-date", label: t(h, "scheduledTasks.date"), ...error(shown.date) }, (attrs) =>
					Input(h, { invalid: shown.date !== undefined }).attrs({ ...attrs, type: "date", ...(h.props.today === undefined ? {} : { min: h.props.today }) })
						.value(model.date).on("input", ({ value }) => ScheduleFormMessage.UpdatedDate({ value }))),
				FormField(h, { id: "schedule-time", label: t(h, "scheduledTasks.at"), ...error(shown.time), ...given("description", timeZoneOf(h, h.props.timeZone)?.replaceAll("_", " ")) }, (attrs) =>
					Input(h, { invalid: shown.time !== undefined }).attrs({ ...attrs, type: "time", step: "300" })
						.value(model.time).on("input", ({ value }) => ScheduleFormMessage.UpdatedTime({ value }))),
			),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.preview) }).children(
				h.span.attrs(sx(styles.previewIcon)).children(Svg(h, clock)),
				scheduleSentence(scheduleOf(model)),
			),
			h.props.error != null && h.p.attrs({ role: "alert", ...sx(styles.instruction, styles.danger) }).children(h.props.error),
			h.div.attrs(sx(styles.formActions)).children(
				h.button.attrs({ type: "button", ...sx(...buttonStyle({ emphasis: "ghost" })) }).on("click", ScheduleFormMessage.ClickedCancel()).children(t(h, "scheduledTasks.cancel")),
				h.button.attrs({ type: "submit", "aria-disabled": saving ? "true" : undefined, ...sx(...buttonStyle({ tone: "primary" })) }).children(ButtonLabel(h, saving, (h.props.submitLabel ?? t(h, "scheduledTasks.schedule")), t(h, "scheduledTasks.scheduling"))),
			),
		)
	},
})
