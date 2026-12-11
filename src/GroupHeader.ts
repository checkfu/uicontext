import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatNumber } from "./domain/Format.ts"
import { iconStroke } from "./IconStroke.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { localeOf } from "./Locale.ts"

// GroupHeader: the line above a group of rows: "Overdue 3", "Today", "Done 12". It can stick to the
// top of its scrolling list while the group's rows pass under it, and with `onToggle` it folds the
// group away: the whole header is then one button that says whether the group is open. Any action
// (an "Add" button) sits at the end, outside that button.
//
//   GroupHeader(h, { title: "Overdue", count: 3, tone: "danger", sticky: true })
//   GroupHeader(h, { title: "Done", count: 12, open: model.doneOpen, onToggle: Msg.ToggledDone(), controls: "done-rows" })

const styles = stylex.create({
	root: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: 32,
		margin: 0,
		paddingInline: space.sm,
		fontSize: font.xs,
		fontWeight: weight.semibold,
		color: color.muted,
		letterSpacing: tracking.label,
	},
	sticky: {
		position: "sticky",
		insetBlockStart: 0,
		zIndex: 1,
		backgroundColor: color.app,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
	},
	heading: { display: "flex", alignItems: "center", gap: space.sm, flexGrow: 1, minInlineSize: 0, margin: 0, fontSize: "inherit", fontWeight: "inherit" },
	toggle: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		flexGrow: 1,
		minInlineSize: 0,
		minBlockSize: density.control,
		marginInline: `calc(-1 * ${space.xs})`,
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: "inherit",
		font: "inherit",
		letterSpacing: "inherit",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
	title: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg },
	count: { fontWeight: weight.medium, color: color.muted, fontVariantNumeric: "tabular-nums" },
	danger: { color: color.danger },
	accent: { color: color.accent },
	chevron: {
		flexShrink: 0,
		color: color.faint,
		transform: { default: "rotate(-90deg)", ":dir(rtl):not([aria-expanded=true] > *)": "rotate(90deg)", ":is([aria-expanded=true] > *)": "rotate(0deg)" },
		transitionProperty: "transform",
		transitionDuration: { default: motion.fast, "@media (prefers-reduced-motion: reduce)": "0s" },
		transitionTimingFunction: motion.ease,
	},
	end: { display: "flex", alignItems: "center", gap: space.xs, marginInlineStart: "auto", flexShrink: 0 },
})

const Chevron = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.chevron) })
		.children(h.path.attrs({ d: "M4 6l4 4 4-4", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

export interface GroupHeaderOptions<M> {
	readonly title: string
	/** How many rows the group holds, shown after the title. */
	readonly count?: number | undefined
	/** Colors the title: `danger` for overdue, `accent` for what needs you. */
	readonly tone?: "danger" | "accent" | undefined
	/** Sticks to the top of its scrolling list while its rows pass under it. */
	readonly sticky?: boolean | undefined
	/** The heading level, so the groups show in a screen reader's list of headings. 3 by default. */
	readonly headingLevel?: 2 | 3 | 4 | undefined
	/** @deprecated Use `headingLevel`. */
	readonly level?: 2 | 3 | 4 | undefined
	/** Whether the group is open; with `onToggle`, the header folds it. */
	readonly open?: boolean | undefined
	readonly onToggle?: M | undefined
	/** The id of the element holding the group's rows, which the toggle opens and closes. */
	readonly controls?: string | undefined
	/** Things at the end: an "Add" button, a menu. */
	readonly end?: View.Content<M> | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}

const headings = { 2: "h2", 3: "h3", 4: "h4" } as const

/** The header over a group of rows, with its count; sticky, and folding with `onToggle`. */
export const GroupHeader = <M>(h: Html.H<M>, options: GroupHeaderOptions<M>): View.Content<M> => {
	const words = [
		h.span.attrs({ dir: "auto", ...sx(styles.title, options.tone !== undefined && styles[options.tone]) }).children(options.title),
		options.count === undefined ? null : h.span.attrs(sx(styles.count)).children(formatNumber(options.count, localeOf(h, options.locale))),
	]
	const heading = h[headings[options.headingLevel ?? options.level ?? 3]].attrs(sx(styles.heading)).children(
		options.onToggle === undefined
			? words
			: h.button
				.attrs({
					type: "button",
					"aria-expanded": options.open === false ? "false" : "true",
					...(options.controls === undefined ? {} : { "aria-controls": options.controls }),
					...sx(styles.toggle),
				})
				.on("click", options.onToggle)
				.children(Chevron(h), ...words),
	)
	return h.div.attrs(sx(styles.root, options.sticky && styles.sticky, options.style)).children(
		heading,
		options.end === undefined ? null : h.div.attrs(sx(styles.end)).children(options.end),
	)
}
