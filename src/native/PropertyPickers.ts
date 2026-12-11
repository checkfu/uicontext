import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import type { Property } from "../domain/Record.ts"
import { optionOf, picksMany } from "../domain/RecordQuery.ts"
import { deviceToday } from "../dates/DateMath.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { propertyPickersLabels } from "../locale/en/propertyPickers.ts"
import { agentPlanLabels } from "../locale/en/agentPlan.ts"
import { foundItems, NONE, pickerItems, pickerOf, PropertyPickersLogic, PropertyPickersMessage, pickerName, pickerWords } from "../PropertyPickers.core.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { GlyphView, NoOne } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { TextField } from "./TextField.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export { PropertyPickersEvents, PropertyPickersProps } from "../PropertyPickers.core.ts"

const { t } = labels({ ...propertyPickersLabels, "agentPlan.done": agentPlanLabels["agentPlan.done"] })

/** A date's calendar, loaded with the first one opened. */
const DatePicker = /* @__PURE__ */ Component.lazy("DatePicker", () => import("./DatePicker.ts").then((module) => module.DatePicker))

// Property Pickers on a phone: the fields as pills that wrap, or as rows a thumb can reach; a press
// opens a sheet of the field's choices, the current one ticked, with a search once there are many.

const styles = themed((t) => ({
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	rows: { gap: 0 },
	chip: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.sm,
		minHeight: t.density.row,
		paddingHorizontal: t.space.md,
		borderRadius: t.corner.pill,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
	},
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingHorizontal: t.space.sm, borderRadius: t.corner.control, borderCurve: "continuous" },
	pressed: { backgroundColor: t.color.hover },
	disabled: { opacity: t.state.disabled },
	text: { ...t.type.control, color: t.color.fg, flexShrink: 1 },
	rowText: { fontSize: t.font.lg },
	empty: { color: t.color.muted },
	mark: { width: 16, alignItems: "center", justifyContent: "center" },
	options: { marginHorizontal: -t.space.md },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderCurve: "continuous" },
	optionMark: { width: 20, alignItems: "center", justifyContent: "center" },
	optionLabel: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
} as const))

/** a search shows once a field has more choices than a sheet shows at a glance */
const SEARCH_FROM = 8

export const PropertyPickers = /* @__PURE__ */ Native.component(PropertyPickersLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const look = props.look ?? "chips"
		const locale = props.locale ?? localeRead(h)?.locale
		const open = model.open === null ? undefined : props.fields.find((f) => f.key === model.open)

		const mark = (field: Property, size: number) => {
			const value = props.values[field.key] ?? null
			const first = Array.isArray(value) ? value[0] : value
			if (field.kind === "date") return Icon(h, "calendar", { size, color: value === null ? theme.color.muted : theme.color.fg })
			const glyph = typeof first === "string" ? optionOf(field, first)?.glyph : undefined
			if (glyph !== undefined) return GlyphView(h, glyph, size)
			if (field.kind === "person" && (first === null || first === undefined || first === "")) return NoOne(h, field.empty ?? field.label, size)
			return null
		}

		const named = (field: Property) => pickerName(props, field, t(h, "propertyPickers.none"), locale)
		const inside = (field: Property) => {
			const words = pickerWords(props, field, locale)
			const shown = mark(field, look === "chips" ? 14 : 16)
			return [
				// the press is named for the field and its value, so the mark stays out of it
				shown !== null && h.view.style(s.mark).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(shown),
				h.text.style({ ...s.text, ...(look === "rows" ? s.rowText : {}), ...(words.empty ? s.empty : {}) }).prop("numberOfLines", 1).children(words.text),
			]
		}
		const box = look === "chips" ? s.chip : s.row

		const field = (property: Property) => {
			const kind = pickerOf(property)
			const disabled = props.disabled === true || kind === "none"
			if (kind === "date" && !disabled) {
				const value = props.values[property.key] ?? null
				return DatePicker(h, {
					key: `date:${property.key}`,
					props: {
						label: property.label,
						look: "trigger",
						value: typeof value === "string" ? value.slice(0, 10) : null,
						today: props.today ?? deviceToday(),
						locale,
						presets: property.presets,
					},
					onEmit: {
						RequestedChange: ({ value: next }) => PropertyPickersMessage.PickedDate({ key: property.key, value: next }),
						RequestedClose: () => undefined,
					},
					// the calendar wraps its trigger in a press of its own, named for the field and its day
					slots: { trigger: h.view.style(box).children(...inside(property)) },
				})
			}
			return Pressable(h, { onPress: PropertyPickersMessage.OpenedField({ key: property.key }), props: { ...pressFeedback(s.pressed), hitSlop: look === "chips" ? 4 : 0, disabled } })
				.key(property.key)
				.style(disabled ? { ...box, ...s.disabled } : box)
				.prop("role", "button")
				.prop("accessibilityLabel", named(property))
				.prop("accessibilityState", a11yState({ disabled }))
				.prop("testID", `property-${property.key}`)
				.children(...inside(property))
		}

		const sheet = (() => {
			if (open === undefined) return null
			const many = picksMany(open)
			const all = pickerItems(open, props.values[open.key] ?? null)
			const searching = all.length > SEARCH_FROM
			const items = searching ? foundItems(all, model.query) : all
			return Sheet(h, {
				key: "picker",
				open: true,
				title: open.label,
				onOpenChange: (next) => (next ? undefined : PropertyPickersMessage.ClosedMenu()),
				children: [
					searching &&
						TextField(h, {
							label: t(h, "propertyPickers.change", { label: open.label.toLowerCase() }),
							value: model.query,
							onChange: (query) => PropertyPickersMessage.TypedQuery({ query }),
							returnKey: "done",
							testID: "property-find",
						}),
					h.view.style(s.options).prop("role", many ? "list" : "radiogroup").prop("accessibilityLabel", open.label).children(
						items.map((o) =>
							Pressable(h, { onPress: PropertyPickersMessage.PickedChoice({ value: o.value }), props: { ...pressFeedback(s.pressed) } })
								.key(o.value)
								.style(s.option)
								.prop("role", many ? "checkbox" : "radio")
								.prop("accessibilityLabel", o.label)
								.prop("accessibilityState", a11yState({ checked: o.checked === true }))
								.prop("testID", `property-choice-${o.value === NONE ? "none" : o.value}`)
								.children(
									h.view.style(s.optionMark).children(
										o.glyph !== undefined ? GlyphView(h, o.glyph, 16) : o.value === NONE && open.kind === "person" ? NoOne(h, o.label, 16) : null,
									),
									h.text.style(s.optionLabel).prop("numberOfLines", 1).children(o.label),
									o.checked === true && Icon(h, "check", { size: 18, color: theme.color.fg }),
								),
						),
						items.length === 0 && h.text.style({ ...s.optionLabel, ...s.empty }).children(t(h, "propertyPickers.noMatches")),
					),
				],
				...(many ? { footer: Button(h, { label: t(h, "agentPlan.done"), tone: "primary", onPress: PropertyPickersMessage.ClosedMenu() }) } : {}),
			})
		})()

		return h.view
			.style(look === "chips" ? s.chips : s.rows)
			.prop("role", "group")
			.prop("accessibilityLabel", props.label)
			.children(...props.fields.map(field), sheet)
	},
})
