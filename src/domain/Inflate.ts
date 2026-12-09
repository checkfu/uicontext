// Raw deflate (RFC 1951) undone in plain code, for hosts without a platform decompressor: a phone's
// JavaScript engine has no DecompressionStream, and zips are almost always deflated.

/** Why compressed data couldn't be undone. */
export class InflateFailed extends Error {}

interface Tree {
	readonly counts: Uint16Array
	readonly symbols: Uint16Array
}

const tree = (lengths: ArrayLike<number>, from = 0, count = lengths.length): Tree => {
	const counts = new Uint16Array(16)
	const symbols = new Uint16Array(count)
	for (let i = 0; i < count; i++) counts[lengths[from + i]!]!++
	counts[0] = 0
	const offsets = new Uint16Array(16)
	for (let i = 1; i < 16; i++) offsets[i] = offsets[i - 1]! + counts[i - 1]!
	for (let i = 0; i < count; i++) {
		const length = lengths[from + i]!
		if (length !== 0) symbols[offsets[length]!++] = i
	}
	return { counts, symbols }
}

// lengths 3..258 and distances 1..32768: a base and how many extra bits follow
const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258]
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0]
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577]
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13]
// the order code-length code lengths come in
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]

const fixed = /* @__PURE__ */ (() => {
	const lengths = new Uint8Array(288 + 30)
	lengths.fill(8, 0, 144)
	lengths.fill(9, 144, 256)
	lengths.fill(7, 256, 280)
	lengths.fill(8, 280, 288)
	lengths.fill(5, 288)
	return { literal: tree(lengths, 0, 288), distance: tree(lengths, 288, 30) }
})()

/** The bytes `data` (raw deflate, no header) stands for. */
export const inflate = (data: Uint8Array): Uint8Array<ArrayBuffer> => {
	let out = new Uint8Array(Math.max(1024, data.length * 4))
	let size = 0
	let pos = 0
	let bits = 0
	let held = 0
	const need = (n: number) => {
		if (size + n <= out.length) return
		const grown = new Uint8Array(Math.max(out.length * 2, size + n))
		grown.set(out.subarray(0, size))
		out = grown
	}
	const bit = () => {
		if (held === 0) {
			if (pos >= data.length) throw new InflateFailed("The compressed data ends too soon.")
			bits = data[pos++]!
			held = 8
		}
		const b = bits & 1
		bits >>>= 1
		held--
		return b
	}
	const read = (n: number) => {
		let v = 0
		for (let i = 0; i < n; i++) v |= bit() << i
		return v
	}
	const decode = (t: Tree) => {
		let code = 0
		let first = 0
		let index = 0
		for (let length = 1; length < 16; length++) {
			code |= bit()
			const count = t.counts[length]!
			if (code - first < count) return t.symbols[index + code - first]!
			index += count
			first = (first + count) << 1
			code <<= 1
		}
		throw new InflateFailed("The compressed data is damaged.")
	}
	const block = (literal: Tree, distance: Tree) => {
		for (;;) {
			const symbol = decode(literal)
			if (symbol === 256) return
			if (symbol < 256) {
				need(1)
				out[size++] = symbol
				continue
			}
			const l = symbol - 257
			if (l >= 29) throw new InflateFailed("The compressed data is damaged.")
			const length = LENGTH_BASE[l]! + read(LENGTH_EXTRA[l]!)
			const d = decode(distance)
			if (d >= 30) throw new InflateFailed("The compressed data is damaged.")
			const back = DIST_BASE[d]! + read(DIST_EXTRA[d]!)
			if (back > size) throw new InflateFailed("The compressed data is damaged.")
			need(length)
			for (let i = 0; i < length; i++, size++) out[size] = out[size - back]!
		}
	}
	const dynamic = () => {
		const literals = read(5) + 257
		const distances = read(5) + 1
		const codes = read(4) + 4
		const clLengths = new Uint8Array(19)
		for (let i = 0; i < codes; i++) clLengths[CL_ORDER[i]!] = read(3)
		const cl = tree(clLengths)
		const lengths = new Uint8Array(literals + distances)
		for (let i = 0; i < literals + distances;) {
			const symbol = decode(cl)
			if (symbol < 16) lengths[i++] = symbol
			else {
				// 16 repeats the last length 3-6 times; 17 and 18 are runs of zeros
				if (symbol === 16 && i === 0) throw new InflateFailed("The compressed data is damaged.")
				const value = symbol === 16 ? lengths[i - 1]! : 0
				const repeat = symbol === 16 ? 3 + read(2) : symbol === 17 ? 3 + read(3) : 11 + read(7)
				if (i + repeat > lengths.length) throw new InflateFailed("The compressed data is damaged.")
				lengths.fill(value, i, i + repeat)
				i += repeat
			}
		}
		block(tree(lengths, 0, literals), tree(lengths, literals, distances))
	}
	let last = 0
	while (last === 0) {
		last = bit()
		const kind = read(2)
		if (kind === 0) {
			// stored: skip to the byte, then a length and its complement
			held = 0
			if (pos + 4 > data.length) throw new InflateFailed("The compressed data ends too soon.")
			const length = data[pos]! | (data[pos + 1]! << 8)
			pos += 4
			if (pos + length > data.length) throw new InflateFailed("The compressed data ends too soon.")
			need(length)
			out.set(data.subarray(pos, pos + length), size)
			size += length
			pos += length
		} else if (kind === 1) block(fixed.literal, fixed.distance)
		else if (kind === 2) dynamic()
		else throw new InflateFailed("The compressed data is damaged.")
	}
	return out.slice(0, size)
}
