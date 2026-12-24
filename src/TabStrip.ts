import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "./touch.stylex.ts"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Menu } from "./Menu.ts"
import { direction, inlineKey } from "./Direction.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { color, corner, density, font, icon, motion, space, stroke, weight, state } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { tabStripLabels } from "./locale/en/tabStrip.ts"

const { t } = labels(tabStripLabels)

// Tab Strip: document tabs over the app's main area, as an editor or a browser has them: one per
// open thing, opened, closed and reordered by the person. Not the tabs inside a page (`Tabs`), which
// switch between fixed views of one thing.
//
// - Click a tab to show it; its × or a middle click closes it.
// - From the keyboard the strip is one Tab stop: ←/→ move along it, Home and End jump, Enter or Space
//   shows the focused tab, Delete closes it, and Alt+Shift+←/→ moves it.
// - Drag a tab with the mouse to reorder; a finger scrolls the strip instead.
// - Tabs that don't fit scroll sideways, the open one kept in view, and every tab is one press away
//   in the "All tabs" menu at the end.
//
// The app owns the tabs, their order and which is open; the strip asks:
//
//   TabStrip(h, {
//     props: { label: "Open tabs", tabs: model.tabs, current: model.tab },
//     onEmit: {
//       RequestedSelect: ({ id }) => Msg.OpenedTab({ id }),
//       RequestedClose: ({ id }) => Msg.ClosedTab({ id }),
//       RequestedMove: ({ id, index }) => Msg.MovedTab({ id, index }),
//     },
//   })
//
// `closeTab` and `moveTab` apply those requests to a list, and pick the tab to show next.

export const StripTab = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** the full name, when the label is short: a tooltip */
	title: Schema.optional(Schema.String),
	/** unsaved changes: a dot where the × goes until it's hovered */
	dirty: Schema.optional(Schema.Boolean),
	/** false keeps the tab open: a home tab */
	closable: Schema.optional(Schema.Boolean),
})
export type StripTab = typeof StripTab.Type

export const TabStripProps = /* @__PURE__ */ Schema.Struct({
	/** the tab list's accessible name: "Open tabs" */
	label: Schema.String,
	tabs: Schema.Array(StripTab),
	/** the shown tab's id */
	current: Schema.NullOr(Schema.String),
	/** a + button at the end that asks for a new tab, named by this: "New tab" */
	addLabel: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type TabStripProps = typeof TabStripProps.Type

const Drag = /* @__PURE__ */ Schema.Struct({ id: Schema.String, index: Schema.Number })

const TabStripModel = /* @__PURE__ */ Schema.Struct({
	/** the tab being dragged, and where it would land */
	drag: Schema.NullOr(Drag),
})

const TabStripMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedTab: { id: Schema.String },
	ClickedClose: { id: Schema.String },
	/** a middle click on a tab */
	ReleasedMiddleButton: { id: Schema.String },
	PressedTabKey: { id: Schema.String, key: Schema.String, alt: Schema.Boolean, shift: Schema.Boolean },
	DraggedTab: { id: Schema.String, index: Schema.Number, done: Schema.Boolean },
	ClickedAdd: {},
	PickedAllTabsItem: { id: Schema.String },
	CompletedWaitForPaint: { id: Schema.String },
	/** an agent asks to show, close or move a tab */
	RequestedSelect: { id: Schema.String },
	RequestedClose: { id: Schema.String },
	RequestedMove: { id: Schema.String, index: Schema.Number },
})

export const TabStripEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** show this tab: set `current` */
	RequestedSelect: { id: Schema.String },
	/** close this tab: drop it, and if it was shown, show `closeTab`'s next */
	RequestedClose: { id: Schema.String },
	/** move this tab to `index` in the new order */
	RequestedMove: { id: Schema.String, index: Schema.Number },
	/** the + button */
	RequestedNew: {},
})

/** The tabs with `id` closed, and the one to show: its neighbour after it, else before it, when it was shown. */
export const closeTab = <T extends { readonly id: string }>(tabs: ReadonlyArray<T>, id: string, current: string | null) => {
	const at = tabs.findIndex((tab) => tab.id === id)
	if (at === -1) return { tabs, current }
	const rest = tabs.filter((tab) => tab.id !== id)
	return { tabs: rest, current: current !== id ? current : (rest[at]?.id ?? rest[at - 1]?.id ?? null) }
}

