import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Combobox } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { formatCount } from "./domain/Format.ts"
import { only } from "./Emit.ts"
import { Glyph, GlyphView } from "./Glyph.ts"
import { localeSource, t } from "./Locale.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"

// Search List: a filter box over a list you pick one from, drawn in place, for a dialog or a panel:
// "Merge into…", "Move to project…", "Mark as a duplicate of…". Typing filters the list, the arrow
// keys move through it with the focus kept in the box, and Enter or a click picks. Not a Picker,
// which is a button that opens a menu, nor the command menu, which is a dialog of its own.
//
//   SearchList(h, {
//     key: "merge",
//     props: { label: "Find a ticket", items: tickets.map((t) => ({ value: t.id, key: `#${t.id}`, label: t.subject, detail: t.status })) },
//     onEmit: { Picked: ({ value }) => Msg.PickedTarget({ id: value }) },
//   })
//
// The list filters itself on the key, label and detail. To filter some other way, as to show a
// shortlist before anything is typed, pass `filter: "none"`, listen for `Searched` and pass the
// items to show.

export const SearchListItem = Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** a short handle before the label: "ENG-12", "#1042" */
	key: Schema.optional(Schema.String),
	/** a quieter second line: "Open · Same requester · Mon" */
	detail: Schema.optional(Schema.String),
	glyph: Schema.optional(Glyph),
	disabled: Schema.optional(Schema.Boolean),
})
export type SearchListItem = typeof SearchListItem.Type

export const SearchListProps = Schema.Struct({
	/** names the box and the list for screen readers: "Find a ticket" */
	label: Schema.String,
	items: Schema.Array(SearchListItem),
	/** the picked item, marked with a check, for a pick a button confirms */
	selected: Schema.optional(Schema.NullOr(Schema.String)),
	placeholder: Schema.optional(Schema.String),
	/** "none": the app filters, on `Searched`, and passes the items to show */
	filter: Schema.optional(Schema.Literals(["contains", "none"])),
	/** what the list says when nothing is left; "No results for “…”" by default */
	empty: Schema.optional(Schema.String),
	/** this list's id for agents, unique on the page */
	agentId: Schema.optional(Schema.String),
})
export type SearchListProps = typeof SearchListProps.Type

export const SearchListEvents = UiSchema.TaggedEnum({
	/** the text in the box changed */
	Searched: { query: Schema.String },
	/** the person or an agent picked an item, by click or Enter */
	Picked: { value: Schema.String },
})

const Message = UiSchema.TaggedEnum({ Typed: { query: Schema.String }, Picked: { value: Schema.String } })

/** The items whose key, label or detail hold the text, case ignored. */
export const searchListMatches = (items: ReadonlyArray<SearchListItem>, query: string) => {
	const needle = query.trim().toLocaleLowerCase()
	return needle === "" ? items : items.filter((i) => [i.key, i.label, i.detail].some((s) => s !== undefined && s.toLocaleLowerCase().includes(needle)))
}

const shownOf = (model: { readonly query: string }, props: SearchListProps) => (props.filter === "none" ? props.items : searchListMatches(props.items, model.query))

