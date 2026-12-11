import { Html } from "effect/ui/html"
import { Menu } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { ChoicePicker, choicePickerStyle } from "./ChoicePicker.ts"
import { calendarIconPath } from "./dates/CalendarParts.ts"
import { deviceToday } from "./dates/DateMath.ts"
import { DatePicker, datePickerTrigger } from "./DatePicker.ts"
import type { Glyph } from "./domain/Glyph.ts"
import type { Property } from "./domain/Record.ts"
import { optionOf, picksMany } from "./domain/RecordQuery.ts"
import { only } from "./Emit.ts"
import { GlyphView, NoOne } from "./Glyph.ts"
import { labels, localeOf } from "./Locale.ts"
import { propertyPickersLabels } from "./locale/en/propertyPickers.ts"
import { motionStyles } from "./Motion.ts"
import { NONE, pickerItems, pickerOf, PropertyPickersEvents, PropertyPickersLogic, PropertyPickersMessage, PropertyPickersProps, pickerWords } from "./PropertyPickers.core.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"

const { t } = labels(propertyPickersLabels)

export { NONE, PropertyPickersEvents, PropertyPickersProps }

// Property Pickers: a record's fields as buttons that pick their values. `look: "chips"` is one row
// of pills, for a create dialog; `look: "rows"` is borderless rows with no label column, for a side
// panel. Both open one menu: a search with the field's key, its choices numbered (a digit picks), the
// current one ticked, "No …" first. A date opens the calendar from its own button.
//
//   PropertyPickers(h, {
//     props: { label: "Properties", fields, values: draft.values, prompts: { assignee: "Assign" } },
//     onEmit: { RequestedChange: ({ key, value }) => Msg.ChangedField({ key, value }) },
//   })

const styles = stylex.create({
	chips: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minInlineSize: 0 },
	rows: { display: "flex", flexDirection: "column", minInlineSize: 0 },
	button: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.md,
		minInlineSize: 0,
		borderWidth: 0,
		backgroundColor: {
			default: "transparent",
			"@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not(:disabled)": color.hover },
		},
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		fontWeight: weight.medium,
		textAlign: "start",
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: { default: null, ":focus-visible": `calc(-1 * ${stroke.focusGap})` },
	},
	chip: {
		blockSize: density.control,
		paddingInline: `${space.sm} ${space.md}`,
		borderRadius: corner.pill,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.line,
		outlineOffset: { default: null, ":focus-visible": stroke.focusGap },
	},
	row: {
		inlineSize: "100%",
		blockSize: { default: density.field, "@media (pointer: coarse)": density.listRow },
		paddingInline: space.sm,
		borderRadius: corner.control,
	},
	text: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	empty: { color: color.muted },
	icon: { display: "grid", placeItems: "center", flexShrink: 0, inlineSize: 14, blockSize: 14 },
	positioner: { zIndex: 60, margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", overflow: "visible", color: "inherit" },
	popup: { outline: { default: "none", ":focus": "none", ":focus-visible": "none" } },
})

/** A picker button's look, for a control of your own that sits among them: `look` is "chips" or "rows". */
export const propertyButtonStyle = (look: "chips" | "rows"): ReadonlyArray<Style> => [styles.button, look === "chips" ? styles.chip : styles.row]

const calendar = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w150) })
		.children(h.path.attrs({ d: calendarIconPath }))

/** The mark a field's button leads with: its value's glyph, no one for an empty person, a calendar for a date. */
const markOf = (field: Property, value: unknown): Glyph | "calendar" | undefined => {
	if (field.kind === "date") return "calendar"
	const first = Array.isArray(value) ? value[0] : value
	const glyph = typeof first === "string" ? optionOf(field, first)?.glyph : undefined
	if (glyph !== undefined) return glyph
	if (field.kind === "person" && (first === null || first === undefined || first === "")) return { _tag: "NoOne", label: field.empty ?? field.label }
	return undefined
}

