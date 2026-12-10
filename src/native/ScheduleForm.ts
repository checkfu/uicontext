import * as Native from "@effect/ui-native/Native"
import type { IsoDate, IsoTime } from "../dates/DateMath.ts"
import { ordinal, scheduleSentence, weekdays } from "../domain/Schedule.ts"
import { labels } from "../locale/labels.ts"
import { scheduledTasksLabels } from "../locale/en/scheduledTasks.ts"
import { noProblems, repeatLabels, scheduleOf, ScheduleFormLogic, ScheduleFormMessage, scheduleProblems } from "../ScheduledTasks.core.ts"
import { Button } from "./Button.ts"
import { DatePicker } from "./DatePicker.ts"
import { Combobox } from "./Picker.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"
import { TimePicker } from "./TimePicker.ts"

export { ScheduleFormEvents, ScheduleFormLogic, ScheduleFormMessage, ScheduleFormProps } from "../ScheduledTasks.core.ts"

const { t } = labels(scheduledTasksLabels)

type ScheduleFormMessage = typeof ScheduleFormMessage.Type

// Schedule Form on a phone: what to do, how often and when, as the browser's (../ScheduledTasks.core.ts).
// It says the schedule back as a sentence while you choose, and hands over a `ScheduleDraft` on submit.
//
//   ScheduleForm(h, { props: { initial: { title, instruction }, today }, onEmit: { RequestedSubmit: ({ draft }) => ..., RequestedCancel: () => ... } })

const styles = themed((t) => ({
	form: { gap: t.space.lg },
	field: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	// a choice drawn as a field, outlined like the time under it
	control: { minHeight: t.density.control, justifyContent: "center", borderWidth: t.stroke.control, borderColor: t.color.controlLine, borderRadius: t.corner.control, backgroundColor: t.color.panel },
	row: { flexDirection: "row", gap: t.space.md },
	half: { flex: 1, minWidth: 0 },
	sentence: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	zone: { ...t.type.meta, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	actions: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
} as const))

const noGlyph = { _tag: "Text", text: "" } as const
const repeats = (["once", "daily", "weekdays", "weekly", "monthly"] as const).map((value) => ({ value, label: repeatLabels[value], glyph: noGlyph }))
const days = weekdays.map((d, i) => ({ value: String(i), label: d, glyph: noGlyph }))
const dates = Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: ordinal(i + 1), glyph: noGlyph }))

export const ScheduleForm = Native.component(ScheduleFormLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const props = h.props
		const shown = model.tried ? scheduleProblems(model) : noProblems
		const saving = props.saving === true
		const labeled = <R>(label: string, child: Native.NoTextInput<ScheduleFormMessage, R>) =>
			h.view.style(s.field).children(h.text.style(s.label).prop("importantForAccessibility", "no").children(label), child)
		const pick = (key: string, name: string, options: ReadonlyArray<{ readonly value: string; readonly label: string; readonly glyph: typeof noGlyph }>, selected: string, onPick: (value: string) => ScheduleFormMessage) =>
			labeled(name, h.view.style(s.control).children(Combobox(h, { key, props: { name, options, selected, empty: { value: "", label: name, glyph: noGlyph } }, onEmit: { RequestedChange: ({ value }) => onPick(value) } })))
		return h.view.style(s.form).prop("accessibilityLabel", t(h, "scheduledTasks.scheduledTask")).children(
			TextField(h, {
				key: "title",
				label: t(h, "scheduledTasks.name"),
				required: true,
				value: model.title,
				placeholder: t(h, "scheduledTasks.weeklyPipelineReview"),
				onChange: (value) => ScheduleFormMessage.UpdatedTitle({ value }),
				...(shown.title === undefined ? {} : { error: shown.title }),
				testID: "schedule-title",
			}),
			TextField(h, {
				key: "instruction",
				label: t(h, "scheduledTasks.whatToDoEach"),
				required: true,
				multiline: true,
				value: model.instruction,
				placeholder: t(h, "scheduledTasks.everyFridayRefreshThe"),
				onChange: (value) => ScheduleFormMessage.UpdatedInstruction({ value }),
				...(shown.instruction === undefined ? {} : { error: shown.instruction }),
				testID: "schedule-instruction",
			}),
			h.view.style(s.row).children(
				h.view.style(s.half).children(pick("repeat", t(h, "scheduledTasks.repeats"), repeats, model.repeat, (value) => ScheduleFormMessage.PickedRepeat({ value }))),
				model.repeat === "weekly" && h.view.style(s.half).children(pick("weekday", t(h, "scheduledTasks.on"), days, String(model.day), (value) => ScheduleFormMessage.PickedDay({ value }))),
				model.repeat === "monthly" && h.view.style(s.half).children(pick("monthday", t(h, "scheduledTasks.onThe"), dates, String(model.day), (value) => ScheduleFormMessage.PickedDay({ value }))),
			),
			model.repeat === "once" && DatePicker(h, {
				key: "date",
				props: { label: t(h, "scheduledTasks.date"), clearable: false, value: /^\d{4}-\d{2}-\d{2}$/u.test(model.date) ? model.date as IsoDate : null, today: (props.today ?? model.date) as IsoDate, ...(shown.date === undefined ? {} : { error: shown.date }) },
				onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => ScheduleFormMessage.UpdatedDate({ value: value ?? "" }) },
			}),
			h.view.style(s.field).children(
				TimePicker(h, {
					key: "time",
					props: { label: t(h, "scheduledTasks.at"), required: true, step: 5, value: /^\d{2}:\d{2}$/u.test(model.time) ? model.time as IsoTime : null, ...(shown.time === undefined ? {} : { error: shown.time }) },
					onEmit: { RequestedChange: ({ value }) => ScheduleFormMessage.UpdatedTime({ value: value ?? "" }) },
				}),
				props.timeZone !== undefined && h.text.style(s.zone).children(props.timeZone.replaceAll("_", " ")),
			),
			h.text.style(s.sentence).prop("accessibilityLiveRegion", "polite").prop("testID", "schedule-sentence").children(scheduleSentence(scheduleOf(model))),
			props.error != null && h.text.style(s.error).prop("role", "alert").children(props.error),
			h.view.style(s.actions).children(
				Button(h, { label: t(h, "scheduledTasks.cancel"), emphasis: "ghost", onPress: ScheduleFormMessage.ClickedCancel() }),
				Button(h, { label: props.submitLabel ?? t(h, "scheduledTasks.schedule"), tone: "accent", busy: saving, busyLabel: t(h, "scheduledTasks.scheduling"), onPress: ScheduleFormMessage.SubmittedForm(), testID: "schedule-submit" }),
			),
		)
	},
})
