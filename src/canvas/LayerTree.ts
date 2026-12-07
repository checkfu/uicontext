import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { sx } from "../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { touchArea } from "../touch.stylex.ts"
import { canvasColor } from "./canvas.stylex.ts"
import { type CanvasChange, CanvasChange as CanvasChangeSchema, indexScene, isContainer, patch, reparent, Shape, type ShapeKind } from "./Scene.ts"
import { direction, inlineKey } from "../Direction.ts"
import { labels, localeSource } from "../Locale.ts"
import { layerTreeLabels } from "../locale/en/layerTree.ts"

const { t } = labels(layerTreeLabels)

// LayerTree: a canvas's layers as a tree, front-most first, as they stack. Each row has its type's
// icon and name; hovering or focusing it shows hide and lock, which stay visible once on. Click
// selects (Shift adds a range, Mod adds or removes one), double-click or F2 renames in place, and a
// drag moves layers before, after or into another, with a line or a highlight showing where they
// land. The canvas's selection opens its parents and scrolls into view.
//
// Keyboard: one Tab stop; Up and Down move and select, Right opens or moves in, Left closes or moves
// out, F2 renames, Shift+H hides and Shift+L locks.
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

const Place = /* @__PURE__ */ Schema.Literals(["before", "after", "inside"])
type Place = typeof Place.Type

const LayerTreeModel = /* @__PURE__ */ Schema.Struct({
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
})
type LayerTreeModel = typeof LayerTreeModel.Type

const LayerTreeMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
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
	PickedLayers: { ids: Schema.Array(Schema.String) },
	RenamedLayer: { id: Schema.String, name: Schema.String },
})
type LayerTreeMessage = typeof LayerTreeMessage.Type

export const LayerTreeEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedSelect: { ids: Schema.Array(Schema.String) },
	RequestedChange: { changes: Schema.Array(CanvasChangeSchema) },
})
type LayerTreeEvents = typeof LayerTreeEvents.Type

interface Row {
	readonly shape: Shape
	readonly depth: number
	readonly open: boolean
	readonly hasChildren: boolean
	readonly hiddenByParent: boolean
	readonly lockedByParent: boolean
}

/** The visible rows: front-most first, each container's children under it while it's open. */
const rowsOf = (props: LayerTreeProps, model: LayerTreeModel): ReadonlyArray<Row> => {
	const index = indexScene(props.shapes)
	const open = openSet(props, model)
	const out: Array<Row> = []
	const walk = (parent: string | null, depth: number, hidden: boolean, locked: boolean) => {
		const kids = [...(index.children.get(parent) ?? [])].reverse()
		for (const shape of kids) {
			const hasChildren = (index.children.get(shape.id) ?? []).length > 0
			const isOpen = hasChildren && open.has(shape.id)
			out.push({ shape, depth, open: isOpen, hasChildren, hiddenByParent: hidden, lockedByParent: locked })
			if (isOpen) walk(shape.id, depth + 1, hidden || shape.hidden === true, locked || shape.locked === true)
		}
	}
	walk(null, 0, false, false)
	return out
}

