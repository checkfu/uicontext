import { Component, Mount, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { bottomOf, changeCard, fitColumns, GridCard, type GridLayout, GridPlace, type GridStep, layoutOf, readingOrder, sameLayout, stepCard } from "./DashboardGrid.core.ts"
import { direction, inlineKey, mirrorInRtl } from "./Direction.ts"
import { labels, localeSource } from "./Locale.ts"
import { dashboardGridLabels } from "./locale/en/dashboardGrid.ts"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"

const { t } = labels(dashboardGridLabels)

// DashboardGrid: cards on a grid of columns that people move and resize: a home page of numbers and
// charts, a monitoring wall, a report someone builds. The app owns the layout, whole columns and rows
// per card, and stores the one `onChange` hands it after each finished move or resize.
//
//   DashboardGrid(h, { label: "Overview", editing: model.editing, layout: model.layout,
//     cards: [{ id: "mrr", label: "Revenue", content: () => Stat(h, …) }, { id: "days", label: "Signups by day", minWidth: 2, content: chart }],
//     onChange: (layout) => Msg.ArrangedCards({ layout }) })
//
// While `editing`, each card has a handle on its top edge that moves it and one in its corner that
// sizes it: drag one, or focus it and use the arrow keys, Enter to keep the change, Escape to put it
// back. Cards in the way move down and gaps close upward (DashboardGrid.core.ts).
//
// A container under 640px draws half the columns, and one under 360px a single one, in the same
// reading order. The layout itself stays as it was, so cards are only arranged at full width.
// A card is as tall as its rows: give it content that fits, or that scrolls by itself.

const DashboardGridMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the pointer has a card this many columns and rows from where it was */
	DraggedCard: { id: Schema.String, sizing: Schema.Boolean, columns: Schema.Int, rows: Schema.Int },
	PressedArrow: { id: Schema.String, sizing: Schema.Boolean, columns: Schema.Int, rows: Schema.Int },
	KeptChange: {},
	PutBackChange: {},
})

export const DashboardGridEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A card was moved or resized: the layout to store, every card in it. */
	RequestedChange: { layout: Schema.Array(GridPlace) },
})

const DashboardCard = /* @__PURE__ */ Schema.Struct({ ...GridCard.fields, label: Schema.String })

const Held = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	sizing: Schema.Boolean,
	/** by the pointer, not the keys */
	dragged: Schema.Boolean,
	/** where every card would be if it were kept now */
	layout: Schema.Array(GridPlace),
})

const Said = /* @__PURE__ */ Schema.Struct({ how: Schema.Literals(["changed", "kept", "back"]), sizing: Schema.Boolean, place: GridPlace })

const Cell = /* @__PURE__ */ Html.ref("DashboardGrid.card", "li")
const silent = () => Component.noop

/** how far the pointer moves before a press becomes a drag */
const THRESHOLD = 4

