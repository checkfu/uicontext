import { Schema } from "effect"

// The image studio's words: what it makes (an image from a prompt, variations of an image, the same
// image with its background cut out, or bigger), what it's asked, and what comes back. Every result
// is a new image the file owns; the studio never changes one already on the page.

export const ImageOp = /* @__PURE__ */ Schema.Literals(["generate", "variation", "removeBackground", "upscale"])
export type ImageOp = typeof ImageOp.Type

export const imageOps: ReadonlyArray<ImageOp> = ["generate", "variation", "removeBackground", "upscale"]

export const opLabels: Readonly<Record<ImageOp, string>> = { generate: "Generate", variation: "Variations", removeBackground: "Remove background", upscale: "Enlarge" }

/** Whether an op works on the selected image. */
export const needsImage = (op: ImageOp) => op !== "generate"
/** Whether an op reads words: what to make, or which way to take it. */
export const takesPrompt = (op: ImageOp) => op === "generate" || op === "variation"
/** Whether an op makes several to choose from. */
export const takesCount = (op: ImageOp) => op === "generate" || op === "variation"

export const ImageSource = /* @__PURE__ */ Schema.Struct({ src: Schema.String, w: Schema.Number, h: Schema.Number, name: Schema.String })
export type ImageSource = typeof ImageSource.Type

export const ImageRequest = /* @__PURE__ */ Schema.Struct({
	op: ImageOp,
	prompt: Schema.String,
	/** the image worked on; none for generate */
	source: Schema.optional(ImageSource),
	/** how many to make, 1 to 4 */
	count: Schema.Number,
	/** how much bigger, for enlarge: 2 or 4 */
	scale: Schema.Number,
})
export type ImageRequest = typeof ImageRequest.Type

/** A made image: its address, its size in pixels, and a name for its layer. */
export const MadeImage = /* @__PURE__ */ Schema.Struct({ id: Schema.String, src: Schema.String, w: Schema.Number, h: Schema.Number, name: Schema.String })
export type MadeImage = typeof MadeImage.Type

/** The image service said no, and why. */
export class ImageRefused extends Schema.TaggedError<ImageRefused>()("ImageRefused", { reason: Schema.String }) {}

/** Why a request can't go yet, in plain words; null when it can. */
export const requestProblem = (request: Pick<ImageRequest, "op" | "prompt" | "source">): string | null =>
	needsImage(request.op) && request.source === undefined ? "Select an image to work on."
	: request.op === "generate" && request.prompt.trim() === "" ? "Say what to make."
	: null

/** What came back, said plainly. */
export const madeNote = (op: ImageOp, made: number) =>
	made === 0 ? "Nothing came back. Try again."
	: op === "upscale" ? "Enlarged. Add it to the page or use it on the layer."
	: op === "removeBackground" ? "Background removed. Add it to the page or use it on the layer."
	: `Made ${made === 1 ? "1 image" : `${made} images`}. Nothing on the page changed.`

// --- the sample service's drawings -----------------------------------------------------------------
// Pictures drawn as PNG pixels, so every host shows them: a phone's image view doesn't draw SVG.

const hash = (text: string) => { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return h >>> 0 }

