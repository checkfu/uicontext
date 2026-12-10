import { Component, Mount } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, weight, stroke } from "./tokens.stylex.ts"

export interface RouteNavItem {
	readonly id: string
	readonly label: string
	readonly href: string
	/** A decorative mark displayed before the label. The label names the link. */
	readonly glyph?: string | undefined
}

export interface RouteNavOptions {
	/** The landmark's accessible name: "Settings". */
	readonly label: string
	/** The links, each with an id, a label, an href and an optional glyph. */
	readonly items: ReadonlyArray<RouteNavItem>
	/** The id of the link to the page shown now, marked as the current page. */
	readonly current?: string | undefined
	/** StyleX styles for the row. */
	readonly style?: Style | undefined
	/** Applied to every anchor after its default styles. */
	readonly linkStyle?: Style | undefined
	/** Applied last to the current anchor. */
	readonly currentStyle?: Style | undefined
	/** StyleX styles for each link's glyph. */
	readonly glyphStyle?: Style | undefined
}

const styles = stylex.create({
	// one row; on a narrow screen it scrolls sideways rather than wrapping, and the current page
	// scrolls into view
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		minWidth: 0,
		overflowX: "auto",
		scrollbarWidth: "none",
		"::-webkit-scrollbar": { display: "none" },
		// room for the focus ring, which the scrolling box would clip
		padding: 3,
		margin: -3,
	},
	link: {
		display: "inline-flex", alignItems: "center", gap: space.xs, flexShrink: 0, minHeight: density.control, paddingInline: space.md, whiteSpace: "nowrap",
		borderRadius: corner.control, fontSize: font.sm, fontWeight: weight.medium, textDecoration: "none",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outlineWidth: { default: 0, ":focus-visible": 2 }, outlineStyle: "solid", outlineColor: color.focusRing, outlineOffset: stroke.focusGap,
	},
	current: { color: color.fg, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
})

/** Scrolls the current page's link into view when the row is narrower than its links. */
const reveal = (node: HTMLElement) => {
	const link = node.querySelector<HTMLElement>('[aria-current="page"]')
	if (link === null || node.scrollWidth <= node.clientWidth) return
	const left = link.offsetLeft - node.offsetLeft
	if (left < node.scrollLeft || left + link.offsetWidth > node.scrollLeft + node.clientWidth) {
		node.scrollLeft = Math.max(0, left - (node.clientWidth - link.offsetWidth) / 2)
	}
}

const RevealCurrent = /* @__PURE__ */ Mount.make(
	"RouteNav.RevealCurrent",
	{ args: { current: Schema.NullOr(Schema.String) } },
	(node: HTMLElement, _args, changes) =>
		Effect.sync(() => reveal(node)).pipe(
			Effect.andThen(Stream.runForEach(changes, () => Effect.sync(() => requestAnimationFrame(() => reveal(node))))),
			Effect.as(Component.noop),
		),
)

/** Render app-printed route links in order. Compose actions beside the landmark. */
export const RouteNav = <M>(
	h: Html.H<M>,
	{ label, items, current, style, linkStyle, currentStyle, glyphStyle }: RouteNavOptions,
) => {
	const selected = items.findIndex(({ id }) => id === current)
	return h.nav.attrs({ "aria-label": label, ...sx(styles.row, style) }).onMount(RevealCurrent({ current: current ?? null })).children(items.map((item, index) => {
		const isCurrent = index === selected
		return h.a
			.key(item.id)
			.attrs({
				href: item.href,
				"aria-current": isCurrent ? "page" : undefined,
				...sx(styles.link, isCurrent && styles.current, linkStyle, isCurrent && currentStyle),
			})
			.children(
				item.glyph !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(glyphStyle) }).children(item.glyph),
				item.label,
			)
	}))
}
