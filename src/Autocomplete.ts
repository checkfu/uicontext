import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Autocomplete as KitAutocomplete } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { motionStyles } from "./Motion.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { autocompleteLabels } from "./locale/en/autocomplete.ts"

const { t } = labels(autocompleteLabels)

// Autocomplete: a text field that suggests as you type, and keeps whatever you write: a city, a
// job title, an address, a search. Unlike a Combobox, the text is the value; a suggestion only fills
// it in. Suggestions can come from a fixed list the field filters itself, or from the app as the
// text changes (`remote`), such as an address lookup, with a line saying it's looking.
//
//   Autocomplete(h, { key: "city", props: { label: "City", value: model.city, suggestions: cities },
//     onEmit: { RequestedChange: ({ value }) => Msg.ChangedCity({ value }) } })
//
// The kit's Autocomplete: the input is a combobox, Down opens the list and moves through it, Enter
// takes the highlighted suggestion, Escape closes the list and a second Escape clears the text.

export const AutocompleteSuggestion = Schema.Struct({
	value: Schema.String,
	/** what goes in the field when picked */
	label: Schema.String,
	/** a quieter line: "Portugal", "3 open roles" */
	description: Schema.optional(Schema.String),
})
export type AutocompleteSuggestion = typeof AutocompleteSuggestion.Type

export const AutocompleteProps = Schema.Struct({
	/** names the field; shown above it unless `hideLabel` */
	label: Schema.String,
	hideLabel: Schema.optional(Schema.Boolean),
	value: Schema.String,
	suggestions: Schema.Array(AutocompleteSuggestion),
	/** the app filters: the list shows `suggestions` as given, for a lookup as the text changes */
	remote: Schema.optional(Schema.Boolean),
	/** the app is still looking: "Looking…" shows in the list */
	loading: Schema.optional(Schema.Boolean),
	placeholder: Schema.optional(Schema.String),
	/** submits the text under this name */
	name: Schema.optional(Schema.String),
	/** the browser's own autofill hint: "address-level2" for a city */
	autocomplete: Schema.optional(Schema.String),
	/** what the list says when nothing matches; "No suggestions" by default */
	empty: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
})
export type AutocompleteProps = typeof AutocompleteProps.Type

export const AutocompleteEvents = UiSchema.TaggedEnum({
	/** the text, typed or filled in by a suggestion */
	RequestedChange: { value: Schema.String },
})

const Message = UiSchema.TaggedEnum({ Opened: {}, Closed: {}, Updated: { value: Schema.String } })

const styles = stylex.create({
	field: { display: "grid", gap: space.sm, minInlineSize: 0 },
	label: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	hidden: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	group: {
		display: "flex",
		alignItems: "center",
		blockSize: density.control,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":has(input:focus-visible)": color.fg },
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":has(input:disabled)": color.raised },
		boxShadow: { default: "none", ":has(input:focus-visible)": `0 0 0 3px color-mix(in srgb, ${color.focusRing} 24%, transparent)` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-within": "2px solid transparent" },
	},
	input: {
		flexGrow: 1,
		minInlineSize: 0,
		// reaches over the group's border, so the field is the whole control height to a finger
		blockSize: `calc(100% + 2 * ${stroke.control})`,
		marginBlock: `calc(-1 * ${stroke.control})`,
		paddingInline: space.md,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	clear: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: `calc(${density.control} - 8px)`,
		blockSize: `calc(${density.control} - 8px)`,
		marginInlineEnd: space.xs,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		"::after": { content: "''", position: "absolute", inset: -10 },
	},
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: "none", zIndex: 30 },
	popup: {
		boxSizing: "border-box",
		inlineSize: "var(--anchor-width)",
		minInlineSize: 200,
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
		display: "grid",
		gap: space.xxs,
		alignContent: "center",
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		cursor: "default",
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
	},
	itemLabel: { fontSize: font.base, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	match: { fontWeight: weight.semibold },
	itemText: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	note: { paddingBlock: space.sm, paddingInline: space.md, fontSize: font.sm, color: color.muted },
})

