import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Checkbox } from "./Checkbox.ts"
import { Input } from "./FormControls.ts"
import { Slider } from "./Slider.ts"
import { liveRegion, sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { formatNumber } from "./domain/Format.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { facetFiltersLabels } from "./locale/en/facetFilters.ts"

const { t } = labels(facetFiltersLabels)

// FacetFilters: narrows a long list by what its items have: a shop's sizes, colors and price, a
// directory's teams and offices, a job board's locations. Each facet is a section that folds; its
// options are checkboxes with how many items each would match, a long list shows a few with Show
// more and a search box, and an option that matches nothing is off unless it's already on. A range
// facet is a two-thumb slider. What's on shows as chips at the top, each one press to remove, with
// Clear all. The caller keeps the value and works out the counts: store what RequestedChange asks
// for, filter the items, and pass the new counts back.
//
//   FacetFilters(h, { props: { facets, value: model.filters },
//     onEmit: { RequestedChange: ({ value }) => Msg.ChangedFilters({ value }) } })
//
// On a phone, put it in a bottom Sheet whose button says how many results will show.

export const FacetOption = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** how many items it would match, with the other facets as they are */
	count: Schema.optional(Schema.Number),
})
export type FacetOption = typeof FacetOption.Type

export const OptionsFacet = /* @__PURE__ */ Schema.Struct({
	kind: Schema.Literal("options"),
	id: Schema.String,
	label: Schema.String,
	options: Schema.Array(FacetOption),
	/** how many show before Show more; 6 by default */
	limit: Schema.optional(Schema.Number),
})

export const RangeFacet = /* @__PURE__ */ Schema.Struct({
	kind: Schema.Literal("range"),
	id: Schema.String,
	label: Schema.String,
	min: Schema.Number,
	max: Schema.Number,
	step: Schema.optional(Schema.Number),
	/** ISO 4217, for a price: "USD" */
	currency: Schema.optional(Schema.String),
	/** a unit Intl knows, for a measure: "kilogram", "kilometer" */
	unit: Schema.optional(Schema.String),
})

export const Facet = /* @__PURE__ */ Schema.Union([OptionsFacet, RangeFacet])
export type Facet = typeof Facet.Type

/** By facet id: the values ticked in an options facet, or `[low, high]` for a range. A facet left out is off. */
export const FacetValue = /* @__PURE__ */ Schema.Record(Schema.String, Schema.Union([Schema.Array(Schema.String), Schema.Tuple([Schema.Number, Schema.Number])]))
export type FacetValue = typeof FacetValue.Type

export const FacetFiltersProps = /* @__PURE__ */ Schema.Struct({
	facets: Schema.Array(Facet),
	value: FacetValue,
	/** the facets folded at first, by id; every one open by default */
	folded: Schema.optional(Schema.Array(Schema.String)),
	/** an options facet with more options than this gets a search box; 10 by default */
	searchFrom: Schema.optional(Schema.Number),
	/** the region's name; "Filters" by default */
	label: Schema.optional(Schema.String),
	/** starts the ids inside it, unique on the page; "facets" by default */
	id: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type FacetFiltersProps = typeof FacetFiltersProps.Type

export const FacetFiltersEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** store this value, filter the items, and pass back the new counts */
	RequestedChange: { value: FacetValue },
})

const Range = Schema.Tuple([Schema.Number, Schema.Number])

const FacetFiltersMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledFacet: { id: Schema.String },
	ToggledOption: { id: Schema.String, value: Schema.String, on: Schema.Boolean },
	ToggledMore: { id: Schema.String },
	TypedSearch: { id: Schema.String, text: Schema.String },
	MovedRange: { id: Schema.String, range: Range },
	CommittedRange: { id: Schema.String, range: Range },
	ClickedRemove: { id: Schema.String, value: Schema.String },
	ClickedClearAll: {},
})

/** The values ticked in an options facet. */
export const ticked = (value: FacetValue, id: string): ReadonlyArray<string> => {
	const v = value[id]
	return v !== undefined && typeof v[0] !== "number" ? (v as ReadonlyArray<string>) : []
}

