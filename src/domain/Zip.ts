import { inflate } from "./Inflate.ts"

// A zip of files, stored as they are (no compression): what an export of Markdown and CSV needs, and
// any unzip tool opens. Names are UTF-8; a folder is a path with "/" in it.

export interface ZipEntry {
	/** where it sits in the zip: "Handbook/Time off.md" */
	readonly path: string
	readonly data: string | Uint8Array
}

const table = /* @__PURE__ */ (() => {
	const out = new Uint32Array(256)
	for (let n = 0; n < 256; n++) {
		let c = n
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
		out[n] = c >>> 0
	}
	return out
})()

/** The CRC-32 a zip checks each file by. */
export const crc32 = (bytes: Uint8Array): number => {
	let c = 0xffffffff
	for (const b of bytes) c = table[(c ^ b) & 0xff]! ^ (c >>> 8)
	return (c ^ 0xffffffff) >>> 0
}

/** The files as one zip. `at` is when they were written, as the zip's dates show it. */
export const zipFiles = (entries: ReadonlyArray<ZipEntry>, at: Date = new Date(0)): Uint8Array<ArrayBuffer> => {
	const utf8 = new TextEncoder()
	// DOS time and date, which start in 1980
	const year = Math.max(1980, at.getUTCFullYear())
	const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1)
	const date = ((year - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate()
	const files = entries.map((e) => {
		const data = typeof e.data === "string" ? utf8.encode(e.data) : e.data
		return { name: utf8.encode(e.path), data, crc: crc32(data) }
	})
	const local = files.reduce((n, f) => n + 30 + f.name.length + f.data.length, 0)
	const central = files.reduce((n, f) => n + 46 + f.name.length, 0)
	const out = new Uint8Array(local + central + 22)
	const view = new DataView(out.buffer)
	let pos = 0
	const u16 = (v: number) => { view.setUint16(pos, v, true); pos += 2 }
	const u32 = (v: number) => { view.setUint32(pos, v, true); pos += 4 }
	const bytes = (b: Uint8Array) => { out.set(b, pos); pos += b.length }
	const offsets: Array<number> = []
	for (const f of files) {
		offsets.push(pos)
		// version 2.0, UTF-8 names (bit 11), stored
		u32(0x04034b50); u16(20); u16(0x0800); u16(0); u16(time); u16(date)
		u32(f.crc); u32(f.data.length); u32(f.data.length); u16(f.name.length); u16(0)
		bytes(f.name); bytes(f.data)
	}
	const start = pos
	files.forEach((f, i) => {
		u32(0x02014b50); u16(20); u16(20); u16(0x0800); u16(0); u16(time); u16(date)
		u32(f.crc); u32(f.data.length); u32(f.data.length); u16(f.name.length); u16(0); u16(0); u16(0); u16(0); u32(0)
		u32(offsets[i]!)
		bytes(f.name)
	})
	u32(0x06054b50); u16(0); u16(0); u16(files.length); u16(files.length); u32(pos - start); u32(start); u16(0)
	return out
}

/** Why a zip couldn't be read, in a sentence. */
export class ZipUnreadable extends Error {}

// the platform's decompressor where there is one (browsers); plain code on a phone
const deflated = async (raw: Uint8Array, name: string): Promise<Uint8Array> => {
	if (typeof DecompressionStream === "undefined") {
		try {
			return inflate(raw)
		} catch {
			throw new ZipUnreadable(`${name} is damaged.`)
		}
	}
	const stream = new Blob([raw.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"))
	return new Uint8Array(await new Response(stream).arrayBuffer())
}

/**
 * The files in a zip, by path: stored ones as they are, compressed ones (deflate, what every zip tool
 * writes) through the platform's decompressor, or plain code where there is none. Folders, and the
 * extra files some systems add ("__MACOSX/", ".DS_Store"), are left out.
 */
export const unzipFiles = async (zip: Uint8Array): Promise<ReadonlyArray<{ readonly path: string; readonly data: Uint8Array }>> => {
	const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
	// the directory's end record sits in the last 64 KB, after an optional comment
	let end = -1
	for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) {
		if (view.getUint32(i, true) === 0x06054b50) { end = i; break }
	}
	if (end < 0) throw new ZipUnreadable("That isn't a zip file.")
	const count = view.getUint16(end + 10, true)
	let pos = view.getUint32(end + 16, true)
	const utf8 = new TextDecoder()
	const out: Array<{ readonly path: string; readonly data: Uint8Array }> = []
	for (let n = 0; n < count; n++) {
		if (view.getUint32(pos, true) !== 0x02014b50) throw new ZipUnreadable("The zip's list of files is damaged.")
		const method = view.getUint16(pos + 10, true)
		const size = view.getUint32(pos + 20, true)
		const nameLength = view.getUint16(pos + 28, true)
		const extra = view.getUint16(pos + 30, true)
		const comment = view.getUint16(pos + 32, true)
		const local = view.getUint32(pos + 42, true)
		const path = utf8.decode(zip.subarray(pos + 46, pos + 46 + nameLength))
		pos += 46 + nameLength + extra + comment
		const name = path.split("/").at(-1) ?? ""
		if (path.endsWith("/") || path.startsWith("__MACOSX/") || name.startsWith(".")) continue
		const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
		const raw = zip.subarray(start, start + size)
		if (method === 0) out.push({ path, data: raw })
		else if (method === 8) out.push({ path, data: await deflated(raw, name) })
		else throw new ZipUnreadable(`${name} is packed in a way this can't open.`)
	}
	return out
}

/** Files by path: each zip's contents (`unzipFiles`), and every other file under its own name. */
export const filesIn = async (files: ReadonlyArray<{ readonly name: string; readonly data: Uint8Array }>): Promise<ReadonlyArray<{ readonly path: string; readonly data: Uint8Array }>> => {
	const out: Array<{ readonly path: string; readonly data: Uint8Array }> = []
	for (const file of files) {
		if (/\.zip$/iu.test(file.name)) out.push(...await unzipFiles(file.data))
		else out.push({ path: file.name, data: file.data })
	}
	return out
}

/** A file or folder name: no slashes or characters file systems refuse, and never empty. */
export const safeFileName = (name: string, fallback = "Untitled"): string => {
	const clean = name.replaceAll(/[\\/:*?"<>|\u0000-\u001f]+/gu, " ").replaceAll(/\s+/gu, " ").trim().replace(/^\.+/u, "").slice(0, 80).trim()
	return clean === "" ? fallback : clean
}
