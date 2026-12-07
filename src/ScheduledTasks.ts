import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { contract } from "./agent/Agent.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { relativeTime } from "./domain/Time.ts"
import { FormField, Input, Select, Textarea } from "./FormControls.ts"
import { Switch } from "./Switch.ts"
import { type Style, sx } from "./Sx.ts"
import { choice, color, corner, font, space, stroke } from "./tokens.stylex.ts"
import { given, labels, localeOf, localeSource, timeZoneOf } from "./Locale.ts"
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

export const ScheduleRepeat = Schema.Literals(["once", "daily", "weekdays", "weekly", "monthly"])
export type ScheduleRepeat = typeof ScheduleRepeat.Type

export const Schedule = Schema.Struct({
	repeat: ScheduleRepeat,
	/** "HH:MM", 24-hour, in the reader's time zone */
	time: Schema.String,
	/** weekly: the weekday, 0 for Sunday; monthly: the date, 1 to 28 */
	day: Schema.optional(Schema.Number),
	/** once: the date, "YYYY-MM-DD" */
	date: Schema.optional(Schema.String),
})
export type Schedule = typeof Schedule.Type

export const ScheduledTask = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** what the agent does each time, in the person's words */
	instruction: Schema.String,
	schedule: Schedule,
	paused: Schema.Boolean,
	/** ISO 8601: when it last ran */
	lastRun: Schema.optional(Schema.String),
})
export type ScheduledTask = typeof ScheduledTask.Type

export const ScheduleDraft = Schema.Struct({ title: Schema.String, instruction: Schema.String, schedule: Schedule })
export type ScheduleDraft = typeof ScheduleDraft.Type

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const

const ordinal = (n: number) => {
	const rule = new Intl.PluralRules("en-US", { type: "ordinal" }).select(n)
	return `${n}${{ one: "st", two: "nd", few: "rd", other: "th", zero: "th", many: "th" }[rule]}`
}

/** "9:00 AM" from "09:00". */
export const formatClock = (time: string, locale = "en-US") => {
	const [hours, minutes] = time.split(":").map(Number)
	if (hours === undefined || minutes === undefined || Number.isNaN(hours) || Number.isNaN(minutes)) return time
	return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2000, 0, 1, hours, minutes)))
}

const formatDate = (date: string, locale = "en-US") => {
	const [y, m, d] = date.split("-").map(Number)
	if (y === undefined || m === undefined || d === undefined) return date
	return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)))
}

/** The schedule as a sentence: "Every Friday at 9:00 AM", "Once, Dec 8 at 8:00 AM". */
export const scheduleSentence = (schedule: Schedule, locale = "en-US") => {
	const at = `at ${formatClock(schedule.time, locale)}`
	switch (schedule.repeat) {
		case "once": return `Once, ${schedule.date === undefined ? "date not set" : formatDate(schedule.date, locale)} ${at}`
		case "daily": return `Every day ${at}`
		case "weekdays": return `Every weekday ${at}`
		case "weekly": return `Every ${weekdays[schedule.day ?? 1] ?? "Monday"} ${at}`
		case "monthly": return `On the ${ordinal(schedule.day ?? 1)} of every month ${at}`
	}
}

/** The schedule as a label: "Once", "Daily", "Weekdays", "Weekly", "Monthly". */
export const scheduleShort = (schedule: Schedule) =>
	({ once: "Once", daily: "Daily", weekdays: "Weekdays", weekly: "Weekly", monthly: "Monthly" })[schedule.repeat]

