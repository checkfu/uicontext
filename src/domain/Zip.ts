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

/** A file or folder name: no slashes or characters file systems refuse, and never empty. */
export const safeFileName = (name: string, fallback = "Untitled"): string => {
	const clean = name.replaceAll(/[\\/:*?"<>|\u0000-\u001f]+/gu, " ").replaceAll(/\s+/gu, " ").trim().replace(/^\.+/u, "").slice(0, 80).trim()
	return clean === "" ? fallback : clean
}
