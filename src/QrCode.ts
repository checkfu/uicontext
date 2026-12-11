import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, space, family } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { qrCodeLabels } from "./locale/en/qrCode.ts"

const { t } = labels(qrCodeLabels)

// QrCode: text as a QR code a phone camera reads: a link to open on a phone, an authenticator's
// setup key, a ticket at the door, a device to pair. Drawn as one SVG path, so it's sharp at any size,
// prints, and the server's HTML has it whole. Dark on white whatever the theme, since some readers
// can't read a light code on dark. The level of error correction (`M` by default) is how much of the
// code can be scuffed or covered and still read; the code grows to fit the text and, where there's
// room in that size, takes the next level up. Text too long for any size says so instead.
//
//   QrCode(h, { value: "https://birchwood.example/i/7Hq2", label: "Invite link" })
//
// `qrMatrix` gives the modules alone, for a canvas or a print of your own.

export type QrLevel = "L" | "M" | "Q" | "H"

export interface QrMatrix {
	/** 1 to 40: 21 modules a side at 1, four more each step. */
	readonly version: number
	readonly level: QrLevel
	readonly size: number
	/** Rows of modules, top first; true is dark. */
	readonly modules: ReadonlyArray<ReadonlyArray<boolean>>
}

const levels: ReadonlyArray<QrLevel> = ["L", "M", "Q", "H"]
const formatBitsOf: Record<QrLevel, number> = { L: 1, M: 0, Q: 3, H: 2 }

// error correction codewords per block, and blocks, by level then version (index 0 unused)
const eccPerBlock: Record<QrLevel, ReadonlyArray<number>> = {
	L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
	M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
	Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
	H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
}
const blockCount: Record<QrLevel, ReadonlyArray<number>> = {
	L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
	M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
	Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
	H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
}

/** Modules left for data and error correction once the fixed patterns are drawn. */
const rawModules = (ver: number) => {
	let n = (16 * ver + 128) * ver + 64
	if (ver >= 2) {
		const align = Math.floor(ver / 7) + 2
		n -= (25 * align - 10) * align - 55
		if (ver >= 7) n -= 36
	}
	return n
}
const dataCodewords = (ver: number, level: QrLevel) => Math.floor(rawModules(ver) / 8) - eccPerBlock[level][ver]! * blockCount[level][ver]!

// the three ways text is packed: digits, upper-case letters and a few signs, and bytes
const ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"
type Mode = "numeric" | "alnum" | "byte"
const modeBits: Record<Mode, number> = { numeric: 1, alnum: 2, byte: 4 }
const countBits = (mode: Mode, ver: number) => {
	const at = ver <= 9 ? 0 : ver <= 26 ? 1 : 2
	return (mode === "numeric" ? [10, 12, 14] : mode === "alnum" ? [9, 11, 13] : [8, 16, 16])[at]!
}

const encodeSegment = (text: string): { mode: Mode; count: number; bits: ReadonlyArray<number> } => {
	const bits: Array<number> = []
	const push = (value: number, length: number) => {
		for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1)
	}
	if (/^[0-9]*$/u.test(text)) {
		for (let i = 0; i < text.length; i += 3) {
			const chunk = text.slice(i, i + 3)
			push(Number(chunk), chunk.length * 3 + 1)
		}
		return { mode: "numeric", count: text.length, bits }
	}
	if ([...text].every((c) => ALNUM.includes(c))) {
		for (let i = 0; i + 1 < text.length; i += 2) push(ALNUM.indexOf(text[i]!) * 45 + ALNUM.indexOf(text[i + 1]!), 11)
		if (text.length % 2 === 1) push(ALNUM.indexOf(text[text.length - 1]!), 6)
		return { mode: "alnum", count: text.length, bits }
	}
	const bytes = new TextEncoder().encode(text)
	bytes.forEach((b) => push(b, 8))
	return { mode: "byte", count: bytes.length, bits }
}

// Reed–Solomon over GF(2^8), with the polynomial QR codes use
const gfMul = (x: number, y: number) => {
	let z = 0
	for (let i = 7; i >= 0; i--) {
		z = (z << 1) ^ ((z >>> 7) * 0x11d)
		z ^= ((y >>> i) & 1) * x
	}
	return z & 0xff
}
const rsDivisor = (degree: number) => {
	const out = new Array<number>(degree).fill(0)
	out[degree - 1] = 1
	let root = 1
	for (let i = 0; i < degree; i++) {
		for (let j = 0; j < degree; j++) {
			out[j] = gfMul(out[j]!, root)
			if (j + 1 < degree) out[j] = out[j]! ^ out[j + 1]!
		}
		root = gfMul(root, 0x02)
	}
	return out
}
const rsRemainder = (data: ReadonlyArray<number>, divisor: ReadonlyArray<number>) => {
	const out = new Array<number>(divisor.length).fill(0)
	for (const b of data) {
		const factor = b ^ out.shift()!
		out.push(0)
		divisor.forEach((d, i) => (out[i] = out[i]! ^ gfMul(d, factor)))
	}
	return out
}

