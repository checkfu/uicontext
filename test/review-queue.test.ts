import { describe, expect, it } from "vitest"
import { awaitsReview, type QueueItem, queueCounts, queueGroups, queueRows, stageOf, stepRow } from "../src/ReviewQueue.core.ts"

// One person's pull requests: which list each is in, how they group, and how keys move along them.

const pr = (id: string, extra: Partial<QueueItem>): QueueItem => ({ id, title: id, repository: "fieldwork/web", number: 1, author: "Sam", state: "open", requested: ["Rosa"], updated: "2026-12-10T08:00:00Z", ...extra })

const items: ReadonlyArray<QueueItem> = [
	pr("a", { updated: "2026-12-10T09:00:00Z" }),
	pr("b", { review: "changes" }),
	pr("c", { updated: "2026-12-10T10:00:00Z" }),
	pr("d", { requested: [] }),
	pr("e", { author: "Rosa", requested: ["Sam"], review: "approved" }),
	pr("f", { author: "Rosa", state: "draft", requested: [] }),
	pr("g", { author: "Rosa", state: "merged", requested: [] }),
	pr("h", { state: "merged" }),
]

describe("review queue", () => {
	it("sorts a pull request into the stage it stands at", () => {
		expect(items.map(stageOf)).toEqual(["waiting", "changes", "waiting", "waiting", "approved", "draft", "merged", "merged"])
	})

	it("waits on someone only when they're asked, it's open, and it isn't theirs", () => {
		expect(items.filter((i) => awaitsReview(i, "Rosa")).map((i) => i.id)).toEqual(["a", "b", "c"])
		expect(awaitsReview(pr("x", { author: "Rosa" }), "Rosa")).toBe(false)
	})

	it("counts what waits on you and what you have open", () => {
		expect(queueCounts(items, "Rosa")).toEqual({ review: 3, created: 2 })
	})

	it("groups a view by stage, newest change first", () => {
		expect(queueGroups(items, "Rosa", "review").map((g) => [g.stage, g.items.map((i) => i.id)])).toEqual([["waiting", ["c", "a"]], ["changes", ["b"]]])
		expect(queueGroups(items, "Rosa", "created").map((g) => g.stage)).toEqual(["approved", "draft", "merged"])
	})

	it("steps along the rows of open groups, stopping at the ends", () => {
		const rows = queueRows(queueGroups(items, "Rosa", "review"), ["changes"])
		expect(rows.map((r) => r.id)).toEqual(["c", "a"])
		expect(stepRow(rows, null, 1)).toBe("c")
		expect(stepRow(rows, null, -1)).toBe("a")
		expect(stepRow(rows, "a", 1)).toBe("a")
		expect(stepRow(rows, "a", -1)).toBe("c")
		expect(stepRow([], null, 1)).toBeNull()
	})
})
