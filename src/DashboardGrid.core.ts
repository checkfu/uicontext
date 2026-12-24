import { Schema } from "effect"

// Where the cards of a dashboard sit on its columns, and what moving or resizing one does to the rest.
// A layout is a list of places in whole columns and rows, counted from 0. No two cards
// ever overlap, and a card rises until it rests on the top or on another card. The same input always
// gives the same layout.

export const GridPlace = /* @__PURE__ */ Schema.Struct({
	/** the card it places */
	id: Schema.String,
	column: Schema.Int,
	row: Schema.Int,
	/** how many columns wide */
	width: Schema.Int,
	/** how many rows tall */
	height: Schema.Int,
})
export type GridPlace = typeof GridPlace.Type
export type GridLayout = ReadonlyArray<GridPlace>

/** A card, and how small and large it may get: 1 by 1 at least, unless it says more, and no wider than the grid. */
export const GridCard = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	minWidth: Schema.optional(Schema.Int),
	maxWidth: Schema.optional(Schema.Int),
	minHeight: Schema.optional(Schema.Int),
	maxHeight: Schema.optional(Schema.Int),
})
export type GridCard = typeof GridCard.Type

export const bottomOf = (layout: GridLayout) => layout.reduce((bottom, { row, height }) => Math.max(bottom, row + height), 0)

/** How many cells two places share; 0 when they don't overlap. */
const shared = (a: GridPlace, b: GridPlace) =>
	Math.max(0, Math.min(a.column + a.width, b.column + b.width) - Math.max(a.column, b.column)) * Math.max(0, Math.min(a.row + a.height, b.row + b.height) - Math.max(a.row, b.row))

const sameSize = (a: GridPlace, b: GridPlace) => a.width === b.width && a.height === b.height
const samePlace = (a: GridPlace, b: GridPlace) => sameSize(a, b) && a.column === b.column && a.row === b.row

/** Row by row, each from its start: the order the cards are read and tabbed through. */
export const readingOrder = (layout: GridLayout): GridLayout => [...layout].sort((a, b) => a.row - b.row || a.column - b.column)

export const sameLayout = (a: GridLayout, b: GridLayout) =>
	a.length === b.length && a.every((place) => b.some((other) => other.id === place.id && samePlace(place, other)))

/** The place moved down until it's clear of every one in `others`. */
const pushDown = (place: GridPlace, others: GridLayout): GridPlace => {
	const hit = others.find((other) => shared(place, other) > 0)
	return hit === undefined ? place : pushDown({ ...place, row: hit.row + hit.height }, others)
}

/** Each card in reading order, as high as it can rise without passing another. Cards that overlap part first. */
export const compact = (layout: GridLayout): GridLayout =>
	readingOrder(readingOrder(layout).reduce<GridLayout>((settled, place) => {
		const clear = pushDown(place, settled)
		// the cards over it, in any of its columns
		const above = settled.filter((other) => other.row < clear.row && shared({ ...clear, row: other.row }, other) > 0)
		return [...settled, { ...clear, row: bottomOf(above) }]
	}, []))

const between = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** The place within its card's limits and the grid's columns. */
export const clampPlace = (place: GridPlace, card: GridCard | undefined, columns: number): GridPlace => {
	const width = Math.min(columns, between(place.width, card?.minWidth ?? 1, card?.maxWidth ?? columns))
	const height = Math.max(1, between(place.height, card?.minHeight ?? 1, card?.maxHeight ?? Infinity))
	return { id: place.id, column: between(place.column, 0, columns - width), row: Math.max(0, place.row), width, height }
}

/**
 * The layout to draw for these cards: each within its limits, and a card the layout doesn't know yet at
 * the end, at its smallest. Places whose card is gone are dropped.
 */
export const layoutOf = (cards: ReadonlyArray<GridCard>, layout: GridLayout, columns: number): GridLayout => {
	const end = bottomOf(layout)
	return compact(cards.map((card) => clampPlace(layout.find(({ id }) => id === card.id) ?? { id: card.id, column: 0, row: end, width: 1, height: 1 }, card, columns)))
}

/**
 * The layout with one card at a new place or size. A card of its own size that it mostly covers trades
 * places with it; every other card in the way moves down.
 */
export const placeCard = (layout: GridLayout, place: GridPlace): GridLayout => {
	const was = layout.find(({ id }) => id === place.id)
	if (was === undefined || samePlace(was, place)) return layout
	const others = layout.filter((other) => other !== was)
	const twin = sameSize(was, place) ? others.find((other) => sameSize(other, place) && shared(other, place) * 2 >= place.width * place.height) : undefined
	if (twin !== undefined) {
		return compact(layout.map((other) => (other === was ? { ...twin, id: was.id } : other === twin ? { ...was, id: twin.id } : other)))
	}
	// on its way down, the cards under it rise into the room it left
	const rest = place.row > was.row ? compact(others) : readingOrder(others)
	return compact(rest.reduce<GridLayout>((settled, other) => [...settled, pushDown(other, settled)], [place]))
}

/** How far a card moves or grows: `[1, 0]` is one column on, `[0, -1]` one row up. */
export type GridStep = readonly [columns: number, rows: number]

/** The layout after `card` moves, or with `sizing` grows, by a step, within its limits and the grid. */
export const changeCard = (layout: GridLayout, card: GridCard, [columns, rows]: GridStep, sizing: boolean, count: number): GridLayout => {
	const place = layout.find(({ id }) => id === card.id)
	if (place === undefined) return layout
	const next = sizing
		? { ...place, width: Math.min(count - place.column, place.width + columns), height: place.height + rows }
		: { ...place, column: place.column + columns, row: place.row + rows }
	return placeCard(layout, clampPlace(next, card, count))
}

/**
 * The layout after one press of an arrow: `changeCard`, but a card moving up or down goes as far as it
 * takes to change something, so it passes a tall card in one press.
 */
export const stepCard = (layout: GridLayout, card: GridCard, [columns, rows]: GridStep, sizing: boolean, count: number): GridLayout => {
	const reach = sizing || rows === 0 ? 1 : bottomOf(layout)
	for (let far = 1; far <= reach; far++) {
		const next = changeCard(layout, card, [columns, rows * far], sizing, count)
		if (!sameLayout(next, layout)) return next
	}
	return layout
}

/**
 * The same cards on fewer columns, in the same reading order: each as wide as it was where that fits,
 * at the first free place after the card before it.
 */
export const fitColumns = (layout: GridLayout, columns: number): GridLayout =>
	readingOrder(layout).reduce<GridLayout>((placed, card) => {
		const width = Math.min(card.width, columns)
		const last = placed.at(-1)
		for (let row = last?.row ?? 0; ; row++) {
			for (let column = row === last?.row ? last.column + last.width : 0; column <= columns - width; column++) {
				const place = { ...card, column, row, width }
				if (placed.every((other) => shared(place, other) === 0)) return [...placed, place]
			}
		}
	}, [])