/** Drags a handle's card. The card follows the pointer itself; the grid only hears of whole columns and rows. */
const DragHandle = /* @__PURE__ */ Mount.makeStream("DashboardGrid.DragHandle", { args: { id: Schema.String, sizing: Schema.Boolean, columns: Schema.Int, rowHeight: Schema.Int } }, (node: HTMLElement, { id, sizing, columns, rowHeight }) =>
	Stream.callback<typeof DashboardGridMessage.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let stop: ((message?: typeof DashboardGridMessage.Type) => void) | undefined
				const press = (down: PointerEvent) => {
					const card = node.closest("li")
					const list = card?.parentElement
					if (stop !== undefined || down.button !== 0 || card === null || !list) return
					down.preventDefault()
					node.setPointerCapture(down.pointerId)
					// focused for the keys, without a ring: the pointer already shows where it is
					node.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
					// measured from the grid, so a drag goes on as the page scrolls under it
					const grid = list.getBoundingClientRect()
					const box = card.getBoundingClientRect()
					const from = { x: down.clientX - grid.left, y: down.clientY - grid.top }
					const pointer = { x: down.clientX, y: down.clientY }
					let step = ""
					let dragging = false
					const follow = () => {
						const now = list.getBoundingClientRect()
						const x = pointer.x - now.left - from.x
						const y = pointer.y - now.top - from.y
						if (!dragging && Math.hypot(x, y) < THRESHOLD) return
						dragging = true
						const { columnGap, direction: reading } = getComputedStyle(list)
						const gap = parseFloat(columnGap)
						const across = Math.round((reading === "rtl" ? -x : x) / ((now.width + gap) / columns))
						const below = Math.round(y / (rowHeight + gap))
						if (!sizing) {
							card.dataset["dragging"] = ""
							// inside the grid, with one row under it to drop into
							const held = (at: number, start: number, end: number) => Math.max(start, Math.min(end, at))
							card.style.translate = `${held(x, grid.left - box.left, grid.right - box.right)}px ${held(y, grid.top - box.top, now.height - (box.bottom - grid.top) + rowHeight)}px`
						}
						if (step !== `${across},${below}`) Queue.offerUnsafe(queue, DashboardGridMessage.DraggedCard({ id, sizing, columns: across, rows: below }))
						step = `${across},${below}`
						// near an edge the page scrolls, and its scroll moves the card again
						node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" })
					}
					const listening = new AbortController()
					const { signal } = listening
					stop = (message) => {
						stop = undefined
						listening.abort()
						// the grid draws the card in its new place as it lets go: glide there from here, in one motion
						const drawn = new MutationObserver(() => land())
						const land = () => {
							drawn.disconnect()
							clearTimeout(late)
							delete card.dataset["dragging"]
							card.style.translate = ""
						}
						const late = setTimeout(land, 200)
						if (dragging && message !== undefined) {
							drawn.observe(card, { attributeFilter: ["data-held"] })
							Queue.offerUnsafe(queue, message)
						} else land()
					}
					node.addEventListener("pointermove", (event) => {
						if (event.pointerId !== down.pointerId) return
						pointer.x = event.clientX
						pointer.y = event.clientY
						follow()
					}, { signal })
					node.addEventListener("pointerup", (event) => {
						if (event.pointerId === down.pointerId) stop?.(DashboardGridMessage.KeptChange())
					}, { signal })
					node.addEventListener("lostpointercapture", () => stop?.(DashboardGridMessage.PutBackChange()), { signal })
					document.addEventListener("scroll", follow, { signal, capture: true, passive: true })
					document.addEventListener("keydown", (event) => {
						if (event.key !== "Escape") return
						event.preventDefault()
						event.stopPropagation()
						stop?.(DashboardGridMessage.PutBackChange())
					}, { signal, capture: true })
				}
				node.addEventListener("pointerdown", press)
				return () => {
					node.removeEventListener("pointerdown", press)
					stop?.()
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		)))

const steps: Readonly<Record<string, GridStep>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

const DashboardGridProps = /* @__PURE__ */ Schema.Struct({
	cards: Schema.Array(DashboardCard),
	layout: Schema.Array(GridPlace),
	columns: Schema.Int,
	rowHeight: Schema.Int,
	editing: Schema.Boolean,
})
type Props = typeof DashboardGridProps.Type

const settled = ({ cards, layout, columns }: Props) => layoutOf(cards, layout, columns)
/** The change in progress, unless the cards changed under it. */
const heldIn = (props: Props, held: typeof Held.Type | null) =>
	held !== null && props.editing && held.layout.length === props.cards.length && props.cards.every(({ id }) => held.layout.some((place) => place.id === id)) ? held : null
const placeIn = (layout: GridLayout, id: string) => layout.find((place) => place.id === id) ?? { id, column: 0, row: 0, width: 1, height: 1 }

/**
 * The headless grid: it keeps the change in progress and draws nothing. Apply `card`, and while
 * `editing` its `handle`s, to your own markup.
 */
