import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../../src/Sx.ts"

// stand-in product pictures: a soft backdrop with the product's shape in its color, so the examples
// need no image files
const styles = stylex.create({
	art: { display: "grid", placeItems: "center", inlineSize: "100%", blockSize: "100%" },
	shape: { inlineSize: "58%", blockSize: "58%" },
})
const values = stylex.create({ backdrop: (tint: string) => ({ backgroundColor: `color-mix(in srgb, ${tint} 16%, #f4f1ec)` }) })

const shapes = {
	jacket: "M30 10h40l14 12-8 12-6-4v60H30V30l-6 4-8-12z",
	mug: "M22 26h46v44a12 12 0 0 1-12 12H34a12 12 0 0 1-12-12zM68 36h8a10 10 0 0 1 0 20h-8",
	lamp: "M36 12h28l12 34H24zM50 46v38M34 86h32",
	bag: "M20 34h60l-6 52H26zM36 34v-8a14 14 0 0 1 28 0v8",
} as const

export const Art = <M>(h: Html.H<M>, kind: keyof typeof shapes, tint: string, turned = false) =>
	h.span.attrs({ role: "presentation", ...sx(styles.art, values.backdrop(tint)) }).children(
		h.svg.attrs({ viewBox: "0 0 100 100", "aria-hidden": "true", ...sx(styles.shape) }).children(
			h.path.attrs({ d: shapes[kind], fill: tint, stroke: "rgba(0,0,0,.25)", "stroke-width": "1.5", transform: turned ? "rotate(-8 50 50)" : undefined }),
		),
	)
