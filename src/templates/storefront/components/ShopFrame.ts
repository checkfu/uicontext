import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Sheet } from "../../../Sheet.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, typography } from "../../../tokens.stylex.ts"
import { FREE_SHIPPING, money } from "../domain/Shop.ts"
import type { Collection } from "../domain/Store.ts"
import { collectionHref, href, StoreRoute } from "../routes.ts"
import { ScrollToTop } from "./mounts.ts"
import { formatCount } from "../../../domain/Format.ts"
import { iconStroke } from "../../../IconStroke.ts"
import { localeOf } from "../../../Locale.ts"

// The shop's frame: a slim notice, the header (brand, collections, search, account and the bag) and
// the footer. Below 860px of frame the collections move into a menu sheet and search into the menu,
// so the header stays one row on a phone. The frame's own width decides, not the window's, so the
// shop works inside a docs preview as it does full screen.

export const SHOP_NAME = "Fernwood Supply"

const narrow = "@container shop (max-width: 859px)"
const tiny = "@container shop (max-width: 329px)"

const styles = stylex.create({
	root: {
		containerName: "shop", containerType: "inline-size", display: "flex", flexDirection: "column", minBlockSize: "100%", blockSize: "100%",
		overflowY: "auto", overscrollBehavior: "contain", color: color.fg, fontFamily: typography.bodyFamily, backgroundColor: color.app, scrollPaddingBlockStart: 80,
	},
	notice: {
		display: "flex", justifyContent: "center", alignItems: "center", gap: space.lg, minBlockSize: 34, paddingInline: space.lg,
		backgroundColor: color.fg, color: color.panel, fontSize: font.xs, fontWeight: weight.medium, letterSpacing: "0.01em", textAlign: "center",
	},
	noticeLink: { color: "inherit", opacity: 0.75, textDecorationLine: "underline", textUnderlineOffset: 3, whiteSpace: "nowrap", display: { default: "inline", [tiny]: "none" },
		outline: { default: "none", ":focus-visible": `2px solid currentColor` }, borderRadius: `calc(${corner.control} - 2px)` },
	header: {
		position: "sticky", insetBlockStart: 0, zIndex: 20, display: "flex", alignItems: "center", gap: { default: space.xl, [narrow]: space.xs },
		minBlockSize: `calc(${density.header} + 8px)`, paddingInline: { default: space.xxl, [narrow]: space.md },
		backgroundColor: `color-mix(in srgb, ${color.app} 88%, transparent)`, backdropFilter: "saturate(1.6) blur(14px)",
		borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
	},
	brand: {
		display: "inline-flex", alignItems: "center", gap: space.md, color: color.fg, textDecoration: "none", fontWeight: `calc(${weight.semibold} + 50)`, fontSize: font.lg, letterSpacing: "-0.02em",
		whiteSpace: "nowrap", minBlockSize: 40, paddingInline: space.xs, borderRadius: corner.control, flexShrink: 0,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	brandName: { display: { default: "inline", [tiny]: "none" } },
	mark: { inlineSize: 26, blockSize: 26, flexShrink: 0 },
	nav: { display: { default: "flex", [narrow]: "none" }, alignItems: "center", gap: space.xs, minInlineSize: 0, overflow: "hidden" },
	navLink: {
		display: "inline-flex", alignItems: "center", blockSize: `calc(${density.control} + 4px)`, paddingInline: space.md, borderRadius: corner.control, whiteSpace: "nowrap",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		textDecoration: "none", fontSize: font.sm, fontWeight: weight.medium,
		transitionProperty: "color, background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: -2,
	},
	navCurrent: { color: color.fg },
	sale: { color: { default: color.danger, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.danger } } },
	end: { display: "flex", alignItems: "center", gap: space.xs, marginInlineStart: "auto", flexShrink: 0 },
	search: { display: { default: "flex", [narrow]: "none" }, position: "relative", alignItems: "center" },
	searchInput: {
		inlineSize: "13rem", blockSize: `calc(${density.control} + 4px)`, boxSizing: "border-box", paddingInlineStart: 34, paddingInlineEnd: space.md, borderRadius: corner.pill,
		borderWidth: stroke.control, borderStyle: "solid", borderColor: { default: color.line, ":focus": color.fg }, backgroundColor: color.panel, color: color.fg,
		fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, outline: { default: "none", ":focus": "2px solid transparent" },
		transitionProperty: "border-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		"::placeholder": { color: color.faint },
	},
	searchIcon: { position: "absolute", insetInlineStart: 11, color: color.faint, pointerEvents: "none" },
	icon: {
		position: "relative", display: "grid", placeItems: "center", inlineSize: { default: 40, [narrow]: 44 }, blockSize: { default: 40, [narrow]: 44 }, flexShrink: 0,
		borderWidth: 0, borderRadius: corner.control, padding: 0, color: color.fg, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, cursor: "pointer", textDecoration: "none",
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: -2,
	},
	menuButton: { display: { default: "none", [narrow]: "grid" } },
	badge: {
		position: "absolute", insetBlockStart: 4, insetInlineEnd: 2, minInlineSize: 18, blockSize: 18, paddingInline: 5, boxSizing: "border-box",
		display: "grid", placeItems: "center", borderRadius: corner.pill, backgroundColor: color.fg, color: color.panel,
		fontSize: 10, fontWeight: `calc(${weight.semibold} + 50)`, fontVariantNumeric: "tabular-nums", lineHeight: 1,
		boxShadow: `0 0 0 2px ${color.app}`,
	},
	main: { flexGrow: 1, display: "flex", flexDirection: "column", minInlineSize: 0 },
	footer: {
		display: "grid", gridTemplateColumns: { default: "minmax(0, 2fr) repeat(3, minmax(0, 1fr))", [narrow]: "repeat(2, minmax(0, 1fr))" }, gap: space.xxl,
		paddingBlock: 48, paddingInline: { default: space.xxl, [narrow]: space.xl }, marginBlockStart: 64,
		borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line, color: color.muted, fontSize: font.sm,
	},
	footBrand: { gridColumn: { default: "auto", [narrow]: "1 / -1" }, display: "grid", gap: space.md, alignContent: "start", maxInlineSize: "32ch" },
	footHead: { margin: 0, color: color.fg, fontSize: font.sm, fontWeight: weight.semibold },
	footHeadGap: { marginBlockEnd: space.lg },
	footText: { margin: 0, lineHeight: 1.55 },
	footList: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.sm },
	footLink: { color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: "none", display: "inline-flex", minBlockSize: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": 36 }, alignItems: "center",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)` },
	menu: { display: "grid", gap: space.xl },
	menuSearch: { position: "relative", display: "flex", alignItems: "center" },
	menuSearchInput: { inlineSize: "100%" },
	menuList: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	menuLink: {
		display: "flex", alignItems: "center", justifyContent: "space-between", minBlockSize: 48, paddingInline: space.xs, color: color.fg, textDecoration: "none",
		fontSize: font.lg, fontWeight: weight.medium, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: -2,
	},
	menuQuiet: { fontSize: font.base, color: color.muted },
})