export const DashboardGridParts = /* @__PURE__ */ Html.component({
	name: "DashboardGrid",
	props: DashboardGridProps,
	model: Schema.Struct({ held: Schema.NullOr(Held), said: Schema.NullOr(Said) }),
	message: DashboardGridMessage,
	restore: false,
	reads: { locale: localeSource, direction },
	events: DashboardGridEvents,
}).make({
	init: () => ({ held: null, said: null }),
	update: {
		DraggedCard: ($, { id, sizing, columns, rows }) => {
			const card = $.props.cards.find((one) => one.id === id)
			if (card === undefined) return $.model
			// from where it was, so dragging it home leaves everything as it was
			const layout = changeCard(settled($.props), card, [columns, rows], sizing, $.props.columns)
			return $.evolve({ held: { id, sizing, dragged: true, layout }, said: { how: "changed", sizing, place: placeIn(layout, id) } })
		},
		PressedArrow: ($, { id, sizing, columns, rows }) => {
			const card = $.props.cards.find((one) => one.id === id)
			const held = heldIn($.props, $.model.held)
			if (card === undefined || held?.dragged === true) return $.model
			const layout = stepCard(held?.layout ?? settled($.props), card, [columns, rows], sizing, $.props.columns)
			return $.evolve({ held: { id, sizing, dragged: false, layout }, said: { how: "changed", sizing, place: placeIn(layout, id) } })
				.run(HtmlCommand.scrollIntoView(Cell.at(id), silent, { block: "nearest" }))
		},
		KeptChange: ($) => {
			const held = heldIn($.props, $.model.held)
			if (held === null) return $.evolve({ held: null })
			const next = $.evolve({ held: null, said: { how: "kept", sizing: held.sizing, place: placeIn(held.layout, held.id) } })
			return sameLayout(held.layout, settled($.props)) ? next : next.emit(DashboardGridEvents.RequestedChange({ layout: held.layout }))
		},
		PutBackChange: ($) => {
			const { held } = $.model
			return held === null ? $.model : $.evolve({ held: null, said: { how: "back", sizing: held.sizing, place: placeIn(settled($.props), held.id) } })
		},
	},
	parts: (p, model) => {
		const { cards, columns, rowHeight, editing } = p.props
		const saved = settled(p.props)
		const held = heldIn(p.props, model.held)
		const layout = held?.layout ?? saved
		const nameOf = (id: string) => cards.find((card) => card.id === id)?.label ?? ""
		const say = ({ how, sizing, place }: typeof Said.Type) => {
			const label = nameOf(place.id)
			if (how === "back") return t(p, "dashboardGrid.back", { label })
			const where = sizing
				? t(p, "dashboardGrid.size", { label, width: place.width, height: place.height })
				: t(p, "dashboardGrid.place", { label, column: place.column + 1, row: place.row + 1 })
			return how === "kept" ? t(p, "dashboardGrid.keep", { place: where }) : where
		}
		return {
			layout,
			held,
			/** the cards in the order to draw them: it stays put during a change, so focus does too */
			order: readingOrder(saved).map(({ id }) => id),
			/** what to say in a live region */
			said: model.said === null ? "" : say(model.said),
			hint: p.part("p", (b) => b.attrs({ id: p.id("hint") })),
			card: p.part("li", (b, id: string) => b.ref(Cell.at(id)).attrs({ "data-held": held?.id === id ? "" : undefined })),
			/** a button that moves the card, or sizes it */
			handle: p.part("button", (b, id: string, sizing: boolean) =>
				b
					.attrs({ type: "button", "aria-label": t(p, sizing ? "dashboardGrid.resize" : "dashboardGrid.move", { label: nameOf(id) }), "aria-describedby": p.id("hint") })
					.on("keydown", ({ key, ctrl, alt, meta }) => {
						if (ctrl || alt || meta) return undefined
						const step = steps[inlineKey(key, p.reads.direction)]
						if (step !== undefined) return DashboardGridMessage.PressedArrow({ id, sizing, columns: step[0], rows: step[1] })
						if (held === null) return undefined
						return key === "Enter" || key === " " ? DashboardGridMessage.KeptChange() : key === "Escape" ? DashboardGridMessage.PutBackChange() : undefined
					}, { preventDefault: true })
					// a change by keys ends where focus does
					.on("blur", () => (held === null || held.dragged ? undefined : DashboardGridMessage.PutBackChange()))
					.onMount(DragHandle({ id, sizing, columns, rowHeight }))),
			editing,
		}
	},
})

