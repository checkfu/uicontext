import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { spinning } from "./Loop.ts"
import { type Style, sx } from "./Sx.ts"
import { choice, color, corner, density, font, leading, motion, space, stroke, weight, state } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { browserLabels } from "./locale/en/browser.ts"

const { t } = labels(browserLabels)

// Browser Panel: the browser an agent drives, shown beside its work so a person can see the real page
// it's reading. Tabs with their site's mark and a close button, back, forward and reload, and an
// address bar with a lock for a secure page. The page itself is the caller's: a live frame, a
// screenshot, or the page drawn from data.
//
// The caller owns the tabs: a press asks (`onSelect`, `onClose`, `onBack`...) and the app answers by
// passing the new tabs. Leave a handler out and its control is hidden or disabled.
//
//   BrowserPanel(h, { label: "Accounts' browser", tabs, current: "remit",
//     onCurrentChange: (id) => Msg.PickedTab({ id }), onClose: (id) => Msg.ClosedTab({ id }),
//     children: Page(h, page) })

export const SiteTone = ["gray", "red", "orange", "yellow", "green", "blue", "indigo", "purple"] as const
export type SiteTone = (typeof SiteTone)[number]

export interface BrowserTab {
	readonly id: string
	readonly title: string
	/** the full address */
	readonly url: string
	/** the site's mark: a letter on a color, for sites without an icon */
	readonly mark?: { readonly letter: string; readonly tone: SiteTone } | undefined
	/** still loading: the mark spins */
	readonly loading?: boolean | undefined
}

export interface BrowserPanelOptions<M, C extends View.Input<M, unknown>> {
	/** what this browser is, for screen readers: "Accounts' browser" */
	readonly label: string
	readonly tabs: ReadonlyArray<BrowserTab>
	/** the shown tab's id */
	readonly current: string | undefined
	readonly onCurrentChange?: ((id: string) => M) | undefined
	readonly onClose?: ((id: string) => M) | undefined
	readonly onNew?: M | undefined
	readonly onBack?: M | undefined
	readonly onForward?: M | undefined
	readonly onReload?: M | undefined
	readonly canBack?: boolean | undefined
	readonly canForward?: boolean | undefined
	/** the shown tab's page */
	readonly children: C
	/** what shows with no tabs open */
	readonly empty?: string | undefined
	readonly style?: Style | undefined
}

const fine = "@media (hover: hover) and (pointer: fine)"
const coarse = "@media (pointer: coarse)"

