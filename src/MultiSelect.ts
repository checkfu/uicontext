import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Combobox } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Glyph, GlyphView } from "./Glyph.ts"
import { motionStyles } from "./Motion.ts"
import { sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight, state } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { multiSelectLabels } from "./locale/en/multiSelect.ts"

const { t } = labels(multiSelectLabels)

// MultiSelect: pick several from a known list: an issue's assignees, a project's teams, the regions
// a deploy goes to. The picks show as chips in the field, each with its own remove button; the list
// keeps every option, ticked when picked, and stays open so you can pick again. Type to filter.
//
//   MultiSelect(h, { props: { label: "Assignees", options: people, selected: model.assignees },
//     onEmit: { RequestedChange: ({ selected }) => Msg.ChangedAssignees({ selected }) } })
//
// Unlike TagInput, nothing new can be typed in: every pick is one of `options`. The kit's Combobox
// owns the keys: arrows move through the list, Enter or Space picks and unpicks, Backspace in the
// empty field removes the last chip, the left arrow walks the chips, and Escape closes the list.

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minInlineSize: 0 },
	label: { justifySelf: "start", fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	chips: {
		boxSizing: "border-box",
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.xs,
		inlineSize: "100%",
		minBlockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": `calc(${density.control} + 2px)` },
		paddingBlock: { default: space.xs, "@media (pointer: coarse)": 0 },
		paddingInline: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: {
			default: color.controlLine,
			":focus-within": color.fg,
			":is([data-invalid])": color.danger,
			":is([data-disabled])": color.lineStrong,
		},
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":is([data-disabled])": color.raised },
		boxShadow: { default: "none", ":focus-within": `0 0 0 3px ${tint.focusRingStrong}` },
		cursor: "text",
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-within": "2px solid transparent" },
	},
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		maxInlineSize: "100%",
		minInlineSize: 0,
		blockSize: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": 30 },
		paddingInlineStart: space.xs,
		paddingInlineEnd: space.xxs,
		borderRadius: corner.tag,
		backgroundColor: { default: color.selected, ":focus-visible": color.lineStrong },
		color: color.fg,
		fontSize: font.sm,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		cursor: "default",
	},
	chipText: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	remove: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: { default: 20, "@media (pointer: coarse)": 26 },
		blockSize: { default: 20, "@media (pointer: coarse)": 26 },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: "pointer",
		WebkitTapHighlightColor: "transparent",
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	input: {
		flexGrow: 1,
		flexBasis: 80,
		minInlineSize: 80,
		blockSize: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.xs,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", overflow: "visible", zIndex: 50 },
	popup: {
		boxSizing: "border-box",
		inlineSize: "var(--anchor-width)",
		maxBlockSize: "min(320px, var(--available-height))",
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
		gap: space.md,
		minBlockSize: density.control,
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontSize: font.base,
		cursor: { default: "default", ":is([data-disabled])": "not-allowed" },
		opacity: { default: 1, ":is([data-disabled])": state.disabled },
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
	},
	box: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: 16,
		blockSize: 16,
		borderRadius: `calc(${corner.tag} - 2px)`,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":is([data-selected] > *)": color.accent },
		backgroundColor: { default: "transparent", ":is([data-selected] > *)": color.accent },
		color: color.accentFg,
	},
	tick: { inlineSize: 12, blockSize: 12, opacity: { default: 0, ":is([data-selected] > * > *)": 1 } },
	itemText: { display: "grid", flexGrow: 1, minInlineSize: 0 },
	itemLabel: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	itemDescription: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	empty: { paddingInline: space.md, paddingBlock: space.md, fontSize: font.sm, color: color.muted },
	foot: { display: "flex", justifyContent: "space-between", gap: space.md, fontSize: font.sm, color: color.muted },
	hint: { margin: 0, minInlineSize: 0 },
	error: { margin: 0, color: color.danger },
	mark: { display: "inline-flex", flexShrink: 0 },
	count: { flexShrink: 0, fontVariantNumeric: "tabular-nums" },
})

export const MultiSelectOption = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** a mark before the label, in the list and on the chip: a face, a color, a status */
	glyph: Schema.optional(Glyph),
	/** a quieter second line in the list: an email, a region's city */
	description: Schema.optional(Schema.String),
	/** shown but can't be picked: a seat that's full, a region that's down */
	disabled: Schema.optional(Schema.Boolean),
})
export type MultiSelectOption = typeof MultiSelectOption.Type

