import { crc32 as nodeCrc, deflateRawSync } from "node:zlib"
import { afterEach, describe, expect, it, vi } from "vitest"
import { inflate, InflateFailed } from "../src/domain/Inflate.ts"
import { crc32, filesIn, safeFileName, zipFiles } from "../src/domain/Zip.ts"

describe("zip", () => {
	it("checks bytes as zip tools do", () => {
		const bytes = new TextEncoder().encode("Time off: 25 days a year ✓")
		expect(crc32(bytes)).toBe(nodeCrc(bytes))
	})

	it("stores each file with its UTF-8 name and a directory at the end", () => {
		const zip = zipFiles([{ path: "Handbook.md", data: "# Handbook\n" }, { path: "Handbook/Café.csv", data: "Name\nAna\n" }])
		const view = new DataView(zip.buffer)
		expect(view.getUint32(0, true)).toBe(0x04034b50)
		const end = zip.length - 22
		expect(view.getUint32(end, true)).toBe(0x06054b50)
		expect(view.getUint16(end + 10, true)).toBe(2)
		const text = new TextDecoder().decode(zip)
		expect(text).toContain("Handbook/Café.csv")
		expect(text).toContain("Name\nAna\n")
	})

	it("names files safely", () => {
		expect(safeFileName("Q3: plans / goals?")).toBe("Q3 plans goals")
		expect(safeFileName("  ..  ")).toBe("Untitled")
	})

	it("reads deflated files without the platform's decompressor, as on a phone", async () => {
		vi.stubGlobal("DecompressionStream", undefined)
		// a stored zip, with its one file deflated in place: method 8, the compressed size
		const text = "# Holidays\n\nTwelve a year. ".repeat(40)
		const packed = deflateRawSync(text)
		const stored = zipFiles([{ path: "Handbook/Holidays.md", data: text }])
		const name = 20
		const zip = new Uint8Array(stored.length - text.length + packed.length)
		const local = 30 + name
		zip.set(stored.subarray(0, local))
		zip.set(packed, local)
		const central = stored.subarray(local + text.length)
		zip.set(central, local + packed.length)
		const view = new DataView(zip.buffer)
		const dir = local + packed.length
		for (const at of [8, dir + 10]) view.setUint16(at, 8, true)
		for (const at of [18, dir + 20]) view.setUint32(at, packed.length, true)
		// the end record says where the directory now starts
		view.setUint32(zip.length - 22 + 16, dir, true)
		const files = await filesIn([{ name: "Handbook.zip", data: zip }, { name: "Notes.md", data: new TextEncoder().encode("Hi") }])
		expect(files.map((f) => [f.path, new TextDecoder().decode(f.data)])).toEqual([["Handbook/Holidays.md", text], ["Notes.md", "Hi"]])
	})

	afterEach(() => {
		vi.unstubAllGlobals()
	})
})

describe("inflate", () => {
	it("undoes stored, fixed and dynamic blocks as zlib wrote them", () => {
		const random = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 2_654_435_761) >>> 24)
		const cases = [new Uint8Array(), new TextEncoder().encode("a"), new TextEncoder().encode("Time off: 25 days a year ✓ ".repeat(500)), random]
		for (const bytes of cases) {
			for (const level of [0, 1, 9]) expect(inflate(deflateRawSync(bytes, { level }))).toEqual(bytes)
		}
	})

	it("refuses data that ends too soon", () => {
		const packed = deflateRawSync(new TextEncoder().encode("Twelve a year. ".repeat(100)))
		expect(() => inflate(packed.subarray(0, 8))).toThrow(InflateFailed)
	})
})