/** The tabs with `id` moved to `index`. */
export const moveTab = <T extends { readonly id: string }>(tabs: ReadonlyArray<T>, id: string, index: number): ReadonlyArray<T> => {
	const tab = tabs.find((t) => t.id === id)
	if (tab === undefined) return tabs
	const rest = tabs.filter((t) => t.id !== id)
	const to = Math.max(0, Math.min(rest.length, index))
	return [...rest.slice(0, to), tab, ...rest.slice(to)]
}

const Tab = /* @__PURE__ */ Html.ref("TabStrip.tab", "div")

/** Keeps the shown tab in view as tabs open and the strip narrows. */
const KeepInView = /* @__PURE__ */ Mount.make("TabStrip.KeepInView", { args: { id: Schema.String } }, (node: HTMLElement) =>
	Effect.sync(() => node.scrollIntoView({ block: "nearest", inline: "nearest" })).pipe(Effect.as(Component.noop)))

/**
 * A mouse drag along the strip: which tab, and the index it would land at among the others. A finger
 * scrolls instead, and a drag that moved swallows the click that ends it.
 */
const DragTabs = /* @__PURE__ */ Mount.makeStream("TabStrip.DragTabs", {}, (node: HTMLElement) =>
	Stream.callback<{ readonly id: string; readonly index: number; readonly done: boolean }>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let dragging: { id: string; x: number; pointer: number; moved: boolean } | null = null
				const indexAt = (x: number, id: string) => {
					const rtl = getComputedStyle(node).direction === "rtl"
					const others = [...node.querySelectorAll<HTMLElement>("[data-tab-id]")].filter((tab) => tab.dataset["tabId"] !== id)
					return others.filter((tab) => {
						const box = tab.getBoundingClientRect()
						const middle = box.left + box.width / 2
						return rtl ? x < middle : x > middle
					}).length
				}
				const down = (event: PointerEvent) => {
					if (event.button !== 0 || event.pointerType === "touch") return
					const target = event.target instanceof Element ? event.target : null
					if (target?.closest("button") !== null && target?.closest("button") !== undefined) return
					const tab = target?.closest<HTMLElement>("[data-tab-id]")
					if (tab === null || tab === undefined) return
					dragging = { id: tab.dataset["tabId"] ?? "", x: event.clientX, pointer: event.pointerId, moved: false }
				}
				const move = (event: PointerEvent) => {
					if (dragging === null || event.pointerId !== dragging.pointer) return
					// let go outside the strip, which heard no release
					if (!dragging.moved && event.buttons === 0) {
						dragging = null
						return
					}
					if (!dragging.moved && Math.abs(event.clientX - dragging.x) < 5) return
					if (!dragging.moved) {
						dragging.moved = true
						node.setPointerCapture(event.pointerId)
					}
					Queue.offerUnsafe(queue, { id: dragging.id, index: indexAt(event.clientX, dragging.id), done: false })
				}
				const up = (event: PointerEvent) => {
					if (dragging === null || event.pointerId !== dragging.pointer) return
					const { id, moved } = dragging
					dragging = null
					if (!moved) return
					if (node.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId)
					// the click that ends a drag isn't a click on the tab
					const swallow = (click: MouseEvent) => click.stopPropagation()
					node.addEventListener("click", swallow, { capture: true, once: true })
					setTimeout(() => node.removeEventListener("click", swallow, { capture: true }), 0)
					Queue.offerUnsafe(queue, { id, index: event.type === "pointercancel" ? -1 : indexAt(event.clientX, id), done: true })
				}
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointermove", move)
				node.addEventListener("pointerup", up)
				node.addEventListener("pointercancel", up)
				return () => {
					node.removeEventListener("pointerdown", down)
					node.removeEventListener("pointermove", move)
					node.removeEventListener("pointerup", up)
					node.removeEventListener("pointercancel", up)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	).pipe(Stream.map(({ id, index, done }) => TabStripMessage.DraggedTab({ id, index, done }))),
)

