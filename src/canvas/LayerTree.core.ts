import { Component, Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { directionSource, inlineKey, readingDirection } from "../direction/key.ts"
import { localeSource } from "../locale/key.ts"
import { themeSource } from "../theme/key.ts"
import { box, union } from "./Geometry.ts"
import { type CanvasChange, CanvasChange as CanvasChangeSchema, indexScene, moveChanges, patch, reparent, Shape, type ShapeKind } from "./Scene.ts"

// A canvas's layer tree without a host: its props, the rows it shows, and what a click, a key, a
// drag, a rename or a toggle asks of the app. The browser's `LayerTree` (LayerTree.ts) and the
// phone's (native/canvas/LayerTree.ts) finish it with their rows and input.
//
// The app owns the scene and the selection: every change is a `RequestedChange` it applies like the
// canvas's own.

export const LayerTreeProps = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	shapes: Schema.Array(Shape),
	selection: Schema.Array(Schema.String),
	/** layers can't be renamed, moved, hidden or locked */
	readOnly: Schema.optional(Schema.Boolean),
	agentId: Schema.optional(Schema.String),
})
export type LayerTreeProps = typeof LayerTreeProps.Type

export const Place = /* @__PURE__ */ Schema.Literals(["before", "after", "inside"])
export type Place = typeof Place.Type

export const LayerTreeModel = /* @__PURE__ */ Schema.Struct({
	/** containers the person closed; the rest follow the selection */
	collapsed: Schema.Array(Schema.String),
	/** containers opened by hand or to show the selection */
	expanded: Schema.Array(Schema.String),
	renaming: Schema.NullOr(Schema.Struct({ id: Schema.String, name: Schema.String })),
	drag: Schema.NullOr(Schema.Struct({ ids: Schema.Array(Schema.String), over: Schema.NullOr(Schema.String), place: Place })),
	/** the row that has keyboard focus */
	focus: Schema.NullOr(Schema.String),
	/** the row a Shift-click extends from */
	anchor: Schema.NullOr(Schema.String),
	/** what the search field holds: only matching layers show, with the containers above them */
	query: Schema.String,
})
export type LayerTreeModel = typeof LayerTreeModel.Type

export const LayerTreeMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the selection changed: the rows opened to show it stay open after it moves on */
	ChangedSelection: { ids: Schema.Array(Schema.String) },
	ClickedRow: { id: Schema.String, shift: Schema.Boolean, mod: Schema.Boolean },
	DoubleClickedRow: { id: Schema.String },
	ClickedToggle: { id: Schema.String },
	ClickedHide: { id: Schema.String },
	ClickedLock: { id: Schema.String },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean },
	UpdatedName: { name: Schema.String },
	FinishedRename: {},
	CancelledRename: {},
	StartedDrag: { id: Schema.String },
	MovedDrag: { over: Schema.NullOr(Schema.String), place: Place },
	EndedDrag: { dropped: Schema.Boolean },
	/** for agents */
	/** bring a layer forward or send it back one step among its siblings */
	PressedMove: { id: Schema.String, toward: Schema.Literals(["front", "back"]) },
	/** a finger's way to rename */
	LongPressedRow: { id: Schema.String },
	PickedLayers: { ids: Schema.Array(Schema.String) },
	/** the search field changed; empty shows every layer again */
	TypedQuery: { query: Schema.String },
	RenamedLayer: { id: Schema.String, name: Schema.String },
	/** a host moving focus to a row it has yet to draw (a long tree draws only the rows in view) tries again after a paint */
	CompletedFocus: { found: Schema.Boolean, retry: Schema.Number },
	PaintedFocus: { retry: Schema.Number },
})
export type LayerTreeMessage = typeof LayerTreeMessage.Type

export const LayerTreeEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedSelect: { ids: Schema.Array(Schema.String) },
	RequestedChange: { changes: Schema.Array(CanvasChangeSchema) },
})
export type LayerTreeEvents = typeof LayerTreeEvents.Type

