import * as Animation from "@effect/ui-native/kit/Animation"
import type * as Native from "@effect/ui-native/Native"
import { parseHex } from "../canvas/Color.ts"

// A fade over the end of a row that scrolls sideways, so an item cut at the edge reads as more to
// scroll rather than a broken label. Android's scroll view draws its own (`fadingEdgeLength`); iOS
// has none, so on iOS this draws one: the background, clear to solid, taking no touches. Put it
// after the scroll view, in a box around both, and pad the row's end by `EDGE_FADE` so the last
// item clears it. For the start too, name the scroll view (`Animation.source(h.id("row"))`) and
// pass the name: the start fades in only once the row has scrolled from it.
//
//   h.view.children(h.scroll.horizontal(true).prop("fadingEdgeLength", EDGE_FADE)..., EdgeFade(h, { os: t.os, color: t.color.panel }))

/** How wide the fade is, in points. */
export const EDGE_FADE = 32

/**
 * The background, clear to solid: the same color both ends, so the clear end has no gray in it.
 * In the gradient's object form, which needs no CSS parser on the device.
 */
const fadeTo = (hex: string, side: "start" | "end"): ReadonlyArray<Native.Gradient> => {
	const c = parseHex(hex) ?? { r: 0, g: 0, b: 0, a: 1 }
	const at = (alpha: number) => ((Math.round(alpha * 255) << 24) | (Math.round(c.r) << 16) | (Math.round(c.g) << 8) | Math.round(c.b)) as unknown as Native.ProcessedColor
	return [{ type: "linear-gradient", direction: { type: "angle", value: side === "end" ? 90 : 270 }, colorStops: [{ color: at(0), position: "0%" }, { color: at(c.a), position: "100%" }] }]
}

export const EdgeFade = <M>(h: Native.H<M>, options: {
	/** the platform: Android fades the scroll view itself, so there's nothing to draw */
	readonly os: "ios" | "android"
	/** the background behind the row, as hex */
	readonly color: string
	/** which end; `end` by default */
	readonly side?: "start" | "end"
	/** for the start: the scroll view's `Animation.source` name, so it shows only once scrolled */
	readonly scroll?: string
}) => {
	if (options.os !== "ios") return false
	const side = options.side ?? "end"
	const fade = h.view
		.style({
			position: "absolute", top: 0, bottom: 0, ...(side === "end" ? { end: 0 } : { start: 0 }), width: EDGE_FADE,
			backgroundImage: fadeTo(options.color, side),
		})
		.prop("pointerEvents", "none")
		.prop("accessibilityElementsHidden", true)
		.prop("importantForAccessibility", "no-hide-descendants")
	// the start shows as the row leaves it, fully once it has scrolled the fade's width
	return side === "start" && options.scroll !== undefined
		? fade.pipe(Animation.style({ opacity: Animation.interpolate(Animation.scroll(options.scroll, "x"), [0, EDGE_FADE], [0, 1], "clamp") }))
		: fade
}
