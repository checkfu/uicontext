import { describe, expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { detectDelimiter, parseCsv, toCsv } from "../src/domain/Csv.ts"

// toCsv guards against spreadsheet formulas by prefixing a cell that starts with = + - @ tab or
// CR, and parseCsv trims headers and drops blank rows, so the generated table avoids those.
const Cell = Schema.String.check(Schema.makeFilter((text) => !/^[=+\-@\t\r]/u.test(text)))
const Header = Schema.String.check(Schema.makeFilter((text) => text.trim() !== "" && text === text.trim() && !/^[=+\-@\t\r]/u.test(text)))
const Plain = Schema.String.check(Schema.isPattern(/^[a-z0-9 ]{1,6}$/u))

describe("CSV", () => {
	it.prop("reads back any table it writes", [Schema.NonEmptyArray(Header), Schema.Array(Schema.Array(Cell))], ([header, cells]) => {
		const rows = cells
			.map((row) => header.map((_, index) => row[index] ?? "x"))
			.filter((row) => row.some((cell) => cell.trim() !== ""))
		expect(parseCsv(toCsv(header, rows))).toEqual({ headers: header, rows })
	})

	it.prop(
		"detects the separator that splits every row",
		[Schema.Literals([",", ";", "\t", "|"]), Schema.Array(Schema.Array(Plain, { minLength: 2 } as never)), Schema.Int],
		([delimiter, table, width]) => {
			const columns = 2 + (Math.abs(width) % 4)
			const rows = [Array.from({ length: columns }, (_, index) => `h${index}`), ...table.map((row) => Array.from({ length: columns }, (_, index) => row[index] ?? "v"))]
			const text = rows.map((row) => row.join(delimiter)).join("\n")
			expect(detectDelimiter(text)).toBe(delimiter)
			expect(parseCsv(text).rows).toEqual(rows.slice(1).filter((row) => row.some((cell) => cell.trim() !== "")))
		},
	)
})