export interface Row {
	readonly shape: Shape
	readonly depth: number
	readonly open: boolean
	readonly hasChildren: boolean
	readonly hiddenByParent: boolean
	readonly lockedByParent: boolean
	/** its name matches the search; false for a container shown only to place a match */
	readonly match: boolean
}

/** The layers a search shows: those whose names hold it, and every container above one. */
export const searchHits = (props: LayerTreeProps, query: string): ReadonlySet<string> | null => {
	const q = query.trim().toLocaleLowerCase()
	if (q === "") return null
	const index = indexScene(props.shapes)
	const hits = new Set<string>()
	for (const shape of props.shapes) {
		if (!shape.name.toLocaleLowerCase().includes(q)) continue
		for (let at: string | null = shape.id; at !== null && !hits.has(at); at = index.byId.get(at)?.parent ?? null) hits.add(at)
	}
	return hits
}

/** The visible rows: front-most first, each container's children under it while it's open. */
export const rowsOf = (props: LayerTreeProps, model: LayerTreeModel): ReadonlyArray<Row> => {
	const index = indexScene(props.shapes)
	const open = openSet(props, model)
	// while searching, the matches and the containers above them, all open
	const hits = searchHits(props, model.query)
	const q = model.query.trim().toLocaleLowerCase()
	const out: Array<Row> = []
	const walk = (parent: string | null, depth: number, hidden: boolean, locked: boolean) => {
		const kids = [...(index.children.get(parent) ?? [])].reverse().filter((s) => hits === null || hits.has(s.id))
		for (const shape of kids) {
			const hasChildren = (index.children.get(shape.id) ?? []).length > 0
			const isOpen = hasChildren && (hits === null ? open.has(shape.id) : (index.children.get(shape.id) ?? []).some((c) => hits.has(c.id)))
			const match = hits !== null && shape.name.toLocaleLowerCase().includes(q)
			out.push({ shape, depth, open: isOpen, hasChildren, hiddenByParent: hidden, lockedByParent: locked, match })
			if (isOpen) walk(shape.id, depth + 1, hidden || shape.hidden === true, locked || shape.locked === true)
		}
	}
	walk(null, 0, false, false)
	return out
}

/** Open containers: those opened by hand, and the parents of the selection, unless closed by hand. */
export const openSet = (props: LayerTreeProps, model: LayerTreeModel) => {
	const index = indexScene(props.shapes)
	const open = new Set(model.expanded)
	for (const id of props.selection) {
		let parent = index.byId.get(id)?.parent ?? null
		while (parent !== null) {
			open.add(parent)
			parent = index.byId.get(parent)?.parent ?? null
		}
	}
	for (const id of model.collapsed) if (!props.selection.some((s) => isWithin(index, s, id))) open.delete(id)
	return open
}

export const isWithin = (index: ReturnType<typeof indexScene>, id: string, container: string) => {
	let parent = index.byId.get(id)?.parent ?? null
	while (parent !== null) {
		if (parent === container) return true
		parent = index.byId.get(parent)?.parent ?? null
	}
	return false
}

/** The change a drop makes: rows read front-most first, so "before" a row means on top of it. */
export const dropChanges = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, over: string, place: Place): ReadonlyArray<CanvasChange> => {
	const index = indexScene(shapes)
	const target = index.byId.get(over)
	if (target === undefined || ids.includes(over) || ids.some((id) => isWithin(index, over, id))) return []
	if (place === "inside") return [...placeInside(shapes, ids, over), reparent(ids, over, null)]
	const parent = target.parent ?? null
	const siblings = (index.children.get(parent) ?? []).map((s) => s.id).filter((id) => !ids.includes(id))
	const at = siblings.indexOf(over)
	const before = place === "before" ? siblings[at + 1] ?? null : over
	return [...(parent === null ? [] : placeInside(shapes, ids, parent)), reparent(ids, parent, before)]
}

/**
 * Layers dropped into a frame from elsewhere land where they can be seen: where they sat in their
 * old frame if that fits, else in the middle, else at the frame's top left. Layers already inside it,
 * and frames that lay out or fit their children, keep them where they are.
 */
