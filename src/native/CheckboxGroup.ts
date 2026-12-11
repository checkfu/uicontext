import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { checkboxGroupLabels } from "../locale/en/checkboxGroup.ts"
import { Checkbox } from "./Checkbox.ts"
import { themed, themeOf } from "./Theme.ts"

const { t } = labels(checkboxGroupLabels)

// CheckboxGroup on a phone: several choices under one question, any number of them on. An "All"
// row at the top ticks or clears them together and shows a dash while some are on. `min` shows an
// error once `showErrors` is set; `max` stops more from going on once it's reached.
//
//   CheckboxGroup(h, { legend: "Email me about", options, value: model.topics,
//     onChange: (topics) => Msg.ChangedTopics({ topics }), all: "Everything" })

export interface CheckboxChoice {
	readonly value: string
	readonly label: string
	/** a line under the label: what turning it on does */
	readonly description?: string | undefined
	readonly disabled?: boolean | undefined
}

export interface CheckboxGroupOptions<M> {
	/** names the group among others in the same view; needed for more than one */
	readonly key?: string | undefined
	/** The question: "Email me about". */
	readonly legend: string
	readonly description?: string | undefined
	readonly options: ReadonlyArray<CheckboxChoice>
	/** The values on. The caller keeps them. */
	readonly value: ReadonlyArray<string>
	readonly onChange: (value: ReadonlyArray<string>) => M
	/** A checkbox at the top that ticks or clears every choice: "All regions". */
	readonly all?: string | undefined
	/** At least this many; the error shows when fewer are on and `showErrors` is set. */
	readonly min?: number | undefined
	/** At most this many: once reached, the others can't be turned on. */
	readonly max?: number | undefined
	/** Shows the `min` error; set it once someone has tried to go on. */
	readonly showErrors?: boolean | undefined
	/** Two columns, for a long list of short labels. */
	readonly columns?: boolean | undefined
	readonly disabled?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** The values on after turning `choice` on or off, in the options' order. */
const toggledChoice = (options: ReadonlyArray<CheckboxChoice>, value: ReadonlyArray<string>, choice: string, on: boolean) =>
	options.map((o) => o.value).filter((v) => (v === choice ? on : value.includes(v)))

/** What the All checkbox turns on: every enabled choice, keeping disabled ones as they are; or none. */
const toggledAll = (options: ReadonlyArray<CheckboxChoice>, value: ReadonlyArray<string>, on: boolean) =>
	options.filter((o) => (o.disabled === true ? value.includes(o.value) : on)).map((o) => o.value)

const styles = themed((t) => ({
	group: { gap: t.space.xs },
	legend: { ...t.type.control, color: t.color.fg },
	description: { ...t.type.body, color: t.color.muted },
	all: { borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, paddingBottom: t.space.xs },
	list: { gap: t.space.xxs },
	columns: { flexDirection: "row", flexWrap: "wrap" },
	column: { width: "50%" },
	error: { ...t.type.meta, color: t.color.danger },
	hint: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
} as const))

export const CheckboxGroup = <M>(h: Native.H<M>, options: CheckboxGroupOptions<M>) => {
	const s = styles(themeOf(h))
	const { value } = options
	const enabled = options.options.filter((o) => o.disabled !== true && options.disabled !== true)
	const onCount = options.options.filter((o) => value.includes(o.value)).length
	const allOn = enabled.length > 0 && enabled.every((o) => value.includes(o.value))
	const atMax = options.max !== undefined && onCount >= options.max
	const error = options.showErrors === true && options.min !== undefined && onCount < options.min ? `Choose at least ${options.min}.` : undefined
	const limit = options.max === undefined ? undefined : atMax ? t(h, "checkboxGroup.thatSMaxThe", { max: options.max }) : t(h, "checkboxGroup.upToMax", { max: options.max })
	const group = h.view
		.style(s.group)
		.prop("role", "group")
		.prop("accessibilityLabel", options.legend)
		.prop("accessibilityHint", options.description)
		.prop("testID", options.testID)
		.children(
			h.text.style(s.legend).prop("role", "heading").children(options.legend),
			options.description !== undefined && h.text.style(s.description).prop("importantForAccessibility", "no").children(options.description),
			options.all !== undefined &&
				h.view.style(s.all).children(
					Checkbox(h, {
						key: "all",
						label: `${options.all}${t(h, "checkboxGroup.oncountOfLength", { onCount, length: options.options.length })}`,
						checked: allOn,
						indeterminate: !allOn && onCount > 0,
						disabled: enabled.length === 0,
						onToggle: (on) => options.onChange(toggledAll(options.options, value, on && !allOn)),
					}),
				),
			h.view.style({ ...s.list, ...(options.columns === true ? s.columns : {}) }).children(
				options.options.map((o) => {
					const checked = value.includes(o.value)
					const box = Checkbox(h, {
						key: o.value,
						label: o.label,
						checked,
						disabled: options.disabled === true || o.disabled === true || (atMax && !checked),
						...(o.description === undefined ? {} : { description: o.description }),
						...(error === undefined ? {} : { invalid: true }),
						onToggle: (on) => options.onChange(toggledChoice(options.options, value, o.value, on)),
					})
					return options.columns === true ? h.view.key(o.value).style(s.column).children(box) : box
				}),
			),
			error !== undefined && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(error),
			limit !== undefined && h.text.style(s.hint).prop("accessibilityLiveRegion", "polite").children(limit),
		)
	return options.key === undefined ? group : group.key(options.key)
}