const narrow = "@container (max-width: 639.98px)"
const half = "@container (min-width: 360px) and (max-width: 639.98px)"
const single = "@container (max-width: 359.98px)"

const styles = stylex.create({
	root: { containerType: "inline-size", inlineSize: "100%", minInlineSize: 0 },
	// the gap is read by a drag too, to measure a column
	list: { position: "relative", margin: 0, padding: 0, listStyle: "none", columnGap: space.lg },
	// room for the first row's move handles, which sit on the cards' edge
	listEditing: { marginBlockStart: { default: space.lg, [narrow]: 0 } },
	card: {
		position: "absolute",
		insetInlineStart: 0,
		insetBlockStart: 0,
		"--along": { default: "1", ":dir(rtl)": "-1" },
		boxSizing: "border-box",
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr)",
		gridTemplateRows: "minmax(0, 1fr)",
		borderRadius: corner.card,
		outline: { default: "none", ":is([data-held])": `${stroke.focus} solid ${color.focusRing}` },
		boxShadow: { default: "none", ":is([data-dragging])": elevation.menu },
		zIndex: { default: null, ":is([data-held], [data-dragging])": 1 },
	},
	cardEditing: {
		// the card in hand is where it is at once; the others glide, and it glides home when let go
		transitionProperty: { default: "transform, translate", ":is([data-held], [data-dragging])": "none" },
		transitionDuration: motion.move,
		transitionTimingFunction: motion.easeOut,
	},
	landing: { borderWidth: stroke.focus, borderStyle: "dashed", borderColor: color.lineStrong, backgroundColor: color.hover },
	handle: {
		position: "absolute",
		zIndex: 1,
		display: { default: "grid", [narrow]: "none" },
		placeItems: "center",
		padding: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		backgroundColor: { default: color.panel, ":hover": { default: color.panel, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		touchAction: "none",
		userSelect: "none",
		// a drag scrolls the page once its handle is this near an edge
		scrollMargin: 32,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		"::after": { content: touchArea.content, position: "absolute", inset: touchArea.reach },
	},
	move: { insetInline: 0, marginInline: "auto", insetBlockStart: -8, inlineSize: 40, blockSize: 16, borderRadius: corner.pill, cursor: { default: "grab", ":active": "grabbing" } },
	resize: { insetInlineEnd: 0, insetBlockEnd: 0, inlineSize: 20, blockSize: 20, borderStartStartRadius: corner.tag, borderEndEndRadius: corner.card, cursor: { default: "nwse-resize", ":dir(rtl)": "nesw-resize" } },
	narrow: { display: { default: "none", [narrow]: "block" }, marginBlockStart: 0, marginBlockEnd: space.lg, fontSize: font.sm, color: color.muted },
})

const sized = stylex.create({
	list: (full: string, halved: string, stacked: string) => ({ blockSize: { default: full, [half]: halved, [single]: stacked } }),
	card: (at: string, inline: string, block: string, halfAt: string, halfInline: string, singleAt: string) => ({
		transform: { default: at, [half]: halfAt, [single]: singleAt },
		inlineSize: { default: inline, [half]: halfInline, [single]: "100%" },
		blockSize: block,
	}),
})

const MoveMark = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "14", height: "8", viewBox: "0 0 14 8", fill: "currentColor", "aria-hidden": "true" }).children(
		[3, 7, 11].flatMap((x) => [h.circle.key(`a${x}`).attrs({ cx: String(x), cy: "2", r: "1.1" }), h.circle.key(`b${x}`).attrs({ cx: String(x), cy: "6", r: "1.1" })]),
	)
const ResizeMark = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "aria-hidden": "true", ...sx(mirrorInRtl) }).children(
		h.path.attrs({ d: "M10 3 3 10M10 7.5 7.5 10" }),
	)

