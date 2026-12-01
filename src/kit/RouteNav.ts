import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "../Sx.ts"
import { color, font, motion, radius, space } from "../tokens.stylex.ts"

export interface RouteNavItem {
	readonly id: string
	readonly label: string
	readonly href: string
	/** A decorative mark displayed before the label. The label names the link. */
	readonly glyph?: string | undefined
}

export interface RouteNavOptions {
	readonly label: string
	readonly items: ReadonlyArray<RouteNavItem>
	readonly current?: string | undefined
	readonly style?: Style | undefined
	/** Applied to every anchor after its default styles. */
	readonly linkStyle?: Style | undefined
	/** Applied last to the current anchor. */
	readonly currentStyle?: Style | undefined
	readonly glyphStyle?: Style | undefined
}

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xxs, minWidth: 0 },
	link: {
		display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: 32, paddingInline: space.md, whiteSpace: "nowrap",
		borderRadius: radius.md, fontSize: font.sm, fontWeight: 500, textDecoration: "none",
		color: { default: color.muted, ":hover": color.fg }, backgroundColor: { default: "transparent", ":hover": color.hover },
		transitionProperty: "background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outlineWidth: { default: 0, ":focus-visible": 2 }, outlineStyle: "solid", outlineColor: color.focusRing, outlineOffset: 2,
	},
	current: { color: color.fg, backgroundColor: { default: color.selected, ":hover": color.selected } },
})

/** Render app-printed route links in order. Compose actions beside the landmark. */
export const RouteNav = <M>(
	h: Html.H<M>,
	{ label, items, current, style, linkStyle, currentStyle, glyphStyle }: RouteNavOptions,
) => {
	const selected = items.findIndex(({ id }) => id === current)
	return h.nav.attrs({ "aria-label": label, ...sx(styles.row, style) }).children(items.map((item, index) => {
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