/** The wall-clock parts of an instant in a time zone. */
const wall = (ms: number, timeZone: string) => {
	const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", weekday: "short" })
		.formatToParts(new Date(ms))
	const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ""
	return { year: Number(get("year")), month: Number(get("month")), day: Number(get("day")), hour: Number(get("hour")), minute: Number(get("minute")), weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")) }
}

/** The instant a wall-clock time happens in a time zone. */
const instant = (year: number, month: number, day: number, hour: number, minute: number, timeZone: string) => {
	const guess = Date.UTC(year, month - 1, day, hour, minute)
	const seen = wall(guess, timeZone)
	const offset = Date.UTC(seen.year, seen.month - 1, seen.day, seen.hour, seen.minute) - guess
	return guess - offset
}

/** When the schedule runs next after `now`, as ISO 8601, or undefined when it won't (a past date). */
export const nextRun = (schedule: Schedule, now: string, timeZone = "UTC"): string | undefined => {
	const from = Date.parse(now)
	if (Number.isNaN(from)) return undefined
	const [hour = 9, minute = 0] = schedule.time.split(":").map(Number)
	if (schedule.repeat === "once") {
		const [y, m, d] = (schedule.date ?? "").split("-").map(Number)
		if (y === undefined || m === undefined || d === undefined || Number.isNaN(y)) return undefined
		const at = instant(y, m, d, hour, minute, timeZone)
		return at > from ? new Date(at).toISOString() : undefined
	}
	const today = wall(from, timeZone)
	for (let offset = 0; offset < 62; offset++) {
		const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset))
		const weekday = day.getUTCDay()
		const date = day.getUTCDate()
		const fits = schedule.repeat === "daily"
			|| (schedule.repeat === "weekdays" && weekday >= 1 && weekday <= 5)
			|| (schedule.repeat === "weekly" && weekday === (schedule.day ?? 1))
			|| (schedule.repeat === "monthly" && date === (schedule.day ?? 1))
		if (!fits) continue
		const at = instant(day.getUTCFullYear(), day.getUTCMonth() + 1, date, hour, minute, timeZone)
		if (at > from) return new Date(at).toISOString()
	}
	return undefined
}

