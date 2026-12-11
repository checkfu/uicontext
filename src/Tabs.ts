import { Component, Mount, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Tabs as HeadlessTabs } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight, state } from "./tokens.stylex.ts"
import { viewPill } from "./ViewPill.ts"

export interface TabItem<V extends string> {
	readonly value: V
	readonly label: string
	readonly glyph?: string | undefined
	/** How many it holds, after the label: unread mail, open runs. None shows for 0. */
	readonly count?: number | undefined
	readonly disabled?: boolean | undefined
	/** Keep this tab's panel mounted while another tab is selected. */
	readonly keepMounted?: boolean | undefined
}

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	toolbar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minWidth: 0 },
	// one row that scrolls sideways when the tabs outgrow their container, fading at the edge that
	// hides more tabs
	scroller: {
		display: "flex",
		flexShrink: 1,
		minWidth: 0,
		maxWidth: "100%",
		overflowX: "auto",
		overscrollBehaviorX: "contain",
		scrollbarWidth: "none",
		scrollPaddingInline: space.xl,
		// room for a focus ring, which the scrolling box would clip
		padding: 3,
		margin: -3,
		"::-webkit-scrollbar": { display: "none" },
		maskImage: {
			default: null,
			":is([data-more-start][data-more-end])": "linear-gradient(90deg, transparent, black 24px, black calc(100% - 24px), transparent)",
			":is([data-more-start]:not([data-more-end]))": "linear-gradient(90deg, transparent, black 24px)",
			":is([data-more-end]:not([data-more-start]))": "linear-gradient(90deg, black calc(100% - 24px), transparent)",
		},
	},
	// a segmented track: the current tab is a lifted chip on a quiet gray well
	list: {
		display: "inline-flex",
		flexShrink: 0,
		flexWrap: "nowrap",
		alignItems: "center",
		gap: space.xxs,
		minWidth: 0,
		padding: space.xxs,
		borderRadius: `calc(${corner.control} + 4px)`,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	tab: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		// a 32px target, the kit's minimum for tabs; 40px for a finger
		minHeight: density.control,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		backgroundColor: "transparent",
		cursor: { default: "pointer", ':is([aria-disabled="true"])': "not-allowed" },
		opacity: { default: 1, ':is([aria-disabled="true"])': state.disabled },
		transitionProperty: "background-color, color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: null, ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	current: {
		color: color.fg,
		backgroundColor: color.panel,
		boxShadow: `${elevation.control}, 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	// underline: tabs along a rule, the current one marked by a bar under it, for a page's sections
	underToolbar: { borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	underScroller: { paddingBlockEnd: 0, marginBlockEnd: 0 },
	underList: { gap: space.lg, padding: 0, borderRadius: 0, backgroundColor: "transparent", boxShadow: "none" },
	underTab: {
		minHeight: { default: `calc(${density.control} + 8px)`, "@media (pointer: coarse)": `calc(${density.control} + 12px)` },
		paddingInline: 0,
		borderRadius: 0,
		boxShadow: { default: "inset 0 -2px 0 transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `inset 0 -2px 0 ${color.line}` } },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	underCurrent: { color: color.fg, boxShadow: `inset 0 -2px 0 ${color.fg}` },
	count: {
		display: "inline-grid",
		placeItems: "center",
		minWidth: 18,
		height: 18,
		paddingInline: 5,
		borderRadius: corner.pill,
		backgroundColor: color.hover,
		color: color.muted,
		fontSize: font.xs,
		fontVariantNumeric: "tabular-nums",
	},
	countCurrent: { backgroundColor: color.fg, color: color.panel },
})

/**
 * Keeps the selected tab in view in a row that scrolls, when it's picked by a click, the arrow keys
 * or the app, and marks which edges hide more tabs so they can fade.
 */
const FollowSelected = /* @__PURE__ */ Mount.make(
	"Tabs.FollowSelected",
	{ args: { value: Schema.NullOr(Schema.String) } },
	(node: HTMLElement, _args, changes) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const edges = () => {
					const more = node.scrollWidth - node.clientWidth > 1
					const start = Math.abs(node.scrollLeft)
					node.toggleAttribute("data-more-start", more && start > 1)
					node.toggleAttribute("data-more-end", more && start < node.scrollWidth - node.clientWidth - 1)
				}
				const reveal = (behavior: ScrollBehavior) => {
					const tab = node.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
					if (tab === null) return
					const left = tab.offsetLeft - node.offsetLeft
					if (left < node.scrollLeft || left + tab.offsetWidth > node.scrollLeft + node.clientWidth) {
						tab.scrollIntoView({ block: "nearest", inline: "nearest", behavior })
					}
				}
				const resize = new ResizeObserver(edges)
				resize.observe(node)
				node.addEventListener("scroll", edges, { passive: true })
				reveal("instant")
				edges()
				return { reveal, stop: () => (resize.disconnect(), node.removeEventListener("scroll", edges)) }
			}),
			({ stop }) => Effect.sync(stop),
		).pipe(
			Effect.andThen(({ reveal }) => Stream.runForEach(changes, () => Effect.sync(() => requestAnimationFrame(() => reveal("smooth"))))),
			Effect.as(Component.noop),
		),
)

/** Controlled tabs. Use a shared panel when tabs change the data in one continuing view. */
export const Tabs = <
	M,
	V extends string,
	P extends View.Input<M, unknown>,
	A extends View.Input<M, unknown> = undefined,
	B extends View.Input<M, unknown> = undefined,
>(
	h: Html.H<M>,
	options: {
		/** The tab list's accessible name: "Views". */
		readonly label: string
		/** The selected tab's value, or null for none. The caller keeps it. */
		readonly value: V | null
		/** The tabs, each with a value, a label and an optional glyph. */
		readonly items: ReadonlyArray<TabItem<V>>
		/** The message for a tab the person selected, by click or arrow keys. */
		readonly onChange: (value: V) => M
		/** Draws the panel for a tab's value. */
		readonly panel: (value: V) => P
		/** `shared` keeps one panel mounted across tabs, for tabs that change the data of one continuing view; otherwise each tab has its own panel. */
		readonly panelMode?: "shared" | undefined
		/** Controls at the end of the tab row, such as a filter or a New button. */
		readonly actions?: A | undefined
		/** Content between the tab row and the panels, such as a toolbar. */
		readonly beforePanels?: B | undefined
		/**
		 * `pills` by default: a page's views, the current one filled. `segmented` is a lifted chip on a
		 * gray well, for a few modes of one control. `underline` sets the tabs along a rule, for steps
		 * inside a panel.
		 */
		readonly variant?: "pills" | "segmented" | "underline" | undefined
		/** StyleX styles for the root. */
		readonly style?: Style | undefined
		/** StyleX styles for the row that holds the tabs and actions. */
		readonly toolbarStyle?: Style | undefined
		/** StyleX styles for the tab list. */
		readonly listStyle?: Style | undefined
		/** StyleX styles for every tab. */
		readonly tabStyle?: Style | undefined
		/** StyleX styles for the selected tab, applied last. */
		readonly currentStyle?: Style | undefined
		/** StyleX styles for each panel, as to let one fill a page. */
		readonly panelStyle?: Style | undefined
	},
) =>
	HeadlessTabs(h, {
		props: {
			value: options.value,
			tabs: options.items.map(({ value, disabled, keepMounted }) => ({
				value,
				disabled,
				keepMounted: options.panelMode === "shared" || keepMounted,
			})),
		},
		onEmit: {
			Selected: ({ value }) => {
				const item = options.items.find((item) => item.value === value)
				return item === undefined ? undefined : options.onChange(item.value)
			},
		},
		view: (tabs) => {
			const shared = options.panelMode === "shared"
			const under = options.variant === "underline"
			const pills = options.variant === undefined || options.variant === "pills"
			return tabs.root(h.div.attrs(sx(styles.root, options.style))).children(
				h.div.attrs(sx(styles.toolbar, under && styles.underToolbar, options.toolbarStyle)).children(
					h.div.attrs(sx(styles.scroller, under && styles.underScroller)).onMount(FollowSelected({ value: options.value })).children(
					tabs.list(h.div.attrs({ "aria-label": options.label, ...sx(styles.list, under && styles.underList, pills && viewPill.list, options.listStyle) })).children(
						options.items.map(({ value, label, glyph, count }) => {
							const current = value === options.value
							return tabs
								.tab({
									element: h.button.attrs(
										sx(
											styles.tab, under && styles.underTab, pills && viewPill.pill,
											current && (under ? styles.underCurrent : pills ? viewPill.current : styles.current),
											options.tabStyle, current && options.currentStyle,
										),
									),
									value,
								})
								.children(
									glyph !== undefined && h.span.attr("aria-hidden", "true").children(glyph),
									label,
									count !== undefined && count > 0 && h.span.attrs(sx(styles.count, current && styles.countCurrent)).children(formatNumber(count)),
								)
						}),
					),
					),
					options.actions,
				),
				options.beforePanels,
				options.items.map(({ value }) => {
					const panel = tabs.panel({ element: h.div.attrs(sx(options.panelStyle)), value })
					return shared
						? panel
								?.key(value === options.value ? "shared-panel" : `inactive:${value}`)
								.children(value === options.value && options.panel(value))
						: panel?.children(options.panel(value))
				}),
			)
		},
	})
