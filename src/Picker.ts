import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Menu } from "effect/ui/kit"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Glyph, GlyphView } from "./Glyph.ts"
import { sx } from "./Sx.ts"
import { motionStyles } from "./Motion.ts"
import { color, corner, density, elevation, font, space, stroke } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { pickerLabels } from "./locale/en/picker.ts"

const { t } = labels(pickerLabels)

export const PickerOption = Schema.Struct({ value: Schema.String, label: Schema.String, glyph: Glyph })
export type PickerOption = typeof PickerOption.Type

const PickerMessage = UiSchema.TaggedEnum({
	RequestedOpen: {},
	RequestedClose: {},
	RequestedQuery: { query: Schema.String },
	Highlighted: { value: Schema.NullOr(Schema.String) },
	PickedOption: { value: Schema.String },
})

export const PickerEvents = UiSchema.TaggedEnum({
	/** the person or an agent picked an option; store its value and pass it back as `selected` */
	RequestedChange: { value: Schema.String },
})

type PickerProps = {
	readonly agentId?: string | undefined
	readonly agent?: boolean | undefined
	readonly name: string
	readonly options: ReadonlyArray<PickerOption>
	readonly selected: string | null
	readonly disabled?: boolean | undefined
	readonly readOnly?: boolean | undefined
}

/** Agents read the current value and the choices, and pick one by value, as a person would. */
const PickerAgent = Agent.contract({
	component: "Picker",
	message: PickerMessage,
	id: (props: PickerProps) => props.agentId ?? `picker:${props.name}`,
	label: (_model: { readonly open: boolean }, props) => props.name,
	snapshot: {
		schema: Schema.Struct({ value: Schema.NullOr(Schema.String), label: Schema.NullOr(Schema.String) }),
		from: (_model: { readonly open: boolean }, props) => ({
			value: props.selected,
			label: props.options.find((o) => o.value === props.selected)?.label ?? null,
		}),
	},
	choices: (_model, props) => props.options.map((o) => ({ value: o.value, label: o.label })),
	actions: {
		PickedOption: {
			description: "Choose one of the choices by its value (see page_query)",
			enabled: (_model, props) => props.options.length > 0 && props.disabled !== true && props.readOnly !== true,
			check: (_model, props, message: { readonly value: string }) =>
				props.options.some((o) => o.value === message.value) ? undefined : `${message.value} isn't one of the choices.`,
			// the value is the parent's: done once the new value comes back through props
			settled: (_model, props, message: { readonly value: string }) => props.selected === message.value,
		},
	},
})


const styles = stylex.create({
	trigger: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: density.control,
		width: "100%",
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		textAlign: "start",
		cursor: "default",
		// no fade: the highlight keeps up with the arrow keys
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	compact: { height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control }, width: "auto", minWidth: { default: null, "@media (pointer: coarse)": density.control }, paddingInline: space.sm },
	label: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	disabled: { opacity: 0.5, cursor: "not-allowed", backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "transparent" } } },
	content: {
		width: 240,
		margin: 0,
		padding: 0,
		overflow: "hidden",
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
	},
	input: {
		boxSizing: "border-box",
		height: `calc(${density.control} + 8px)`,
		width: "100%",
		paddingInline: space.lg,
		borderWidth: 0,
		borderBottomWidth: stroke.control,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	list: { maxHeight: 288, overflowY: "auto", overscrollBehavior: "contain", padding: space.xs, margin: 0 },
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: density.control,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontSize: font.base,
		cursor: "default",
		outline: { default: "none", ":focus": "2px solid transparent" },
		backgroundColor: "transparent",
	},
	highlighted: { backgroundColor: color.hover },
	open: { backgroundColor: color.hover },
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: { default: "none", ":focus": "2px solid transparent" } },
	itemText: { flexGrow: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	check: { fontSize: font.sm, color: color.muted },
	empty: { paddingInline: space.md, paddingBlock: space.md, fontSize: font.sm, color: color.faint },
})

/**
 * A property picker, as work apps set a status, an owner or a priority: a button showing the
 * current value that opens a menu you type to filter, with arrow keys, Enter and typeahead (the
 * kit's `Menu`, which renders in the top layer). The caller owns the value and hears `RequestedChange`; the
 * picker owns only whether it's open, what's typed, and which row is highlighted.
 */
