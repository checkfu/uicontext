import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { iconStroke } from "./IconStroke.ts"
import { formatKeys } from "./Kbd.ts"
import { type Style, sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"

// InputAddons: an input with things inside its frame, at its start or end: a search icon, a
// currency, a domain, a ⌘K hint, a Copy or Show button, a unit picker. The frame and its focus ring
// go around all of it, so it reads as one field.
//
//   InputAddons(h, { start: [{ icon: searchIcon(h) }], end: [{ kbd: "mod+k" }] }, Input(h).attrs({ "aria-label": "Search" }))
//   InputAddons(h, { start: [{ text: "https://" }], end: [{ button: { label: "Copy", onPress: Msg.Copied() } }] }, input)
//
// Words in a `text` addon are hidden from screen readers: say them in the label when they matter
// ("Price in USD"). A button is its own Tab stop after the input; give an icon-only one a label.
// An Input or Select inside drops its own frame: the group draws it.

export type InputAddon<M> =
	/** fixed words on a quiet fill, with a line between: "https://", "USD", "kg" */
	| { readonly text: string }
	/** an icon inside the field, before the text: a magnifier, an at sign */
	| { readonly icon: View.Content<M> }
	/** a key hint: "mod+k" */
	| { readonly kbd: string }
	/** a small button inside the field: Copy, Show, Clear, Apply */
	| {
			readonly button: {
				readonly label: string
				readonly onPress: M
				readonly icon?: View.Content<M>
				readonly iconOnly?: boolean
				readonly disabled?: boolean
			}
	  }
	/** anything else: a select for the unit, a spinner while checking */
	| { readonly content: View.Content<M> }

const styles = stylex.create({
	group: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		inlineSize: "100%",
		minInlineSize: 0,
		blockSize: density.control,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: {
			default: color.controlLine,
			":has(input:focus-visible, textarea:focus-visible, select:focus-visible)": color.fg,
			":has([aria-invalid='true'])": color.danger,
		},
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":has(input:disabled)": color.raised },
		overflow: "hidden",
		boxShadow: {
			default: "none",
			":has(input:focus-visible, textarea:focus-visible, select:focus-visible)": `0 0 0 3px color-mix(in srgb, ${color.focusRing} 24%, transparent)`,
			":has([aria-invalid='true']):has(input:focus-visible)": `0 0 0 3px color-mix(in srgb, ${color.danger} 20%, transparent)`,
		},
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-within": "2px solid transparent" },
	},
	// the field reaches over the frame's border, so its hit area is the whole control height
	input: { flexGrow: 1, alignSelf: "stretch", blockSize: "auto", marginBlock: `calc(-1 * ${stroke.control})`, minInlineSize: 0, paddingInline: space.md, borderWidth: 0, borderRadius: 0, boxShadow: "none", backgroundColor: "transparent", outline: "none" },
	buttonIcon: { display: "inline-flex" },
	text: {
		display: "flex",
		alignItems: "center",
		alignSelf: "stretch",
		flexShrink: 0,
		paddingInline: space.md,
		color: color.muted,
		fontSize: font.sm,
		whiteSpace: "nowrap",
		userSelect: "none",
		backgroundColor: color.raised,
	},
	textStart: { borderInlineEndWidth: stroke.hairline, borderInlineEndStyle: "solid", borderInlineEndColor: color.line },
	textEnd: { borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line },
	icon: { display: "inline-flex", flexShrink: 0, color: color.faint, paddingInlineStart: space.md },
	iconEnd: { paddingInlineStart: 0, paddingInlineEnd: space.md },
	kbd: {
		flexShrink: 0,
		marginInlineEnd: space.sm,
		paddingInline: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.tag,
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		lineHeight: 1.6,
		userSelect: "none",
	},
	content: { display: "flex", alignItems: "center", alignSelf: "stretch", flexShrink: 0 },
	button: {
		position: "relative",
		flexShrink: 0,
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.xs,
		blockSize: `calc(${density.control} - 10px)`,
		minInlineSize: `calc(${density.control} - 10px)`,
		marginInline: space.xs,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 3px)`,
		backgroundColor: {
			default: "transparent",
			":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":active:not(:disabled)": color.selected,
		},
		color: { default: color.fg, ":disabled": color.faint },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", inset: touchArea.reach },
	},
	buttonIconOnly: { paddingInline: 0 },
})

const addon = <M>(h: Html.H<M>, item: InputAddon<M>, at: "start" | "end", key: string) => {
	if ("text" in item) return h.span.key(key).attrs({ "aria-hidden": "true", dir: "auto", ...sx(styles.text, at === "start" ? styles.textStart : styles.textEnd) }).children(item.text)
	if ("icon" in item) return h.span.key(key).attrs({ "aria-hidden": "true", ...sx(styles.icon, at === "end" && styles.iconEnd) }).children(item.icon)
	if ("kbd" in item) return h.kbd.key(key).attrs({ "aria-hidden": "true", dir: "ltr", ...sx(styles.kbd) }).children(formatKeys(item.kbd))
	if ("content" in item) return h.span.key(key).attrs(sx(styles.content)).children(item.content)
	const b = item.button
	const iconOnly = b.iconOnly === true && b.icon !== undefined
	return h.button
		.key(key)
		.attrs({ type: "button", disabled: b.disabled === true ? "" : undefined, "aria-label": iconOnly ? b.label : undefined, title: iconOnly ? b.label : undefined, ...sx(styles.button, iconOnly && styles.buttonIconOnly) })
		.on("click", b.onPress)
		.children(b.icon === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.buttonIcon) }).children(b.icon), iconOnly ? null : b.label)
}

export interface InputAddonsOptions<M> {
	/** what sits before the text, in order */
	readonly start?: ReadonlyArray<InputAddon<M>>
	/** what sits after it */
	readonly end?: ReadonlyArray<InputAddon<M>>
	/** "ltr" for what always reads left to right, such as a URL, a key or code, in a right-to-left page too. */
	readonly dir?: "ltr"
	/** StyleX styles applied after the frame's own */
	readonly style?: Style
}

/** An input with icons, words, key hints or buttons inside its frame. */
export const InputAddons = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: InputAddonsOptions<M>, input: C) =>
	h.div.attrs({ dir: options.dir, "data-control-frame": "", ...sx(styles.group, stylex.defaultMarker(), options.style) }).children(
		...(options.start ?? []).map((item, i) => addon(h, item, "start", `start-${i}`)),
		input,
		...(options.end ?? []).map((item, i) => addon(h, item, "end", `end-${i}`)),
	)

/** @deprecated An input inside InputAddons drops its frame on its own. */
export const inAddons = styles.input

/** A magnifier for a search field's start: `start: [{ icon: searchIcon(h) }]`. */
export const searchIcon = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d: "M7 12.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM14.5 14.5l-3.6-3.6", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", ...sx(iconStroke.w150) }),
	)
