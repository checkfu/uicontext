import { Component, Mount } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { VirtualList } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { sx } from "../Sx.ts"
import { EmptyState } from "../EmptyState.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { touchArea } from "../touch.stylex.ts"
import { canvasColor } from "./canvas.stylex.ts"
import { ancestorsOf, indexScene, isContainer } from "./Scene.ts"
import {
	dropChanges, iconOf, kindIcons, LayerTreeEvents, LayerTreeLogic, LayerTreeMessage, type LayerTreeModel, LayerTreeProps, type Place, rowsOf, stackChanges,
} from "./LayerTree.core.ts"
import { labels } from "../Locale.ts"
import { layerTreeLabels } from "../locale/en/layerTree.ts"
import { tabStopOf } from "../TabStop.ts"

const { t } = labels(layerTreeLabels)

export { dropChanges, LayerTreeEvents, LayerTreeProps, stackChanges }

// LayerTree: a canvas's layers as a tree, front-most first, as they stack. Each row has its type's
// icon and name; hovering or focusing it shows hide and lock, which stay visible once on. Click
// selects (Shift adds a range, Mod adds or removes one), double-click or F2 renames in place, and a
// drag moves layers before, after or into another, with a line or a highlight showing where they
// land, and scrolls the tree near its edges. The canvas's selection opens its parents and scrolls
// into view. Only the rows in view are drawn, so a file of thousands of layers opens as fast as ten.
//
// Keyboard: one Tab stop; Up and Down move and select, Right opens or moves in, Left closes or moves
// out, F2 renames, Alt+Up and Alt+Down move a layer forward and back, Shift+H hides and Shift+L locks.
//
// The app owns the scene and the selection: every change is a `RequestedChange` it applies like the
// canvas's own.

/** How close to the tree's top or bottom a drag scrolls it, and how fast at the very edge, per frame. */
const EDGE = 32
const EDGE_SPEED = 14

/**
 * Follows a row drag: which row the pointer is over and where on it. A press that doesn't move is a
 * click. Held near the top or bottom, the drag scrolls the tree, faster nearer the edge.
 */