export const Picker = Html.component({
	name: "Picker",
	props: Schema.Struct({
		/** this picker's id for agents, unique on the page: "issue-ENG-12-status" */
		agentId: Schema.optional(Schema.String),
		/**
		 * false when the picker sits inside a component whose own contract already exposes this value
		 * (a list's cell editor): the picker then registers no contract, so agents see one entry, not two
		 */
		agent: Schema.optional(Schema.Boolean),
		/** what the property is, for the filter's placeholder and screen readers: "Status" */
		name: Schema.String,
		/** The choices, each with a value, a label and a glyph. */
		options: Schema.Array(PickerOption),
		/** The picked option's value, or null for none. The caller keeps it. */
		selected: Schema.NullOr(Schema.String),
		/** shown on the button when nothing is selected */
		empty: PickerOption,
		/** an icon-only button (a row in a list), or the full row with its label (a properties panel) */
		iconOnly: Schema.optional(Schema.Boolean),
		/** @deprecated Use `iconOnly`. */
		compact: Schema.optional(Schema.Boolean),
		/** the value can't be changed or the list opened, as when the plan or a permission rules it out */
		disabled: Schema.optional(Schema.Boolean),
		/** the list opens to show the choices, but none can be picked: someone else owns the value */
		readOnly: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({ open: Schema.Boolean, query: Schema.String, highlighted: Schema.NullOr(Schema.String) }),
	message: PickerMessage,
	events: PickerEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ open: false, query: "", highlighted: null }),
	subscriptions: ($) => ($.props.agent === false ? [] : [PickerAgent($)]),
	update: {
		RequestedOpen: ($) => ($.props.disabled === true ? $.model : $.evolve({ open: true })),
		RequestedClose: ($) => $.evolve({ open: false, query: "", highlighted: null }),
		RequestedQuery: ($, { query }) => $.evolve({ query }),
		Highlighted: ($, { value }) => $.evolve({ highlighted: value }),
		PickedOption: ($, { value }) =>
			value === $.props.selected || $.props.readOnly === true || $.props.disabled === true
				? $.model
				: $.emit(PickerEvents.RequestedChange({ value })),
	},
	view: (h, model) => {
		const { name, options, selected, empty, disabled, readOnly } = h.props
		const compact = h.props.iconOnly ?? h.props.compact
		const current = options.find((o) => o.value === selected) ?? empty
		return Menu(h, {
			props: {
				open: model.open,
				query: model.query,
				autoHighlight: "always",
				items: options.map((o) => ({ value: o.value, label: o.label, checked: o.value === selected })),
				side: "bottom",
				align: "start",
				sideOffset: 4,
			},
			onEmit: only({
				RequestedOpen: () => PickerMessage.RequestedOpen(),
				RequestedClose: () => PickerMessage.RequestedClose(),
				RequestedQuery: ({ query }) => PickerMessage.RequestedQuery({ query }),
				Picked: ({ value }) => PickerMessage.PickedOption({ value }),
				Highlighted: ({ value }) => PickerMessage.Highlighted({ value }),
			}),
			view: (menu) =>
				h.div.children(
					menu
						.trigger({ element: h.button })
						.attrs({
							"aria-label": `${name}: ${current.label}`,
							"aria-disabled": disabled === true ? "true" : undefined,
							title: readOnly === true ? t(h, "picker.nameReadOnly", { name }) : name,
							...sx(styles.trigger, compact && styles.compact, model.open && styles.open, disabled && styles.disabled),
						})
						.children(
							GlyphView(h, current.glyph),
							compact !== true && h.span.attrs({ title: current.label, ...sx(styles.label) }).children(current.label),
						),
					menu
						.positioner(h.div)
						.attrs(sx(styles.positioner))
						.children(
							menu
								.popup(h.div)
								.attrs(sx(motionStyles.popup, styles.content))
								.children(
									menu.input(h.input).attrs({
										placeholder: readOnly === true ? t(h, "picker.findAName", { name: name.toLowerCase() }) : t(h, "picker.changeName", { name: name.toLowerCase() }),
										"aria-label": t(h, "picker.filterName", { name: name.toLowerCase() }),
										...sx(styles.input),
									}),
									menu
										.list(h.div)
										.attrs(sx(styles.list))
										.children(
											...options.map((o) =>
												menu
													.item({ element: h.div, value: o.value })
													.attrs(sx(styles.item, model.highlighted === o.value && styles.highlighted))
													.children(
														GlyphView(h, o.glyph),
														h.span.attrs(sx(styles.itemText)).children(o.label),
														o.value === selected && h.span.attrs({ "aria-hidden": "true", ...sx(styles.check) }).children("✓"),
													),
											),
											menu.empty(h.div)?.attrs(sx(styles.empty)).children(t(h, "picker.noNameMatchesQuery", { name: name.toLowerCase(), query: model.query.trim() })),
										),
								),
						),
				),
		})
	},
})