const alignmentPositions = (ver: number) => {
	if (ver === 1) return []
	const count = Math.floor(ver / 7) + 2
	const step = Math.floor((ver * 8 + count * 3 + 5) / (count * 4 - 4)) * 2
	const out = [6]
	for (let pos = ver * 4 + 17 - 7; out.length < count; pos -= step) out.splice(1, 0, pos)
	return out
}

const masks: ReadonlyArray<(x: number, y: number) => boolean> = [
	(x, y) => (x + y) % 2 === 0,
	(_, y) => y % 2 === 0,
	(x) => x % 3 === 0,
	(x, y) => (x + y) % 3 === 0,
	(x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
	(x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
	(x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
	(x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

/** How hard a masked code is to read: long runs, blocks, finder look-alikes and an uneven mix all cost. */
const penalty = (m: ReadonlyArray<ReadonlyArray<boolean>>) => {
	const size = m.length
	let score = 0
	const lines: Array<ReadonlyArray<boolean>> = [...m, ...m.map((_, x) => m.map((row) => row[x]!))]
	const finderA = [true, false, true, true, true, false, true, false, false, false, false]
	const finderB = [false, false, false, false, true, false, true, true, true, false, true]
	for (const line of lines) {
		let run = 1
		for (let i = 1; i <= size; i++) {
			if (i < size && line[i] === line[i - 1]) run++
			else {
				if (run >= 5) score += 3 + run - 5
				run = 1
			}
		}
		for (let i = 0; i + 11 <= size; i++) {
			if (finderA.every((v, k) => line[i + k] === v) || finderB.every((v, k) => line[i + k] === v)) score += 40
		}
	}
	let dark = 0
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const c = m[y]![x]!
			if (c) dark++
			if (x + 1 < size && y + 1 < size && c === m[y]![x + 1] && c === m[y + 1]![x] && c === m[y + 1]![x + 1]) score += 3
		}
	}
	const total = size * size
	score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10
	return score
}

/** The modules for `text`, at the smallest version that holds it; null when no version can. */
export const qrMatrix = (text: string, level: QrLevel = "M", boost = true): QrMatrix | null => {
	const seg = encodeSegment(text)
	let ver = 1
	for (; ver <= 40; ver++) if (4 + countBits(seg.mode, ver) + seg.bits.length <= dataCodewords(ver, level) * 8) break
	if (ver > 40 || seg.count >= 1 << countBits(seg.mode, ver)) return null
	const used = 4 + countBits(seg.mode, ver) + seg.bits.length
	let lvl = level
	if (boost) for (const next of levels.slice(levels.indexOf(level) + 1)) if (used <= dataCodewords(ver, next) * 8) lvl = next

	// the bit stream: mode, count, data, terminator, then padding to the capacity
	const capacity = dataCodewords(ver, lvl) * 8
	const bits: Array<number> = []
	const push = (value: number, length: number) => {
		for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1)
	}
	push(modeBits[seg.mode], 4)
	push(seg.count, countBits(seg.mode, ver))
	bits.push(...seg.bits)
	push(0, Math.min(4, capacity - bits.length))
	push(0, (8 - (bits.length % 8)) % 8)
	for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8)
	const data: Array<number> = []
	for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0))

	// split into blocks, add each one's error correction, and interleave
	const blocks = blockCount[lvl][ver]!
	const eccLen = eccPerBlock[lvl][ver]!
	const raw = Math.floor(rawModules(ver) / 8)
	const short = blocks - (raw % blocks)
	const shortLen = Math.floor(raw / blocks)
	const divisor = rsDivisor(eccLen)
	const parts: Array<Array<number>> = []
	for (let i = 0, k = 0; i < blocks; i++) {
		const dat = data.slice(k, k + shortLen - eccLen + (i < short ? 0 : 1))
		k += dat.length
		const ecc = rsRemainder(dat, divisor)
		if (i < short) dat.push(0)
		parts.push([...dat, ...ecc])
	}
	const codewords: Array<number> = []
	for (let i = 0; i < parts[0]!.length; i++) {
		parts.forEach((p, j) => {
			if (i !== shortLen - eccLen || j >= short) codewords.push(p[i]!)
		})
	}

	// the fixed patterns, then the codewords snaking up and down in two-module columns
	const size = ver * 4 + 17
	const m = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
	const fixed = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
	const set = (x: number, y: number, dark: boolean) => {
		m[y]![x] = dark
		fixed[y]![x] = true
	}
	for (let i = 0; i < size; i++) {
		set(6, i, i % 2 === 0)
		set(i, 6, i % 2 === 0)
	}
	for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const) {
		for (let dy = -4; dy <= 4; dy++) {
			for (let dx = -4; dx <= 4; dx++) {
				const x = cx + dx
				const y = cy + dy
				const d = Math.max(Math.abs(dx), Math.abs(dy))
				if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4)
			}
		}
	}
	const align = alignmentPositions(ver)
	align.forEach((ay, i) =>
		align.forEach((ax, j) => {
			if ((i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0)) return
			for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
		}))
	const drawFormat = (mask: number) => {
		const value = (formatBitsOf[lvl] << 3) | mask
		let rem = value
		for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
		const f = ((value << 10) | rem) ^ 0x5412
		const bit = (i: number) => ((f >>> i) & 1) !== 0
		for (let i = 0; i <= 5; i++) set(8, i, bit(i))
		set(8, 7, bit(6))
		set(8, 8, bit(7))
		set(7, 8, bit(8))
		for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
		for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
		for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
		set(8, size - 8, true)
	}
	drawFormat(0)
	if (ver >= 7) {
		let rem = ver
		for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
		const v = (ver << 12) | rem
		for (let i = 0; i < 18; i++) {
			const dark = ((v >>> i) & 1) !== 0
			const a = size - 11 + (i % 3)
			const b = Math.floor(i / 3)
			set(a, b, dark)
			set(b, a, dark)
		}
	}
	let at = 0
	for (let right = size - 1; right >= 1; right -= 2) {
		if (right === 6) right = 5
		for (let vert = 0; vert < size; vert++) {
			for (let j = 0; j < 2; j++) {
				const x = right - j
				const upward = ((right + 1) & 2) === 0
				const y = upward ? size - 1 - vert : vert
				if (!fixed[y]![x] && at < codewords.length * 8) {
					m[y]![x] = ((codewords[at >>> 3]! >>> (7 - (at & 7))) & 1) !== 0
					at++
				}
			}
		}
	}

	// the mask that reads best
	const applyMask = (mask: number) => {
		for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y]![x] && masks[mask]!(x, y)) m[y]![x] = !m[y]![x]
	}
	let best = 0
	let bestScore = Infinity
	for (let mask = 0; mask < 8; mask++) {
		applyMask(mask)
		drawFormat(mask)
		const score = penalty(m)
		if (score < bestScore) {
			best = mask
			bestScore = score
		}
		applyMask(mask)
	}
	applyMask(best)
	drawFormat(best)
	return { version: ver, level: lvl, size, modules: m }
}

