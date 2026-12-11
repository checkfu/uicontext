import * as Animation from "@effect/ui-native/kit/Animation"
import * as Native from "@effect/ui-native/Native"
import { UiSchema, type View } from "effect/ui"
import { Schema } from "effect"
import { parseHex } from "../canvas/Color.ts"
import { type Direction, directionSource, readingDirection } from "../direction/key.ts"
import { localeSource } from "../locale/key.ts"

// A fade over the end of a row that scrolls sideways, so an item cut at the edge reads as more to
// scroll rather than a broken label. Android's scroll view draws its own (`fadingEdgeLength`), but
// at each edge whether or not the row has scrolled: give it `fadingEdges(left)`, so the start fades
// only once the row has left it. iOS has none, so on iOS this draws one: the background, clear to
// solid, taking no touches. Put it
// after the scroll view, in a box around both, and pad the row's end by `EDGE_FADE` so the last
// item clears it. For the start too, name the scroll view (`Animation.source(h.id("row"))`) and
// pass the name: the start fades in only once the row has scrolled from it.
//
//   h.view.children(h.scroll.horizontal(true).prop("fadingEdgeLength", fadingEdges(false))..., EdgeFade(h, { os: t.os, color: t.color.panel }))
//
// Right to left, the row starts at the right and a scroll offset counts from the left, so the start
// can't follow it: wrap the row in `SideRow`, which lays it out in the reading direction and knows
// once it has left its start, either way.

/** How wide the fade is, in points. */
export const EDGE_FADE = 32

/**
 * Android's own fade for a sideways row: the end always (the row pads past it), the start only once
 * the row has `left` it. React Native draws a length at its edge whether or not there's more there.
 */
export const fadingEdges = (left: boolean) => ({ start: left ? EDGE_FADE : 0, end: EDGE_FADE })

/**
 * The background, clear to solid: the same color both ends, so the clear end has no gray in it.
 * In the gradient's object form, which needs no CSS parser on the device.
 */
const fadeTo = (hex: string, side: "start" | "end", direction: Direction): ReadonlyArray<Native.Gradient> => {
	const c = parseHex(hex) ?? { r: 0, g: 0, b: 0, a: 1 }
	const at = (alpha: number) => ((Math.round(alpha * 255) << 24) | (Math.round(c.r) << 16) | (Math.round(c.g) << 8) | Math.round(c.b)) as unknown as Native.ProcessedColor
	// solid toward the edge it covers: the right for the end, left to right
	const right = (side === "end") === (direction === "ltr")
	return [{ type: "linear-gradient", direction: { type: "angle", value: right ? 90 : 270 }, colorStops: [{ color: at(0), position: "0%" }, { color: at(c.a), position: "100%" }] }]
}

export const EdgeFade = <M>(h: Native.H<M>, options: {
	/** the platform: Android fades the scroll view itself, so there's nothing to draw */
	readonly os: "ios" | "android"
	/** the background behind the row, as hex */
	readonly color: string
	/** which end; `end` by default */
	readonly side?: "start" | "end" | undefined
	/** for the start: the scroll view's `Animation.source` name, so it shows only once scrolled */
	readonly scroll?: string | undefined
	/** the row's reading direction, from `SideRow`; left to right by default */
	readonly direction?: Direction | undefined
	/** for the start, right to left: whether the row has left it, from `SideRow` */
	readonly left?: boolean | undefined
}) => {
	if (options.os !== "ios") return false
	const side = options.side ?? "end"
	const direction = options.direction ?? "ltr"
	const fade = h.view
		.style({
			position: "absolute", top: 0, bottom: 0, ...(side === "end" ? { end: 0 } : { start: 0 }), width: EDGE_FADE,
			backgroundImage: fadeTo(options.color, side, direction),
		})
		.prop("pointerEvents", "none")
		.prop("accessibilityElementsHidden", true)
		.prop("importantForAccessibility", "no-hide-descendants")
	if (side === "end") return fade
	// right to left: shown once the row has left the start
	if (direction === "rtl") return options.left === undefined ? fade : fade.pipe(Animation.style({ opacity: options.left ? 1 : 0 }))
	// the start shows as the row leaves it, fully once it has scrolled the fade's width
	return options.scroll === undefined
		? fade
		: fade.pipe(Animation.style({ opacity: Animation.interpolate(Animation.scroll(options.scroll, "x"), [0, EDGE_FADE], [0, 1], "clamp") }))
}

const SideRowMessage = UiSchema.TaggedEnum({ Scrolled: { from: Schema.Number } })

/**
 * A row that scrolls sideways, in the reading direction. Its parts: `direction`, for the row's box
 * style and `EdgeFade`; `left`, whether the row has left its start, for `EdgeFade` right to left and
 * `fadingEdges`; and `row`, for the scroll view, which reports how far it is from the start.
 */
export const SideRow = Native.component({
	name: "SideRow",
	props: Schema.Struct({}),
	model: Schema.Struct({ left: Schema.Boolean }),
	message: SideRowMessage,
	reads: { direction: directionSource, locale: localeSource },
}).make({
	init: () => ({ left: false }),
	update: {
		// only crossing the start draws again, not every frame of a scroll
		Scrolled: ($, { from }) => ((from > 0.5) === $.model.left ? $.model : $.evolve({ left: from > 0.5 })),
	},
	parts: (p, model) => {
		const direction = readingDirection(p.reads)
		return {
			direction,
			left: model.left,
			// right to left the offset counts from the left, where the row ends
			row: p.part("scroll", (b) =>
				b.on("scroll", ({ x, width, contentWidth }) => SideRowMessage.Scrolled({ from: direction === "ltr" ? x : contentWidth - width - x }))),
		}
	},
})

/** What `SideRow` gives its `view`. */
export interface SideRowParts {
	readonly direction: Direction
	readonly left: boolean
	readonly row: View.Part<"scroll", []>
}