/** A range facet's `[low, high]`, or null when it spans the whole range. */
export const rangeOf = (value: FacetValue, facet: Extract<Facet, { kind: "range" }>): readonly [number, number] | null => {
	const v = value[facet.id]
	if (v === undefined || typeof v[0] !== "number") return null
	const [lo, hi] = v as readonly [number, number]
	return lo <= facet.min && hi >= facet.max ? null : [lo, hi]
}

/** The value without one choice: a ticked option, or a whole range facet when `option` is "". */
export const withoutChoice = (value: FacetValue, id: string, option: string): FacetValue => {
	const rest = Object.fromEntries(Object.entries(value).filter(([k]) => k !== id))
	const left = option === "" ? [] : ticked(value, id).filter((v) => v !== option)
	return left.length === 0 ? rest : { ...rest, [id]: left }
}

/** How many choices are on: each ticked option, and each range narrower than its facet. */
export const choicesOn = (facets: ReadonlyArray<Facet>, value: FacetValue): number =>
	facets.reduce((n, f) => n + (f.kind === "options" ? ticked(value, f.id).length : rangeOf(value, f) === null ? 0 : 1), 0)

const formatOf = (facet: Extract<Facet, { kind: "range" }>, locale: string | undefined) => (n: number) =>
	formatNumber(n, locale, facet.currency !== undefined
		? { style: "currency", currency: facet.currency, maximumFractionDigits: 0 }
		: facet.unit !== undefined ? { style: "unit", unit: facet.unit } : {})

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start", gap: space.md, minInlineSize: 0, fontSize: font.sm, color: color.fg },
	chips: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs },
	chip: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		maxInlineSize: "100%",
		minBlockSize: `calc(${density.control} - 6px)`,
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", insetInline: 0, insetBlock: touchArea.reach },
	},
	chipText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	x: { flexShrink: 0, inlineSize: 10, blockSize: 10 },
	clear: {
		minBlockSize: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: "transparent",
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		textDecoration: "underline",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	facet: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xs, paddingBlockEnd: space.md, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	toggle: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.sm,
		inlineSize: "100%",
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: "inherit",
		fontWeight: "inherit",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	toggleText: { minInlineSize: 0, overflowWrap: "anywhere" },
	on: { color: color.muted, fontWeight: weight.regular, fontVariantNumeric: "tabular-nums" },
	chevron: {
		flexShrink: 0,
		inlineSize: 12,
		blockSize: 12,
		color: color.muted,
		transitionProperty: "transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
	},
	chevronOpen: { transform: "rotate(180deg)" },
	body: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xs },
	// [hidden] loses to a display, so a folded body says it outright
	folded: { display: "none" },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, minInlineSize: 0 },
	check: { minInlineSize: 0, overflowWrap: "anywhere" },
	count: { flexShrink: 0, color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	more: {
		justifySelf: "start",
		minBlockSize: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		textDecoration: "underline",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	empty: { margin: 0, color: color.muted, fontSize: font.xs },
	// the thumbs reach past the track's ends: room for their whole touch area
	range: { paddingBlockStart: space.xs, paddingInline: space.sm },
})

