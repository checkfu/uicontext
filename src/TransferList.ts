import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { buttonStyle } from "./Button.ts"
import { formatNumber } from "./domain/Format.ts"
import { Input } from "./FormControls.ts"
import { liveRegion, sx } from "./Sx.ts"
import { Typeahead, typeTo } from "./Typeahead.core.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { transferListLabels } from "./locale/en/transferList.ts"

const { t } = labels(transferListLabels)

// TransferList: two lists side by side, what's available and what's chosen, and buttons between
// them that move the ticked items across: a role's permissions, a report's columns, a team's
// members, the fields a form shows. Each list searches on its own and ticks all at once; a double
// click or Enter moves an item straight over. The caller keeps which are chosen:
//
//   TransferList(h, { props: { items: permissions, chosen: model.granted, titles: ["Available", "Granted"] },
//     onEmit: { RequestedChange: ({ chosen }) => Msg.Granted({ chosen }) } })
//
// Chosen items keep the order they were moved in, so a column picker's order is the order picked.
// Side by side on a wide screen; on a phone the lists stack and the arrows point down and up.

export const TransferItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** a quieter second line: what a permission allows, a column's field */
	description: Schema.optional(Schema.String),
	/** can't be moved, as a column that must always show */
	disabled: Schema.optional(Schema.Boolean),
})
export type TransferItem = typeof TransferItem.Type

export const TransferListProps = /* @__PURE__ */ Schema.Struct({
	/** Every item, in the order the available list shows them. */
	items: Schema.Array(TransferItem),
	/** The chosen items' ids, in their order. The caller keeps them. */
	chosen: Schema.Array(Schema.String),
	/** The two lists' titles: "Available" and "Selected" by default. */
	titles: Schema.optional(Schema.Tuple([Schema.String, Schema.String])),
	/** A search box over each list; on by default. */
	searchable: Schema.optional(Schema.Boolean),
	/** Starts the ids inside it, unique on the page; "transfer" by default. */
	id: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type TransferListProps = typeof TransferListProps.Type

export const TransferListEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The chosen items asked for, in order: store them and pass them back as `chosen`. */
	RequestedChange: { chosen: Schema.Array(Schema.String) },
})

const Side = /* @__PURE__ */ Schema.Literals(["available", "chosen"])
type Side = typeof Side.Type

const TransferListMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedItem: { side: Side, id: Schema.String, shift: Schema.Boolean },
	DoubleClickedItem: { side: Side, id: Schema.String },
	ClickedSelectAll: { side: Side },
	ClickedMove: { from: Side, all: Schema.Boolean },
	UpdatedQuery: { side: Side, query: Schema.String },
	FocusedItem: { side: Side, id: Schema.String },
	PressedKey: { side: Side, id: Schema.String, key: Schema.String, shift: Schema.Boolean, mod: Schema.Boolean },
	PausedTyping: {},
})

const Ticks = /* @__PURE__ */ Schema.Struct({ available: Schema.Array(Schema.String), chosen: Schema.Array(Schema.String) })

/** The items on one side, in order, and those that match its search. */
export const sideOf = (items: ReadonlyArray<TransferItem>, chosen: ReadonlyArray<string>, side: Side, query = ""): ReadonlyArray<TransferItem> => {
	const picked = new Set(chosen)
	const byId = new Map(items.map((item) => [item.id, item]))
	const list = side === "chosen" ? chosen.flatMap((id) => byId.get(id) ?? []) : items.filter((item) => !picked.has(item.id))
	const words = query.trim().toLowerCase()
	return words === "" ? list : list.filter((item) => item.label.toLowerCase().includes(words) || (item.description?.toLowerCase().includes(words) ?? false))
}

