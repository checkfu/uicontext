import { describe, expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { bottomOf, changeCard, compact, fitColumns, type GridCard, type GridLayout, layoutOf, readingOrder, sameLayout, stepCard } from "../src/DashboardGrid.core.ts"
import { TeamDashboard } from "../www/src/examples/dashboard-grid/demo.ts"
import { DashboardGridWorstCase } from "../www/src/examples/dashboard-grid/worst-case.ts"
import { ssr } from "./kit-harness.ts"

const COLUMNS = 6
const int = (minimum: number, maximum: number) => Schema.Int.check(Schema.isBetween({ minimum, maximum }))
// anything an app may have stored: overlapping, past the end, above the top
const Saved = Schema.Array(Schema.Struct({ column: int(-2, 9), row: int(-2, 12), width: int(-1, 9), height: int(-1, 5), min: int(1, 3), max: int(3, 8) }))
const Step = Schema.Struct({ card: int(0, 50), sizing: Schema.Boolean, columns: int(-7, 7), rows: int(-7, 7) })

const from = (saved: typeof Saved.Type) => {
	const cards: ReadonlyArray<GridCard> = saved.map(({ min, max }, i) => ({ id: `c${i}`, minWidth: min, maxWidth: max, maxHeight: max }))
	return { cards, layout: layoutOf(cards, saved.map(({ column, row, width, height }, i) => ({ id: `c${i}`, column, row, width, height })), COLUMNS) }
}

/** What's wrong with a layout: cells two cards share, cards out of the grid, cards that could rise. */
const faults = (layout: GridLayout, columns: number, floats = false) => {
	const cells = new Map<string, string>()
	const found: Array<string> = []
	for (const { id, column, row, width, height } of layout) {
		if (column < 0 || row < 0 || width < 1 || height < 1 || column + width > columns) found.push(`${id} is outside`)
		for (let x = column; x < column + width; x++) {
			for (let y = row; y < row + height; y++) {
				if (cells.has(`${x},${y}`)) found.push(`${id} is on ${cells.get(`${x},${y}`)}`)
				cells.set(`${x},${y}`, id)
			}
		}
	}
	if (!floats) {
		for (const { id, column, row, width } of layout) {
			if (row > 0 && Array.from({ length: width }, (_, i) => cells.has(`${column + i},${row - 1}`)).every((held) => !held)) found.push(`${id} floats`)
		}
	}
	return found
}
const ids = (layout: GridLayout) => layout.map(({ id }) => id)

describe("dashboard layout", () => {
	it.prop("puts any saved layout right, and leaves a right one alone", [Saved], ([saved]) => {
		const { cards, layout } = from(saved)
		expect(faults(layout, COLUMNS)).toEqual([])
		expect(ids(layout).sort()).toEqual(cards.map(({ id }) => id).sort())
		expect(layoutOf(cards, layout, COLUMNS)).toEqual(layout)
		expect(compact([...layout].reverse())).toEqual(layout)
	})

	it.prop("keeps every card, inside its limits and on cells of its own, after any run of changes", [Saved, Schema.Array(Step)], ([saved, steps]) => {
		const { cards, layout } = from(saved)
		let now = layout
		for (const { card: index, sizing, columns, rows } of steps) {
			const card = cards[index % Math.max(1, cards.length)]
			if (card === undefined) return
			const next = changeCard(now, card, [columns, rows], sizing, COLUMNS)
			expect(changeCard(now, card, [columns, rows], sizing, COLUMNS)).toEqual(next)
			expect(faults(next, COLUMNS)).toEqual([])
			expect(ids(next).sort()).toEqual(ids(layout).sort())
			for (const { id, width, height } of next) {
				const { minWidth = 1, maxWidth = COLUMNS, maxHeight = 1 } = cards.find((one) => one.id === id) ?? {}
				expect(width).toBeGreaterThanOrEqual(minWidth)
				expect(width).toBeLessThanOrEqual(maxWidth)
				expect(height).toBeLessThanOrEqual(maxHeight)
			}
			now = next
		}
	})

	it.prop("draws fewer columns in the same reading order, and all of them as they are", [Saved, int(1, COLUMNS)], ([saved, columns]) => {
		const { layout } = from(saved)
		const fitted = fitColumns(layout, columns)
		expect(faults(fitted, columns, true)).toEqual([])
		expect(ids(readingOrder(fitted))).toEqual(ids(readingOrder(layout)))
		if (columns === 1) expect(bottomOf(fitted)).toBe(layout.reduce((sum, { height }) => sum + height, 0))
	})

	const place = (id: string, column: number, row: number, width = 1, height = 1) => ({ id, column, row, width, height })
	const numbers = [place("a", 0, 0), place("b", 1, 0), place("c", 2, 0), place("chart", 0, 1, 3, 3)]

	it("trades places with a card of the same size", () => {
		expect(ids(stepCard(numbers, { id: "a" }, [1, 0], false, 3))).toEqual(["b", "a", "c", "chart"])
		expect(sameLayout(changeCard(numbers, { id: "c" }, [-2, 0], false, 3), [place("c", 0, 0), place("b", 1, 0), place("a", 2, 0), place("chart", 0, 1, 3, 3)])).toBe(true)
	})

	it("passes a tall card in one step, and comes back in one", () => {
		const two = [place("a", 0, 0), place("tall", 0, 1, 1, 4)]
		const under = stepCard(two, { id: "a" }, [0, 1], false, 3)
		expect(under).toEqual([place("tall", 0, 0, 1, 4), place("a", 0, 4)])
		expect(stepCard(under, { id: "a" }, [0, -1], false, 3)).toEqual(two)
	})

	it("pushes what's in the way down when a card grows, and stops at the grid's end", () => {
		const grown = stepCard(numbers, { id: "b" }, [1, 0], true, 3)
		expect(grown).toEqual([place("a", 0, 0), place("b", 1, 0, 2), place("c", 2, 1), place("chart", 0, 2, 3, 3)])
		expect(stepCard(grown, { id: "b" }, [1, 0], true, 3)).toBe(grown)
		expect(stepCard(numbers, { id: "gone" }, [1, 0], true, 3)).toBe(numbers)
	})

	it("adds a card the layout doesn't know at the end, at its smallest", () => {
		expect(layoutOf([{ id: "a" }, { id: "new", minWidth: 2, minHeight: 2 }], [place("a", 1, 0)], 3)).toEqual([place("a", 1, 0), place("new", 0, 1, 2, 2)])
	})
})

describe("dashboard grid", () => {
	it("is a named list without handles until it's edited", async () => {
		const html = await ssr(TeamDashboard, {})
		expect(html).toContain('aria-label="This week"')
		expect(html).not.toContain('aria-label="Move ')
	})

	it("names each card's handles while it's edited", async () => {
		const html = await ssr(DashboardGridWorstCase, {})
		expect(html.match(/aria-label="Move /g)).toHaveLength(4)
		expect(html.match(/aria-label="Resize /g)).toHaveLength(4)
	})
})