const placeInside = (shapes: ReadonlyArray<Shape>, ids: ReadonlyArray<string>, parent: string): ReadonlyArray<CanvasChange> => {
	const index = indexScene(shapes)
	const into = index.byId.get(parent)
	const moving = ids.flatMap((id) => {
		const s = index.byId.get(id)
		return s === undefined || (s.parent ?? null) === parent ? [] : [s]
	})
	if (into === undefined || into.kind === "group" || into.layout !== undefined || moving.length === 0) return []
	const b = union(moving.map((s) => box(s.x, s.y, s.w, s.h)))!
	const fits = (x: number, y: number) => x >= into.x && y >= into.y && x + b.w <= into.x + into.w && y + b.h <= into.y + into.h
	if (fits(b.x, b.y)) return []
	const olds = new Set(moving.map((s) => s.parent ?? null))
	const old = olds.size === 1 ? index.byId.get([...olds][0] ?? "") : undefined
	const kept = old === undefined ? null : { x: b.x + into.x - old.x, y: b.y + into.y - old.y }
	const at = kept !== null && fits(kept.x, kept.y) ? kept
		: b.w <= into.w && b.h <= into.h ? { x: Math.round(into.x + (into.w - b.w) / 2), y: Math.round(into.y + (into.h - b.h) / 2) }
		: { x: into.x, y: into.y }
	return [moveChanges(shapes, moving.map((s) => s.id), at.x - b.x, at.y - b.y)]
}

/** Brings a layer one step toward the front or the back of its siblings; none at the end. */
export const stackChanges = (shapes: ReadonlyArray<Shape>, id: string, toward: "front" | "back"): ReadonlyArray<CanvasChange> => {
	const index = indexScene(shapes)
	const shape = index.byId.get(id)
	if (shape === undefined) return []
	const parent = shape.parent ?? null
	const all = (index.children.get(parent) ?? []).map((s) => s.id)
	const at = all.indexOf(id)
	const rest = all.filter((x) => x !== id)
	if (toward === "front") return at >= all.length - 1 ? [] : [reparent([id], parent, rest[at + 1] ?? null)]
	return at <= 0 ? [] : [reparent([id], parent, rest[at - 1] ?? null)]
}

export const kindIcons: Record<ShapeKind | "auto" | "set", string> = {
	frame: "M8 3v18M16 3v18M3 8h18M3 16h18",
	auto: "M4 5h16v5H4zM4 14h16v5H4z",
	group: "M4 4h6v2M14 4h6v6M20 14v6h-6M10 20H4v-6M4 10V8",
	rect: "M4 5h16v14H4z",
	ellipse: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
	text: "M5 6V4h14v2M12 4v16m-3 0h6",
	sticky: "M5 4h14v10l-6 6H5zM13 20v-6h6",
	line: "M5 19 19 5",
	arrow: "M5 19 19 5m0 0h-8m8 0v8",
	draw: "M3 17c3-6 6 2 9-4s6 0 9-4",
	image: "M4 5h16v14H4zm0 11 5-5 4 4 3-3 4 4M15 9h.01",
	component: "M12 3l4 4-4 4-4-4zM12 13l4 4-4 4-4-4zM7 8l4 4-4 4-4-4zM17 8l4 4-4 4-4-4z",
	instance: "M12 3l9 9-9 9-9-9z",
	set: "M12 3l4 4-4 4-4-4zM12 13l4 4-4 4-4-4zM7 8l4 4-4 4-4-4zM17 8l4 4-4 4-4-4z",
	diamond: "M12 3l9 9-9 9-9-9z",
	path: "M4 18C8 8 16 16 20 6M3 17h2v2H3zM19 5h2v2h-2z",
}

export const iconOf = (shape: Shape) =>
	shape.componentSet === true ? "set" : shape.kind === "frame" && shape.layout !== undefined ? "auto" : shape.kind

const LayerTreeDefinition = /* @__PURE__ */ Component.define({
	name: "LayerTree",
	props: LayerTreeProps,
	model: LayerTreeModel,
	message: LayerTreeMessage,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, direction: directionSource, theme: themeSource },
	events: LayerTreeEvents,
	restore: (model) => ({ ...model, renaming: null, drag: null }),
})

