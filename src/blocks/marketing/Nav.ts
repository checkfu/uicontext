import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { NavigationMenu } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { buttonStyle } from "../../Button.ts"
import { motionStyles } from "../../Motion.ts"
import { Sheet } from "../../Sheet.ts"
import { sx } from "../../Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight, family } from "../../tokens.stylex.ts"
import { PathIcon, arrowRightIcon, chevronDownIcon, menuIcon } from "../saas/Icons.ts"
import { rhythm } from "./marketing.stylex.ts"
import { Action, Brand, BrandLink, sectionStyles } from "./Section.ts"
import { only } from "../../Emit.ts"
import { localeSource } from "../../Locale.ts"

// The site's header: the product's mark, its main links, and Sign in beside the main action. A
// link can open a panel of links instead (a mega menu): the arrow keys move along the bar, Down or
// Enter opens a panel, Tab walks into it, and Escape or a press outside closes it. The mouse opens
// a panel by resting on its link, and moves between panels at once while one is open.
//
// Below 768px of its own width the links fold into a sheet behind a Menu button: every link, the
// panels' links under their names, and the two actions at the bottom within a thumb's reach.

export const NavLink = /* @__PURE__ */ Schema.TaggedStruct("Link", { label: Schema.String, href: Schema.String })

/** A link inside a panel, with a line that says what's there and an optional icon. */
export const NavPanelLink = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	href: Schema.String,
	description: Schema.optional(Schema.String),
	/** a drawing from the blocks' set: `boltIcon` */
	icon: Schema.optional(Schema.Array(Schema.String)),
})
export type NavPanelLink = typeof NavPanelLink.Type

/** A link on the bar that opens a panel of links, with an optional card at its end. */
export const NavGroup = /* @__PURE__ */ Schema.TaggedStruct("Group", {
	/** names the panel: what `open` holds */
	value: Schema.String,
	label: Schema.String,
	links: Schema.Array(NavPanelLink),
	/** a card at the panel's end: a guide, the latest release */
	feature: Schema.optional(Schema.Struct({ title: Schema.String, description: Schema.String, action: Action })),
})
export type NavGroup = typeof NavGroup.Type

export const NavItem = /* @__PURE__ */ Schema.Union([NavLink, NavGroup])
export type NavItem = typeof NavItem.Type

export const SiteNavProps = /* @__PURE__ */ Schema.Struct({
	brand: Brand,
	items: Schema.Array(NavItem),
	/** the quiet link at the end: "Sign in" */
	signIn: Schema.optional(Action),
	/** the main action: "Start free" */
	primary: Schema.optional(Action),
	/** the href of the page showing, marked as current */
	current: Schema.optional(Schema.String),
	/** stays at the top of the page as it scrolls */
	sticky: Schema.optional(Schema.Boolean),
	/** `phone` shows the phone layout, the Menu button and its sheet, at any width; `auto` by default */
	layout: Schema.optional(Schema.Literals(["auto", "phone"])),
	/** @deprecated Use `layout: "phone"`. */
	compact: Schema.optional(Schema.Boolean),
})
export type SiteNavProps = typeof SiteNavProps.Type

export const SiteNavModel = /* @__PURE__ */ Schema.Struct({
	/** the open panel's value */
	open: Schema.NullOr(Schema.String),
	/** the phone menu is open */
	sheet: Schema.Boolean,
})