export const MultiSelectProps = /* @__PURE__ */ Schema.Struct({
	/** What's picked: "Assignees", "Regions". */
	label: Schema.String,
	options: Schema.Array(MultiSelectOption),
	/** The picked values, in the order picked. The caller keeps them and stores what `RequestedChange` asks for. */
	selected: Schema.Array(Schema.String),
	placeholder: Schema.optional(Schema.String),
	/** A line under the field. */
	description: Schema.optional(Schema.String),
	/** The most that can be picked; the count shows under the field. */
	max: Schema.optional(Schema.Number),
	disabled: Schema.optional(Schema.Boolean),
	/** Submits each value under this form field name. */
	name: Schema.optional(Schema.String),
})
export type MultiSelectProps = typeof MultiSelectProps.Type

export const MultiSelectEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The values asked for, all of them: store them and pass them back as `selected`. */
	RequestedChange: { selected: Schema.Array(Schema.String) },
})

export const MultiSelectMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedOpenList: {},
	RequestedCloseList: {},
	RequestedText: { text: Schema.String },
	Picked: { selected: Schema.Array(Schema.String) },
})

/** The options whose label or description holds `text`, ignoring case and accents. */
export const matchOptions = (options: ReadonlyArray<MultiSelectOption>, text: string): ReadonlyArray<MultiSelectOption> => {
	const fold = (s: string) => s.normalize("NFD").replaceAll(/\p{M}/gu, "").toLowerCase()
	const typed = fold(text.trim())
	if (typed === "") return options
	return options.filter((o) => fold(o.label).includes(typed) || (o.description !== undefined && fold(o.description).includes(typed)))
}

/**
 * What a pick asks for: `next` from the list, kept within `max` and to known, enabled options. A
 * pick past `max` is refused with a reason; an unpick always goes through.
 */
export const nextSelected = (props: MultiSelectProps, next: ReadonlyArray<string>): { readonly selected: ReadonlyArray<string>; readonly error: string | null } => {
	const known = new Map(props.options.map((o) => [o.value, o]))
	const kept = next.filter((v) => known.has(v) && (props.selected.includes(v) || known.get(v)!.disabled !== true))
	if (props.max !== undefined && kept.length > props.max && kept.length > props.selected.length) {
		return { selected: props.selected, error: `You can pick ${props.max} at most. Remove one first.` }
	}
	return { selected: kept, error: null }
}

