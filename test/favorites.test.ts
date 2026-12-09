import { describe, expect, it } from "vitest"
import { changeFavorites, type Favorite, favoriteKey, favoriteStep, isFavorite } from "../src/domain/Favorites.ts"

const view: Favorite = { kind: "view", target: "urgent", label: "Urgent bugs" }
const project: Favorite = { kind: "project", target: "checkout", label: "Checkout redesign" }
const issue: Favorite = { kind: "issue", target: "WEB-40", label: "WEB-40 Pay button" }
const list = [view, project, issue]

describe("favorites", () => {
	it("stars at the end, keeps the first place when starred twice, and unstars", () => {
		const cycle = changeFavorites(list, { _tag: "Set", kind: "cycle", target: "c12", label: "  Cycle 12  ", on: true })
		expect(cycle.map((f) => f.target)).toEqual(["urgent", "checkout", "WEB-40", "c12"])
		expect(cycle.at(-1)?.label).toBe("Cycle 12")
		expect(changeFavorites(list, { _tag: "Set", ...view, on: true })).toBe(list)
		expect(isFavorite(changeFavorites(list, { _tag: "Set", ...project, on: false }), "project", "checkout")).toBe(false)
	})

	it("names a blank one by what it points at, and cuts a long name", () => {
		expect(changeFavorites([], { _tag: "Set", kind: "team", target: "web", label: " ", on: true })[0]?.label).toBe("web")
		expect(changeFavorites([], { _tag: "Set", kind: "team", target: "web", label: "x".repeat(500), on: true })[0]?.label).toHaveLength(120)
	})

	it("moves one before another, or last, and steps up and down a place", () => {
		expect(changeFavorites(list, { _tag: "Move", kind: "issue", target: "WEB-40", before: favoriteKey(view) }).map((f) => f.target)).toEqual(["WEB-40", "urgent", "checkout"])
		expect(changeFavorites(list, { _tag: "Move", kind: "view", target: "urgent", before: null }).map((f) => f.target)).toEqual(["checkout", "WEB-40", "urgent"])
		const up = favoriteStep(list, issue, -1)!
		expect(changeFavorites(list, up).map((f) => f.target)).toEqual(["urgent", "WEB-40", "checkout"])
		const down = favoriteStep(list, view, 1)!
		expect(changeFavorites(list, down).map((f) => f.target)).toEqual(["checkout", "urgent", "WEB-40"])
		expect(changeFavorites(list, favoriteStep(list, project, 1)!).map((f) => f.target)).toEqual(["urgent", "WEB-40", "checkout"])
		expect(favoriteStep(list, view, -1)).toBeNull()
		expect(favoriteStep(list, issue, 1)).toBeNull()
	})
})