/** Open containers: those opened by hand, and the parents of the selection, unless closed by hand. */
const openSet = (props: LayerTreeProps, model: LayerTreeModel) => {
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

const isWithin = (index: ReturnType<typeof indexScene>, id: string, container: string) => {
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
	if (place === "inside") return [reparent(ids, over, null)]
	const parent = target.parent ?? null
	const siblings = (index.children.get(parent) ?? []).map((s) => s.id).filter((id) => !ids.includes(id))
	const at = siblings.indexOf(over)
	const before = place === "before" ? siblings[at + 1] ?? null : over
	return [reparent(ids, parent, before)]
}

/** Follows a row drag: which row the pointer is over and where on it. A press that doesn't move is a click. */
const TrackDrag = /* @__PURE__ */ Mount.makeStream("LayerTree.TrackDrag", {}, (node: HTMLElement) =>
	Stream.callback<LayerTreeMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let press: { id: string; x: number; y: number; pointer: number } | null = null
				let dragging = false
				const rowAt = (e: PointerEvent) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-layer]") ?? null
				const down = (e: PointerEvent) => {
					if (e.button !== 0) return
					const row = (e.target as Element).closest<HTMLElement>("[data-layer]")
					if (row === null || (e.target as Element).closest("button, input") !== null) return
					press = { id: row.dataset["layer"]!, x: e.clientX, y: e.clientY, pointer: e.pointerId }
				}
				const move = (e: PointerEvent) => {
					if (press === null || e.pointerId !== press.pointer) return
					if (!dragging) {
						if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return
						dragging = true
						node.setPointerCapture(e.pointerId)
						Queue.offerUnsafe(queue, LayerTreeMessage.StartedDrag({ id: press.id }))
					}
					const row = rowAt(e)
					if (row === null || !node.contains(row)) {
						Queue.offerUnsafe(queue, LayerTreeMessage.MovedDrag({ over: null, place: "before" }))
						return
					}
					const r = row.getBoundingClientRect()
					const t = (e.clientY - r.top) / r.height
					const container = row.dataset["container"] === "true"
					const place: Place = container ? (t < 0.25 ? "before" : t > 0.75 ? "after" : "inside") : t < 0.5 ? "before" : "after"
					Queue.offerUnsafe(queue, LayerTreeMessage.MovedDrag({ over: row.dataset["layer"]!, place }))
				}
				const up = (e: PointerEvent) => {
					if (press === null || e.pointerId !== press.pointer) return
					if (dragging) Queue.offerUnsafe(queue, LayerTreeMessage.EndedDrag({ dropped: e.type === "pointerup" }))
					press = null
					dragging = false
				}
				// the click after a drag would select the row it ended on
				const click = (e: MouseEvent) => { if (dragging) e.stopPropagation() }
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointermove", move)
				node.addEventListener("pointerup", up)
				node.addEventListener("pointercancel", up)
				node.addEventListener("click", click, true)
				return () => {
					node.removeEventListener("pointerdown", down)
					node.removeEventListener("pointermove", move)
					node.removeEventListener("pointerup", up)
					node.removeEventListener("pointercancel", up)
					node.removeEventListener("click", click, true)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

/** Scrolls the selected row into view when the selection changes from elsewhere. */
const Reveal = /* @__PURE__ */ Mount.makeStream("LayerTree.Reveal", { args: { id: Schema.NullOr(Schema.String) } }, (node: HTMLElement, _args, changes) =>
	changes.pipe(
		Stream.tap(({ id }) => Effect.sync(() => {
			if (id === null) return
			requestAnimationFrame(() => node.querySelector(`[data-layer="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" }))
		})),
		Stream.drain,
	),
)

const RowRef = /* @__PURE__ */ Html.ref("LayerTree.row", "div")
const NameRef = /* @__PURE__ */ Html.ref("LayerTree.name", "input")
const silent = () => Component.noop

const kindIcons: Record<ShapeKind | "auto" | "set", string> = {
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
}

const iconOf = (shape: Shape) =>
	shape.componentSet === true ? "set" : shape.kind === "frame" && shape.layout !== undefined ? "auto" : shape.kind

const styles = stylex.create({
	root: { position: "relative", display: "flex", flexDirection: "column", minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", paddingBlock: space.xs, outline: "none" },
	row: {
		position: "relative",
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		height: { default: `calc(${density.row} - 8px)`, "@media (pointer: coarse)": density.row },
		paddingInlineEnd: space.xs,
		marginInline: space.xs,
		borderRadius: `calc(${corner.control} - 2px)`,
		color: color.fg,
		fontSize: font.xs,
		cursor: "default",
		userSelect: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	selected: { backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": { default: color.selected, ":hover": color.selected } } },
	inSelected: { backgroundColor: { default: "light-dark(rgb(11 132 243 / 0.06), rgb(61 156 255 / 0.1))", "@media (hover: hover) and (pointer: fine)": { default: "light-dark(rgb(11 132 243 / 0.06), rgb(61 156 255 / 0.1))", ":hover": color.hover } } },
	dropInside: { boxShadow: `inset 0 0 0 1.5px ${canvasColor.selection}` },
	faded: { color: color.faint },
	component: { color: canvasColor.component },
	chevron: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: 16,
		height: 16,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.faint,
		// a finger gets 44px around it
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		cursor: "pointer",
		// a closed chevron points toward the end of the line
		rotate: { default: "0deg", ":dir(rtl)": "180deg" },
		transitionProperty: "rotate",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	chevronOpen: { rotate: "90deg" },
	spacer: { flexShrink: 0, width: 16 },
	icon: { flexShrink: 0, color: color.muted },
	name: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	frameName: { fontWeight: weight.semibold },
	input: {
		flexGrow: 1,
		minWidth: 0,
		height: 22,
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: `calc(${corner.tag} - 2px)`,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${canvasColor.selection}`,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" },
		outline: "none",
	},
	toggle: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: { default: 22, "@media (pointer: coarse)": 32 },
		height: 22,
		// a finger gets 44px around it
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.tag} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		opacity: { default: 0, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, [stylex.when.ancestor(":focus-visible")]: 1, ":focus-visible": 1, "@media (hover: none)": 1 },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	toggleShown: { opacity: 1 },
	line: { position: "absolute", insetInlineEnd: 0, height: 2, borderRadius: `calc(${corner.tag} - 5px)`, backgroundColor: canvasColor.selection, pointerEvents: "none" },
	lineBefore: { top: -1 },
	lineAfter: { bottom: -1 },
	empty: { margin: 0, padding: space.lg, color: color.faint, fontSize: font.xs },
})

const dyn = stylex.create({
	indent: (paddingInlineStart: string) => ({ paddingInlineStart }),
	lineStart: (insetInlineStart: string) => ({ insetInlineStart }),
})

const Glyph = <M>(h: Html.H<M>, d: string, size = 14) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
		.children(h.path.attrs({ d }))

const eye = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
const eyeOff = "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.3 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6"
const lock = "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3"
const unlock = "M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2"

const LayerTreeAgent = Agent.contract({
	component: "LayerTree",
	message: LayerTreeMessage,
	id: (props: LayerTreeProps) => props.agentId ?? `layers:${props.label}`,
	label: (_m: LayerTreeModel, props: LayerTreeProps) => props.label,
	snapshot: {
		schema: Schema.Struct({ rows: Schema.Array(Schema.String), selection: Schema.Array(Schema.String) }),
		from: (m: LayerTreeModel, p: LayerTreeProps) => ({
			rows: rowsOf(p, m).slice(0, 80).map((r) => `${"  ".repeat(r.depth)}${r.shape.id}: ${r.shape.name} (${r.shape.kind}${r.shape.hidden === true ? ", hidden" : ""}${r.shape.locked === true ? ", locked" : ""})`),
			selection: p.selection,
		}),
	},
	actions: {
		PickedLayers: { description: "Select layers by id" },
		RenamedLayer: { description: "Rename a layer by id", enabled: (_m, p) => p.readOnly !== true },
	},
})

export const LayerTree = /* @__PURE__ */ Html.component({
	name: "LayerTree",
	props: LayerTreeProps,
	model: LayerTreeModel,
	message: LayerTreeMessage,
	reads: { locale: localeSource, direction },
	events: LayerTreeEvents,
	restore: (model) => ({ ...model, renaming: null, drag: null }),
}).make({
	init: () => ({ collapsed: [], expanded: [], renaming: null, drag: null, focus: null, anchor: null }),
	subscriptions: ($) => [LayerTreeAgent($)],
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
		const focusRow = (id: string) => HtmlCommand.focus(RowRef.at(id), silent)
		switch (message._tag) {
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
				return $.evolve({ renaming: { id: shape.id, name: shape.name } }).run(HtmlCommand.focus(NameRef, silent), HtmlCommand.select(NameRef, silent))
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
				const next = $.evolve({ renaming: null }).run(focusRow(id))
				return shape === undefined || name.trim() === "" || name.trim() === shape.name ? next : next.emit(change([patch([{ id, patch: { name: name.trim() } }])]))
			}
			case "CancelledRename":
				return m.renaming === null ? m : $.evolve({ renaming: null }).run(focusRow(m.renaming.id))
			case "PressedKey": {
				const current = m.focus ?? p.selection[0] ?? rows[0]?.shape.id ?? null
				if (current === null) return m
				const at = rows.findIndex((r) => r.shape.id === current)
				const row = rows[at]
				const move = (id: string | undefined) => id === undefined ? m : $.evolve({ focus: id, anchor: id }).emit(select([id])).run(focusRow(id))
				switch (inlineKey(message.key, $.reads.direction)) {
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
						return editable && row !== undefined ? $.evolve({ renaming: { id: row.shape.id, name: row.shape.name } }).run(HtmlCommand.focus(NameRef, silent), HtmlCommand.select(NameRef, silent)) : m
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
				if (!editable) return m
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
			case "PickedLayers":
				return $.emit(select(message.ids.filter((id) => index.byId.has(id))))
			case "RenamedLayer":
				return editable && index.byId.has(message.id) && message.name.trim() !== "" ? $.emit(change([patch([{ id: message.id, patch: { name: message.name.trim() } }])])) : m
		}
	},
	view: (h, model) => {
		const p = h.props
		const rows = rowsOf(p, model)
		const index = indexScene(p.shapes)
		const selected = new Set(p.selection)
		const tabStop = model.focus !== null && rows.some((r) => r.shape.id === model.focus) ? model.focus : p.selection.find((id) => rows.some((r) => r.shape.id === id)) ?? rows[0]?.shape.id
		const drag = model.drag
		const revealId = p.selection.length > 0 ? p.selection[p.selection.length - 1]! : null
		if (rows.length === 0) return h.div.attrs(sx(styles.root)).children(h.p.attrs(sx(styles.empty)).children(t(h, "layerTree.noLayersYetDraw")))
		return h.div.attrs({ role: "tree", "aria-label": p.label, "aria-multiselectable": "true", ...sx(styles.root) })
			.onMount(TrackDrag())
			.children(h.div.onMount(Reveal({ id: revealId })).children(rows.map((row) => {
				const s = row.shape
				const isSel = selected.has(s.id)
				const inSel = !isSel && [...selected].some((id) => isWithin(index, s.id, id))
				const renaming = model.renaming?.id === s.id
				const over = drag?.over === s.id && !drag.ids.includes(s.id)
				const indent = 4 + row.depth * 16
				const faded = s.hidden === true || row.hiddenByParent
				const isComponent = s.kind === "component" || s.kind === "instance" || s.componentSet === true
				return h.div.key(s.id).ref(RowRef.at(s.id)).attrs({
					role: "treeitem",
					"aria-level": String(row.depth + 1),
					"aria-selected": isSel ? "true" : "false",
					"aria-expanded": row.hasChildren ? (row.open ? "true" : "false") : undefined,
					tabindex: s.id === tabStop ? "0" : "-1",
					"data-layer": s.id,
					"data-container": isContainer(s) ? "true" : "false",
					...sx(styles.row, stylex.defaultMarker(), dyn.indent(`${indent}px`), isSel && styles.selected, inSel && styles.inSelected, over && drag?.place === "inside" && styles.dropInside, faded && styles.faded, isComponent && styles.component),
				})
					.on("click", ({ shift, meta, ctrl }) => LayerTreeMessage.ClickedRow({ id: s.id, shift, mod: meta || ctrl }))
					.on("dblclick", LayerTreeMessage.DoubleClickedRow({ id: s.id }))
					.on("keydown", ({ key, shift, alt }) =>
						["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "F2", "Enter"].includes(key) || (shift && /^[hl]$/iu.test(key))
							? LayerTreeMessage.PressedKey({ key, shift, alt }) : undefined, { preventDefault: true })
					.children(
						over && drag?.place !== "inside" && h.span.attrs({ "aria-hidden": "true", ...sx(styles.line, drag?.place === "before" ? styles.lineBefore : styles.lineAfter, dyn.lineStart(`${indent + 20}px`)) }),
						row.hasChildren
							? h.button.attrs({ type: "button", tabindex: "-1", "aria-label": row.open ? t(h, "layerTree.closeName", { name: s.name }) : t(h, "layerTree.openName", { name: s.name }), ...sx(styles.chevron, row.open && styles.chevronOpen) })
								.on("click", LayerTreeMessage.ClickedToggle({ id: s.id })).children(Glyph(h, "m9 6 6 6-6 6", 12))
							: h.span.attrs({ "aria-hidden": "true", ...sx(styles.spacer) }),
						h.span.attrs(sx(styles.icon, isComponent && styles.component)).children(Glyph(h, kindIcons[iconOf(s)])),
						renaming
							? h.input.ref(NameRef).attrs({ type: "text", "aria-label": t(h, "layerTree.layerName"), ...sx(styles.input) }).value(model.renaming!.name)
								.on("input", ({ value }) => LayerTreeMessage.UpdatedName({ name: value }))
								.on("blur", () => LayerTreeMessage.FinishedRename())
								.on("keydown", ({ key }) => key === "Enter" ? LayerTreeMessage.FinishedRename() : key === "Escape" ? LayerTreeMessage.CancelledRename() : undefined, { preventDefault: true })
							: h.span.attrs(sx(styles.name, row.depth === 0 && s.kind === "frame" && styles.frameName)).children(s.name),
						p.readOnly !== true && !renaming && [
							h.button.key("lock").attrs({ type: "button", tabindex: "-1", "aria-label": s.locked === true ? t(h, "layerTree.unlockName", { name: s.name }) : t(h, "layerTree.lockName", { name: s.name }), "aria-pressed": s.locked === true ? "true" : "false", ...sx(styles.toggle, (s.locked === true || row.lockedByParent) && styles.toggleShown) })
								.on("click", LayerTreeMessage.ClickedLock({ id: s.id })).children(Glyph(h, s.locked === true ? lock : unlock)),
							h.button.key("hide").attrs({ type: "button", tabindex: "-1", "aria-label": s.hidden === true ? t(h, "layerTree.showName", { name: s.name }) : t(h, "layerTree.hideName", { name: s.name }), "aria-pressed": s.hidden === true ? "true" : "false", ...sx(styles.toggle, s.hidden && styles.toggleShown) })
								.on("click", LayerTreeMessage.ClickedHide({ id: s.id })).children(Glyph(h, s.hidden === true ? eyeOff : eye)),
						],
					)
			})))
	},
})
