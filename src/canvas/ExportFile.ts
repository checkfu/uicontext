import { Effect } from "effect"
import { svgDataUrl } from "./Export.ts"

// Saves an export (`sceneToSvg` in Export.ts) as a file in the browser: the SVG as it is, or painted
// onto a PNG at a scale. The canvas's export dialogs run it as a Command.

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

/** Downloads `svg` (`w` by `h`) as `file`: an SVG, or a PNG `scale` times its size. Fails with why. */
export const downloadExport = (options: { readonly svg: string; readonly w: number; readonly h: number; readonly scale: number; readonly format: "png" | "svg"; readonly file: string }): Effect.Effect<void, string> => {
	const { svg, w, h, scale, format, file } = options
	return format === "svg"
		? Effect.sync(() => saveBlob(new Blob([svg], { type: "image/svg+xml" }), file))
		: Effect.callback<void, string>((resume) => {
			const image = new Image()
			image.onload = () => {
				const canvas = document.createElement("canvas")
				canvas.width = Math.round(w * scale)
				canvas.height = Math.round(h * scale)
				const ctx = canvas.getContext("2d")
				if (ctx === null) return resume(Effect.fail("no canvas"))
				ctx.scale(scale, scale)
				ctx.drawImage(image, 0, 0, w, h)
				canvas.toBlob((blob) => {
					if (blob === null) return resume(Effect.fail("no image"))
					saveBlob(blob, file)
					resume(Effect.void)
				}, "image/png")
			}
			image.onerror = () => resume(Effect.fail("unreadable"))
			image.src = svgDataUrl(svg)
		})
}
