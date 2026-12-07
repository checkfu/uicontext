import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Kbd, spokenKeys } from "./Kbd.ts"
import { type Style, sx } from "./Sx.ts"
import { color, font, space, stroke } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { keyHintsLabels } from "./locale/en/keyHints.ts"

const { t } = labels(keyHintsLabels)

// KeyHints: the strip of keys along the foot of a palette, a picker or a viewer: "↑ ↓ Move · ↵ Open ·
// Esc Close". Each hint is one or more keys that do the same thing, then what they do. On a touch
// screen, where there's no keyboard to press, the strip hides itself unless `touch` says to keep it.
// Screen readers hear each as words: "Up arrow or Down arrow: Move".
//
//   KeyHints(h, { hints: [{ keys: ["up", "down"], label: "Move" }, { keys: "enter", label: "Open" }, { keys: "esc", label: "Close" }] })

const styles = stylex.create({
	list: {
		display: { default: "flex", "@media (hover: none) and (pointer: coarse)": "none" },
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: space.md,
		rowGap: space.xs,
		margin: 0,
		padding: 0,
		listStyle: "none",
		fontSize: font.xs,
		color: color.muted,
	},
	touch: { display: "flex" },
	bar: {
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	end: { justifyContent: "flex-end" },
	hint: { display: "inline-flex", alignItems: "center", gap: space.xs, whiteSpace: "nowrap" },
	keys: { display: "inline-flex", alignItems: "center", gap: 2 },
	sr: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

export interface KeyHint {
	/** One key or combination ("enter", "mod+k"), or a list of keys that do the same thing (["up", "down"]). */
	readonly keys: string | ReadonlyArray<string>
	/** What they do: "Move", "Open", "Close". */
	readonly label: string
}

export interface KeyHintsOptions {
	/** The hints, in order. */
	readonly hints: ReadonlyArray<KeyHint>
	/** Names the list for a screen reader; "Keyboard shortcuts" by default. */
	readonly label?: string
	/** `bar` draws a line above, for the foot of a dialog or a panel. */
	readonly variant?: "plain" | "bar"
	/** Which end of the row the hints sit at; `start` by default. */
	readonly align?: "start" | "end"
	/** Keeps the strip on touch screens too, for a tablet with a keyboard. */
	readonly touch?: boolean
	/** ⌘ on a Mac, Ctrl elsewhere; true by default. */
	readonly mac?: boolean
	readonly style?: Style
}

const alternatives = (keys: KeyHint["keys"]): ReadonlyArray<string> => (typeof keys === "string" ? [keys] : keys)

/** "Up arrow or Down arrow: Move": a hint as a screen reader hears it. */
export const spokenHint = (hint: KeyHint, options: { readonly mac?: boolean } = {}): string =>
	`${alternatives(hint.keys).map((k) => spokenKeys(k, options)).join(" or ")}: ${hint.label}`

/** A strip of keys and what they do, hidden on touch screens. */
export const KeyHints = <M>(h: Html.H<M>, options: KeyHintsOptions): View.Content<M> => {
	const mac = options.mac === undefined ? {} : { mac: options.mac }
	return h.ul
		.attrs({
			"aria-label": options.label ?? t(h, "keyHints.keyboardShortcuts"),
			...sx(styles.list, options.touch && styles.touch, options.variant === "bar" && styles.bar, options.align === "end" && styles.end, options.style),
		})
		.children(
			options.hints.map((hint) =>
				h.li.key(hint.label).attrs(sx(styles.hint)).children(
					h.span.attrs(sx(styles.sr)).children(spokenHint(hint, mac)),
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.keys) }).children(...alternatives(hint.keys).map((k) => Kbd(h, k, { size: "sm", ...mac }))),
					h.span.attrs({ "aria-hidden": "true" }).children(hint.label),
				)),
		)
}
