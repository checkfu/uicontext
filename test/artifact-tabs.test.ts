import { describe, expect, it } from "vitest"
import { closeArtifact, MADE_HERE, type MadeArtifact, madeOrder, moveArtifact, noArtifactTabs, openArtifact, showArtifact, tabsOf } from "../src/ArtifactTabs.core.ts"

// What a chat made, as tabs: opening, showing, closing and moving them, and what Made here lists.

const made: ReadonlyArray<MadeArtifact> = [
	{ id: "plan", title: "Raised bed plan", kind: "document", at: "2026-12-10T09:20:00Z" },
	{ id: "costs", title: "Costs", kind: "spreadsheet", at: "2026-12-10T09:31:00Z" },
	{ id: "notes", title: "Notes", kind: "file" },
	{ id: "parts", title: "Parts list", kind: "report", status: "generating", at: "2026-12-10T09:40:00Z" },
]

describe("artifact tabs", () => {
	it("opens an artifact in a new tab once, and shows it", () => {
		const one = openArtifact(noArtifactTabs, "plan")
		expect(one).toEqual({ open: ["plan"], current: "plan" })
		const two = openArtifact(openArtifact(one, "costs"), "plan")
		expect(two).toEqual({ open: ["plan", "costs"], current: "plan" })
	})

	it("shows only Made here or an open tab", () => {
		const state = openArtifact(noArtifactTabs, "plan")
		expect(showArtifact(state, MADE_HERE).current).toBe(MADE_HERE)
		expect(showArtifact(state, "costs")).toBe(state)
	})

	it("closing the shown tab shows its neighbour after it, else before, else Made here", () => {
		const state = { open: ["plan", "costs", "notes"], current: "costs" }
		expect(closeArtifact(state, "costs")).toEqual({ open: ["plan", "notes"], current: "notes" })
		expect(closeArtifact({ ...state, current: "notes" }, "notes")).toEqual({ open: ["plan", "costs"], current: "costs" })
		expect(closeArtifact({ open: ["plan"], current: "plan" }, "plan")).toEqual({ open: [], current: MADE_HERE })
		expect(closeArtifact(state, "plan")).toEqual({ open: ["costs", "notes"], current: "costs" })
	})

	it("moves a tab within the open ones", () => {
		const state = { open: ["plan", "costs", "notes"], current: "plan" }
		expect(moveArtifact(state, "plan", 2).open).toEqual(["costs", "notes", "plan"])
		expect(moveArtifact(state, "notes", -4).open).toEqual(["notes", "plan", "costs"])
		expect(moveArtifact(state, "parts", 0)).toBe(state)
	})

	it("lists newest first, and what has no time after", () => {
		expect(madeOrder(made).map((a) => a.id)).toEqual(["parts", "costs", "plan", "notes"])
	})

	it("draws tabs only for what still exists and can show", () => {
		const gone = made.filter((a) => a.id !== "costs")
		expect(tabsOf(gone, { open: ["plan", "costs", "parts"], current: "costs" })).toEqual({ tabs: [made[0]], current: MADE_HERE })
	})
})
