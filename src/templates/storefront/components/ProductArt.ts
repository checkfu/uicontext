import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx, type Style } from "../../../Sx.ts"
import type { Kind, Media } from "../domain/Store.ts"
import { type ArtView, artScene } from "./ProductArt.core.ts"

export { type ArtView, artViews } from "./ProductArt.core.ts"

// The sample's product pictures in the browser: the paths of ./ProductArt.core.ts as SVG, so the shop
// ships no photos and no image ever loads late. Every picture is 4:5 and fills its box, so cards, the
// gallery and the bag never shift as they appear. With uploaded media, `ProductImage` shows the
// merchant's pictures instead.

type H<M> = Pick<Html.H<M>, "svg" | "path">

const styles = stylex.create({
	art: { display: "block", inlineSize: "100%", blockSize: "100%" },
	photo: { display: "block", inlineSize: "100%", blockSize: "100%", objectFit: "cover" },
})

export interface ArtOptions {
	readonly kind: Kind
	readonly color: string | null
	readonly view?: ArtView
	/** what the picture shows, for assistive technology; omit when a caption says it */
	readonly label?: string
	readonly style?: Style
}

/** A product's generated picture, 4:5, filling its box. */
export const ProductArt = <M>(h: H<M>, options: ArtOptions) =>
	h.svg.attrs({
		viewBox: "0 0 400 500", preserveAspectRatio: "xMidYMid slice", ...sx(styles.art, options.style),
		...(options.label === undefined ? { "aria-hidden": "true" } : { role: "img", "aria-label": options.label }),
	}).children(
		artScene(options.kind, options.color, options.view).map((s) => h.path.attrs({
			d: s.d,
			fill: s.fill ?? "none",
			...(s.stroke === undefined ? {} : { stroke: s.stroke, "stroke-width": String(s.width ?? 1), "stroke-linecap": "round", "stroke-linejoin": "round" }),
			...(s.opacity === undefined ? {} : { opacity: String(s.opacity) }),
		})),
	)

export interface ImageOptions extends ArtOptions {
	/** the merchant's pictures; the first stands for the product */
	readonly media?: ReadonlyArray<Media>
	/** which of the media to show, when there are some */
	readonly index?: number
}

/** The merchant's picture if there is one, else the generated art. */
export const ProductImage = <M>(h: H<M> & Pick<Html.H<M>, "img">, options: ImageOptions) => {
	const media = options.media?.[options.index ?? 0]
	if (media === undefined) return ProductArt(h, options)
	// the box sets the size; width and height give the ratio before the file arrives
	return h.img.attrs({ src: media.url, alt: options.label === undefined ? "" : media.alt || options.label, width: "400", height: "500", loading: "lazy", decoding: "async", ...sx(styles.photo, options.style) })
}