/** The tree's logic: hosts finish it with their rows and input (`Html.component`, `Native.component`). */
export const LayerTreeLogic = /* @__PURE__ */ LayerTreeDefinition.logic({
	init: () => ({ collapsed: [], expanded: [], renaming: null, drag: null, focus: null, anchor: null, query: "" }),
	subscriptions: ($) => [
		$.props.selection.length > 0 && Subscription.make("LayerTree.selection", $.props.selection.join(), () => Stream.make(LayerTreeMessage.ChangedSelection({ ids: $.props.selection }))),
	],
	update: ($, message: LayerTreeMessage) => {
		const p = $.props
		const m = $.model
		const index = indexScene(p.shapes)
		const rows = rowsOf(p, m)
		const select = (ids: ReadonlyArray<string>): LayerTreeEvents => LayerTreeEvents.RequestedSelect({ ids })
		const change = (changes: ReadonlyArray<CanvasChange>): LayerTreeEvents => LayerTreeEvents.RequestedChange({ changes })
		const editable = p.readOnly !== true
		const open = openSet(p, m)
		const toggle = (id: string, to: boolean) => to
			? $.evolve({ expanded: (e) => [...e.filter((x) => x !== id), id], collapsed: (c) => c.filter((x) => x !== id) })
			: $.evolve({ collapsed: (c) => [...c.filter((x) => x !== id), id], expanded: (e) => e.filter((x) => x !== id) })
		switch (message._tag) {
			case "ChangedSelection": {
				const shown = message.ids.flatMap((id) => {
					const up: Array<string> = []
					let parent = index.byId.get(id)?.parent ?? null
					while (parent !== null) {
						up.push(parent)
						parent = index.byId.get(parent)?.parent ?? null
					}
					return up
				})
				const fresh = shown.filter((id) => !m.expanded.includes(id))
				return fresh.length === 0 ? $.model : $.evolve({ expanded: (e) => [...e, ...fresh], collapsed: (c) => c.filter((x) => !shown.includes(x)) })
			}
			case "ClickedRow": {
				const { id } = message
				if (message.mod) {
					const ids = p.selection.includes(id) ? p.selection.filter((x) => x !== id) : [...p.selection, id]
					return $.evolve({ focus: id, anchor: id }).emit(select(ids))
				}
				if (message.shift && m.anchor !== null) {
					const order = rows.map((r) => r.shape.id)
					const a = order.indexOf(m.anchor), b = order.indexOf(id)
					if (a >= 0 && b >= 0) return $.evolve({ focus: id }).emit(select(order.slice(Math.min(a, b), Math.max(a, b) + 1)))
				}
				return $.evolve({ focus: id, anchor: id }).emit(select([id]))
			}
			case "DoubleClickedRow": {
				const shape = index.byId.get(message.id)
				if (!editable || shape === undefined) return m
				return $.evolve({ renaming: { id: shape.id, name: shape.name }, focus: shape.id })
			}
			case "ClickedToggle":
				return toggle(message.id, !open.has(message.id))
			case "ClickedHide": {
				const shape = index.byId.get(message.id)
				return !editable || shape === undefined ? m : $.emit(change([patch([{ id: shape.id, patch: { hidden: shape.hidden !== true } }])]))
			}
			case "ClickedLock": {
				const shape = index.byId.get(message.id)
				if (!editable || shape === undefined) return m
				const locking = shape.locked !== true
				const step = $.emit(change([patch([{ id: shape.id, patch: { locked: locking } }])]))
				return locking && p.selection.includes(shape.id) ? step.emit(select(p.selection.filter((x) => x !== shape.id))) : step
			}
			case "UpdatedName":
				return m.renaming === null ? m : $.evolve({ renaming: { ...m.renaming, name: message.name } })
			case "FinishedRename": {
				if (m.renaming === null) return m
				const { id, name } = m.renaming
				const shape = index.byId.get(id)
				const next = $.evolve({ renaming: null, focus: id })
				return shape === undefined || name.trim() === "" || name.trim() === shape.name ? next : next.emit(change([patch([{ id, patch: { name: name.trim() } }])]))
			}
			case "CancelledRename":
				return m.renaming === null ? m : $.evolve({ renaming: null, focus: m.renaming.id })
			case "PressedKey": {
				const current = m.focus ?? p.selection[0] ?? rows[0]?.shape.id ?? null
				if (current === null) return m
				const at = rows.findIndex((r) => r.shape.id === current)
				const row = rows[at]
				const move = (id: string | undefined) => id === undefined ? m : $.evolve({ focus: id, anchor: id }).emit(select([id]))
				if (message.alt && (message.key === "ArrowUp" || message.key === "ArrowDown")) {
					const changes = editable && row !== undefined ? stackChanges(p.shapes, row.shape.id, message.key === "ArrowUp" ? "front" : "back") : []
					return changes.length === 0 ? m : $.emit(change(changes))
				}
				switch (inlineKey(message.key, readingDirection($.reads))) {
					case "ArrowDown": return move(rows[at + 1]?.shape.id)
					case "ArrowUp": return move(rows[at - 1]?.shape.id)
					case "Home": return move(rows[0]?.shape.id)
					case "End": return move(rows[rows.length - 1]?.shape.id)
					case "ArrowRight":
						if (row === undefined || !row.hasChildren) return m
						return row.open ? move(rows[at + 1]?.shape.id) : toggle(row.shape.id, true)
					case "ArrowLeft":
						if (row === undefined) return m
						if (row.open) return toggle(row.shape.id, false)
						return move(row.shape.parent ?? undefined)
					case "F2":
					case "Enter":
						return editable && row !== undefined ? $.evolve({ renaming: { id: row.shape.id, name: row.shape.name } }) : m
					case "H":
					case "h":
						return message.shift && editable && row !== undefined ? $.emit(change([patch([{ id: row.shape.id, patch: { hidden: row.shape.hidden !== true } }])])) : m
					case "L":
					case "l":
						return message.shift && editable && row !== undefined ? $.emit(change([patch([{ id: row.shape.id, patch: { locked: row.shape.locked !== true } }])])) : m
					default:
						return m
				}
			}
			case "StartedDrag": {
				// a filtered list hides where a layer would land
				if (!editable || m.query.trim() !== "") return m
				const ids = p.selection.includes(message.id) ? p.selection : [message.id]
				const step = $.evolve({ drag: { ids, over: null, place: "before" } })
				return p.selection.includes(message.id) ? step : step.emit(select([message.id]))
			}
			case "MovedDrag":
				return m.drag === null ? m : $.evolve({ drag: { ...m.drag, over: message.over, place: message.place } })
			case "EndedDrag": {
				const drag = m.drag
				const next = $.evolve({ drag: null })
				if (drag === null || !message.dropped || drag.over === null) return next
				const changes = dropChanges(p.shapes, drag.ids, drag.over, drag.place)
				const opened = drag.place === "inside" ? next.evolve({ expanded: (e) => [...e.filter((x) => x !== drag.over), drag.over!] }) : next
				return changes.length === 0 ? opened : opened.emit(change(changes))
			}
			case "PressedMove": {
				const changes = editable ? stackChanges(p.shapes, message.id, message.toward) : []
				return changes.length === 0 ? m : $.emit(change(changes))
			}
			case "LongPressedRow": {
				const shape = index.byId.get(message.id)
				return !editable || shape === undefined ? m : $.evolve({ renaming: { id: shape.id, name: shape.name }, focus: shape.id })
			}
			case "PickedLayers":
				return $.emit(select(message.ids.filter((id) => index.byId.has(id))))
			case "TypedQuery":
				return $.evolve({ query: message.query, drag: null })
			case "RenamedLayer":
				return editable && index.byId.has(message.id) && message.name.trim() !== "" ? $.emit(change([patch([{ id: message.id, patch: { name: message.name.trim() } }])])) : m
			case "CompletedFocus":
			case "PaintedFocus":
				return m
		}
	},
})