/** `chosen` after moving `ids` from one side to the other: new ones join the end, in the order given. */
export const moved = (chosen: ReadonlyArray<string>, ids: ReadonlyArray<string>, from: Side): ReadonlyArray<string> =>
	from === "available" ? [...chosen, ...ids.filter((id) => !chosen.includes(id))] : chosen.filter((id) => !ids.includes(id))

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 36rem)": "minmax(0, 1fr) auto minmax(0, 1fr)" },
		gap: space.md,
		alignItems: "stretch",
		color: color.fg,
		fontSize: font.sm,
	},
	panel: {
		display: "grid",
		gridTemplateRows: "auto auto minmax(0, 1fr)",
		gridTemplateColumns: "minmax(0, 1fr)",
		minInlineSize: 0,
		blockSize: { default: "17rem", "@container (min-width: 36rem)": "22rem" },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		overflow: "hidden",
	},
	head: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: density.control,
		paddingInline: space.sm,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
	},
	all: { position: "relative", display: "inline-grid", placeItems: "center", inlineSize: { default: 28, "@media (pointer: coarse)": 44 }, blockSize: { default: 28, "@media (pointer: coarse)": 44 }, cursor: "pointer", flexShrink: 0, borderRadius: corner.tag, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	title: { margin: 0, flexGrow: 1, minInlineSize: 0, fontSize: font.sm, fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	count: { flexShrink: 0, color: color.muted, fontVariantNumeric: "tabular-nums" },
	search: { padding: space.sm, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	list: { margin: 0, padding: space.xs, listStyle: "none", overflowY: "auto", overscrollBehavior: "contain", minBlockSize: 0, outline: "none" },
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		paddingBlock: space.xxs,
		borderRadius: corner.control,
		cursor: "pointer",
		userSelect: "none",
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-selected=true])": color.selected,
		},
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	itemOff: { color: color.faint, cursor: "not-allowed" },
	box: {
		boxSizing: "border-box",
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 16,
		blockSize: 16,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: `calc(${corner.tag} - 2px)`,
		backgroundColor: color.panel,
		color: color.accentFg,
	},
	boxOn: { borderColor: color.accent, backgroundColor: color.accent },
	mark: { inlineSize: 12, blockSize: 12, fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
	text: { display: "grid", minInlineSize: 0 },
	label: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	description: { color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	empty: { paddingBlock: space.xl, paddingInline: space.md, textAlign: "center", color: color.muted },
	moves: {
		display: "flex",
		flexDirection: { default: "row", "@container (min-width: 36rem)": "column" },
		justifyContent: "center",
		alignItems: "center",
		gap: space.sm,
	},
	move: { minInlineSize: 44, minBlockSize: { default: null, "@media (pointer: coarse)": 44 }, paddingInline: space.sm },
	// on a phone the lists stack: the arrows point down and up. Right to left, the text already
	// mirrors ‹ and ›, so they turn the other way
	arrow: { display: "inline-block", rotate: { default: "90deg", ":dir(rtl)": { default: "-90deg", "@container (min-width: 36rem)": "0deg" }, "@container (min-width: 36rem)": "0deg" }, transitionProperty: "rotate", transitionDuration: motion.fast },
})

const ItemRef = /* @__PURE__ */ Html.ref("TransferList.item", "li")
const silent = () => Component.noop

const Check = <M>(h: Html.H<M>, state: "true" | "false" | "mixed") =>
	h.span.attrs({ "aria-hidden": "true", ...sx(styles.box, state !== "false" && styles.boxOn) }).children(
		state === "false" ? null : h.svg.attrs({ viewBox: "0 0 12 12", ...sx(styles.mark) }).children(h.path.attrs({ d: state === "mixed" ? "M2.5 6h7" : "M2.25 6.25l2.5 2.5 5-5.5" })),
	)