const crcTable = /* @__PURE__ */ (() => Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 }))()
const crc32 = (bytes: Uint8Array, from: number, to: number) => { let c = 0xffffffff; for (let i = from; i < to; i++) c = crcTable[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const b64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
const base64 = (bytes: Uint8Array) => {
	let out = ""
	for (let i = 0; i < bytes.length; i += 3) {
		const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
		out += b64[(n >> 18) & 63]! + b64[(n >> 12) & 63]! + (i + 1 < bytes.length ? b64[(n >> 6) & 63]! : "=") + (i + 2 < bytes.length ? b64[n & 63]! : "=")
	}
	return out
}

/** RGBA pixels as a PNG data address: stored deflate blocks, no compression, which is fine for small pictures. */
export const pngUrl = (w: number, h: number, rgba: Uint8Array): string => {
	const row = w * 4 + 1
	const raw = new Uint8Array(row * h)
	for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * row + 1)
	const blocks = Math.max(1, Math.ceil(raw.length / 65535))
	const zlen = 2 + raw.length + blocks * 5 + 4
	const out = new Uint8Array(8 + 25 + 12 + zlen + 12)
	const view = new DataView(out.buffer)
	out.set([137, 80, 78, 71, 13, 10, 26, 10])
	let at = 8
	const chunk = (type: string, length: number, write: (at: number) => void) => {
		view.setUint32(at, length); for (let i = 0; i < 4; i++) out[at + 4 + i] = type.charCodeAt(i)
		write(at + 8); view.setUint32(at + 8 + length, crc32(out, at + 4, at + 8 + length)); at += 12 + length
	}
	chunk("IHDR", 13, (p) => { view.setUint32(p, w); view.setUint32(p + 4, h); out.set([8, 6, 0, 0, 0], p + 8) })
	chunk("IDAT", zlen, (p) => {
		out[p] = 0x78; out[p + 1] = 0x01
		let q = p + 2, a = 1, b = 0
		for (let k = 0; k < blocks; k++) {
			const len = Math.min(65535, raw.length - k * 65535)
			out[q] = k === blocks - 1 ? 1 : 0; view.setUint16(q + 1, len, true); view.setUint16(q + 3, ~len & 0xffff, true)
			out.set(raw.subarray(k * 65535, k * 65535 + len), q + 5); q += 5 + len
		}
		for (const v of raw) { a = (a + v) % 65521; b = (b + a) % 65521 }
		view.setUint32(q, ((b << 16) | a) >>> 0)
	})
	chunk("IEND", 0, () => {})
	return `data:image/png;base64,${base64(out)}`
}

const hsl = (h: number, s: number, l: number): [number, number, number] => {
	const k = (n: number) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l)
	const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
	return [f(0), f(8), f(4)]
}

/** What a sample picture is drawn from: a seed, and whether its background is cut away. */
export interface Drawing { readonly seed: string; readonly cutout: boolean }

/** An abstract picture from a seed, `w` × `h` pixels: a sky in two hues, a soft sun and a hill. Stands in for a model's image. */
export const drawSample = ({ seed, cutout }: Drawing, w: number, h: number): string => {
	const n = hash(seed)
	const hue = n % 360, other = (hue + 40 + ((n >>> 9) % 120)) % 360
	const top = hsl(hue, 0.7, 0.72), bottom = hsl(other, 0.6, 0.42), sun = hsl((hue + 180) % 360, 0.9, 0.85), hill = hsl(other, 0.45, 0.24)
	const cx = (0.2 + ((n >>> 3) % 60) / 100) * w, cy = (0.2 + ((n >>> 6) % 40) / 100) * h, r = (0.12 + ((n >>> 12) % 14) / 100) * w
	const base = 0.6 + (n % 12) / 100, swing = 0.06 + ((n >>> 4) % 8) / 100, phase = (n >>> 8) % 7
	const px = new Uint8Array(w * h * 4)
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const i = (y * w + x) * 4, t = y / h
		let c: ReadonlyArray<number> = [top[0] + (bottom[0] - top[0]) * t, top[1] + (bottom[1] - top[1]) * t, top[2] + (bottom[2] - top[2]) * t]
		const d = Math.hypot(x - cx, y - cy)
		if (d < r) c = c.map((v, k) => v + (sun[k]! - v) * Math.min(1, (r - d) / 2) * 0.85)
		if (t > base + swing * Math.sin(x / w * Math.PI * 2 + phase)) c = c.map((v, k) => v + (hill[k]! - v) * 0.7)
		// a cut out keeps an oval in the middle and makes the rest see-through
		// with a one-pixel soft edge
		const keep = cutout ? Math.max(0, Math.min(1, (1 - Math.hypot((x - w / 2) / (w * 0.38), (y - h / 2) / (h * 0.44))) * Math.min(w * 0.38, h * 0.44))) : 1
		px[i] = c[0]!; px[i + 1] = c[1]!; px[i + 2] = c[2]!; px[i + 3] = Math.round(255 * keep)
	}
	return pngUrl(w, h, px)
}
