import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Schedule, ScheduleDraft, ScheduleRepeat } from "./domain/Schedule.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The schedule form's core, with no host: what it holds, what it checks, and the draft it hands over.
// The browser's form (./ScheduledTasks.ts) and the phone's (./native/ScheduleForm.ts) draw it.

export const ScheduleFormProps = /* @__PURE__ */ Schema.Struct({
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

export const ScheduleFormModel = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	instruction: Schema.String,
	repeat: ScheduleRepeat,
	day: Schema.Number,
	date: Schema.String,
	time: Schema.String,
	tried: Schema.Boolean,
})
export type ScheduleFormModel = typeof ScheduleFormModel.Type

export const ScheduleFormMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedTitle: { value: Schema.String },
	UpdatedInstruction: { value: Schema.String },
	PickedRepeat: { value: Schema.String },
	PickedDay: { value: Schema.String },
	UpdatedDate: { value: Schema.String },
	UpdatedTime: { value: Schema.String },
	SubmittedForm: {},
	ClickedCancel: {},
})

export const ScheduleFormEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedSubmit: { draft: ScheduleDraft },
	RequestedCancel: {},
})

/** How often, said as a choice. */
export const repeatLabels: Readonly<Record<ScheduleRepeat, string>> = { once: "Once", daily: "Every day", weekdays: "Every weekday", weekly: "Every week", monthly: "Every month" }

/** The schedule the form says now. */
export const scheduleOf = (model: ScheduleFormModel): Schedule => ({
	repeat: model.repeat,
	time: model.time,
	...(model.repeat === "weekly" ? { day: model.day } : model.repeat === "monthly" ? { day: Math.min(28, Math.max(1, model.day)) } : {}),
	...(model.repeat === "once" ? { date: model.date } : {}),
})

/** What's missing, by field: shown once the person has tried to submit. */
export const scheduleProblems = (model: ScheduleFormModel) => ({
	title: model.title.trim() === "" ? "Name it, so you can find it later." : undefined,
	instruction: model.instruction.trim() === "" ? "Say what to do each time." : undefined,
	date: model.repeat === "once" && !/^\d{4}-\d{2}-\d{2}$/u.test(model.date) ? "Pick a date." : undefined,
	time: !/^\d{2}:\d{2}$/u.test(model.time) ? "Pick a time." : undefined,
})

export const noProblems = { title: undefined, instruction: undefined, date: undefined, time: undefined } as const

const ScheduleFormDefinition = /* @__PURE__ */ Component.define({
	name: "ScheduleForm",
	props: ScheduleFormProps,
	model: ScheduleFormModel,
	message: ScheduleFormMessage,
	events: ScheduleFormEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
})

/** The form with no view: `Html.component(ScheduleFormLogic)` and `Native.component(ScheduleFormLogic)` draw it. */
export const ScheduleFormLogic = /* @__PURE__ */ ScheduleFormDefinition.logic({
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
			const found = scheduleProblems($.model)
			if (Object.values(found).some((p) => p !== undefined)) return $.evolve({ tried: true })
			return $.evolve({ tried: true }).emit(ScheduleFormEvents.RequestedSubmit({
				draft: { title: $.model.title.trim(), instruction: $.model.instruction.trim(), schedule: scheduleOf($.model) },
			}))
		},
		ClickedCancel: ($) => $.emit(ScheduleFormEvents.RequestedCancel()),
	},
})