export const SiteNavMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedPanel: { value: Schema.String },
	ClosedPanel: {},
	OpenedSheet: {},
	ClosedSheet: {},
})

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		boxSizing: "border-box",
		inlineSize: "100%",
		zIndex: 10,
		color: color.fg,
		fontFamily: family.sans,
		backgroundColor: `color-mix(in srgb, ${color.panel} 88%, transparent)`,
		backdropFilter: "saturate(1.4) blur(12px)",
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
	},
	sticky: { position: "sticky", insetBlockStart: 0 },
	bar: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.xl,
		blockSize: `calc(${density.header} + 12px)`,
		maxInlineSize: `calc(${rhythm.page} + 2 * ${rhythm.gutter})`,
		marginInline: "auto",
		paddingInline: rhythm.gutter,
	},
	brand: { marginInlineEnd: { default: "auto", "@container (min-width: 768px)": space.lg } },
	// the bar's links and actions show from 768px; below, the Menu button stands for them
	wide: { display: { default: "none", "@container (min-width: 768px)": "flex" } },
	narrow: { display: { default: "inline-flex", "@container (min-width: 768px)": "none" } },
	compactHide: { display: "none" },
	compactShow: { display: "inline-flex" },
	compactBrand: { marginInlineEnd: "auto" },
	nav: { flexGrow: 1, minInlineSize: 0 },
	list: { display: "flex", alignItems: "center", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	item: { display: "flex" },
	barLink: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		blockSize: `calc(${density.control} + 4px)`,
		paddingInline: space.lg,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":is([data-popup-open])": color.hover },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":is([data-popup-open], [aria-current=page])": color.fg },
		fontFamily: "inherit",
		fontSize: font.base,
		fontWeight: weight.medium,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	chevron: {
		display: "inline-flex",
		color: color.faint,
		transitionProperty: "transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":is([data-popup-open] > *)": "rotate(180deg)" },
	},
	actions: { alignItems: "center", gap: space.md, flexShrink: 0 },
	signIn: { textDecoration: "none" },
	// the main action stays on the bar from 560px, beside the Menu button
	primaryNarrow: { textDecoration: "none", display: { default: "none", "@container (min-width: 560px) and (max-width: 767.98px)": "inline-flex", "@container (min-width: 768px)": "none" } },
	primaryCompact: { textDecoration: "none", display: { default: "none", "@container (min-width: 560px)": "inline-flex" } },
	menuButton: { flexShrink: 0 },
	positioner: { zIndex: 20, outline: "none" },
	panel: {
		boxSizing: "border-box",
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) 15rem",
		inlineSize: "min(44rem, calc(100vw - 2rem))",
		marginBlockStart: space.md,
		overflow: "hidden",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		fontFamily: family.sans,
	},
	panelPlain: { gridTemplateColumns: "minmax(0, 1fr)", inlineSize: "min(28rem, calc(100vw - 2rem))" },
	panelLinks: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: space.xxs, margin: 0, padding: space.md, listStyle: "none" },
	panelLink: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		columnGap: space.lg,
		rowGap: space.xxs,
		alignItems: "start",
		padding: space.lg,
		borderRadius: corner.card,
		color: color.fg,
		textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":focus-visible": color.hover },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	panelIcon: {
		display: "grid",
		placeItems: "center",
		gridRow: "span 2",
		inlineSize: 32,
		blockSize: 32,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		color: color.fg,
	},
	panelLabel: { fontSize: font.base, fontWeight: `calc(${weight.medium} + 50)`, lineHeight: leading.label },
	panelText: { fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	feature: {
		display: "grid",
		alignContent: "end",
		gap: space.sm,
		padding: space.xxl,
		backgroundColor: color.raised,
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
	},
	featureTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, lineHeight: leading.label },
	featureText: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	featureLink: { fontSize: font.sm, marginBlockStart: space.sm },
	// the phone menu
	sheetGroups: { display: "grid", gap: space.xxl },
	sheetGroup: { display: "grid", gap: space.xs },
	sheetHeading: { margin: 0, paddingBlockEnd: space.xs, fontSize: font.xs, fontWeight: weight.semibold, letterSpacing: tracking.caps, textTransform: "uppercase", color: color.muted },
	sheetLinks: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	sheetLink: {
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		minBlockSize: `calc(${density.control} + 12px)`,
		paddingInline: space.md,
		marginInline: `calc(-1 * ${space.md})`,
		borderRadius: corner.control,
		color: color.fg,
		fontSize: font.lg,
		fontWeight: weight.medium,
		textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": { default: color.hover, ":active": color.selected } }, ":active": color.selected, ":is([aria-current=page])": color.selected },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	sheetIcon: { display: "inline-flex", color: color.muted },
	sheetFooter: { display: "grid", gap: space.md, inlineSize: "100%" },
	sheetAction: { inlineSize: "100%", textDecoration: "none" },
})


