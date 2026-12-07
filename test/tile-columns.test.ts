import { expect, it } from "vitest"
import { tileColumns } from "../src/native/TileRow.ts"

it("balances a row of tiles rather than leaving one alone", () => {
	// four tiles where three fit: two and two, not three and one
	expect(tileColumns(4, 560, 150, 12)).toBe(2)
	expect(tileColumns(4, 700, 150, 12)).toBe(4)
	// five where three fit: three and two
	expect(tileColumns(5, 560, 150, 12)).toBe(3)
	expect(tileColumns(4, 320, 150, 12)).toBe(2)
	expect(tileColumns(3, 100, 150, 12)).toBe(1)
})
