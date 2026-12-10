import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatTimeOfDay, IsoTime, uses12Hour } from "../dates/DateMath.ts"
import { localeSource } from "../locale/key.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { segmentFieldLabels } from "../locale/en/segmentField.ts"
import { timePickerLabels } from "../locale/en/timePicker.ts"
import { problemOf, slotsOf, TimePickerEvents, TimePickerProps } from "../TimePicker.core.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, themeSource, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels({ ...timePickerLabels, ...segmentFieldLabels })

// TimePicker on a phone: a field that shows the time, and a sheet listing the times every `step`
// minutes on the reader's clock, the picked one ticked. Times outside `min` and `max` aren't listed.
// A long list (a step of 15 minutes or less) draws only the rows on screen and opens at the pick.
// Values are always HH:mm on a 24-hour clock; the caller keeps the value.
//
//   TimePicker(h, {
//     props: { label: "Start", value: model.start, step: 15 },
//     onEmit: { RequestedChange: ({ value }) => Msg.PickedStart({ value }) },
//   })

const TimePickerMessage = UiSchema.TaggedEnum({
	Opened: {},
	Closed: {},
	Picked: { value: IsoTime },
	Cleared: {},
})

type Message = typeof TimePickerMessage.Type

/** Past this many times, the sheet draws only the rows on screen. */
const VIRTUAL_PAST = 50

/** The props with the app's locale filled in where the caller left it out. */
const localized = <P extends { readonly locale?: string | undefined }>(from: object, props: P): P => {
	const locale = props.locale ?? localeRead(from)?.locale
	return locale === undefined ? props : { ...props, locale }
}

const styles = themed((t) => ({
	root: { gap: t.space.xs },
	label: { ...t.type.control, color: t.color.fg },
	mark: { color: t.color.danger },
	field: {
		flexDirection: "row",
		alignItems: "center",
		minHeight: t.density.control,
		paddingStart: t.space.lg,
		paddingEnd: t.space.xs,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		backgroundColor: t.color.panel,
	},
	open: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control },
	quiet: { backgroundColor: t.color.raised, borderColor: t.color.lineStrong },
	invalid: { borderColor: t.color.danger },
	pressed: { backgroundColor: t.color.hover },
	disabled: { opacity: t.state.disabled },
	value: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1, fontVariant: ["tabular-nums"] },
	empty: { color: t.color.faint },
	clear: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center" },
	description: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
	list: { maxHeight: 360 },
	row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control },
	rowPicked: { backgroundColor: t.color.selected },
	rowText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, fontVariant: ["tabular-nums"] },
	rowTextPicked: { fontWeight: t.weight.semibold },
} as const))

export const TimePicker = Native.component({
	name: "TimePicker",
	props: TimePickerProps,
	model: Schema.Struct({ open: Schema.Boolean }),
	message: TimePickerMessage,
	events: TimePickerEvents,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: () => ({ open: false }),
	update: ($, message: Message) => {
		const props = localized($, $.props)
		const locked = props.disabled === true || props.readOnly === true
		const pick = (value: IsoTime | null) => {
			const closed = $.set({ open: false })
			return value === props.value ? closed : closed.emit(TimePickerEvents.RequestedChange({ value }))
		}
		switch (message._tag) {
			case "Opened":
				return props.disabled === true ? $.model : $.set({ open: true })
			case "Closed":
				return $.set({ open: false })
			case "Picked":
				return locked || problemOf(props, message.value) !== null ? $.model : pick(message.value)
			case "Cleared":
				return locked ? $.model : pick(null)
		}
	},
	view: (h, model) => {
		const props = localized(h, h.props)
		const theme = themeOf(h)
		const s = styles(theme)
		const locked = props.disabled === true || props.readOnly === true
		const hour12 = props.hour12 ?? uses12Hour(props.locale)
		const say = (time: IsoTime) => formatTimeOfDay(time, props.locale, hour12)
		const shown = props.value === null ? null : say(props.value)
		// the locale's shape with no digits ("--:-- AM"), so it can't pass for a value
		const placeholder = props.placeholder ?? say("09:30").replace(/\p{Nd}+/gu, "--")
		const problem = props.error ?? null
		const hint = [props.description, problem ?? undefined].filter((line) => line !== undefined && line !== "").join(". ")
		const slots = slotsOf(props)
		const picked = slots.findIndex((slot) => slot.value === props.value)
		const row = ({ value, label }: (typeof slots)[number]) => {
			const on = value === props.value
			return Pressable(h, locked ? {} : { onPress: TimePickerMessage.Picked({ value }), props: { ...pressFeedback(s.pressed) } })
				.key(value)
				.style({ ...s.row, ...(on ? s.rowPicked : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", label)
				.prop("accessibilityState", a11yState({ selected: on }))
				.children(h.text.style({ ...s.rowText, ...(on ? s.rowTextPicked : {}) }).children(label), on && Icon(h, "check", 16))
		}
		return h.view.style({ ...s.root, ...(props.disabled === true ? s.disabled : {}) }).children(
			props.hideLabel !== true &&
				h.text.style(s.label).prop("importantForAccessibility", "no").children(props.label, props.required === true && h.text.style(s.mark).children(" *")),
			h.view.style({ ...s.field, ...(locked ? s.quiet : {}), ...(problem === null ? {} : s.invalid) }).children(
				Pressable(h, props.disabled === true ? {} : { onPress: TimePickerMessage.Opened() })
					.style(s.open)
					.prop("role", "button")
					.prop("accessibilityLabel", `${props.required === true ? `${props.label}, required` : props.label}, ${shown ?? placeholder}`)
					.prop("accessibilityHint", hint === "" ? undefined : hint)
					.prop("accessibilityState", props.disabled === true ? { disabled: true } : { expanded: model.open })
					.children(
						Icon(h, "clock", { size: 18, color: theme.color.muted }),
						h.text.style({ ...s.value, ...(shown === null ? s.empty : {}) }).prop("numberOfLines", 1).children(shown ?? placeholder),
						Icon(h, "chevronDown", { size: 16, color: theme.color.muted }),
					),
				props.value !== null &&
					props.required !== true &&
					!locked &&
					Pressable(h, { onPress: TimePickerMessage.Cleared(), props: { ...pressFeedback(s.pressed) } })
						.style(s.clear)
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, "segmentField.clearLabel", { label: props.label.toLowerCase() }))
						.children(Icon(h, "close", { size: 16, color: theme.color.muted })),
			),
			props.description !== undefined && h.text.style(s.description).prop("importantForAccessibility", "no").children(props.description),
			problem !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(problem),
			Sheet(h, {
				open: model.open,
				title: props.label,
				onOpenChange: (open) => (open ? TimePickerMessage.Opened() : TimePickerMessage.Closed()),
				children: [
					slots.length > VIRTUAL_PAST
						? VirtualList(h, {
								props: {
									keys: slots.map((slot) => slot.value),
									itemSize: theme.density.row,
									measure: false,
									...(picked < 0 ? {} : { scrollTo: { target: { _tag: "Index", index: picked }, align: "center" } }),
								},
								view: (list) =>
									list.list(h.scroll.style(s.list).prop("role", "list")).children(list.items.map((index) => list.item({ element: row(slots[index]!), index }))),
							})
						: h.scroll.style(s.list).prop("role", "list").children(slots.map(row)),
				],
			}),
		)
	},
})
