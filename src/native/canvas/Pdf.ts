import { Effect, Schema } from "effect"

// A PDF of an export on a phone: the system's print engine lays the SVG (`sceneToSvg` in Export.ts)
// out on one page the layer's size, so shapes stay vectors and text stays text. It answers a file
// address to share. It reaches the print module (`expo-print`, which the registry installs with this
// file) through Expo's module host, so the kit imports no Expo package.

type PrintModule = { readonly printToFileAsync: (options: object) => Promise<{ readonly uri: string }> }
const printModule = (): PrintModule | undefined =>
	(globalThis as { readonly expo?: { readonly modules?: { readonly ExpoPrint?: PrintModule } } }).expo?.modules?.ExpoPrint

export class PdfFailed extends Schema.TaggedError<PdfFailed>()("PdfFailed", { cause: Schema.Unknown }) {}

/** The page as print HTML: the SVG alone on a page its size, a CSS pixel to the point (0.75pt). */
export const pdfHtml = (svg: string, w: number, h: number) =>
	`<!doctype html><html><head><meta charset="utf-8"><style>@page { size: ${w}px ${h}px; margin: 0 } html, body { margin: 0; padding: 0 } svg { display: block; width: ${w}px; height: ${h}px }</style></head><body>${svg.replace(/^<\?xml[^>]*>\s*/u, "")}</body></html>`

/** Writes `svg` (`w` by `h`) as a one-page PDF; answers its file address. */
export const pdfFile = (svg: string, w: number, h: number): Effect.Effect<string, PdfFailed> =>
	Effect.tryPromise({
		try: () => {
			const print = printModule()
			if (print === undefined) return Promise.reject(new Error("expo-print is not installed"))
			return print.printToFileAsync({ html: pdfHtml(svg, w, h), width: Math.round(w * 0.75), height: Math.round(h * 0.75), margins: { left: 0, top: 0, right: 0, bottom: 0 } }).then((r) => r.uri)
		},
		catch: (cause) => new PdfFailed({ cause }),
	})