const path = (d: string, size = 20) => <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w170) })
		.children(h.path.attrs({ d }))
const BagIcon = path("M5 8h14l-1 12H6L5 8Zm4 0V6a3 3 0 0 1 6 0v2")
const UserIcon = path("M20 21a8 8 0 0 0-16 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z")
const MenuIcon = path("M4 7h16M4 12h16M4 17h16")
const SearchIcon = path("m21 21-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z", 16)
const Chevron = path("m9 6 6 6-6 6", 16)

/** The brand mark: a fern frond in a circle. */
const Mark = <M>(h: Html.H<M>) => h.svg.attrs({ viewBox: "0 0 32 32", "aria-hidden": "true", ...sx(styles.mark) }).children(
	h.circle.attrs({ cx: "16", cy: "16", r: "16", fill: "currentColor" }),
	h.path.attrs({ d: "M16 25V8m0 4-4-3m4 7-5-3m5 7-5-2m5-6 4-3m-4 7 5-3m-5 7 5-2", stroke: "light-dark(#fafafa, #18181b)", "stroke-width": "1.6", "stroke-linecap": "round", fill: "none", ...sx(iconStroke.w160) }),
)

export interface ShopFrameOptions<M, Main extends View.Input<M, unknown>, Extra extends View.Input<M, unknown>> {
	readonly route: StoreRoute
	readonly collections: ReadonlyArray<Collection>
	readonly bagCount: number
	readonly menuOpen: boolean
	readonly search: string
	readonly main: Main
	/** what floats over the page: the bag, quick view */
	readonly overlays: Extra
	readonly onBag: M
	readonly onMenu: M
	readonly onCloseMenu: M
	readonly onSearchInput: (text: string) => M
	readonly onSearch: M
}

