import { Effect } from "effect"
import { svgDataUrl } from "./Export.ts"

// Saves an export (`sceneToSvg` in Export.ts) as a file in the browser: the SVG as it is, or painted
// onto a PNG, JPEG or WebP at a scale; or copies it to the clipboard as a PNG. It also puts copied
// layers on the system clipboard. The canvas's export dialogs and copy run these as Commands.

const saveBlob = (blob: Blob, file: string) => {
	const url = URL.createObjectURL(blob)
	const a = document.createElement("a")
	a.href = url
	a.download = file
	document.body.append(a)
	a.click()
	a.remove()
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type ExportFormat = "png" | "jpeg" | "webp" | "svg"
export const exportFormats: ReadonlyArray<ExportFormat> = ["png", "jpeg", "webp", "svg"]
/** The file extension a format saves with. */
export const extensionOf = (format: ExportFormat) => (format === "jpeg" ? "jpg" : format)

/**
 * Paints `svg` (`w` by `h`) onto an image `scale` times its size, in a raster format. A JPEG has no
 * transparency, so it goes onto `background` (white unless given). Fails with why.
 */
export const rasterize = (options: { readonly svg: string; readonly w: number; readonly h: number; readonly scale: number; readonly format: Exclude<ExportFormat, "svg">; readonly background?: string | undefined }): Effect.Effect<Blob, string> =>
	Effect.callback<Blob, string>((resume) => {
		const { svg, w, h, scale, format } = options
		const image = new Image()
		image.onload = () => {
			const canvas = document.createElement("canvas")
			canvas.width = Math.round(w * scale)
			canvas.height = Math.round(h * scale)
			const ctx = canvas.getContext("2d")
			if (ctx === null) return resume(Effect.fail("no canvas"))
			if (format === "jpeg") {
				ctx.fillStyle = options.background ?? "#FFFFFF"
				ctx.fillRect(0, 0, canvas.width, canvas.height)
			}
			ctx.scale(scale, scale)
			ctx.drawImage(image, 0, 0, w, h)
			canvas.toBlob((blob) => (blob === null ? resume(Effect.fail("no image")) : resume(Effect.succeed(blob))), `image/${format}`, 0.92)
		}
		image.onerror = () => resume(Effect.fail("unreadable"))
		image.src = svgDataUrl(svg)
	})

/** Downloads `svg` (`w` by `h`) as `file`: the SVG as it is, or a PNG, JPEG or WebP `scale` times its size (a JPEG on `background`). Fails with why. */
export const downloadExport = (options: { readonly svg: string; readonly w: number; readonly h: number; readonly scale: number; readonly format: ExportFormat; readonly file: string; readonly background?: string | undefined }): Effect.Effect<void, string> => {
	const { svg, format, file } = options
	return format === "svg"
		? Effect.sync(() => saveBlob(new Blob([svg], { type: "image/svg+xml" }), file))
		: rasterize({ ...options, format }).pipe(Effect.map((blob) => saveBlob(blob, file)))
}

/** Downloads text as `file`: code, a page, tokens. */
export const downloadText = (text: string, file: string, type = "text/plain"): Effect.Effect<void> =>
	Effect.sync(() => saveBlob(new Blob([text], { type: `${type};charset=utf-8` }), file))

/** Puts `svg` on the clipboard as a PNG `scale` times its size, to paste into a chat or a doc. Fails with why. */
export const copyExport = (options: { readonly svg: string; readonly w: number; readonly h: number; readonly scale: number }): Effect.Effect<void, string> =>
	Effect.gen(function* () {
		if (typeof ClipboardItem === "undefined" || navigator.clipboard?.write === undefined) return yield* Effect.fail("no clipboard")
		const blob = yield* rasterize({ ...options, format: "png" })
		yield* Effect.tryPromise({ try: () => navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]), catch: () => "blocked" })
	})

/**
 * Puts copied layers on the system clipboard: HTML (a picture with the layers inside) and JSON text,
 * from `layersHtml` and `layersJson` in Clipboard.ts. Falls back to the text alone. Fails with why.
 */
export const copyLayers = (options: { readonly html: string; readonly json: string }): Effect.Effect<void, string> =>
	Effect.gen(function* () {
		if (navigator.clipboard === undefined) return yield* Effect.fail("no clipboard")
		const rich = typeof ClipboardItem !== "undefined" && navigator.clipboard.write !== undefined
		yield* Effect.tryPromise({
			try: () => rich
				? navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([options.html], { type: "text/html" }), "text/plain": new Blob([options.json], { type: "text/plain" }) })])
				: navigator.clipboard.writeText(options.json),
			catch: () => "blocked",
		}).pipe(Effect.catch(() => Effect.tryPromise({ try: () => navigator.clipboard.writeText(options.json), catch: () => "blocked" })))
	})
