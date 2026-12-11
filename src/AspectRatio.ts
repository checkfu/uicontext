import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, space } from "./tokens.stylex.ts"

// AspectRatio: a box that keeps its shape as its width changes, for media whose size isn't known
// until it loads: a video's 16:9 frame, a product photo's square, a map embed, an avatar's circle.
// The page doesn't jump when the picture arrives, because the box was its size all along.
//
//   AspectRatio(h, { ratio: "16 / 9", children: [h.iframe.attrs({ src, title: "Product tour" })] })
//   AspectImage(h, { ratio: "1", src: product.photo, alt: product.name })
//
// What's inside fills the box: an image, video or embed is cropped to it (`fit: "cover"`) or shown
// whole with bars (`fit: "contain"`). Without a `src`, AspectImage shows a quiet placeholder with
// its alt text, so a missing picture still says what it was.

const values = stylex.create({ ratio: (ratio: string) => ({ aspectRatio: ratio }) })

const styles = stylex.create({
	box: {
		position: "relative",
		display: "grid",
		inlineSize: "100%",
		overflow: "hidden",
		backgroundColor: color.raised,
	},
	rounded: { borderRadius: corner.card },
	circle: { borderRadius: corner.pill },
	fill: { gridRow: "1", gridColumn: "1", inlineSize: "100%", blockSize: "100%", borderWidth: 0, minInlineSize: 0, minBlockSize: 0 },
	cover: { objectFit: "cover" },
	contain: { objectFit: "contain" },
	empty: {
		gridRow: "1",
		gridColumn: "1",
		display: "grid",
		placeItems: "center",
		alignContent: "center",
		gap: space.xs,
		padding: space.md,
		color: color.faint,
		fontSize: font.sm,
		textAlign: "center",
	},
	caption: { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" },
})

export interface AspectRatioOptions<M> {
	/** The shape, as CSS writes it: "16 / 9", "4 / 3", "1". */
	readonly ratio: string
	/** What fills the box; give an image or iframe `aspectFill` so it fills it. */
	readonly children: View.Input<M>
	/** Rounded corners, or a circle for a square box. */
	readonly shape?: "rounded" | "circle" | undefined
	readonly style?: Style | undefined
}

/** A box that keeps its shape. */
export const AspectRatio = <M>(h: Html.H<M>, options: AspectRatioOptions<M>) =>
	h.div
		.attrs(sx(styles.box, values.ratio(options.ratio), options.shape === "rounded" && styles.rounded, options.shape === "circle" && styles.circle, options.style))
		.children(options.children)

/** Styles for a child of AspectRatio that fills it: an image, a video, an iframe. */
export const aspectFill = (fit: "cover" | "contain" = "cover") => [styles.fill, styles[fit]]

export interface AspectImageOptions {
	readonly ratio: string
	/** Left out, or empty, while there's no picture: a placeholder says what it was. */
	readonly src?: string | undefined
	/** What the picture shows; empty for one that only decorates. */
	readonly alt: string
	readonly fit?: "cover" | "contain" | undefined
	readonly shape?: "rounded" | "circle" | undefined
	/** "lazy" by default: the box keeps the room until it scrolls near. */
	readonly loading?: "lazy" | "eager" | undefined
	readonly style?: Style | undefined
}

/** An image in a box of a fixed shape, with a placeholder while there's none. */
export const AspectImage = <M>(h: Html.H<M>, options: AspectImageOptions) =>
	AspectRatio(h, {
		ratio: options.ratio,
		...(options.shape === undefined ? {} : { shape: options.shape }),
		...(options.style === undefined ? {} : { style: options.style }),
		children: [
			options.src === undefined || options.src === ""
				? h.div.attrs({ role: options.alt === "" ? undefined : "img", "aria-label": options.alt === "" ? undefined : options.alt, ...sx(styles.empty) }).children(
						h.svg.attrs({ width: "20", height: "20", viewBox: "0 0 20 20", fill: "none", "aria-hidden": "true" }).children(
							h.path.attrs({ d: "M3.5 13.5l4-4 3 3 2-2 4 4M3.5 4.5h13v11h-13z", stroke: "currentColor", "stroke-width": "1.5", "stroke-linejoin": "round" }),
						),
						options.alt === "" ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.caption) }).children(options.alt),
					)
				: h.img.attrs({ src: options.src, alt: options.alt, loading: options.loading ?? "lazy", decoding: "async", ...sx(...aspectFill(options.fit)) }),
		],
	})