const styles = stylex.create({
	root: { containerType: "inline-size", display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	strip: {
		display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, paddingInline: space.sm, paddingTop: space.sm,
		overflowX: "auto", scrollbarWidth: "none", backgroundColor: color.raised,
	},
	tab: {
		position: "relative", display: "flex", alignItems: "center", gap: space.sm, flexShrink: 1, minWidth: 72, maxWidth: 200, flexBasis: 200,
		height: density.control, paddingInlineStart: space.md, paddingInlineEnd: space.xs,
		borderStartStartRadius: corner.control, borderStartEndRadius: corner.control,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		color: color.muted, fontSize: font.xs,
	},
	tabOn: { backgroundColor: { default: color.panel, [fine]: { default: color.panel, ":hover": color.panel } }, color: color.fg },
	tabButton: {
		display: "flex", alignItems: "center", gap: space.sm, flexGrow: 1, minWidth: 0, height: "100%", padding: 0, borderWidth: 0,
		backgroundColor: "transparent", color: "inherit", font: "inherit", textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`, borderRadius: `calc(${corner.control} - 2px)`,
		"::after": { content: '""', position: "absolute", inset: 0 },
	},
	tabTitle: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, width: 14, height: 14, borderRadius: `calc(${corner.tag} - 3px)`, color: color.accentFg, fontSize: font.xxs, fontWeight: weight.bold, lineHeight: leading.solid },
	markLoading: { borderRadius: corner.pill, backgroundColor: "transparent", borderWidth: 2, borderStyle: "solid", borderColor: color.lineStrong,
		borderTopColor: color.fg, boxSizing: "border-box" },
	iconButton: {
		position: "relative", zIndex: 1, display: "grid", placeItems: "center", flexShrink: 0,
		width: { default: `calc(${density.control} - 4px)`, [coarse]: density.control }, height: { default: `calc(${density.control} - 4px)`, [coarse]: density.control }, padding: 0,
		borderWidth: 0, borderRadius: corner.tag, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":disabled": color.faint }, cursor: { default: "pointer", ":disabled": "default" },
		opacity: { default: 1, ":disabled": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
	},
	close: { width: { default: `calc(${density.control} - 12px)`, [coarse]: density.control }, height: { default: `calc(${density.control} - 12px)`, [coarse]: density.control } },
	bar: { display: "flex", alignItems: "center", gap: space.xxs, minWidth: 0, paddingInline: space.sm, paddingBlock: space.xs,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	address: {
		display: "flex", alignItems: "center", gap: space.sm, flexGrow: 1, minWidth: 0, height: `calc(${density.control} - 4px)`, marginInlineStart: space.xs, paddingInline: space.md,
		borderRadius: corner.pill, backgroundColor: color.raised, color: color.muted, fontSize: font.xs, whiteSpace: "nowrap", overflow: "hidden",
	},
	host: { color: color.fg, flexShrink: 0, maxWidth: "70%", overflow: "hidden", textOverflow: "ellipsis" },
	path: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", color: color.faint },
	lock: { flexShrink: 0, color: color.muted },
	page: { position: "relative", flexGrow: 1, minHeight: 0, overflow: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	empty: { display: "grid", placeItems: "center", height: "100%", padding: space.xl, color: color.muted, fontSize: font.sm, textAlign: "center" },
	gray: { backgroundColor: choice.gray }, red: { backgroundColor: choice.red }, orange: { backgroundColor: choice.orange },
	yellow: { backgroundColor: choice.yellow }, green: { backgroundColor: choice.green }, blue: { backgroundColor: choice.blue },
	indigo: { backgroundColor: choice.indigo }, purple: { backgroundColor: choice.purple },
})

const Icon = <M>(h: Html.H<M>, d: string, size = 14) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2",
		"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).children(h.path.attr("d", d))

const paths = {
	back: "M15 18l-6-6 6-6",
	forward: "M9 18l6-6-6-6",
	reload: "M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5",
	close: "M7 7l10 10M17 7 7 17",
	plus: "M12 5v14M5 12h14",
	lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z",
}

/** Splits an address into what to show strong (the host) and quiet (the rest). */
export const splitAddress = (url: string) => {
	const match = /^(https?):\/\/([^/?#]+)(.*)$/iu.exec(url)
	if (match === null) return { secure: false, host: url, rest: "" }
	return { secure: match[1]!.toLowerCase() === "https", host: match[2]!.replace(/^www\./u, ""), rest: match[3] === "/" ? "" : match[3]! }
}

/** An agent's browser: tabs, navigation, the address, and the page. */
export const BrowserPanel = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: BrowserPanelOptions<M, C>) => {
	const active = options.tabs.find((tab) => tab.id === options.current) ?? options.tabs[0]
	const address = active === undefined ? undefined : splitAddress(active.url)
	const nav = (name: "back" | "forward" | "reload", label: string, message: M | undefined, enabled: boolean) =>
		h.button.key(name).attrs({ type: "button", "aria-label": label, title: label, ...sx(styles.iconButton) })
			.disabled(message === undefined || !enabled)
			.on("click", () => message)
			.children(Icon(h, paths[name], 16))
	return h.section.attrs({ "aria-label": options.label, ...sx(styles.root, options.style) }).children(
		h.div.attrs({ role: "group", "aria-label": t(h, "browser.tabs"), ...sx(styles.strip) }).children(
			options.tabs.map((tab) => {
				const on = tab.id === active?.id
				const mark = tab.loading === true
					? h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark, styles.markLoading, spinning) })
					: h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark, styles[tab.mark?.tone ?? "gray"]) })
						.children((tab.mark?.letter ?? splitAddress(tab.url).host.charAt(0)).toUpperCase())
				return h.div.key(tab.id).attrs(sx(styles.tab, on && styles.tabOn)).children(
					h.button.attrs({ type: "button", "aria-current": on ? "true" : undefined, title: tab.title, ...sx(styles.tabButton) })
						.on("click", () => options.onCurrentChange?.(tab.id))
						.children(mark, h.span.attrs(sx(styles.tabTitle)).children(tab.title)),
					options.onClose !== undefined && h.button.attrs({ type: "button", "aria-label": t(h, "browser.closeTitle", { title: tab.title }), title: t(h, "browser.closeTab"), ...sx(styles.iconButton, styles.close) })
						.on("click", options.onClose(tab.id))
						.children(Icon(h, paths.close, 12)),
				)
			}),
			options.onNew !== undefined && h.button.attrs({ type: "button", "aria-label": t(h, "browser.newTab"), title: t(h, "browser.newTab"), ...sx(styles.iconButton) })
				.on("click", options.onNew).children(Icon(h, paths.plus)),
		),
		h.div.attrs(sx(styles.bar)).children(
			nav("back", "Back", options.onBack, options.canBack ?? true),
			nav("forward", "Forward", options.onForward, options.canForward ?? true),
			nav("reload", "Reload", options.onReload, active !== undefined),
			address !== undefined && h.div.attrs({ title: active?.url, ...sx(styles.address) }).children(
				address.secure && h.span.attrs({ title: t(h, "browser.secureConnection"), ...sx(styles.lock) }).children(Icon(h, paths.lock, 12)),
				h.span.attrs(sx(styles.host)).children(address.host),
				address.rest !== "" && h.span.attrs(sx(styles.path)).children(address.rest),
			),
		),
		h.div.attrs({ "aria-label": active?.title, role: "region", ...sx(styles.page) }).children(
			active === undefined ? h.div.attrs(sx(styles.empty)).children(options.empty ?? t(h, "browser.noPagesOpen")) : options.children,
		),
	)
}