export const MultiSelect = /* @__PURE__ */ Html.component({
	name: "MultiSelect",
	props: MultiSelectProps,
	model: Schema.Struct({ open: Schema.Boolean, text: Schema.String, error: Schema.NullOr(Schema.String) }),
	message: MultiSelectMessage,
	events: MultiSelectEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ open: false, text: "", error: null }),
	update: {
		RequestedOpenList: ($) => ($.props.disabled === true ? $.model : $.evolve({ open: true })),
		// a refusal stays under the field after the list closes, until the next keystroke or pick
		RequestedCloseList: ($) => $.evolve({ open: false, text: "" }),
		RequestedText: ($, { text }) => (text === $.model.text ? $.model : $.evolve({ text, error: text === "" ? $.model.error : null })),
		Picked: ($, { selected }) => {
			const { selected: next, error } = nextSelected($.props, selected)
			if (error !== null) return $.evolve({ error })
			const same = next.length === $.props.selected.length && next.every((v, i) => v === $.props.selected[i])
			return same ? $.evolve({ error: null }) : $.evolve({ error: null }).emit(MultiSelectEvents.RequestedChange({ selected: next }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const shown = matchOptions(props.options, model.text)
		const byValue = new Map(props.options.map((o) => [o.value, o]))
		const labelId = h.id("label")
		const messageId = h.id("message")
		const message = model.error ?? props.description
		const count = props.max === undefined ? null : `${props.selected.length} of ${props.max}`
		return h.div.attrs(sx(styles.root)).children(
			h.span.attrs({ id: labelId, ...sx(styles.label) }).children(props.label),
			Combobox(h, {
				props: {
					open: model.open,
					inputValue: model.text,
					items: props.options.map((o) => ({ value: o.value, label: o.label, disabled: o.disabled === true })),
					filteredItems: shown.map((o) => ({ value: o.value, label: o.label, disabled: o.disabled === true })),
					value: props.selected,
					multiple: true,
					autoHighlight: model.text.trim() !== "",
					openOnInputClick: true,
					disabled: props.disabled === true,
					...(props.name === undefined ? {} : { name: props.name }),
					removedLabel: "removed",
					side: "bottom",
					align: "start",
					sideOffset: 4,
				},
				onEmit: only({
					RequestedOpen: () => MultiSelectMessage.RequestedOpenList(),
					RequestedClose: () => MultiSelectMessage.RequestedCloseList(),
					// Escape on a closed list would clear every pick at once; here it only closes the list
					Picked: ({ value, reason }) => (reason === "escape-key" ? undefined : MultiSelectMessage.Picked({ selected: Array.isArray(value) ? value : [] })),
					RequestedInputValue: ({ inputValue }) => MultiSelectMessage.RequestedText({ text: inputValue }),
				}),
				view: (combobox) =>
					h.div.children(
						combobox.inputGroup(combobox.chips(h.div)).attrs({ "data-invalid": model.error === null ? undefined : "", "data-disabled": props.disabled === true ? "" : undefined, ...sx(styles.chips) }).children(
							props.selected.map((value) => {
								const option = byValue.get(value)
								const label = option?.label ?? value
								return combobox.chip({ element: h.div.attrs(sx(styles.chip)), value }).children(
									option?.glyph === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(GlyphView(h, option.glyph)),
									h.span.attrs({ title: label, ...sx(styles.chipText) }).children(label),
									props.disabled === true
										? null
										: combobox.chipRemove({ element: h.button.attrs({ type: "button", "aria-label": t(h, "multiSelect.removeLabel", { label }), ...sx(styles.remove) }), value }).children(
												h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" }).children(
													h.path.attrs({ d: "M3 3l6 6M9 3l-6 6", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150) }),
												),
											),
								)
							}),
							combobox.input(
								h.input.attrs({
									"aria-labelledby": labelId,
									"aria-describedby": message === undefined && count === null ? undefined : messageId,
									"aria-invalid": model.error === null ? undefined : "true",
									placeholder: props.selected.length === 0 ? (props.placeholder ?? t(h, "multiSelect.addLabel", { label: props.label.toLowerCase() })) : undefined,
									autocomplete: "off",
									enterkeyhint: "done",
									...sx(styles.input),
								}),
							),
						),
						combobox.positioner(h.div.attrs(sx(styles.positioner))).children(
							combobox.popup(h.div.attrs(sx(styles.popup, motionStyles.popup))).children(
								combobox.list(h.div).children(
									combobox.items.map(({ value }) => {
										const option = byValue.get(value)
										if (option === undefined) return null
										return combobox.item({ element: h.div.attrs(sx(styles.item)), value }).children(
											h.span.attrs({ "aria-hidden": "true", ...sx(styles.box) }).children(
												h.svg.attrs({ viewBox: "0 0 12 12", fill: "none", ...sx(styles.tick) }).children(
													h.path.attrs({ d: "M2.5 6.25l2.25 2.25 4.75-5", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w170) }),
												),
											),
											option.glyph === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(GlyphView(h, option.glyph)),
											h.span.attrs(sx(styles.itemText)).children(
												h.span.attrs(sx(styles.itemLabel)).children(option.label),
												option.description === undefined ? null : h.span.attrs(sx(styles.itemDescription)).children(option.description),
											),
										)
									}),
								),
								combobox.empty(h.div.attrs(sx(styles.empty))).children(t(h, "multiSelect.nothingMatchesText", { text: model.text.trim() })),
							),
						),
					),
			}),
			message === undefined && count === null
				? null
				: h.div.attrs({ id: messageId, ...sx(styles.foot) }).children(
						message === undefined
							? h.span.attrs({ "aria-hidden": "true" })
							: h.p.attrs({ role: model.error === null ? undefined : "alert", ...sx(styles.hint, model.error !== null && styles.error) }).children(message),
						count === null ? null : h.span.attrs(sx(styles.count)).children(count),
					),
		)
	},
})