export const PropertyPickers = /* @__PURE__ */ Html.component(PropertyPickersLogic).make({
	view: (h, model) => {
		const props = h.props
		const look = props.look ?? "chips"
		const locale = localeOf(h, props.locale)
		const today = props.today ?? deviceToday()
		const triggerId = h.id("picker")
		const field = model.open === null ? undefined : props.fields.find((f) => f.key === model.open)
		const items = field === undefined ? [] : pickerItems(field, props.values[field.key] ?? null)

		const content = (property: Property) => {
			const words = pickerWords(props, property, locale)
			const mark = markOf(property, props.values[property.key] ?? null)
			return [
				mark !== undefined &&
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon, words.empty && styles.empty) }).children(
						mark === "calendar" ? calendar(h) : mark._tag === "NoOne" ? NoOne(h, mark.label) : GlyphView(h, mark, 14),
					),
				h.span.attrs(sx(styles.text, words.empty && styles.empty)).children(words.text),
			]
		}
		const name = (property: Property) => {
			const words = pickerWords(props, property, locale)
			return `${property.label}: ${words.empty ? property.empty ?? t(h, "propertyPickers.none") : words.text}`
		}

		return Menu(h, {
			props: {
				open: field !== undefined,
				triggerId: field === undefined ? null : triggerId,
				items,
				query: model.query,
				autoHighlight: "always",
				side: "bottom",
				align: "start",
				sideOffset: 4,
			},
			onEmit: only({
				RequestedClose: () => PropertyPickersMessage.ClosedMenu(),
				RequestedQuery: ({ query }) => PropertyPickersMessage.TypedQuery({ query }),
				Picked: ({ value, checked }) => PropertyPickersMessage.PickedChoice(checked === undefined ? { value } : { value, checked }),
			}),
			view: (menu) => {
				const button = (property: Property) => {
					const kind = pickerOf(property)
					const disabled = props.disabled === true || kind === "none"
					if (kind === "date" && !disabled) {
						const id = h.id(`date-${property.key}`)
						const value = props.values[property.key] ?? null
						return DatePicker(h, {
							key: `date:${property.key}`,
							props: { label: property.label, id, look: "trigger", value: typeof value === "string" ? value.slice(0, 10) : null, today, locale, presets: property.presets },
							onEmit: { RequestedChange: ({ value: next }) => PropertyPickersMessage.PickedDate({ key: property.key, value: next }), RequestedClose: () => undefined },
							slots: { trigger: h.button.attrs({ ...datePickerTrigger(id, ...propertyButtonStyle(look), motionStyles.hoverFade), "aria-label": name(property) }).children(...content(property)) },
						})
					}
					const element = h.button.key(property.key).attrs({
						type: "button",
						id: model.open === property.key ? triggerId : undefined,
						"aria-label": name(property),
						"aria-haspopup": kind === "menu" ? "menu" : undefined,
						disabled: disabled ? "" : undefined,
						...sx(...propertyButtonStyle(look), motionStyles.hoverFade),
					})
					return (model.open === property.key ? menu.trigger({ element }) : element.on("click", PropertyPickersMessage.OpenedField({ key: property.key }))).children(...content(property))
				}
				return h.div.attrs({ role: "group", "aria-label": props.label, ...sx(look === "chips" ? styles.chips : styles.rows) }).children(
					...props.fields.map(button),
					menu
						.positioner(h.div)
						.attrs(sx(styles.positioner))
						.children(
							menu
								.popup(h.div)
								.attrs(sx(motionStyles.popup, choicePickerStyle.popup, styles.popup))
								.children(
									...ChoicePicker(h, menu, {
										label: field?.label ?? props.label,
										placeholder: field === undefined ? "" : t(h, "propertyPickers.change", { label: field.label.toLowerCase() }),
										shortcut: props.shortcuts?.find((s) => s.field === field?.key)?.key,
										items,
										none: NONE,
										multi: field !== undefined && picksMany(field),
										empty: t(h, "propertyPickers.noMatches"),
									}),
								),
						),
				)
			},
		})
	},
})
