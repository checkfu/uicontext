import { Schema } from "effect"
import { Shape } from "./Scene.ts"
import { htmlToShapes, isHtmlLayout } from "./Html.ts"
import { isSvg, svgToShapes } from "./Svg.ts"

// Layers on the system clipboard, so a copy leaves the canvas: as JSON for any app that reads text,
// and as HTML that shows the layers as a picture in a doc or a mail, carrying the same JSON for the
// way back. Reading takes either, or SVG text (an icon or a drawing copied from another app) as
// layers; text that holds no layers pastes as a text layer. Pure, with no
// host: the browser's copy and paste events and a phone's clipboard both go through it.

const Layers = /* @__PURE__ */ Schema.Struct({ type: Schema.Literal("canvas/layers"), shapes: Schema.Array(Shape) })
const decode = /* @__PURE__ */ Schema.decodeUnknownOption(Layers)

/** The layers as JSON text, to paste back into a canvas or read anywhere. */
export const layersJson = (shapes: ReadonlyArray<Shape>) => JSON.stringify({ type: "canvas/layers", shapes })

const attr = (text: string) => text.replaceAll("&", "&amp;").replaceAll("\"", "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")

/** The layers as HTML: the picture (an SVG document) for other apps, the JSON in an attribute for a canvas. */
export const layersHtml = (shapes: ReadonlyArray<Shape>, svg: string | null) =>
	`<meta charset="utf-8"><div data-canvas-layers="${attr(layersJson(shapes))}">${svg ?? ""}</div>`

const unattr = (text: string) => text.replaceAll("&quot;", "\"").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&#39;", "'").replaceAll("&amp;", "&")

const parse = (json: string): ReadonlyArray<Shape> | null => {
	try {
		const layers = decode(JSON.parse(json))
		return layers._tag === "Some" && layers.value.shapes.length > 0 ? layers.value.shapes : null
	} catch {
		return null
	}
}

/**
 * What a paste holds: layers copied from a canvas, or text to make a text layer of. Null for neither.
 * Layers from `outside` a canvas (an SVG) have no place yet: the canvas puts them where the person looks.
 */
export type Pasted = { readonly _tag: "Layers"; readonly shapes: ReadonlyArray<Shape>; readonly outside?: boolean; readonly source?: PasteSource } | { readonly _tag: "Text"; readonly text: string }

/** Where layers from outside came from: a drawing, or a piece of a web page. */
export type PasteSource = "SVG" | "HTML"

/** An SVG drawing inside HTML, as a web page or another drawing app puts one on the clipboard. */
const svgIn = (html: string) => /<svg[\s>][\s\S]*<\/svg>/iu.exec(html)?.[0]

/**
 * Reads a paste: layers from the HTML or the text, an SVG (a file's text, the plain text, or one in
 * the HTML) or a styled piece of a web page as layers from outside, else the text itself. `name` names an SVG with no title.
 */
export const readPaste = (data: { readonly html: string; readonly text: string; readonly svg?: string; readonly name?: string }): Pasted | null => {
	const marked = /data-canvas-layers="([^"]*)"/u.exec(data.html)?.[1]
	const shapes = (marked === undefined ? null : parse(unattr(marked))) ?? (data.text.trimStart().startsWith("{") ? parse(data.text) : null)
	if (shapes !== null) return { _tag: "Layers", shapes }
	const source = [data.svg, data.text, svgIn(data.html)].find((t) => t !== undefined && isSvg(t))
	const svg = source === undefined ? null : svgToShapes(source, "svg", data.name)
	if (svg !== null) return { _tag: "Layers", shapes: svg, outside: true, source: "SVG" }
	// a piece of a web page, or HTML and CSS written out as text
	const page = [data.html, data.text].find(isHtmlLayout)
	const html = page === undefined ? null : htmlToShapes(page)
	if (html !== null) return { _tag: "Layers", shapes: html, outside: true, source: "HTML" }
	const text = data.text.replace(/\r\n?/gu, "\n").trim()
	return text === "" ? null : { _tag: "Text", text }
}
