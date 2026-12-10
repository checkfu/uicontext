import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { NavigationMenu as KitNavigationMenu } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { motionStyles } from "./Motion.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"
import { localeSource } from "./Locale.ts"

// NavigationMenu: an app's or a docs site's top links, where some open a panel of links: Products,
// Reports, Docs. Each panel link can say what's there in a line. It's for moving between pages,
// not for actions: those go in a Menu.
//
//   NavigationMenu(h, { props: { label: "Main", current: "/reports/revenue", items: [
//     { _tag: "Link", label: "Home", href: "/" },
//     { _tag: "Group", value: "reports", label: "Reports", links: [{ label: "Revenue", href: "/reports/revenue", description: "MRR, churn and expansion" }] },
//   ] } })
//
// The kit's NavigationMenu: the arrow keys move along the bar, Down or Enter opens a panel, Tab walks
// into it, Escape or a press outside closes it. A pointer opens a panel by resting on its link and
// moves between panels at once while one is open. The page showing is marked `aria-current="page"`,
// on its group's link too. For a marketing site's header with a brand and a phone sheet, see Nav.

export const NavigationMenuLink = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	href: Schema.String,
	/** a line under the label in a panel: what's there */
	description: Schema.optional(Schema.String),
})
export type NavigationMenuLink = typeof NavigationMenuLink.Type

export const NavigationMenuItem = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Link", { label: Schema.String, href: Schema.String }),
	Schema.TaggedStruct("Group", {
		/** names the panel */
		value: Schema.String,
		label: Schema.String,
		links: Schema.Array(NavigationMenuLink),
		/** one or two columns of links; two once there are more than four by default */
		columns: Schema.optional(Schema.Literals([1, 2])),
	}),
])
export type NavigationMenuItem = typeof NavigationMenuItem.Type

export const NavigationMenuProps = /* @__PURE__ */ Schema.Struct({
	/** the landmark's name: "Main", "Docs" */
	label: Schema.String,
	items: Schema.Array(NavigationMenuItem),
	/** the href of the page showing */
	current: Schema.optional(Schema.String),
})
export type NavigationMenuProps = typeof NavigationMenuProps.Type

const Message = /* @__PURE__ */ UiSchema.TaggedEnum({ RequestedPanel: { value: Schema.String }, ClosedPanel: {} })

const styles = stylex.create({
	nav: { minInlineSize: 0 },
	list: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		margin: 0,
		padding: 0,
		listStyle: "none",
		// a bar wider than its room scrolls sideways rather than wrapping under itself
		overflowX: "auto",
		scrollbarWidth: "none",
	},
	item: { display: "flex", flexShrink: 0 },
	barLink: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		blockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([data-popup-open])": color.hover,
		},
		color: {
			default: color.muted,
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg },
			":is([data-popup-open], [aria-current=page], [data-current])": color.fg,
		},
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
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
	positioner: { zIndex: 20, outline: "none" },
	panel: {
		boxSizing: "border-box",
		inlineSize: "min(22rem, calc(100vw - 2rem))",
		marginBlockStart: space.xs,
		padding: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
	},
	panelWide: { inlineSize: "min(36rem, calc(100vw - 2rem))" },
	links: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	twoColumns: { gridTemplateColumns: { default: "minmax(0, 1fr)", "@media (min-width: 560px)": "repeat(2, minmax(0, 1fr))" } },
	link: {
		display: "grid",
		gap: space.xxs,
		minBlockSize: { default: 0, "@media (pointer: coarse)": 44 },
		alignContent: "center",
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		color: color.fg,
		textDecoration: "none",
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":focus-visible": color.hover,
			":is([aria-current=page])": color.selected,
		},
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	linkLabel: { fontSize: font.sm, fontWeight: weight.medium, lineHeight: leading.label },
	linkText: { fontSize: font.sm, lineHeight: leading.label, color: color.muted },
})

const Chevron = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d: "M3 4.5l3 3 3-3", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" }),
	)

export const NavigationMenu = /* @__PURE__ */ Html.component({
	name: "NavigationMenu",
	props: NavigationMenuProps,
	model: Schema.Struct({ open: Schema.NullOr(Schema.String) }),
	message: Message,
	reads: { locale: localeSource },
	restore: false,
}).make({
	init: () => ({ open: null }),
	update: {
		RequestedPanel: ($, { value }) => $.evolve({ open: value }),
		ClosedPanel: ($) => $.evolve({ open: null }),
	},
	view: (h, model) => {
		const props = h.props
		return KitNavigationMenu(h, {
			props: { value: model.open, side: "bottom", align: "start", sideOffset: 4, collisionPadding: 16 },
			onEmit: only({
				RequestedOpen: ({ value }) => Message.RequestedPanel({ value }),
				RequestedClose: () => Message.ClosedPanel(),
			}),
			view: (menu) => {
				const open = props.items.find((item) => item._tag === "Group" && item.value === menu.value)
				const group = open?._tag === "Group" ? open : undefined
				const wide = group !== undefined && (group.columns ?? (group.links.length > 4 ? 2 : 1)) === 2
				return menu.root(h.nav.attrs({ "aria-label": props.label, ...sx(styles.nav) })).children(
					menu.list(h.ul.attrs(sx(styles.list))).children(
						props.items.map((item) =>
							menu.item(h.li.key(item.label).attrs(sx(styles.item))).children(
								item._tag === "Group"
									? menu
											.trigger({ element: h.button.attrs({ "data-current": item.links.some((l) => l.href === props.current) ? "" : undefined, ...sx(styles.barLink) }), value: item.value })
											.children(item.label, h.span.attrs(sx(styles.chevron)).children(Chevron(h)))
									: menu.link({ element: h.a.attrs({ href: item.href, ...sx(styles.barLink) }), active: item.href === props.current }).children(item.label),
							)),
					),
					menu.portal(h.div)?.children(
						menu.positioner(h.div.attrs(sx(styles.positioner))).children(
							menu.popup(h.div.attrs(sx(motionStyles.popup))).children(
								menu.viewport(h.div).children(
									group !== undefined &&
										h.div.attrs(sx(styles.panel, wide && styles.panelWide)).children(
											h.ul.attrs({ "aria-label": group.label, ...sx(styles.links, wide && styles.twoColumns) }).children(
												group.links.map((link) =>
													h.li.key(link.href).children(
														menu.link({ element: h.a.attrs({ href: link.href, ...sx(styles.link) }), active: link.href === props.current, closeOnClick: true }).children(
															h.span.attrs(sx(styles.linkLabel)).children(link.label),
															link.description === undefined ? null : h.span.attrs(sx(styles.linkText)).children(link.description),
														),
													)),
											),
										),
								),
							),
						),
					),
				)
			},
		})
	},
})