export interface DashboardGridOptions<M> {
	/** Names the grid among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the cards are: "Overview". */
	readonly label: string
	/** Each card, its name for the handles, how small and large it may get in columns and rows, and what it draws at the size it has. */
	readonly cards: ReadonlyArray<GridCard & { readonly label: string; readonly content: (place: GridPlace) => View.Content<M> }>
	/** Where each card is. A card it leaves out goes at the end, and one that doesn't fit is put right. */
	readonly layout: GridLayout
	/** The layout after a finished move or resize, to store. */
	readonly onChange: (layout: GridLayout) => M
	/** Shows the handles that move and resize the cards. */
	readonly editing?: boolean | undefined
	/** How many columns the layout is for, at full width; 4 by default. */
	readonly columns?: number | undefined
	/** A row's height in whole pixels, without the gap; 152 by default, which fits a Stat. */
	readonly rowHeight?: number | undefined
	/** StyleX styles applied after the grid's own. */
	readonly style?: Style | undefined
}

/** Cards on a grid of columns that people move and resize. */
export const DashboardGrid = <M>(h: Html.H<M>, options: DashboardGridOptions<M>) => {
	const { columns = 4, rowHeight = 152, editing = false } = options
	const halved = Math.ceil(columns / 2)
	const long = (rows: number) => `calc((${rowHeight}px + ${space.lg}) * ${rows} - ${space.lg})`
	const wide = (count: number, of: number) => `calc((100% + ${space.lg}) * ${count / of} - ${space.lg})`
	// moved by transform, which glides without laying the page out; on whole pixels, so text stays sharp
	const to = ({ column, row }: GridPlace, of: number) => `translate(round(to-zero, (100cqi + ${space.lg}) * ${column / of} * var(--along), 1px), calc((${rowHeight}px + ${space.lg}) * ${row}))`
	return DashboardGridParts(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { cards: options.cards.map(({ content: _, ...card }) => card), layout: options.layout, columns, rowHeight, editing },
		onEmit: { RequestedChange: ({ layout }) => options.onChange(layout) },
		view: (grid) => {
			const { layout, held } = grid
			const halfway = fitColumns(layout, halved)
			const stacked = fitColumns(layout, 1)
			const at = (place: GridPlace) => {
				const second = placeIn(halfway, place.id)
				return sized.card(to(place, columns), wide(place.width, columns), long(place.height), to(second, halved), wide(second.width, halved), to(placeIn(stacked, place.id), 1))
			}
			const saved = layoutOf(options.cards, options.layout, columns)
			const moving = held !== null && held.dragged && !held.sizing ? held.id : undefined
			return h.div.attrs(sx(styles.root, options.style)).children(
				editing && grid.hint(h.p).attrs(sx(visuallyHidden)).children(t(h, "dashboardGrid.keys")),
				editing && h.p.attrs(sx(styles.narrow)).children(t(h, "dashboardGrid.narrow")),
				h.ul.attrs({ role: "list", "aria-label": options.label, ...sx(styles.list, editing && styles.listEditing, sized.list(long(bottomOf(layout)), long(bottomOf(halfway)), long(bottomOf(stacked)))) }).children(
					// a dragged card follows the pointer from where it was; this is where it would land
					moving !== undefined && h.li.key("landing").attrs({ role: "presentation", "aria-hidden": "true", ...sx(styles.card, styles.landing, at(placeIn(layout, moving))) }),
					grid.order.flatMap((id) => {
						const card = options.cards.find((one) => one.id === id)
						return card === undefined ? [] : [
							grid.card(h.li.key(`card-${id}`), id).attrs(sx(styles.card, editing && styles.cardEditing, at(placeIn(moving === id ? saved : layout, id)))).children(
								editing && grid.handle(h.button.key("move"), id, false).attrs(sx(styles.handle, styles.move)).children(MoveMark(h)),
								card.content(placeIn(layout, id)),
								editing && grid.handle(h.button.key("resize"), id, true).attrs(sx(styles.handle, styles.resize)).children(ResizeMark(h)),
							),
						]
					}),
				),
				h.p.attrs({ role: "status", ...sx(visuallyHidden) }).children(editing ? grid.said : null),
			)
		},
	})
}
