import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Combobox, ComboboxChangeReason } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { keyedChange, motionStyles } from "./Motion.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { IsoTime, minutesOf, parseTime } from "./dates/DateMath.ts"
import { makeSegmentField } from "./dates/SegmentField.ts"
import { FieldMessage } from "./FieldMessage.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels, localeSource, withLocale } from "./Locale.ts"
import { timePickerLabels } from "./locale/en/timePicker.ts"
import { hour12Of, problemOf, slotsOf, timeLabel as label, TimePickerEvents, TimePickerProps } from "./TimePicker.core.ts"

const { t } = labels(timePickerLabels)

// Times of day. TimeField is typed part by part, like DateField: hour, minute and, on a 12-hour
// clock, AM or PM, with the arrow keys stepping by `minuteStep`. TimePicker is one box you type in
// the way people write a time ("930p", "9:30 pm", "21:30", "noon") with a list of times every
// `step` minutes below it: what you type comes first, then the times after it. Both follow the
// locale's clock unless `hour12` says otherwise; values are always HH:mm on a 24-hour clock.
//
//   TimePicker(h, {
//     props: { label: "Start", value: model.start, step: 15 },
//     onEmit: { RequestedChange: ({ value }) => Msg.PickedStart({ value }) },
//   })

export { TimeFieldProps, SegmentFieldEvents as TimeFieldEvents } from "./dates/SegmentField.ts"
export { IsoTime, formatTimeOfDay, parseTime } from "./dates/DateMath.ts"
export { TimePickerEvents, TimePickerProps } from "./TimePicker.core.ts"

export const TimeField = makeSegmentField("TimeField", "time")