/** The label split around the first place the text appears, case ignored, for drawing the match bold. */
export const splitMatch = (label: string, text: string): readonly [string, string, string] => {
	const query = text.trim()
	const at = query === "" ? -1 : label.toLocaleLowerCase().indexOf(query.toLocaleLowerCase())
	return at === -1 ? [label, "", ""] : [label.slice(0, at), label.slice(at, at + query.length), label.slice(at + query.length)]
}

export const Autocomplete = Html.component({
	name: "Autocomplete",
	props: AutocompleteProps,
	model: Schema.Struct({ open: Schema.Boolean }),
	message: Message,
	events: AutocompleteEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ open: false }),
	update: {
		Opened: ($) => $.evolve({ open: true }),
		Closed: ($) => $.evolve({ open: false }),
		Updated: ($, { value }) => $.evolve({ open: $.model.open }).emit(AutocompleteEvents.RequestedChange({ value })),
	},
	view: (h, model) => {
		const props = h.props
		const items = props.suggestions.map((s) => ({ value: s.value, label: s.label }))
		return KitAutocomplete(h, {
			props: {
				open: model.open,
				value: props.value,
				items,
				...(props.remote === true ? { filteredItems: items } : {}),
				autoHighlight: false,
				disabled: props.disabled === true,
				...(props.name === undefined ? {} : { name: props.name }),
				side: "bottom",
				align: "start",
				sideOffset: 4,
			},
			onEmit: only({
				RequestedOpen: () => Message.Opened(),
				RequestedClose: () => Message.Closed(),
				Updated: ({ value }) => Message.Updated({ value }),
			}),
			view: (auto) => {
				const shown = auto.items
				return h.div.attrs(sx(styles.field)).children(
					auto.label(h.div).attrs(sx(props.hideLabel === true ? styles.hidden : styles.label)).children(props.label),
					auto.inputGroup(h.div).attrs(sx(styles.group)).children(
						auto.input(h.input).attrs({ placeholder: props.placeholder, autocomplete: props.autocomplete ?? "off", spellcheck: "false", ...sx(styles.input) }),
						auto.clear({ element: h.button.attrs({ type: "button", "aria-label": t(h, "autocomplete.clearLabel", { label: props.label.toLowerCase() }), ...sx(styles.clear) }) })?.children(
							h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" }).children(
								h.path.attrs({ d: "M3 3l6 6M9 3l-6 6", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round" }),
							),
						),
					),
					auto.positioner(h.div).attrs(sx(styles.positioner)).children(
						auto.popup(h.div).attrs(sx(motionStyles.popup, styles.popup)).children(
							props.loading === true ? h.div.attrs(sx(styles.note)).children(t(h, "autocomplete.looking")) : null,
							auto.empty(h.div).children(props.loading === true ? null : h.div.attrs(sx(styles.note)).children(props.empty ?? t(h, "autocomplete.noSuggestions"))),
							auto.list(h.div).children(
								shown.map(({ value, label }) => {
									const suggestion = props.suggestions.find((s) => s.value === value)
									const [before, match, after] = splitMatch(label, props.value)
									return auto.item({ element: h.div, value }).attrs(sx(styles.item)).children(
										h.span.attrs(sx(styles.itemLabel)).children(before, match === "" ? null : h.span.attrs(sx(styles.match)).children(match), after),
										suggestion?.description === undefined ? null : h.span.attrs(sx(styles.itemText)).children(suggestion.description),
									)
								}),
							),
							auto.status(h.div).attrs(sx(styles.hidden)).children(
								props.loading === true ? t(h, "autocomplete.lookingForSuggestions") : (shown.length === 0 ? "" : countLabel(h, shown.length, "suggestion")),
							),
						),
					),
				)
			},
		})
	},
})
