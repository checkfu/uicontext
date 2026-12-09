import { Schema } from "effect"

// A workspace map: how a workspace's parts connect, drawn from what runs rather than kept by hand.
// The app says which parts sit in which column (what starts the automations, the automations, what
// they change) and the links its steps make; this places them, routes each line and says, for any
// part, what it connects to. Pure, so a browser draws it as a map and a phone as a list.

export const MapTone = /* @__PURE__ */ Schema.Literals(["neutral", "info", "agent", "success", "warning"])
export type MapTone = typeof MapTone.Type

export const MapItem = /* @__PURE__ */ Schema.Struct({
	/** unique across the map: "workflow:lead-intake" */
	id: Schema.String,
	/** a kind from `kinds`: its name and color */
	kind: Schema.String,
	label: Schema.String,
	/** a line under the label: "On · 5 steps" */
	detail: Schema.optional(Schema.String),
	/** where it opens, in the browser */
	href: Schema.optional(Schema.String),
	/** drawn faded: a draft, or something that's off */
	muted: Schema.optional(Schema.Boolean),
})
export type MapItem = typeof MapItem.Type

export const MapColumn = /* @__PURE__ */ Schema.Struct({ label: Schema.String, items: Schema.Array(MapItem) })
export type MapColumn = typeof MapColumn.Type

export const MapLink = /* @__PURE__ */ Schema.Struct({
	from: Schema.String,
	to: Schema.String,
	/** what `from` does to `to`, as a verb: "starts", "writes", "reads" */
	label: Schema.String,
	/** the same seen from `to`: "started by"; left out, the item lists it as "<from> <label> it" */
	passive: Schema.optional(Schema.String),
})
export type MapLink = typeof MapLink.Type

export const MapKind = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String, tone: MapTone })
export type MapKind = typeof MapKind.Type

export interface PlacedItem extends MapItem {
	readonly x: number
	readonly y: number
	readonly w: number
	readonly h: number
	readonly column: number
}
export interface PlacedLink extends MapLink {
	readonly id: string
	/** the curve, as an SVG path */
	readonly d: string
	/** the arrowhead's triangle */
	readonly head: string
	readonly labelX: number
	readonly labelY: number
}
export interface PlacedMap {
	readonly items: ReadonlyArray<PlacedItem>
	readonly links: ReadonlyArray<PlacedLink>
	readonly columns: ReadonlyArray<{ readonly label: string; readonly x: number }>
	readonly width: number
	readonly height: number
}

export const MAP_ITEM_W = 232
export const MAP_ITEM_H = 60
const GAP_X = 128
const GAP_Y = 16
/** room above the first row for the column names */
const TOP = 40
/** room to the right of the last column for lines that loop back into the same column */
const LOOP = 64

const average = (xs: ReadonlyArray<number>) => (xs.length === 0 ? Infinity : xs.reduce((a, b) => a + b, 0) / xs.length)

/** Links whose both ends are on the map, each once. */
export const knownLinks = (columns: ReadonlyArray<MapColumn>, links: ReadonlyArray<MapLink>): ReadonlyArray<MapLink> => {
	const ids = new Set(columns.flatMap((c) => c.items.map((i) => i.id)))
	const seen = new Set<string>()
	return links.filter((l) => {
		const key = `${l.from}>${l.label}>${l.to}`
		if (!ids.has(l.from) || !ids.has(l.to) || l.from === l.to || seen.has(key)) return false
		seen.add(key)
		return true
	})
}

/**
 * Places the columns side by side. The middle column keeps the app's order; every other column sorts
 * by where its neighbours sit in the middle one, so lines cross less.
 */