/** Two lists, available and chosen, with buttons between that move the ticked items across. */
export const TransferList = /* @__PURE__ */ Html.component({
	name: "TransferList",
	props: TransferListProps,
	model: Schema.Struct({
		ticked: Ticks,
		queries: Schema.Struct({ available: Schema.String, chosen: Schema.String }),
		focus: Schema.Struct({ available: Schema.NullOr(Schema.String), chosen: Schema.NullOr(Schema.String) }),
		anchor: Schema.NullOr(Schema.String),
		said: Schema.String,
		typeahead: Typeahead.State,
	}),
	message: TransferListMessage,
	events: TransferListEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ ticked: { available: [], chosen: [] }, queries: { available: "", chosen: "" }, focus: { available: null, chosen: null }, anchor: null, said: "", typeahead: Typeahead.initial }),
	update: {
		ClickedItem: ($, { side, id, shift }) => {
			const item = $.props.items.find((i) => i.id === id)
			if (item === undefined || item.disabled === true) return $.model
			const ticked = $.model.ticked[side]
			const shown = sideOf($.props.items, $.props.chosen, side, $.model.queries[side]).filter((i) => i.disabled !== true).map((i) => i.id)
			const anchor = $.model.anchor
			const next = shift && anchor !== null && shown.includes(anchor)
				? [...new Set([...ticked, ...shown.slice(Math.min(shown.indexOf(anchor), shown.indexOf(id)), Math.max(shown.indexOf(anchor), shown.indexOf(id)) + 1)])]
				: ticked.includes(id) ? ticked.filter((x) => x !== id) : [...ticked, id]
			return $.evolve({ ticked: { ...$.model.ticked, [side]: next }, anchor: id, focus: { ...$.model.focus, [side]: id } })
		},
		DoubleClickedItem: ($, { side, id }) => {
			const item = $.props.items.find((i) => i.id === id)
			if (item === undefined || item.disabled === true) return $.model
			const move = moveOf($, $.props, $.model.ticked, side, [id])
			return $.evolve({ ticked: move.ticked, said: move.said }).emit(TransferListEvents.RequestedChange({ chosen: move.chosen }))
		},
		ClickedSelectAll: ($, { side }) => {
			const shown = sideOf($.props.items, $.props.chosen, side, $.model.queries[side]).filter((i) => i.disabled !== true).map((i) => i.id)
			const ticked = $.model.ticked[side]
			const every = shown.length > 0 && shown.every((id) => ticked.includes(id))
			return $.evolve({ ticked: { ...$.model.ticked, [side]: every ? ticked.filter((id) => !shown.includes(id)) : [...new Set([...ticked, ...shown])] } })
		},
		ClickedMove: ($, { from, all }) => {
			const shown = sideOf($.props.items, $.props.chosen, from, $.model.queries[from]).filter((i) => i.disabled !== true).map((i) => i.id)
			const ids = all ? shown : $.model.ticked[from].filter((id) => shown.includes(id))
			if (ids.length === 0) return $.model
			const move = moveOf($, $.props, $.model.ticked, from, ids)
			return $.evolve({ ticked: move.ticked, said: move.said }).emit(TransferListEvents.RequestedChange({ chosen: move.chosen }))
		},
		UpdatedQuery: ($, { side, query }) => $.evolve({ queries: { ...$.model.queries, [side]: query } }),
		PausedTyping: ($) => $.evolve({ typeahead: Typeahead.reset($.model.typeahead) }),
		FocusedItem: ($, { side, id }) => ($.model.focus[side] === id ? $.model : $.evolve({ focus: { ...$.model.focus, [side]: id } })),
		PressedKey: ($, { side, id, key, shift, mod }) => {
			const shown = sideOf($.props.items, $.props.chosen, side, $.model.queries[side])
			const at = shown.findIndex((i) => i.id === id)
			if (at < 0) return $.model
			const go = (index: number) => {
				const target = shown[Math.max(0, Math.min(shown.length - 1, index))]
				if (target === undefined || target.id === id) return $.model
				const step = $.evolve({ focus: { ...$.model.focus, [side]: target.id } }).run(HtmlCommand.focus(ItemRef.at(`${side}\u0001${target.id}`), silent))
				// Shift+Up and Shift+Down tick as they go
				if (!shift || target.disabled === true) return step
				const ticked = $.model.ticked[side]
				return step.evolve({ ticked: { ...$.model.ticked, [side]: ticked.includes(target.id) ? ticked : [...ticked, target.id] } })
			}
			if (mod && key.toLowerCase() === "a") {
				const all = shown.filter((i) => i.disabled !== true).map((i) => i.id)
				return $.evolve({ ticked: { ...$.model.ticked, [side]: [...new Set([...$.model.ticked[side], ...all])] } })
			}
			// type to jump: the next item that starts with what's been typed; a space mid-word is part of it
			if (!mod && key.length === 1 && (key !== " " || Typeahead.isTyping($.model.typeahead))) {
				const { state, hit } = typeTo($.model.typeahead, key, shown, at, (i) => ({ label: i.label, disabled: i.disabled }))
				const step = $.evolve({ typeahead: state }).run(Typeahead.waitReset(TransferListMessage.PausedTyping))
				return hit === undefined || hit.id === id ? step : step.evolve({ focus: { ...$.model.focus, [side]: hit.id } }).run(HtmlCommand.focus(ItemRef.at(`${side}\u0001${hit.id}`), silent))
			}
			switch (key) {
				case "ArrowDown":
					return go(at + 1)
				case "ArrowUp":
					return go(at - 1)
				case "Home":
					return go(0)
				case "End":
					return go(shown.length - 1)
				case " ": {
					const item = shown[at]!
					if (item.disabled === true) return $.model
					const ticked = $.model.ticked[side]
					return $.evolve({ anchor: id, ticked: { ...$.model.ticked, [side]: ticked.includes(id) ? ticked.filter((x) => x !== id) : [...ticked, id] } })
				}
				case "Enter": {
					// Enter moves what's ticked, or the item under focus when nothing is
					const ticked = $.model.ticked[side].filter((x) => shown.some((i) => i.id === x))
					const ids = ticked.length > 0 ? ticked : shown[at]!.disabled === true ? [] : [id]
					if (ids.length === 0) return $.model
					// focus stays in the list, on the item that takes the moved one's place
					const rest = shown.filter((i) => !ids.includes(i.id))
					const next = shown.slice(at + 1).find((i) => !ids.includes(i.id)) ?? rest.at(-1)
					const move = moveOf($, $.props, $.model.ticked, side, ids)
					const step = $.evolve({ ticked: move.ticked, said: move.said }).emit(TransferListEvents.RequestedChange({ chosen: move.chosen }))
					return next === undefined ? step : step.evolve({ focus: { ...$.model.focus, [side]: next.id } }).run(HtmlCommand.focus(ItemRef.at(`${side}\u0001${next.id}`), silent))
				}
				default:
					return $.model
			}
		},
	},
	view: (h, model) => {
		const props = h.props
		const locale = localeOf(h, props.locale)
		const base = props.id ?? "transfer"
		const titles = props.titles ?? [t(h, "transferList.available"), t(h, "transferList.chosen")]
		const searchable = props.searchable !== false
		const panel = (side: Side, title: string) => {
			const all = sideOf(props.items, props.chosen, side)
			const shown = sideOf(props.items, props.chosen, side, model.queries[side])
			const movable = shown.filter((i) => i.disabled !== true)
			const ticked = model.ticked[side].filter((id) => all.some((i) => i.id === id))
			const tickedShown = movable.filter((i) => ticked.includes(i.id))
			const allState = movable.length > 0 && tickedShown.length === movable.length ? "true" : tickedShown.length > 0 ? "mixed" : "false"
			const stop = shown.find((i) => i.id === model.focus[side])?.id ?? shown[0]?.id
			const titleId = `${base}-${side}-title`
			return h.section.key(side).attrs({ "aria-labelledby": titleId, ...sx(styles.panel) }).children(
				h.div.attrs(sx(styles.head)).children(
					h.span
						.attrs({ role: "checkbox", tabindex: "0", "aria-checked": allState, "aria-label": t(h, "transferList.selectAll", { title }), "aria-disabled": movable.length === 0 ? "true" : undefined, ...sx(styles.all) })
						.on("click", TransferListMessage.ClickedSelectAll({ side }))
						.on("keydown", ({ key }) => (key === " " ? TransferListMessage.ClickedSelectAll({ side }) : undefined), { preventDefault: true })
						.children(Check(h, allState)),
					h.h3.attrs({ id: titleId, dir: "auto", ...sx(styles.title) }).children(title),
					h.span.attrs(sx(styles.count)).children(
						ticked.length > 0
							? t(h, "transferList.ticked", { n: formatNumber(ticked.length, locale), total: formatNumber(all.length, locale) })
							: countLabel(h, all.length, "item", locale),
					),
				),
				searchable
					? h.div.attrs(sx(styles.search)).children(
						Input(h, { size: "sm" })
							.attrs({ type: "search", "aria-label": t(h, "transferList.search", { title }), placeholder: t(h, "transferList.searchPlaceholder"), "aria-controls": `${base}-${side}-list` })
							.value(model.queries[side])
							.on("input", ({ value }) => TransferListMessage.UpdatedQuery({ side, query: value })),
					)
					: h.div,
				shown.length === 0
					? h.p.attrs(sx(styles.empty)).children(all.length === 0 ? t(h, "transferList.empty") : t(h, "transferList.noMatches"))
					: h.ul
						.attrs({ id: `${base}-${side}-list`, role: "listbox", "aria-multiselectable": "true", "aria-labelledby": titleId, ...sx(styles.list) })
						.children(
							shown.map((item) => {
								const on = ticked.includes(item.id)
								return h.li
									.key(item.id)
									.ref(ItemRef.at(`${side}\u0001${item.id}`))
									.attrs({
										role: "option",
										"aria-selected": on ? "true" : "false",
										"aria-disabled": item.disabled === true ? "true" : undefined,
										tabindex: item.id === stop ? "0" : "-1",
										...sx(styles.item, item.disabled && styles.itemOff),
									})
									.on("click", ({ shift }) => TransferListMessage.ClickedItem({ side, id: item.id, shift }))
									.on("dblclick", TransferListMessage.DoubleClickedItem({ side, id: item.id }))
									.on("focus", TransferListMessage.FocusedItem({ side, id: item.id }))
									.on("keydown", ({ key, shift, ctrl, meta, alt }) =>
										key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End" || key === "Enter" || (key.length === 1 && !alt && (!(ctrl || meta) || key.toLowerCase() === "a"))
											? TransferListMessage.PressedKey({ side, id: item.id, key, shift, mod: ctrl || meta })
											: undefined, { preventDefault: true })
									.children(
										Check(h, on ? "true" : "false"),
										h.span.attrs(sx(styles.text)).children(
											h.span.attrs({ dir: "auto", title: item.label, ...sx(styles.label) }).children(item.label),
											item.description === undefined ? null : h.span.attrs({ dir: "auto", ...sx(styles.description) }).children(item.description),
										),
									)
							}),
						),
			)
		}
		const movableOn = (side: Side) => sideOf(props.items, props.chosen, side, model.queries[side]).filter((i) => i.disabled !== true)
		const tickedOn = (side: Side) => movableOn(side).filter((i) => model.ticked[side].includes(i.id)).length
		const moveButton = (from: Side, all: boolean) => {
			const to = from === "available" ? titles[1] : titles[0]
			const count = all ? movableOn(from).length : tickedOn(from)
			const glyph = from === "available" ? (all ? "»" : "›") : all ? "«" : "‹"
			return h.button
				.key(`${from}-${all}`)
				.attrs({
					type: "button",
					"aria-label": all ? t(h, "transferList.moveAll", { title: to }) : t(h, "transferList.move", { title: to }),
					title: all ? t(h, "transferList.moveAll", { title: to }) : t(h, "transferList.move", { title: to }),
					...sx(...buttonStyle({ size: "sm" }), styles.move),
				})
				.disabled(count === 0)
				.on("click", TransferListMessage.ClickedMove({ from, all }))
				// the glyph points along the reading direction, and turns when the lists stack
				.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.arrow) }).children(glyph))
		}
		return h.div.attrs(sx(styles.root)).children(
			panel("available", titles[0]),
			h.div.attrs({ role: "group", "aria-label": t(h, "transferList.moveItems"), ...sx(styles.moves) }).children(
				moveButton("available", false),
				moveButton("available", true),
				moveButton("chosen", false),
				moveButton("chosen", true),
			),
			panel("chosen", titles[1]),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet) }).children(model.said),
		)
	},
})

/** What moving `ids` from one side asks for, the ticks left, and what's said. */
const moveOf = (from: object, props: TransferListProps, ticked: typeof Ticks.Type, side: Side, ids: ReadonlyArray<string>) => {
	const titles = props.titles ?? [t(from, "transferList.available"), t(from, "transferList.chosen")]
	return {
		chosen: moved(props.chosen, ids, side),
		ticked: { ...ticked, [side]: ticked[side].filter((id) => !ids.includes(id)) },
		said: t(from, "transferList.moved", { count: countLabel(from, ids.length, "item", localeOf(from, props.locale)), title: side === "available" ? titles[1] : titles[0] }),
	}
}