const styles = stylex.create({
	field: { display: "grid", gap: space.sm, minInlineSize: 0, alignContent: "start" },
	label: { fontWeight: weight.medium, fontSize: font.sm, color: color.fg, justifySelf: "start" },
	mark: { marginInlineStart: space.xxs, color: color.danger, fontWeight: weight.medium },
	hidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	group: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		inlineSize: "100%",
		minBlockSize: { default: 36, "@media (pointer: coarse)": 44 },
		paddingInlineStart: space.md,
		paddingInlineEnd: space.xxs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: {
			default: color.controlLine,
			":hover:not(:focus-within)": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.controlLine} 50%, ${color.fg})` },
			":focus-within": color.fg,
		},
		borderRadius: corner.control,
		backgroundColor: color.panel,
		boxShadow: { default: "none", ":focus-within": `0 0 0 3px color-mix(in srgb, ${color.focusRing} 24%, transparent)` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-within": "2px solid transparent" },
	},
	groupInvalid: { borderColor: { default: color.danger, ":hover:not(:focus-within)": { default: null, "@media (hover: hover) and (pointer: fine)": color.danger }, ":focus-within": color.danger } },
	groupQuiet: { backgroundColor: color.raised, borderColor: { default: color.lineStrong, ":hover:not(:focus-within)": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong }, ":focus-within": color.fg } },
	icon: { flexShrink: 0, color: color.muted, display: "grid" },
	input: {
		flexGrow: 1,
		// no intrinsic width: the box fits any column
		inlineSize: 0,
		minInlineSize: 0,
		blockSize: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.fg, ":disabled": color.muted },
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		fontVariantNumeric: "tabular-nums",
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	trigger: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	chevron: { transitionProperty: "transform", transitionDuration: motion.base, transitionTimingFunction: motion.easeOut, transform: { default: "none", ":is([data-popup-open] *)": "rotate(180deg)" } },
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", overflow: "visible", outline: "none" },
	popup: {
		boxSizing: "border-box",
		inlineSize: "max(var(--anchor-width, 10rem), 10rem)",
		maxBlockSize: "min(18rem, var(--available-height, 18rem))",
		overflowY: "auto",
		overscrollBehavior: "contain",
		padding: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
	},
	item: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		blockSize: density.control,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
		fontSize: font.sm,
		fontVariantNumeric: "tabular-nums",
		cursor: "default",
	},
	typed: { fontWeight: weight.medium },
	check: { color: color.muted, fontSize: font.sm },
	empty: { paddingBlock: { default: space.md, ":empty": 0 }, paddingInline: space.md, fontSize: font.sm, color: color.muted },
	description: { margin: 0, color: color.muted, fontSize: font.sm },
})


const TimePickerModel = Schema.Struct({
	open: Schema.Boolean,
	/** what's typed, or null to show the value */
	text: Schema.NullOr(Schema.String),
	problem: Schema.NullOr(Schema.String),
	/** the list opened or closed from the keyboard, so it shows at once */
	instant: Schema.Boolean,
})

const TimePickerMessage = UiSchema.TaggedEnum({
	RequestedOpenList: { reason: ComboboxChangeReason },
	RequestedCloseList: { reason: ComboboxChangeReason },
	PickedOption: { value: Schema.NullOr(Schema.String) },
	RequestedText: { text: Schema.String, reason: ComboboxChangeReason },
	/** an agent sets the time as a person types it: "9:30", "930p", "21:30", or "" to clear */
	TypedTime: { text: Schema.String },
})
type TimePickerMessage = typeof TimePickerMessage.Type


const idOf = (props: TimePickerProps) => props.id ?? `time-${(props.name ?? props.label).toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-")}`
/** What the list shows for the typed text: the time it reads as first, then the times after it. */
const matchesOf = (props: TimePickerProps, text: string | null) => {
	const slots = slotsOf(props)
	if (text === null || text.trim() === "" || (props.value !== null && text === label(props, props.value))) return slots
	const typed = parseTime(text)
	if (typed !== null) {
		const after = slots.filter((s) => minutesOf(s.value) > minutesOf(typed) && minutesOf(s.value) <= minutesOf(typed) + 180)
		return [{ value: typed, label: label(props, typed) }, ...after]
	}
	const needle = text.toLowerCase().replaceAll(/\s/gu, "")
	return slots.filter((s) => s.label.toLowerCase().replaceAll(/\s/gu, "").includes(needle))
}

const TimePickerAgent = Agent.contract({
	component: "TimePicker",
	message: TimePickerMessage,
	id: (props: TimePickerProps) => `time-picker:${idOf(props)}`,
	label: (_model: typeof TimePickerModel.Type, props) => props.label,
	snapshot: {
		schema: Schema.Struct({ value: Schema.NullOr(Schema.String), min: Schema.NullOr(Schema.String), max: Schema.NullOr(Schema.String) }),
		from: (_model, props) => ({ value: props.value, min: props.min ?? null, max: props.max ?? null }),
	},
	actions: {
		TypedTime: {
			description: "Set the time as a person types it: \"9:30\", \"930p\", \"21:30\", or \"\" to clear",
			enabled: (_model, props) => props.disabled !== true && props.readOnly !== true,
			check: (_model, props, message: { readonly text: string }) => {
				if (message.text.trim() === "") return undefined
				const time = parseTime(message.text)
				return time === null ? `${message.text} isn't a time.` : problemOf(props, time) ?? undefined
			},
			settled: (_model, props, message: { readonly text: string }) => props.value === (message.text.trim() === "" ? null : parseTime(message.text)),
		},
	},
})

export const TimePicker = Html.component({
	name: "TimePicker",
	props: TimePickerProps,
	model: TimePickerModel,
	message: TimePickerMessage,
	events: TimePickerEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, open: false }),
}).make({
	init: () => ({ open: false, text: null, problem: null, instant: false }),
	subscriptions: ($) => [TimePickerAgent($)],
	update: ($, message: TimePickerMessage) => {
		const p = $.props
		const locked = p.disabled === true || p.readOnly === true
		const commit = (value: IsoTime | null) => {
			const step = $.evolve({ text: null, problem: null })
			return value === p.value ? step : step.emit(TimePickerEvents.RequestedChange({ value }))
		}
		// what's typed, read as a time and checked: picked, or kept with a problem to fix
		const settleText = (text: string | null, open: boolean) => {
			if (text === null) return $.evolve({ open })
			if (text.trim() === "") return commit(null).evolve({ open })
			const time = parseTime(text)
			if (time === null) return $.evolve({ open, problem: `“${text.trim()}” isn't a time. Try 9:30 AM, 930p or 21:30.` })
			const problem = problemOf(withLocale($, p), time)
			return problem === null ? commit(time).evolve({ open }) : $.evolve({ open, problem })
		}
		// leaving the box keeps what was typed when it's a time
		const closeList = (reason: ComboboxChangeReason) => {
			if (reason === "focus-out" || reason === "outside-press") return settleText($.model.text, false)
			if (reason === "escape-key") return $.evolve({ open: false, text: null, problem: null })
			return $.evolve({ open: false })
		}
		switch (message._tag) {
			case "RequestedOpenList":
				return locked ? $.model : $.evolve({ open: true, instant: keyedChange(message.reason) })
			case "RequestedCloseList":
				return closeList(message.reason).evolve({ instant: keyedChange(message.reason) })
			case "PickedOption":
				if (locked) return $.model
				return message.value === null ? commit(null).evolve({ open: false }) : commit(message.value).evolve({ open: false })
			case "RequestedText":
				// the box asks for the picked label back after a pick; the value shows it already
				// (but text that isn't a time stays, beside the message that says so)
				if (message.reason !== "input-change" && message.reason !== "clear-press") {
					return $.model.problem !== null && $.props.error == null ? $.model : $.evolve({ text: null })
				}
				return $.evolve({ text: message.text, problem: null })
			case "TypedTime":
				return locked ? $.model : settleText(message.text, false)
		}
	},
	view: (h, model) => {
		const p = h.props
		const id = idOf(p)
		const items = slotsOf(withLocale(h, p))
		const filtered = matchesOf(withLocale(h, p), model.text)
		const shownText = model.text ?? (p.value === null ? "" : label(withLocale(h, p), p.value))
		const problem = p.error ?? model.problem
		const typed = model.text === null ? null : parseTime(model.text)
		const hour12 = hour12Of(withLocale(h, p))
		const svg = (d: string) =>
			h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w150) }).children(h.path.attrs({ d }))
		return Combobox(h, {
			props: {
				open: model.open,
				inputValue: shownText,
				items: typed !== null && !items.some((i) => i.value === typed) ? [...items, { value: typed, label: label(withLocale(h, p), typed) }] : items,
				filteredItems: filtered,
				value: p.value,
				autoHighlight: true,
				openOnInputClick: true,
				side: "bottom",
				align: "start",
				sideOffset: 4,
				id: `${id}-input`,
				...(p.disabled === undefined ? {} : { disabled: p.disabled }),
				...(p.readOnly === undefined ? {} : { readOnly: p.readOnly }),
				...(p.required === undefined ? {} : { required: p.required }),
				...(p.name === undefined ? {} : { name: p.name }),
			},
			onEmit: only({
				RequestedOpen: ({ reason }) => TimePickerMessage.RequestedOpenList({ reason }),
				RequestedClose: ({ reason }) => TimePickerMessage.RequestedCloseList({ reason }),
				Picked: ({ value }) => TimePickerMessage.PickedOption({ value: typeof value === "string" ? value : null }),
				RequestedInputValue: ({ inputValue, reason }) => TimePickerMessage.RequestedText({ text: inputValue, reason }),
			}),
			view: (combobox) =>
				// the field's id is on its wrapper, so a form's error summary and focusField find the input
				h.div.attrs({ id, ...sx(styles.field) }).children(
					h.label.attrs({ for: `${id}-input`, ...sx(styles.label, p.hideLabel && styles.hidden) }).children(
						p.label,
						p.required === true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children("*"),
					),
					combobox.inputGroup(h.div.attrs({ "data-field-control": id, ...sx(styles.group, (p.readOnly === true || p.disabled === true) && styles.groupQuiet, problem != null && styles.groupInvalid) })).children(
						h.span.attrs(sx(styles.icon)).children(svg("M8 4.5V8l2.25 1.5M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0z")),
						combobox.input(h.input.attrs({
							// the locale's shape with no digits ("--:--", "--:-- AM"), so it can't pass for a value
							placeholder: p.placeholder ?? label(withLocale(h, p), "09:30").replace(/\p{Nd}+/gu, "--"),
							autocomplete: "off",
							spellcheck: "false",
							enterkeyhint: "done",
							"aria-invalid": problem != null ? "true" : undefined,
							"aria-describedby": [p.description === undefined ? null : `${id}-description`, problem != null ? `${id}-message` : null].filter(Boolean).join(" ") || undefined,
							...sx(styles.input),
						})),
						combobox.trigger(h.button.attrs({ "aria-label": t(h, "timePicker.showTimesForLabel", { label: p.label.toLowerCase() }), tabindex: "-1", ...sx(styles.trigger) })).children(
							combobox.icon(h.span.attrs(sx(styles.icon, styles.chevron))).children(svg("M4 6l4 4 4-4")),
						),
					),
					p.description === undefined ? null : h.p.attrs({ id: `${id}-description`, ...sx(styles.description) }).children(p.description),
					FieldMessage(h, { id: `${id}-message`, text: problem, reserve: p.required === true }),
					combobox.positioner(h.div.attrs(sx(styles.positioner))).children(
						combobox.popup(h.div.attrs({ "data-instant": model.instant ? "" : undefined, ...sx(motionStyles.popup, styles.popup) })).children(
							combobox.empty(h.div.attrs(sx(styles.empty))).children(t(h, "timePicker.typeATimeLike", { value: (hour12 ? t(h, "timePicker.pmP") : "21:30") })),
							combobox.list(h.div).children(
								combobox.items.map((item) =>
									combobox.item({ element: h.div.attrs(sx(styles.item, typed !== null && item.value === typed && styles.typed)), value: item.value }).children(
										h.span.children(item.label),
										combobox.itemIndicator({ element: h.span.attrs({ "aria-hidden": "true", ...sx(styles.check) }), value: item.value })?.children("✓"),
									),
								),
							),
						),
					),
				),
		})
	},
})