export const placeMap = (columns: ReadonlyArray<MapColumn>, links: ReadonlyArray<MapLink>): PlacedMap => {
	const kept = knownLinks(columns, links)
	const anchor = Math.floor((columns.length - 1) / 2)
	const anchorRow = new Map((columns[anchor]?.items ?? []).map((item, row) => [item.id, row]))
	const near = (id: string) =>
		average(kept.flatMap((l) => {
			const other = l.from === id ? l.to : l.to === id ? l.from : undefined
			const row = other === undefined ? undefined : anchorRow.get(other)
			return row === undefined ? [] : [row]
		}))
	const ordered = columns.map((c, n) => (n === anchor ? c.items : c.items.toSorted((a, b) => near(a.id) - near(b.id) || a.label.localeCompare(b.label))))
	const xOf = (n: number) => n * (MAP_ITEM_W + GAP_X)
	const items: Array<PlacedItem> = ordered.flatMap((list, column) =>
		list.map((item, row) => ({ ...item, column, x: xOf(column), y: TOP + row * (MAP_ITEM_H + GAP_Y), w: MAP_ITEM_W, h: MAP_ITEM_H })))
	const byId = new Map(items.map((i) => [i.id, i]))
	const pairs = new Set(kept.map((l) => `${l.from}>${l.to}`))
	const placed = kept.map((l): PlacedLink => {
		// two lines between the same pair, one each way, sit a little apart instead of on top of each other
		const offset = pairs.has(`${l.to}>${l.from}`) ? (l.from < l.to ? -7 : 7) : 0
		return { ...l, id: `${l.from}>${l.label}>${l.to}`, ...route(byId.get(l.from)!, byId.get(l.to)!, offset) }
	})
	const rows = Math.max(1, ...ordered.map((list) => list.length))
	const last = Math.max(0, columns.length - 1)
	return {
		items,
		links: placed,
		columns: columns.map((c, n) => ({ label: c.label, x: xOf(n) })),
		width: xOf(last) + MAP_ITEM_W + LOOP,
		height: TOP + rows * (MAP_ITEM_H + GAP_Y),
	}
}

const arrow = (x: number, y: number, dir: 1 | -1) => `M ${x} ${y} l ${-7 * dir} -4 l 0 8 z`

/** Where a line runs: side to side, looping out to the right when both ends share a column. */
const route = (a: PlacedItem, b: PlacedItem, offset: number) => {
	const ay = a.y + a.h / 2 + offset
	const by = b.y + b.h / 2 + offset
	if (a.column === b.column) {
		const sx = a.x + a.w
		const bulge = 48
		return { d: `M ${sx} ${ay} C ${sx + bulge} ${ay} ${sx + bulge} ${by} ${sx} ${by}`, head: arrow(sx, by, -1), labelX: sx + bulge * 0.75, labelY: (ay + by) / 2 }
	}
	const forward = b.column > a.column
	const sx = forward ? a.x + a.w : a.x
	const ex = forward ? b.x : b.x + b.w
	const dir = forward ? 1 : -1
	if (Math.abs(b.column - a.column) > 1) {
		// skips a column: arch over the top, so the line never runs through the items between
		const peak = 12
		const k = (ex - sx) / 4
		return { d: `M ${sx} ${ay} C ${sx + k} ${peak} ${ex - k} ${peak} ${ex} ${by}`, head: arrow(ex, by, dir), labelX: (sx + ex) / 2, labelY: (ay + by) / 8 + peak * 0.75 }
	}
	const k = (ex - sx) / 2
	return { d: `M ${sx} ${ay} C ${sx + k} ${ay} ${ex - k} ${by} ${ex} ${by}`, head: arrow(ex, by, dir), labelX: (sx + ex) / 2, labelY: (ay + by) / 2 }
}

/** Everything one item touches, and the lines that join them: what a focused item lights up. */
export const neighbourhood = (links: ReadonlyArray<MapLink>, id: string): ReadonlySet<string> =>
	new Set([id, ...links.flatMap((l) => (l.from === id ? [l.to] : l.to === id ? [l.from] : []))])

const capital = (s: string) => (s === "" ? s : `${s[0]!.toUpperCase()}${s.slice(1)}`)

/** What an item connects to, as short sentences: "Starts Lead intake", "Started by Website inquiries". */
export const connectionsOf = (columns: ReadonlyArray<MapColumn>, links: ReadonlyArray<MapLink>, id: string): ReadonlyArray<{ readonly id: string; readonly text: string; readonly other: string }> => {
	const names = new Map(columns.flatMap((c) => c.items.map((i) => [i.id, i.label])))
	return knownLinks(columns, links).flatMap((l) =>
		l.from === id ? [{ id: `${l.from}>${l.label}>${l.to}`, other: l.to, text: `${capital(l.label)} ${names.get(l.to)}` }]
			: l.to === id ? [{ id: `${l.from}>${l.label}>${l.to}`, other: l.from, text: l.passive === undefined ? `${names.get(l.from)} ${l.label} it` : `${capital(l.passive)} ${names.get(l.from)}` }]
				: [])
}