const TrackDrag = /* @__PURE__ */ Mount.makeStream("LayerTree.TrackDrag", {}, (node: HTMLElement) =>
	Stream.callback<LayerTreeMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let press: { id: string; x: number; y: number; pointer: number } | null = null
				let dragging = false
				let last: PointerEvent | null = null
				let frame = 0
				const rowAt = (e: { clientX: number; clientY: number }) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-layer]") ?? null
				const edgeStep = (y: number) => {
					const box = node.getBoundingClientRect()
					// the search sits over the top of the rows
					const from = box.top + (node.querySelector("input[type=search]")?.parentElement?.getBoundingClientRect().height ?? 0)
					if (y < from + EDGE) return -Math.ceil(EDGE_SPEED * Math.min(1, (from + EDGE - y) / EDGE))
					if (y > box.bottom - EDGE) return Math.ceil(EDGE_SPEED * Math.min(1, (y - box.bottom + EDGE) / EDGE))
					return 0
				}
				const scroll = () => {
					frame = 0
					if (!dragging || last === null) return
					const step = edgeStep(last.clientY)
					if (step === 0) return
					const before = node.scrollTop
					node.scrollTop += step
					if (node.scrollTop !== before) over(last)
					frame = requestAnimationFrame(scroll)
				}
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
					last = e
					over(e)
					if (frame === 0 && edgeStep(e.clientY) !== 0) frame = requestAnimationFrame(scroll)
				}
				const over = (e: { clientX: number; clientY: number }) => {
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
					last = null
					cancelAnimationFrame(frame)
					frame = 0
				}
				// the click after a drag would select the row it ended on
				const click = (e: MouseEvent) => { if (dragging) e.stopPropagation() }
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointermove", move)
				node.addEventListener("pointerup", up)
				node.addEventListener("pointercancel", up)
				node.addEventListener("click", click, true)
				return () => {
					cancelAnimationFrame(frame)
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

const RowRef = /* @__PURE__ */ Html.ref("LayerTree.row", "div")
const NameRef = /* @__PURE__ */ Html.ref("LayerTree.name", "input")
const silent = () => Component.noop

/**
 * Where focus goes after the logic: the name field while renaming, else the row it moved to. A row
 * out of view isn't drawn until the tree scrolls to it, so focus tries again after a paint or two.
 */
const focusOf = (model: LayerTreeModel, retry = 0) =>
	model.renaming !== null ? [HtmlCommand.focus(NameRef, silent), HtmlCommand.select(NameRef, silent)]
	: model.focus === null ? [] : [HtmlCommand.focus(RowRef.at(model.focus), ({ found }) => LayerTreeMessage.CompletedFocus({ found, retry }))]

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
		backgroundColor: { default: "transparent", ":active": color.hover, "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	toggleShown: { opacity: 1 },
	line: { position: "absolute", insetInlineEnd: 0, height: 2, borderRadius: `calc(${corner.tag} - 5px)`, backgroundColor: canvasColor.selection, pointerEvents: "none" },
	lineBefore: { top: -1 },
	lineAfter: { bottom: -1 },
	empty: { margin: 0, padding: space.lg, color: color.faint, fontSize: font.xs },
	search: {
		boxSizing: "border-box", height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		marginInline: space.xs, marginBottom: space.xs, paddingInline: space.sm,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: { default: color.line, ":focus": color.focusRing }, borderRadius: corner.tag,
		backgroundColor: color.panel, color: color.fg, fontFamily: "inherit", fontSize: { default: font.xs, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	// the search sits over the rows and stays put while they scroll
	searchShell: { position: "sticky", top: 0, zIndex: 1, flexShrink: 0, display: "flex", flexDirection: "column", paddingTop: space.xs, marginTop: `calc(-1 * ${space.xs})`, backgroundColor: "inherit" },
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

export const LayerTree = /* @__PURE__ */ Html.component(LayerTreeLogic).make({
	subscriptions: ($) => [LayerTreeAgent($)],
	update: {
		DoubleClickedRow: ($) => (focusOf($.model).length === 0 ? $.model : $.run(...focusOf($.model))),
		PressedKey: ($) => (focusOf($.model).length === 0 ? $.model : $.run(...focusOf($.model))),
		FinishedRename: ($) => (focusOf($.model).length === 0 ? $.model : $.run(...focusOf($.model))),
		CancelledRename: ($) => (focusOf($.model).length === 0 ? $.model : $.run(...focusOf($.model))),
		CompletedFocus: ($, { found, retry }) => (found || retry >= 3 ? $.model : $.run(HtmlCommand.waitForPaint(() => LayerTreeMessage.PaintedFocus({ retry: retry + 1 })))),
		PaintedFocus: ($, { retry }) => $.run(...focusOf($.model, retry)),
	},
	view: (h, model) => {
		const p = h.props
		const rows = rowsOf(p, model)
		const index = indexScene(p.shapes)
		const selected = new Set(p.selection)
		const tabStop = model.focus !== null && rows.some((r) => r.shape.id === model.focus) ? model.focus : p.selection.find((id) => rows.some((r) => r.shape.id === id)) ?? rows[0]?.shape.id
		const drag = model.drag
		const revealId = p.selection.length > 0 ? p.selection[p.selection.length - 1]! : null
		if (p.shapes.length === 0) return h.div.attrs(sx(styles.root)).children(EmptyState(h, { title: t(h, "layerTree.noLayersYet"), hint: t(h, "layerTree.drawToStart"), density: "compact" }))
		const searching = model.query.trim() !== ""
		const search = h.div.key("search").attrs(sx(styles.searchShell)).children(
			h.input.attrs({ type: "search", "aria-label": t(h, "layerTree.search"), placeholder: t(h, "layerTree.search"), autocomplete: "off", spellcheck: "false", ...sx(styles.search) })
				.value(model.query)
				.on("input", ({ value }) => LayerTreeMessage.TypedQuery({ query: value }))
				// Escape clears the search before it leaves the field
				.on("keydown", ({ key }) => (key === "Escape" && model.query !== "" ? LayerTreeMessage.TypedQuery({ query: "" }) : undefined)),
		)
		if (rows.length === 0) return h.div.attrs(sx(styles.root)).children(search, h.p.attrs({ role: "status", ...sx(styles.empty) }).children(t(h, "layerTree.noMatch")))
		// the row the keyboard moved to scrolls into view; a pick on the canvas, which leaves it, scrolls to that
		const keyed = model.focus !== null && (p.selection.length === 0 || selected.has(model.focus)) && rows.some((r) => r.shape.id === model.focus)
		const target = keyed ? model.focus : revealId
		const keys = rows.map((r) => r.shape.id)
		// where each row sits among the siblings shown with it, as a tree reads it out
		const siblings = new Map<string | null, number>()
		const position = rows.map((r) => {
			const parent = r.shape.parent ?? null
			const n = (siblings.get(parent) ?? 0) + 1
			siblings.set(parent, n)
			return n
		})
		const sized = { keys, itemSize: 28, initialCount: 40, overscan: 8, dataset: model.query }
		return VirtualList(h, {
			key: "layers",
			props: target === null ? sized : { ...sized, scrollTo: { target: { _tag: "Key", key: target }, align: "nearest" } },
			view: (list) => {
				const stopAt = tabStopOf(list.items, keys.findIndex((id) => id === tabStop))
				return list.viewport(h.div).attrs(sx(styles.root)).onMount(TrackDrag()).children(search, list.list(h.div).attrs({ role: "tree", "aria-label": p.label, "aria-multiselectable": "true" })
			.children(list.items.map((at) => {
				const row = rows[at]!
				const s = row.shape
				const isSel = selected.has(s.id)
				// up the row's parents, not across the selection: 500 layers chosen stay one walk per row
				const inSel = !isSel && ancestorsOf(index, s.id).some((a) => selected.has(a.id))
				const renaming = model.renaming?.id === s.id
				const over = drag?.over === s.id && !drag.ids.includes(s.id)
				const indent = 4 + row.depth * 16
				// a container shown only to place a match reads quieter than the match
				const faded = s.hidden === true || row.hiddenByParent || (searching && !row.match)
				const isComponent = s.kind === "component" || s.kind === "instance" || s.componentSet === true
				// the list counts every row; a tree counts a row's siblings, written after the list's
				const placed = h.div.key(s.id).ref(RowRef.at(s.id))
					.forward((node) => node.attrs({ "aria-posinset": String(position[at]), "aria-setsize": String(siblings.get(s.parent ?? null) ?? 1) }))
				return list.item({ element: placed, index: at }).attrs({
					role: "treeitem",
					"aria-level": String(row.depth + 1),
					"aria-selected": isSel ? "true" : "false",
					"aria-expanded": row.hasChildren ? (row.open ? "true" : "false") : undefined,
					tabindex: at === stopAt ? "0" : "-1",
					"data-layer": s.id,
					"data-container": isContainer(s) ? "true" : "false",
					...sx(styles.row, stylex.defaultMarker(), dyn.indent(`${indent}px`), isSel && styles.selected, inSel && styles.inSelected, over && drag?.place === "inside" && styles.dropInside, faded && styles.faded, isComponent && styles.component),
				})
					.on("click", ({ shift, meta, ctrl }) => LayerTreeMessage.ClickedRow({ id: s.id, shift, mod: meta || ctrl }))
					.on("dblclick", LayerTreeMessage.DoubleClickedRow({ id: s.id }))
					// reading-order arrows: LayerTree.core.ts turns Left and Right with inlineKey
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
	},
})
