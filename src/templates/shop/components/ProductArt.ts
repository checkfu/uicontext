import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "../../../Sx.ts"
import { color, corner } from "../../../tokens.stylex.ts"
import type { Art, Color } from "../domain/Product.ts"

// A product's picture: a few flat shapes in its own color, on a tile washed with the same. Swap the
// component's body for an `img` once you have photographs; every page draws products through it.

type Tone = "body" | "shade" | "light"

const shapes: Readonly<Record<Art, ReadonlyArray<readonly [tone: Tone, d: string]>>> = {
	mug: [["shade", "M78 48h8a14 14 0 0 1 0 28h-8v-8h7a6 6 0 0 0 0-12h-7z"], ["body", "M34 38h46v38a12 12 0 0 1-12 12H46a12 12 0 0 1-12-12z"], ["shade", "M34 38h46v6H34z"], ["light", "M41 50h5v24a2.5 2.5 0 0 1-5 0z"]],
	bowl: [["body", "M22 50h76c0 22-14 34-28 34H50C36 84 22 72 22 50z"], ["shade", "M22 50a38 7 0 0 1 76 0 38 7 0 0 1-76 0z"], ["shade", "M46 84h28v5H46z"], ["light", "M31 60c2 8 7 13 12 16l-3 3c-7-4-12-10-13-18z"]],
	bottle: [["shade", "M50 20h20v14H50z"], ["body", "M48 34h24c6 6 8 10 8 18v42a8 8 0 0 1-8 8H48a8 8 0 0 1-8-8V52c0-8 2-12 8-18z"], ["shade", "M40 60h40v5H40z"], ["light", "M46 70h5v22a2.5 2.5 0 0 1-5 0z"]],
	notebook: [["shade", "M36 24h52a4 4 0 0 1 4 4v66a4 4 0 0 1-4 4H36z"], ["light", "M34 26h52v70H34z"], ["body", "M32 22h50a4 4 0 0 1 4 4v66a4 4 0 0 1-4 4H32a4 4 0 0 1-4-4V26a4 4 0 0 1 4-4z"], ["shade", "M28 26a4 4 0 0 1 4-4h6v74h-6a4 4 0 0 1-4-4z"], ["shade", "M74 22h4v74h-4z"], ["light", "M46 38h20v10H46z"]],
	lamp: [["shade", "M40 92h36a6 6 0 0 1 6 6H34a6 6 0 0 1 6-6z"], ["shade", "M55 92 45 60l4-2 11 34z"], ["shade", "M45 61 66 36l4 3-21 25z"], ["body", "M60 24 84 46c5 5 4 10 2 14L50 38c2-8 5-12 10-14z"], ["light", "m52 39 33 20c-7 4-15 3-23-2s-11-12-10-18z"]],
	clock: [["shade", "M60 22a38 38 0 1 0 0 76 38 38 0 0 0 0-76z"], ["body", "M60 26a34 34 0 1 0 0 68 34 34 0 0 0 0-68z"], ["light", "M58 40h4v22h-4z"], ["light", "m59 59 17 9-2 4-17-9z"], ["light", "M60 31a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"]],
	vase: [["shade", "M57 12h3l2 28h-4z"], ["shade", "M60 24c4-8 10-10 15-9-1 7-7 11-15 11zM58 18c-3-7-9-9-14-8 1 7 7 10 14 10z"], ["body", "M52 36h16c0 14 14 20 14 38 0 14-8 24-22 24S38 88 38 74c0-18 14-24 14-38z"], ["shade", "M50 34h20v5H50z"], ["light", "M46 66c-3 6-2 14 2 19l-4 2c-5-7-5-16-2-22z"]],
	blanket: [["shade", "M26 78h68v12a4 4 0 0 1-4 4H30a4 4 0 0 1-4-4z"], ["body", "M26 58h68v18H26z"], ["light", "M26 42a8 8 0 0 1 8-8h52a8 8 0 0 1 8 8v14H26z"], ["body", "M36 34h8v22h-8zM76 34h8v22h-8z"], ["shade", "M36 58h8v18h-8zM76 58h8v18h-8z"], ["body", "M36 78h8v16h-8zM76 78h8v16h-8z"]],
	candle: [["shade", "M58.5 34h3v12h-3z"], ["light", "M60 16c6 7 7 11 5 15-2 3-8 3-10 0-2-4-1-8 5-15z"], ["body", "M36 46h48v42a8 8 0 0 1-8 8H44a8 8 0 0 1-8-8z"], ["shade", "M36 46h48v7H36z"], ["light", "M48 64h24v14H48z"]],
	tote: [["shade", "M42 50V36a18 18 0 0 1 36 0v14h-5V36a13 13 0 0 0-26 0v14z"], ["body", "M28 46h64l-5 48a5 5 0 0 1-5 4H38a5 5 0 0 1-5-4z"], ["shade", "m31.5 80 57 0-1.5 14a5 5 0 0 1-5 4H38a5 5 0 0 1-5-4z"], ["light", "M50 58h20v12H50z"]],
	pouch: [["body", "M20 50a8 8 0 0 1 8-8h64a8 8 0 0 1 8 8v30a8 8 0 0 1-8 8H28a8 8 0 0 1-8-8z"], ["shade", "M20 52h80v5H20z"], ["light", "M80 50h5v18a2.5 2.5 0 0 1-5 0z"], ["shade", "M28 74h26v4H28z"]],
	backpack: [["shade", "M48 28v-4a12 12 0 0 1 24 0v4h-5v-4a7 7 0 0 0-14 0v4z"], ["body", "M44 28h32a12 12 0 0 1 12 12v50a8 8 0 0 1-8 8H40a8 8 0 0 1-8-8V40a12 12 0 0 1 12-12z"], ["shade", "M32 44h56v7H32z"], ["shade", "M40 62h40v24a5 5 0 0 1-5 5H45a5 5 0 0 1-5-5z"], ["light", "M46 68h28v4H46z"], ["light", "M57 40h6v18h-6z"]],
}

const styles = stylex.create({
	tile: { display: "grid", placeItems: "center", aspectRatio: "1", minInlineSize: 0, overflow: "hidden", borderRadius: corner.card, backgroundColor: `color-mix(in srgb, currentColor 16%, ${color.selected})` },
	ink: (value: string) => ({ color: value }),
	svg: { inlineSize: "76%", blockSize: "76%" },
	body: { fill: "currentColor" },
	shade: { fill: `color-mix(in srgb, currentColor 76%, ${color.mediaStage})` },
	light: { fill: `color-mix(in srgb, currentColor 48%, ${color.onMedia})` },
	// nothing left: the picture steps back, and the words beside it say so
	gone: { filter: "grayscale(0.8)", opacity: 0.6 },
})

/** Decorative: the product's name always stands beside it. */
export const ProductArt = <M>(h: Html.H<M>, options: { readonly art: Art; readonly color: Color | undefined; readonly soldOut?: boolean | undefined; readonly style?: Style | undefined }) =>
	h.span.attrs({ "aria-hidden": "true", ...sx(styles.tile, options.color !== undefined && styles.ink(options.color.value), options.soldOut === true && styles.gone, options.style) }).children(
		h.svg.attrs({ viewBox: "0 0 120 120", ...sx(styles.svg) }).children(
			shapes[options.art].map(([tone, d], i) => h.path.key(String(i)).attrs({ d, ...sx(styles[tone]) })),
		),
	)