const TabStripAgent = Agent.contract({
	component: "TabStrip",
	message: TabStripMessage,
	id: (props: TabStripProps) => props.agentId ?? "tabs",
	label: (_model: typeof TabStripModel.Type, props) => props.label,
	snapshot: {
		schema: Schema.Struct({ tabs: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String })), current: Schema.NullOr(Schema.String) }),
		from: (_model, props) => ({ tabs: props.tabs.map((tab) => ({ id: tab.id, label: tab.label })), current: props.current }),
	},
	actions: {
		RequestedSelect: { description: "Show a tab, by id" },
		RequestedClose: { description: "Close a tab, by id", enabled: (_model, props) => props.tabs.some((tab) => tab.closable !== false) },
		RequestedMove: { description: "Move a tab, by id, to an index in the new order" },
	},
})

const hover = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	root: { display: "flex", alignItems: "center", flexGrow: 1, minWidth: 0, minHeight: density.header },
	list: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		paddingInline: space.sm,
		flexGrow: 1,
		minWidth: 0,
		overflowX: "auto",
		overflowY: "hidden",
		overscrollBehaviorX: "contain",
		scrollbarWidth: "none",
		"::-webkit-scrollbar": { display: "none" },
	},
	// open tabs wear the shared look: a row of pills at control height, the shown one filled
	item: {
		position: "relative",
		display: "flex",
		alignItems: "center",
		flexShrink: 0,
		minWidth: 0,
		maxWidth: 220,
		height: density.control,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", [hover]: { default: "transparent", ":hover": color.hover } },
		color: color.muted,
		// the highlight shows at once and fades out
		transitionProperty: "background-color, color",
		transitionDuration: { default: motion.hover, [hover]: { default: motion.hover, ":hover": "0s" } },
		transitionTimingFunction: motion.ease,
	},
	itemCurrent: {
		backgroundColor: { default: color.selected, [hover]: { default: color.selected, ":hover": color.selected } },
		color: color.fg,
	},
	itemDragged: { opacity: state.dragged },
	// where a dragged tab would land
	dropBefore: { boxShadow: `inset ${stroke.focus} 0 0 ${color.accent}` },
	dropAfter: { boxShadow: `inset calc(-1 * ${stroke.focus}) 0 0 ${color.accent}` },
	tab: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minWidth: 0,
		height: "100%",
		paddingInlineStart: space.md,
		paddingInlineEnd: space.xxs,
		borderRadius: corner.pill,
		fontSize: font.meta,
		fontWeight: weight.medium,
		cursor: "default",
		userSelect: "none",
		outline: { default: "none", ":focus-visible": "2px solid transparent" }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		boxShadow: { default: "none", ":focus-visible": `inset 0 0 0 ${stroke.focus} ${color.focusRing}` },
	},
	// a tab with no × keeps the same room at its end
	tabFixed: { paddingInlineEnd: space.md },
	label: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	close: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: density.chip,
		height: density.chip,
		marginInlineEnd: space.xxs,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", [hover]: { default: "transparent", ":hover": color.selected } },
		color: "inherit",
		cursor: "pointer",
		// shown on the open tab, on a hovered one, and always for a finger
		opacity: { default: 0, "@media (pointer: coarse)": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, ":focus-visible": 1 },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "opacity, background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		// a finger gets 44px around the small ×
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	closeShown: { opacity: 1 },
	dirty: {
		position: "absolute",
		inset: 0,
		margin: "auto",
		width: 8,
		height: 8,
		borderRadius: corner.pill,
		backgroundColor: color.fg,
		opacity: { default: 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 0 } },
	},
	icon: { width: 12, height: 12, fill: "none", stroke: "currentColor", strokeWidth: `calc(${icon.stroke} * 1.6 / 1.5)`, strokeLinecap: "round" },
	iconHidden: { opacity: { default: 0, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 } } },
	end: { display: "flex", alignItems: "center", gap: space.xxs, flexShrink: 0, paddingInline: space.xs },
	add: {
		display: "grid",
		placeItems: "center",
		width: density.control,
		height: density.control,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", [hover]: { default: "transparent", ":hover": color.hover } },
		color: color.muted,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
})

const silent = () => Component.noop