export const SiteNav = /* @__PURE__ */ Html.component({
	name: "SiteNav",
	props: SiteNavProps,
	model: SiteNavModel,
	message: SiteNavMessage,
	reads: { locale: localeSource },
	restore: false,
}).make({
	init: () => ({ open: null, sheet: false }),
	update: {
		RequestedPanel: ($, { value }) => $.evolve({ open: value }),
		ClosedPanel: ($) => $.evolve({ open: null }),
		OpenedSheet: ($) => $.evolve({ sheet: true, open: null }),
		ClosedSheet: ($) => $.evolve({ sheet: false }),
	},
	view: (h, model) => {
		const props = h.props
		const compact = props.layout === "phone" || props.compact === true
		const wide = compact ? styles.compactHide : styles.wide
		const groups = props.items.filter((item): item is NavGroup => item._tag === "Group")
		const links = props.items.filter((item) => item._tag === "Link")
		return h.header.attrs(sx(styles.root, props.sticky && styles.sticky)).children(
			h.div.attrs(sx(styles.bar)).children(
				BrandLink(h, props.brand, compact ? styles.compactBrand : styles.brand),
				NavigationMenu(h, {
					props: { value: model.open, side: "bottom", align: "start", sideOffset: 4, collisionPadding: 16 },
					onEmit: only({
						RequestedOpen: ({ value }) => SiteNavMessage.RequestedPanel({ value }),
						RequestedClose: () => SiteNavMessage.ClosedPanel(),
					}),
					view: (menu) => {
						// the panel the menu shows, which stays through its exit so focus can go home
						const openGroup = groups.find((group) => group.value === menu.value)
						return menu.root(h.nav.attrs({ "aria-label": "Main", ...sx(styles.nav, wide) })).children(
							menu.list(h.ul.attrs(sx(styles.list))).children(
								props.items.map((item) =>
									menu.item(h.li.key(item.label).attrs(sx(styles.item))).children(
										item._tag === "Group"
											? menu.trigger({ element: h.button.attrs(sx(styles.barLink)), value: item.value }).children(
													item.label,
													h.span.attrs(sx(styles.chevron)).children(PathIcon(h, chevronDownIcon, 14)),
												)
											: menu.link({ element: h.a.attrs({ href: item.href, ...sx(styles.barLink) }), active: item.href === props.current }).children(item.label),
									),
								),
							),
							menu.portal(h.div)?.children(
								menu.positioner(h.div.attrs(sx(styles.positioner))).children(
									menu.popup(h.div.attrs(sx(motionStyles.popup))).children(
										menu.viewport(h.div).children(
											openGroup !== undefined && h.div.attrs(sx(styles.panel, openGroup.feature === undefined && styles.panelPlain)).children(
												h.ul.attrs({ "aria-label": openGroup.label, ...sx(styles.panelLinks) }).children(
													openGroup.links.map((item) => {
														const icon = item.icon
														return h.li.key(item.href).children(
															menu.link({ element: h.a.attrs({ href: item.href, ...sx(styles.panelLink) }), active: item.href === props.current, closeOnClick: true }).children(
																icon !== undefined && h.span.attrs(sx(styles.panelIcon)).children(PathIcon(h, icon, 16)),
																h.span.attrs(sx(styles.panelLabel)).children(item.label),
																item.description !== undefined && h.span.attrs(sx(styles.panelText)).children(item.description),
															),
														)
													}),
												),
												openGroup.feature !== undefined && h.div.attrs(sx(styles.feature)).children(
													h.p.attrs(sx(styles.featureTitle)).children(openGroup.feature.title),
													h.p.attrs(sx(styles.featureText)).children(openGroup.feature.description),
													menu.link({ element: h.a.attrs({ href: openGroup.feature.action.href, ...sx(sectionStyles.textLink, sectionStyles.focus, styles.featureLink) }), closeOnClick: true }).children(
														openGroup.feature.action.label,
														h.span.attrs(sx(sectionStyles.arrowFlip)).children(PathIcon(h, arrowRightIcon, 14)),
													),
												),
											),
										),
									),
								),
							),
						)
					},
				}),
				h.div.attrs(sx(styles.actions, wide)).children(
					props.signIn !== undefined && h.a.attrs({ href: props.signIn.href, ...sx(...buttonStyle({ emphasis: "ghost" }), styles.signIn) }).children(props.signIn.label),
					props.primary !== undefined && h.a.attrs({ href: props.primary.href, ...sx(...buttonStyle({ tone: "primary" }), styles.signIn) }).children(props.primary.label),
				),
				props.primary !== undefined && h.a.attrs({ href: props.primary.href, ...sx(...buttonStyle({ tone: "primary" }), compact ? styles.primaryCompact : styles.primaryNarrow) }).children(props.primary.label),
				Sheet(h, {
					key: "site-menu",
					open: model.sheet,
					side: "right",
					size: "sm",
					title: "Menu",
					onOpenChange: (open) => (open ? SiteNavMessage.OpenedSheet() : SiteNavMessage.ClosedSheet()),
					trigger: (sheet) =>
						sheet.trigger(h.button).attrs({
							type: "button",
							"aria-label": "Menu",
							...sx(...buttonStyle({ emphasis: "ghost", iconOnly: true }), styles.menuButton, compact ? styles.compactShow : styles.narrow),
						}).children(PathIcon(h, menuIcon, 20)),
					children: [h.div.attrs(sx(styles.sheetGroups)).children(
						links.length > 0 && h.nav.attrs({ "aria-label": "Main", ...sx(styles.sheetGroup) }).children(
							h.ul.attrs(sx(styles.sheetLinks)).children(links.map((link) => h.li.key(link.href).children(SheetLink(h, link, props.current)))),
						),
						groups.map((group) =>
							h.nav.key(group.value).attrs({ "aria-labelledby": `site-menu-${group.value}`, ...sx(styles.sheetGroup) }).children(
								h.h3.attrs({ id: `site-menu-${group.value}`, ...sx(styles.sheetHeading) }).children(group.label),
								h.ul.attrs(sx(styles.sheetLinks)).children(group.links.map((link) => h.li.key(link.href).children(SheetLink(h, link, props.current)))),
							),
						),
					)],
					footer: [h.div.attrs(sx(styles.sheetFooter)).children(
						props.primary !== undefined && h.a.attrs({ href: props.primary.href, ...sx(...buttonStyle({ tone: "primary", size: "lg" }), styles.sheetAction) }).on("click", SiteNavMessage.ClosedSheet()).children(props.primary.label),
						props.signIn !== undefined && h.a.attrs({ href: props.signIn.href, ...sx(...buttonStyle({ size: "lg" }), styles.sheetAction) }).on("click", SiteNavMessage.ClosedSheet()).children(props.signIn.label),
					)],
				}),
			),
		)
	},
})

type Msg = typeof SiteNavMessage.Type

const SheetLink = (h: Html.H<Msg>, link: { readonly label: string; readonly href: string; readonly icon?: ReadonlyArray<string> | undefined }, current: string | undefined) => {
	const icon = link.icon
	return h.a
		.attrs({ href: link.href, "aria-current": link.href === current ? "page" : undefined, ...sx(styles.sheetLink) })
		.on("click", SiteNavMessage.ClosedSheet())
		.children(icon !== undefined && h.span.attrs(sx(styles.sheetIcon)).children(PathIcon(h, icon, 18)), link.label)
}
