import * as Css from "@effect/ui-native/kit/Css"
import type * as Native from "@effect/ui-native/Native"
import { parseHex } from "../canvas/Color.ts"

// A fade over the end of a row that scrolls sideways, so an item cut at the edge reads as more to
// scroll rather than a broken label. Android's scroll view draws its own (`fadingEdgeLength`); iOS
// has none, so on iOS this draws one: the background, clear to solid, taking no touches. Put it
// after the scroll view, in a box around both, and pad the row's end by `EDGE_FADE` so the last
// item clears it.
//
//   h.view.children(h.scroll.horizontal(true).prop("fadingEdgeLength", EDGE_FADE)..., EdgeFade(h, { os: t.os, color: t.color.panel }))

/** How wide the fade is, in points. */
export const EDGE_FADE = 32

/** The background, clear to solid: the same color both ends, so the clear end has no gray in it. */
const fadeTo = (hex: string) => {
	const c = parseHex(hex) ?? { r: 0, g: 0, b: 0, a: 1 }
	const rgb = `${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}`
	return Css.backgroundImage(`linear-gradient(to right, rgba(${rgb}, 0), rgba(${rgb}, ${c.a}))`)
}

export const EdgeFade = <M>(h: Native.H<M>, options: {
	/** the platform: Android fades the scroll view itself, so there's nothing to draw */
	readonly os: "ios" | "android"
	/** the background behind the row, as hex */
	readonly color: string
}) =>
	options.os === "ios" && h.view
		.style({
			position: "absolute", top: 0, bottom: 0, end: 0, width: EDGE_FADE,
			backgroundImage: fadeTo(options.color),
		})
		.prop("pointerEvents", "none")
		.prop("accessibilityElementsHidden", true)
		.prop("importantForAccessibility", "no-hide-descendants")