const chevron = <M>(h: Html.H<M>, open: boolean) =>
	h.svg.attrs({ viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true", ...sx(styles.chevron, open && styles.chevronOpen) }).children(
		h.path.attrs({ d: "M3 4.5 6 7.5 9 4.5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" }),
	)

const cross = <M>(h: Html.H<M>) =>
	h.svg.attrs({ viewBox: "0 0 10 10", fill: "none", "aria-hidden": "true", ...sx(styles.x) }).children(
		h.path.attrs({ d: "M2 2l6 6M8 2 2 8", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round" }),
	)

/** Filters by facet: checkboxes with counts, Show more and search, ranges, and the active filters as chips. */
export const FacetFilters = /* @__PURE__ */ Html.component({
	name: "FacetFilters",
	props: FacetFiltersProps,
	model: Schema.Struct({
		/** facets folded or unfolded by the person, by id: true is folded */
		folded: Schema.Record(Schema.String, Schema.Boolean),
		/** facets showing every option */
		more: Schema.Array(Schema.String),
		search: Schema.Record(Schema.String, Schema.String),
		/** a range being dragged, before it's let go */
		drafts: Schema.Record(Schema.String, Range),
	}),
	message: FacetFiltersMessage,
	events: FacetFiltersEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ folded: {}, more: [], search: {}, drafts: {} }),
	update: {
		ToggledFacet: ($, { id }) => {
			const folded = $.model.folded[id] ?? ($.props.folded ?? []).includes(id)
			return $.evolve({ folded: { ...$.model.folded, [id]: !folded } })
		},
		ToggledOption: ($, { id, value, on }) => {
			const now = ticked($.props.value, id).filter((v) => v !== value)
			const next = on ? [...now, value] : now
			const rest = Object.fromEntries(Object.entries($.props.value).filter(([k]) => k !== id))
			return $.emit(FacetFiltersEvents.RequestedChange({ value: next.length === 0 ? rest : { ...rest, [id]: next } }))
		},
		ToggledMore: ($, { id }) => $.evolve({ more: $.model.more.includes(id) ? $.model.more.filter((m) => m !== id) : [...$.model.more, id] }),
		TypedSearch: ($, { id, text }) => $.evolve({ search: { ...$.model.search, [id]: text } }),
		MovedRange: ($, { id, range }) => $.evolve({ drafts: { ...$.model.drafts, [id]: range } }),
		CommittedRange: ($, { id, range }) => {
			const facet = $.props.facets.find((f) => f.id === id)
			const drafts = Object.fromEntries(Object.entries($.model.drafts).filter(([k]) => k !== id))
			if (facet === undefined || facet.kind !== "range") return $.evolve({ drafts })
			const whole = range[0] <= facet.min && range[1] >= facet.max
			const rest = Object.fromEntries(Object.entries($.props.value).filter(([k]) => k !== id))
			return $.evolve({ drafts }).emit(FacetFiltersEvents.RequestedChange({ value: whole ? rest : { ...rest, [id]: range } }))
		},
		ClickedRemove: ($, { id, value }) => $.emit(FacetFiltersEvents.RequestedChange({ value: withoutChoice($.props.value, id, value) })),
		ClickedClearAll: ($) => $.evolve({ drafts: {} }).emit(FacetFiltersEvents.RequestedChange({ value: {} })),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "facets"
		const locale = localeOf(h, props.locale)
		const searchFrom = props.searchFrom ?? 10
		const chips = props.facets.flatMap((f) => {
			if (f.kind === "options") {
				return ticked(props.value, f.id).map((v) => ({ key: `${f.id}:${v}`, id: f.id, value: v, label: f.options.find((o) => o.value === v)?.label ?? v }))
			}
			const range = rangeOf(props.value, f)
			if (range === null) return []
			const write = formatOf(f, locale)
			return [{ key: f.id, id: f.id, value: "", label: t(h, "facetFilters.rangeLabel", { label: f.label, from: write(range[0]), to: write(range[1]) }) }]
		})
		return h.section.attrs({ "aria-label": props.label ?? t(h, "facetFilters.filters"), ...sx(styles.root) }).children(
			chips.length === 0
				? null
				: h.div.attrs({ role: "group", "aria-label": t(h, "facetFilters.activeFilters"), ...sx(styles.chips) }).children(
					chips.map((c) =>
						h.button.key(c.key)
							.attrs({ type: "button", "aria-label": t(h, "facetFilters.removeFilter", { label: c.label }), title: c.label, ...sx(styles.chip) })
							.on("click", FacetFiltersMessage.ClickedRemove({ id: c.id, value: c.value }))
							.children(h.span.attrs({ dir: "auto", ...sx(styles.chipText) }).children(c.label), cross(h))),
					h.button.key("clear").attrs({ type: "button", ...sx(styles.clear) }).on("click", FacetFiltersMessage.ClickedClearAll()).children(t(h, "facetFilters.clearAll")),
				),
			props.facets.map((f) => {
				const folded = model.folded[f.id] ?? (props.folded ?? []).includes(f.id)
				const bodyId = `${base}-${f.id}`
				const on = f.kind === "options" ? ticked(props.value, f.id).length : rangeOf(props.value, f) === null ? 0 : 1
				const headingId = `${bodyId}-heading`
				const heading = h.h3.attrs({ id: headingId, ...sx(styles.heading) }).children(
					h.button
						.attrs({
							type: "button",
							"aria-expanded": folded ? "false" : "true",
							"aria-controls": bodyId,
							"aria-label": on === 0 || f.kind === "range" ? undefined : t(h, "facetFilters.selectedLabel", { label: f.label, n: formatNumber(on, locale) }),
							...sx(styles.toggle),
						})
						.on("click", FacetFiltersMessage.ToggledFacet({ id: f.id }))
						.children(
							h.span.attrs({ dir: "auto", ...sx(styles.toggleText) }).children(
								f.label,
								// a folded facet still says how many of its choices are on
								on === 0 || f.kind === "range" ? null : h.span.attrs(sx(styles.on)).children(` · ${formatNumber(on, locale)}`),
							),
							chevron(h, !folded),
						),
				)
				if (f.kind === "range") {
					const write = formatOf(f, locale)
					const current = model.drafts[f.id] ?? rangeOf(props.value, f) ?? [f.min, f.max]
					return h.div.key(f.id).attrs(sx(styles.facet)).children(
						heading,
						h.div.attrs({ id: bodyId, hidden: folded ? "" : undefined, ...sx(styles.body, styles.range, folded && styles.folded) }).children(
							Slider(h, {
								key: `${base}-${f.id}-slider`,
								label: f.label,
								hideLabel: true,
								value: current as readonly [number, number],
								min: f.min,
								max: f.max,
								step: f.step ?? 1,
								format: write,
								onMove: (range) => FacetFiltersMessage.MovedRange({ id: f.id, range }),
								onCommit: (range) => FacetFiltersMessage.CommittedRange({ id: f.id, range }),
							}),
						),
					)
				}
				const chosen = ticked(props.value, f.id)
				const query = (model.search[f.id] ?? "").trim().toLocaleLowerCase(locale)
				const searchable = f.options.length > searchFrom
				const matching = query === "" ? f.options : f.options.filter((o) => o.label.toLocaleLowerCase(locale).includes(query))
				const limit = f.limit ?? 6
				const all = model.more.includes(f.id) || query !== ""
				// past the limit, a ticked option still shows, so what's on is never hidden
				const shown = all ? matching : matching.filter((o, i) => i < limit || chosen.includes(o.value))
				const hidden = matching.length - shown.length
				return h.div.key(f.id).attrs(sx(styles.facet)).children(
					heading,
					h.div.attrs({ id: bodyId, role: "group", "aria-labelledby": headingId, hidden: folded ? "" : undefined, ...sx(styles.body, folded && styles.folded) }).children(
						searchable
							? Input(h, { size: "sm" })
								.attrs({ type: "search", "aria-label": t(h, "facetFilters.searchLabel", { label: f.label }), placeholder: t(h, "facetFilters.searchLabel", { label: f.label }), autocomplete: "off" })
								.value(model.search[f.id] ?? "")
								.on("input", ({ value }) => FacetFiltersMessage.TypedSearch({ id: f.id, text: value }))
							: null,
						h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(matching.length === 0 ? t(h, "facetFilters.noMatches") : null),
						h.ul.attrs(sx(styles.list)).children(
							shown.map((o) => {
								const checked = chosen.includes(o.value)
								const countId = `${bodyId}-${o.value}-count`
								return h.li.key(o.value).attrs(sx(styles.row)).children(
									Checkbox(h, {
										key: `${f.id}:${o.value}`,
										checked,
										label: o.label,
										style: styles.check,
										// nothing to find with it: off, unless it's on now and needs a way off
										disabled: !checked && o.count === 0,
										onToggle: (next) => FacetFiltersMessage.ToggledOption({ id: f.id, value: o.value, on: next }),
										...(o.count === undefined ? {} : { field: { id: `${bodyId}-${o.value}`, "aria-describedby": countId, "aria-invalid": undefined } }),
									}),
									o.count === undefined ? null : h.span.attrs({ id: countId, ...sx(styles.count) }).children(formatNumber(o.count, locale)),
								)
							}),
						),
						hidden > 0 || (model.more.includes(f.id) && query === "" && f.options.length > limit)
							? h.button
								.attrs({ type: "button", "aria-expanded": hidden > 0 ? "false" : "true", "aria-controls": bodyId, ...sx(styles.more) })
								.on("click", FacetFiltersMessage.ToggledMore({ id: f.id }))
								.children(hidden > 0 ? t(h, "facetFilters.showMore", { n: formatNumber(hidden, locale) }) : t(h, "facetFilters.showFewer"))
							: null,
					),
				)
			}),
		)
	},
})