/** Agents type to filter and pick an item by value, as a person would. */
const SearchListAgent = Agent.contract({
	component: "SearchList",
	message: Message,
	id: (props: SearchListProps) => props.agentId ?? `search-list:${props.label}`,
	label: (_model: { readonly query: string }, props) => props.label,
	snapshot: {
		schema: Schema.Struct({ query: Schema.String, selected: Schema.NullOr(Schema.String), shown: Schema.Number }),
		from: (model: { readonly query: string }, props) => ({ query: model.query, selected: props.selected ?? null, shown: shownOf(model, props).length }),
	},
	choices: (model, props) => shownOf(model, props).filter((i) => i.disabled !== true).map((i) => ({ value: i.value, label: i.key === undefined ? i.label : `${i.key} ${i.label}` })),
	actions: {
		Typed: { description: "Type in the box to filter the list" },
		Picked: {
			description: "Pick an item by its value (see page_query)",
			check: (_model, props, message: { readonly value: string }) =>
				props.items.some((i) => i.value === message.value && i.disabled !== true) ? undefined : `${message.value} isn't in the list.`,
		},
	},
})

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minInlineSize: 0 },
	group: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		blockSize: `calc(${density.control} + 4px)`,
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":has(input:focus-visible)": color.fg },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.muted,
		boxShadow: { default: "none", ":has(input:focus-visible)": `0 0 0 3px color-mix(in srgb, ${color.focusRing} 24%, transparent)` },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	input: {
		flexGrow: 1,
		minInlineSize: 0,
		blockSize: "100%",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	list: {
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		maxBlockSize: 320,
		margin: 0,
		padding: 0,
		overflowY: "auto",
		overscrollBehavior: "contain",
		scrollPaddingBlock: space.xs,
		outline: "none",
	},
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexShrink: 0,
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		fontSize: font.sm,
		color: color.fg,
		cursor: { default: "pointer", ":is([aria-disabled=true])": "not-allowed" },
		opacity: { default: 1, ":is([aria-disabled=true])": 0.5 },
		// no fade: the highlight keeps up with the arrow keys
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.selected },
	},
	key: { flexShrink: 0, color: color.faint, fontVariantNumeric: "tabular-nums" },
	text: { display: "grid", gap: space.xxs, flexGrow: 1, minInlineSize: 0 },
	label: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	detail: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	check: { flexShrink: 0, color: color.fg },
	empty: { margin: 0, paddingBlock: space.md, paddingInline: space.md, fontSize: font.sm, color: color.muted, display: { default: "block", ":empty": "none" } },
	hidden: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const searchIcon = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
		h.circle.attrs({ cx: "7", cy: "7", r: "4.5", stroke: "currentColor", "stroke-width": "1.5" }),
		h.path.attrs({ d: "M10.5 10.5L14 14", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round" }),
	)

export const SearchList = Html.component({
	name: "SearchList",
	props: SearchListProps,
	model: Schema.Struct({ query: Schema.String }),
	message: Message,
	events: SearchListEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ query: "" }),
	subscriptions: ($) => [SearchListAgent($)],
	update: {
		Typed: ($, { query }) => $.evolve({ query }).emit(SearchListEvents.Searched({ query })),
		Picked: ($, { value }) =>
			$.props.items.some((i) => i.value === value && i.disabled !== true) ? $.emit(SearchListEvents.Picked({ value })) : $.model,
	},
	view: (h, model) => {
		const props = h.props
		const shown = shownOf(model, props)
		return Combobox(h, {
			props: {
				open: false,
				inline: true,
				inputValue: model.query,
				items: shown.map((i) => ({ value: i.value, label: i.label, disabled: i.disabled })),
				value: props.selected ?? null,
				filter: "none",
				autoHighlight: true,
				highlightItemOnHover: true,
			},
			onEmit: only({
				// the box keeps what was typed: a pick doesn't fill it in
				RequestedInputValue: ({ inputValue, reason }) => (reason === "input-change" || reason === "input-clear" ? Message.Typed({ query: inputValue }) : undefined),
				Picked: ({ value }) => (typeof value === "string" ? Message.Picked({ value }) : undefined),
			}),
			view: (box) =>
				h.div.attrs(sx(styles.root)).children(
					box.inputGroup(h.div).attrs(sx(styles.group)).children(
						searchIcon(h),
						box.input(h.input).attrs({ type: "text", enterkeyhint: "go", "aria-label": props.label, placeholder: props.placeholder, autofocus: "", ...sx(styles.input) }),
					),
					box.empty(h.div).attrs(sx(styles.empty)).children(
						shown.length === 0 && (props.empty ?? t(h, "search.noResultsForQuery", { query: model.query.trim() })),
					),
					box.list(h.div).attrs({ "aria-label": props.label, ...sx(styles.list) }).children(
						box.items.map(({ value }) => {
							const item = shown.find((i) => i.value === value)
							if (item === undefined) return null
							return box.item({ element: h.div, value }).attrs(sx(styles.item)).children(
								item.glyph !== undefined && GlyphView(h, item.glyph),
								item.key !== undefined && h.span.attrs(sx(styles.key)).children(item.key),
								h.span.attrs(sx(styles.text)).children(
									h.span.attrs(sx(styles.label)).children(item.label),
									item.detail !== undefined && h.span.attrs(sx(styles.detail)).children(item.detail),
								),
								box.itemIndicator({ element: h.span.attrs(sx(styles.check)), value })?.children("✓"),
							)
						}),
					),
					box.status(h.div).attrs(sx(styles.hidden)).children(model.query.trim() === "" ? "" : formatCount(shown.length, "result")),
				),
		})
	},
})