/** The dark modules as one SVG path, a run of a row at a time, offset by the quiet zone. */
export const qrPath = (matrix: QrMatrix, margin = 4) => {
	let d = ""
	matrix.modules.forEach((row, y) => {
		for (let x = 0; x < row.length; x++) {
			if (!row[x]) continue
			let end = x
			while (end + 1 < row.length && row[end + 1]) end++
			d += `M${x + margin} ${y + margin}h${end - x + 1}v1h${-(end - x + 1)}z`
			x = end
		}
	})
	return d
}

export interface QrCodeOptions {
	/** The text to encode: a link, an `otpauth://` URI, a ticket number. */
	readonly value: string
	/** What it's for, said to screen readers: "Invite link". The value follows it. */
	readonly label?: string | undefined
	/** How much of it can be lost and still read: L 7%, M 15% (the default), Q 25%, H 30%. */
	readonly level?: QrLevel | undefined
	/** Its width and height in pixels, quiet zone included; 176 by default. */
	readonly size?: number | undefined
	/** Blank modules round the code; 4 by default, the least readers want. */
	readonly margin?: number | undefined
	/** Shows the value under the code, for whoever can't scan it. */
	readonly caption?: boolean | undefined
	readonly style?: Style | undefined
}

const styles = stylex.create({
	root: { margin: 0, display: "inline-grid", justifyItems: "center", gap: space.sm, maxInlineSize: "100%" },
	// content color: a QR code scans as black on white in any theme
	frame: { display: "block", maxInlineSize: "100%", blockSize: "auto", borderRadius: corner.control, backgroundColor: "#ffffff" },
	caption: { maxInlineSize: "100%", fontSize: font.sm, fontFamily: family.mono, color: color.muted, overflowWrap: "anywhere", textAlign: "center", userSelect: "all" },
	tooLong: { margin: 0, padding: space.md, fontSize: font.sm, color: color.danger, borderRadius: corner.control, backgroundColor: color.hover },
})

const dims = stylex.create({ size: (px: number) => ({ inlineSize: px }) })

/** Text as a QR code, sharp at any size, with the text under it when asked. */
export const QrCode = <M>(h: Html.H<M>, options: QrCodeOptions): View.Content<M> => {
	const matrix = qrMatrix(options.value, options.level ?? "M")
	if (matrix === null) return h.p.attrs({ role: "alert", ...sx(styles.tooLong) }).children(t(h, "qrCode.thisIsTooLong"))
	const margin = options.margin ?? 4
	const side = matrix.size + margin * 2
	const name = options.label === undefined ? `QR code: ${options.value}` : `${options.label}, as a QR code: ${options.value}`
	return h.figure.attrs({ "data-qr": `${matrix.version}${matrix.level}`, ...sx(styles.root, options.style) }).children(
		h.svg.attrs({
			viewBox: `0 0 ${side} ${side}`,
			role: "img",
			"aria-label": name,
			"shape-rendering": "crispEdges",
			...sx(styles.frame, dims.size(options.size ?? 176)),
		// content color: a QR code scans as black on white in any theme
		}).children(h.path.attrs({ d: qrPath(matrix, margin), fill: "#000000" })),
		options.caption === true && h.figcaption.attrs(sx(styles.caption)).children(options.value),
	)
}