const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	card: {
		display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0, padding: space.xl, borderRadius: `calc(${corner.card} + 4px)`,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel,
	},
	paused: { backgroundColor: color.raised },
	top: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	label: { flexGrow: 1, margin: 0, color: choice.blue, fontSize: font.xs, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" },
	labelPaused: { color: color.faint },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em", lineHeight: 1.3, overflowWrap: "anywhere" },
	instruction: { margin: 0, color: color.muted, fontSize: font.base, lineHeight: 1.55, overflowWrap: "anywhere",
		display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" },
	foot: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md, marginTop: space.sm, paddingTop: space.md,
		borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	when: { display: "flex", flexDirection: "column", gap: 2, flexGrow: 1, minWidth: 0 },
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
	readonly timeZone?: string
	readonly locale?: string
	/** the switch: true asks to pause it */
	readonly onPause: (paused: boolean) => M
	readonly onRunNow?: M
	readonly onDelete?: M
	/** a Run now is on its way */
	readonly running?: boolean
	readonly style?: Style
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

export const ScheduleFormProps = Schema.Struct({
	/** what the form starts with: a task's title and instruction when it's made recurring. Read once, as it mounts. */
	initial: Schema.optional(Schema.Struct({
		title: Schema.optional(Schema.String),
		instruction: Schema.optional(Schema.String),
		schedule: Schema.optional(Schedule),
	})),
	/** the submit button's text; "Schedule" by default */
	submitLabel: Schema.optional(Schema.String),
	/** the app is saving it: the form waits */
	saving: Schema.optional(Schema.Boolean),
	/** why the last save failed, from the app */
	error: Schema.optional(Schema.NullOr(Schema.String)),
	/** the reader's time zone, said under the time */
	timeZone: Schema.optional(Schema.String),
	/** "YYYY-MM-DD": today, the default for Once */
	today: Schema.optional(Schema.String),
})
export type ScheduleFormProps = typeof ScheduleFormProps.Type

const ScheduleFormModel = Schema.Struct({
	title: Schema.String,
	instruction: Schema.String,
	repeat: ScheduleRepeat,
	day: Schema.Number,
	date: Schema.String,
	time: Schema.String,
	tried: Schema.Boolean,
})
type ScheduleFormModel = typeof ScheduleFormModel.Type

export const ScheduleFormMessage = UiSchema.TaggedEnum({
	UpdatedTitle: { value: Schema.String },
	UpdatedInstruction: { value: Schema.String },
	PickedRepeat: { value: Schema.String },
	PickedDay: { value: Schema.String },
	UpdatedDate: { value: Schema.String },
	UpdatedTime: { value: Schema.String },
	SubmittedForm: {},
	ClickedCancel: {},
})

export const ScheduleFormEvents = UiSchema.TaggedEnum({
	RequestedSubmit: { draft: ScheduleDraft },
	RequestedCancel: {},
})

const scheduleOf = (model: ScheduleFormModel): Schedule => ({
	repeat: model.repeat,
	time: model.time,
	...(model.repeat === "weekly" ? { day: model.day } : model.repeat === "monthly" ? { day: Math.min(28, Math.max(1, model.day)) } : {}),
	...(model.repeat === "once" ? { date: model.date } : {}),
})

const problems = (model: ScheduleFormModel) => ({
	title: model.title.trim() === "" ? "Name it, so you can find it later." : undefined,
	instruction: model.instruction.trim() === "" ? "Say what to do each time." : undefined,
	date: model.repeat === "once" && !/^\d{4}-\d{2}-\d{2}$/u.test(model.date) ? "Pick a date." : undefined,
	time: !/^\d{2}:\d{2}$/u.test(model.time) ? "Pick a time." : undefined,
})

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

export const ScheduleForm = Html.component({
	name: "ScheduleForm",
	props: ScheduleFormProps,
	model: ScheduleFormModel,
	message: ScheduleFormMessage,
	events: ScheduleFormEvents,
	reads: { locale: localeSource },
}).make({
	init: ($) => {
		const initial = $.props.initial
		const schedule = initial?.schedule
		return {
			title: initial?.title ?? "",
			instruction: initial?.instruction ?? "",
			repeat: schedule?.repeat ?? "weekly",
			day: schedule?.day ?? 1,
			date: schedule?.date ?? $.props.today ?? "",
			time: schedule?.time ?? "09:00",
			tried: false,
		}
	},
	subscriptions: ($) => [ScheduleFormAgent($)],
	update: {
		UpdatedTitle: ($, { value }) => $.evolve({ title: value }),
		UpdatedInstruction: ($, { value }) => $.evolve({ instruction: value }),
		PickedRepeat: ($, { value }) => (Schema.is(ScheduleRepeat)(value)
			? $.evolve({ repeat: value, day: (day) => (value === "weekly" ? Math.min(6, day) : value === "monthly" ? Math.max(1, Math.min(28, day)) : day) })
			: $.model),
		PickedDay: ($, { value }) => (Number.isInteger(Number(value)) ? $.evolve({ day: Number(value) }) : $.model),
		UpdatedDate: ($, { value }) => $.evolve({ date: value }),
		UpdatedTime: ($, { value }) => $.evolve({ time: value }),
		SubmittedForm: ($) => {
			if ($.props.saving === true) return $.model
			const found = problems($.model)
			if (Object.values(found).some((p) => p !== undefined)) return $.evolve({ tried: true })
			return $.evolve({ tried: true }).emit(ScheduleFormEvents.RequestedSubmit({
				draft: { title: $.model.title.trim(), instruction: $.model.instruction.trim(), schedule: scheduleOf($.model) },
			}))
		},
		ClickedCancel: ($) => $.emit(ScheduleFormEvents.RequestedCancel()),
	},
	view: (h, model) => {
		const shown = model.tried ? problems(model) : { title: undefined, instruction: undefined, date: undefined, time: undefined }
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
						(["once", "daily", "weekdays", "weekly", "monthly"] as const).map((r) => h.option.key(r).attrs({ value: r }).children(
							{ once: "Once", daily: "Every day", weekdays: "Every weekday", weekly: "Every week", monthly: "Every month" }[r],
						)),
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