export const TabStrip = /* @__PURE__ */ Html.component({
	name: "TabStrip",
	props: TabStripProps,
	model: TabStripModel,
	message: TabStripMessage,
	events: TabStripEvents,
	reads: { locale: localeSource, direction },
}).make({
	init: () => ({ drag: null }),
	subscriptions: ($) => [TabStripAgent($)],
	update: {
		ClickedTab: ($, { id }) => (id === $.props.current ? $.model : $.emit(TabStripEvents.RequestedSelect({ id }))),
		PickedAllTabsItem: ($, { id }) =>
			$.emit(TabStripEvents.RequestedSelect({ id })).run(HtmlCommand.waitForPaint(() => TabStripMessage.CompletedWaitForPaint({ id }))),
		ClickedClose: ($, { id }) => (closing($.props, id) === undefined ? $.model : $.emit(TabStripEvents.RequestedClose({ id }))),
		ReleasedMiddleButton: ($, { id }) => (closing($.props, id) === undefined ? $.model : $.emit(TabStripEvents.RequestedClose({ id }))),
		PressedTabKey: ($, { id, key, alt, shift }) => {
			const tabs = $.props.tabs
			const at = tabs.findIndex((tab) => tab.id === id)
			if (at === -1) return $.model
			const forward = inlineKey(key, $.reads.direction) === "ArrowRight"
			const backward = inlineKey(key, $.reads.direction) === "ArrowLeft"
			if (alt && shift && (forward || backward)) {
				const index = at + (forward ? 1 : -1)
				if (index < 0 || index >= tabs.length) return $.model
				return $.emit(TabStripEvents.RequestedMove({ id, index })).run(HtmlCommand.waitForPaint(() => TabStripMessage.CompletedWaitForPaint({ id })))
			}
			if (alt || shift) return $.model
			const target =
				forward ? tabs[(at + 1) % tabs.length]
				: backward ? tabs[(at - 1 + tabs.length) % tabs.length]
				: key === "Home" ? tabs[0]
				: key === "End" ? tabs.at(-1)
				: undefined
			if (target !== undefined) return $.run(HtmlCommand.focus(Tab.at(target.id), silent))
			if (key === "Enter" || key === " ") return id === $.props.current ? $.model : $.emit(TabStripEvents.RequestedSelect({ id }))
			if (key === "Delete" || key === "Backspace") {
				const next = closing($.props, id)
				if (next === undefined) return $.model
				// focus moves to the tab that takes its place
				const step = $.emit(TabStripEvents.RequestedClose({ id }))
				return next === null ? step : step.run(HtmlCommand.waitForPaint(() => TabStripMessage.CompletedWaitForPaint({ id: next })))
			}
			return $.model
		},
		DraggedTab: ($, { id, index, done }) => {
			if (!done) return $.evolve({ drag: { id, index } })
			const from = $.props.tabs.findIndex((tab) => tab.id === id)
			const ended = $.evolve({ drag: null })
			return index === -1 || from === -1 || index === from ? ended : ended.emit(TabStripEvents.RequestedMove({ id, index }))
		},
		ClickedAdd: ($) => $.emit(TabStripEvents.RequestedNew()),
		CompletedWaitForPaint: ($, { id }) => $.run(HtmlCommand.focus(Tab.at(id), silent)),
		RequestedSelect: ($, { id }) => ($.props.tabs.some((tab) => tab.id === id) ? $.emit(TabStripEvents.RequestedSelect({ id })) : $.model),
		RequestedClose: ($, { id }) => (closing($.props, id) === undefined ? $.model : $.emit(TabStripEvents.RequestedClose({ id }))),
		RequestedMove: ($, { id, index }) => ($.props.tabs.some((tab) => tab.id === id) ? $.emit(TabStripEvents.RequestedMove({ id, index })) : $.model),
	},
	view: (h, model) => {
		const { tabs, current, label } = h.props
		const drag = model.drag
		const from = drag === null ? -1 : tabs.findIndex((tab) => tab.id === drag.id)
		// the tab the marker sits beside, in the order without the dragged one
		const others = drag === null ? tabs : tabs.filter((tab) => tab.id !== drag.id)
		const landBefore = drag !== null && drag.index !== from ? others[drag.index]?.id : undefined
		const landAfter = drag !== null && drag.index !== from && drag.index >= others.length ? others.at(-1)?.id : undefined
		const focusable = current !== null && tabs.some((tab) => tab.id === current) ? current : tabs[0]?.id
		return h.div.attrs(sx(styles.root)).children(
			h.div
				.attrs({ role: "tablist", "aria-label": label, "aria-orientation": "horizontal", ...sx(styles.list) })
				.onMount(DragTabs({}))
				.children(
					...tabs.map((tab) => {
						const shown = tab.id === current
						const closable = tab.closable !== false
						const element = h.div
							.ref(Tab.at(tab.id))
							.attrs({
								role: "tab",
								id: `${h.id("tab")}-${tab.id}`,
								tabindex: tab.id === focusable ? "0" : "-1",
								"aria-selected": `${shown}`,
								"aria-keyshortcuts": closable ? "Delete" : undefined,
								title: tab.title ?? tab.label,
								...sx(styles.tab, !closable && styles.tabFixed),
							})
							.on("click", TabStripMessage.ClickedTab({ id: tab.id }))
							.on("mouseup", ({ button }) => (button === 1 && closable ? TabStripMessage.ReleasedMiddleButton({ id: tab.id }) : undefined))
							.on(
								"keydown",
								({ key, alt, shift, ctrl, meta }) =>
									!ctrl && !meta && ["ArrowLeft", "ArrowRight", "Home", "End", "Enter", " ", "Delete", "Backspace"].includes(key)
										? TabStripMessage.PressedTabKey({ id: tab.id, key, alt, shift })
										: undefined,
								{ preventDefault: true },
							)
							.children(h.span.attrs(sx(styles.label)).children(tab.label), tab.dirty && h.span.attrs(sx(visuallyHidden)).children(t(h, "tabStrip.edited")))
						return h.div
							.key(tab.id)
							.attrs({
								role: "presentation",
								"data-tab-id": tab.id,
								...sx(
									styles.item,
									shown && styles.itemCurrent,
									drag?.id === tab.id && styles.itemDragged,
									landBefore === tab.id && styles.dropBefore,
									landAfter === tab.id && styles.dropAfter,
									stylex.defaultMarker(),
								),
							})
							.children(
								shown ? element.onMount(KeepInView({ id: tab.id })) : element,
								closable &&
									h.button
										.attrs({
											type: "button",
											tabindex: "-1",
											// a tab list holds only tabs: the tab announces Delete to close, so the
											// pointer's button stays out of the accessibility tree
											"aria-hidden": "true",
											"aria-label": t(h, "tabStrip.closeLabel", { label: tab.label }),
											title: t(h, "tabStrip.closeLabel", { label: tab.label }),
											...sx(styles.close, (shown || tab.dirty === true) && styles.closeShown),
										})
										.on("click", TabStripMessage.ClickedClose({ id: tab.id }))
										.children(
											tab.dirty === true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dirty) }),
											h.svg
												.attrs({ viewBox: "0 0 12 12", "aria-hidden": "true", ...sx(styles.icon, tab.dirty && styles.iconHidden) })
												.children(h.path.attrs({ d: "M3 3l6 6M9 3 3 9" })),
										),
							)
					}),
				),
			h.div.attrs(sx(styles.end)).children(
				h.props.addLabel !== undefined &&
					h.button
						.attrs({ type: "button", "aria-label": h.props.addLabel, title: h.props.addLabel, ...sx(styles.add) })
						.on("click", TabStripMessage.ClickedAdd())
						.children(h.svg.attrs({ viewBox: "0 0 12 12", "aria-hidden": "true", ...sx(styles.icon) }).children(h.path.attrs({ d: "M6 2v8M2 6h8" }))),
				tabs.length > 1 &&
					Menu(h, {
						props: {
							label: t(h, "tabStrip.allTabs"),
							iconOnly: true,
							icon: "⌄",
							emphasis: "ghost",
							size: "sm",
							align: "end",
							entries: tabs.map((tab) => ({ _tag: "Item" as const, value: tab.id, label: tab.id === current ? t(h, "tabStrip.labelOpen", { label: tab.label }) : tab.label })),
						},
						onEmit: only({ RequestedPick: ({ value }) => TabStripMessage.PickedAllTabsItem({ id: value }) }),
					}),
			),
		)
	},
})

/** The tab to focus once `id` closes, null for none; undefined when it can't close. */
const closing = (props: TabStripProps, id: string): string | null | undefined => {
	const tab = props.tabs.find((t) => t.id === id)
	if (tab === undefined || tab.closable === false) return undefined
	return closeTab(props.tabs, id, id).current
}
