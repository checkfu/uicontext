import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { iconStroke } from "./IconStroke.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { chipLabels } from "./locale/en/chip.ts"

const { t } = labels(chipLabels)

// Chip: a small rounded label you can act on: a filter that's on ("Status: Open ×"), a link to a
// collection ("Linen"), a choice among several ("Remote"). With `onPress` it's a button, and with
// `selected` too a toggle that says whether it's on; with `href` it's a link; with `onRemove` it has
// a × button named for what it removes. ChipList lays chips out in a wrapping row, as a list.
//
//   ChipList(h, { label: "Filters" }, [
//     Chip(h, { label: "Status: Open", onRemove: Msg.Cleared({ id: "status" }) }),
//     Chip(h, { label: "Remote", selected: model.remote, onPress: Msg.ToggledRemote() }),
//   ])

const styles = stylex.create({
	list: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	item: { display: "flex", minInlineSize: 0, maxInlineSize: "100%" },
	chip: {
		boxSizing: "border-box",
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minInlineSize: 0,
		maxInlineSize: "100%",
		blockSize: `calc(${density.control} - 4px)`,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		lineHeight: leading.solid,
		textDecoration: "none",
		whiteSpace: "nowrap",
		verticalAlign: "middle",
	},
	coarse: { blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control } },
	pressable: {
		cursor: "pointer",
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, border-color, color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	selected: {
		borderColor: color.fg,
		backgroundColor: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		color: color.panel,
	},
	removable: { paddingInlineEnd: space.xxs, gap: space.xxs },
	label: { overflow: "hidden", textOverflow: "ellipsis" },
	icon: { display: "inline-flex", flexShrink: 0, color: "inherit", opacity: 0.8 },
	check: { flexShrink: 0, marginInlineStart: `calc(-1 * ${space.xxs})` },
	remove: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: { default: `calc(${density.control} - 10px)`, "@media (pointer: coarse)": density.control },
		blockSize: { default: `calc(${density.control} - 10px)`, "@media (pointer: coarse)": density.control },
		marginBlock: { default: 0, "@media (pointer: coarse)": -1 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
	},
})

const Cross = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" })
		.children(h.path.attrs({ d: "M3 3l6 6M9 3l-6 6", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150) }))

const Check = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ width: "12", height: "12", viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true", ...sx(styles.check) })
		.children(h.path.attrs({ d: "M2.5 6.5l2.2 2.2L9.5 3.8", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }))

export interface ChipOptions<M> {
	readonly label: string
	/** A small icon or a ColorDot before the label. */
	readonly icon?: View.Content<M> | undefined
	/** Makes the chip a button; with `selected`, a toggle that says whether it's on. */
	readonly onPress?: M | undefined
	readonly selected?: boolean | undefined
	/** Makes the chip a link. */
	readonly href?: string | undefined
	/** Adds a × button that removes it, named "Remove <label>". */
	readonly onRemove?: M | undefined
	/** What the × says, when "Remove <label>" isn't right: "Clear the status filter". */
	readonly removeLabel?: string | undefined
	readonly style?: Style | undefined
}

/** A small rounded label: a toggle with `onPress`, a link with `href`, removable with `onRemove`. */
export const Chip = <M>(h: Html.H<M>, options: ChipOptions<M>): View.Content<M> => {
	const inner = [
		options.onPress !== undefined && options.selected === true ? Check(h) : null,
		options.icon === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(options.icon),
		h.span.attrs({ dir: "auto", ...sx(styles.label) }).children(options.label),
	]
	if (options.onRemove !== undefined) {
		return h.span.attrs(sx(styles.chip, styles.removable, options.style)).children(
			...inner,
			h.button
				.attrs({ type: "button", "aria-label": options.removeLabel ?? t(h, "chip.removeLabel", { label: options.label }), ...sx(styles.remove) })
				.on("click", options.onRemove)
				.children(Cross(h)),
		)
	}
	if (options.href !== undefined) {
		return h.a.attrs({ href: options.href, ...sx(styles.chip, styles.coarse, styles.pressable, options.style) }).children(...inner)
	}
	if (options.onPress !== undefined) {
		return h.button
			.attrs({ type: "button", ...(options.selected === undefined ? {} : { "aria-pressed": options.selected ? "true" : "false" }), ...sx(styles.chip, styles.coarse, styles.pressable, options.selected && styles.selected, options.style) })
			.on("click", options.onPress)
			.children(...inner)
	}
	return h.span.attrs(sx(styles.chip, options.style)).children(...inner)
}

export interface ChipListOptions {
	/** What the chips are: "Active filters", "Collections". */
	readonly label: string
	readonly style?: Style | undefined
}

/** Chips in a wrapping row, as a list a screen reader can count. */
export const ChipList = <M>(h: Html.H<M>, options: ChipListOptions, chips: ReadonlyArray<View.Content<M>>): View.Content<M> =>
	h.ul.attrs({ "aria-label": options.label, ...sx(styles.list, options.style) }).children(chips.map((chip) => h.li.attrs(sx(styles.item)).children(chip)))
