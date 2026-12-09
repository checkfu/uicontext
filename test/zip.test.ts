import { crc32 as nodeCrc } from "node:zlib"
import { describe, expect, it } from "vitest"
import { crc32, safeFileName, zipFiles } from "../src/domain/Zip.ts"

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
})