export const ShopFrame = <M, const Main extends View.Input<M, unknown>, const Extra extends View.Input<M, unknown>>(
	h: Html.H<M>,
	options: ShopFrameOptions<M, Main, Extra>,
) => {
	const { route } = options
	const current = route._tag === "Collection" ? route.params.id : null
	const nav = options.collections.filter((c) => c.id !== "all")
	const searchField = (style: stylex.StyleXStyles, id: string) =>
		h.form.attrs({ role: "search", action: collectionHref("all"), ...sx(style) }).on("submit", options.onSearch, { preventDefault: true }).children(
			h.span.attrs(sx(styles.searchIcon)).children(SearchIcon(h)),
			h.input.attrs({ id, type: "search", name: "q", placeholder: "Search the shop", "aria-label": "Search the shop", autocomplete: "off", enterkeyhint: "search", ...sx(styles.searchInput, id === "menu-search" && styles.menuSearchInput) })
				.value(options.search).on("input", ({ value }) => options.onSearchInput(value)),
		)
	return h.div.attrs({ "data-shop": "", ...sx(styles.root) }).onMount(ScrollToTop({ page: StoreRoute.printPath(route) })).children(
		h.div.attrs(sx(styles.notice)).children(
			h.span.children(`Free standard shipping on US orders over ${money(FREE_SHIPPING, localeOf(h, undefined) ?? "en-US")}`),
			h.a.attrs({ href: href(StoreRoute.Dashboard()), ...sx(styles.noticeLink) }).children("Store admin"),
		),
		h.header.attrs(sx(styles.header)).children(
			h.button.attrs({ type: "button", "aria-label": "Menu", "aria-expanded": options.menuOpen ? "true" : "false", ...sx(styles.icon, styles.menuButton) }).on("click", options.onMenu).children(MenuIcon(h)),
			h.a.attrs({ href: href(StoreRoute.Home()), "aria-label": `${SHOP_NAME}, home`, ...sx(styles.brand) }).children(Mark(h), h.span.attrs(sx(styles.brandName)).children(SHOP_NAME)),
			h.nav.attrs({ "aria-label": "Collections", ...sx(styles.nav) }).children(nav.map((c) =>
				h.a.key(c.id).attrs({ href: collectionHref(c.id), "aria-current": c.id === current ? "page" : undefined, ...sx(styles.navLink, c.id === current && styles.navCurrent, c.id === "sale" && styles.sale) }).children(c.title))),
			h.div.attrs(sx(styles.end)).children(
				searchField(styles.search, "header-search"),
				h.a.attrs({ href: href(StoreRoute.Account()), "aria-label": "Your account", ...sx(styles.icon) }).children(UserIcon(h)),
				h.button.attrs({ type: "button", "aria-label": options.bagCount === 0 ? "Bag, empty" : `Bag, ${formatCount(options.bagCount, "item", "items", localeOf(h, undefined) ?? "en-US")}`, "data-bag-button": "", ...sx(styles.icon) })
					.on("click", options.onBag)
					.children(BagIcon(h), options.bagCount > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.badge) }).children(options.bagCount > 99 ? "99+" : String(options.bagCount))),
			),
		),
		h.main.attrs({ id: "main", ...sx(styles.main) }).children(options.main),
		h.footer.attrs(sx(styles.footer)).children(
			h.div.attrs(sx(styles.footBrand)).children(
				h.p.attrs(sx(styles.footHead)).children(SHOP_NAME),
				h.p.attrs(sx(styles.footText)).children("Everyday things in natural materials, made to last and easy to send back."),
			),
			FootColumn(h, "Shop", nav.slice(0, 5).map((c) => ({ label: c.title, href: collectionHref(c.id) }))),
			FootColumn(h, "Help", [
				{ label: "Your orders", href: href(StoreRoute.Account()) },
				{ label: "Returns", href: href(StoreRoute.Returns()) },
				{ label: "Addresses", href: href(StoreRoute.Addresses()) },
			]),
			FootColumn(h, "Merchants", [{ label: "Store admin", href: href(StoreRoute.Dashboard()) }, { label: "Orders", href: href(StoreRoute.Orders({ search: { page: 1 } })) }]),
		),
		options.overlays,
		Sheet(h, {
			key: "menu", open: options.menuOpen, side: "left", size: "sm", title: SHOP_NAME, onOpenChange: () => options.onCloseMenu,
			children: [h.div.attrs(sx(styles.menu)).children(
				searchField(styles.menuSearch, "menu-search"),
				h.ul.attrs(sx(styles.menuList)).children(nav.map((c) => h.li.key(c.id).children(
					h.a.attrs({ href: collectionHref(c.id), "aria-current": c.id === current ? "page" : undefined, ...sx(styles.menuLink) }).children(c.title, Chevron(h)),
				))),
				h.ul.attrs(sx(styles.menuList)).children(
					h.li.children(h.a.attrs({ href: href(StoreRoute.Account()), ...sx(styles.menuLink, styles.menuQuiet) }).children("Your account", Chevron(h))),
					h.li.children(h.a.attrs({ href: href(StoreRoute.Returns()), ...sx(styles.menuLink, styles.menuQuiet) }).children("Returns", Chevron(h))),
					h.li.children(h.a.attrs({ href: href(StoreRoute.Dashboard()), ...sx(styles.menuLink, styles.menuQuiet) }).children("Store admin", Chevron(h))),
				),
			)],
		}),
	)
}

const FootColumn = <M>(h: Html.H<M>, title: string, links: ReadonlyArray<{ readonly label: string; readonly href: string }>) =>
	h.nav.attrs({ "aria-label": title }).children(
		h.p.attrs(sx(styles.footHead, styles.footHeadGap)).children(title),
		h.ul.attrs(sx(styles.footList)).children(links.map((l) => h.li.key(l.label).children(h.a.attrs({ href: l.href, ...sx(styles.footLink) }).children(l.label)))),
	)
