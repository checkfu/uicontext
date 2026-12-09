import { describe, expect, it } from "vitest"
import { changeReleases, defaultReleaseStages, isDay, releaseOfIssue, type Releases, scheduleOf } from "../src/domain/Release.ts"

const base = { version: "", startDate: "", targetDate: "", closedDay: "", issues: [] as ReadonlyArray<string>, notes: { state: "none" as const, body: "" } }
const data: Releases = {
	pipelines: [{ id: "web", name: "Web", stages: defaultReleaseStages }],
	releases: [
		{ ...base, id: "a", name: "Web 2.4", pipeline: "web", stage: "in-progress", startDate: "2026-03-01", targetDate: "2026-03-10", issues: ["WEB-1"] },
		{ ...base, id: "b", name: "Web 2.5", pipeline: "web", stage: "planned", targetDate: "2026-03-20" },
		{ ...base, id: "old", name: "Web 2.3", pipeline: "web", stage: "released", targetDate: "2026-02-01", closedDay: "2026-02-03", issues: ["WEB-0"] },
	],
}
const ok = (next: Releases | string): Releases => {
	if (typeof next === "string") throw new Error(next)
	return next
}
const one = (d: Releases, id: string) => d.releases.find((r) => r.id === id)!

describe("releases", () => {
	it("creates a release in its pipeline's first planned stage, and refuses a blank name or a backwards window", () => {
		const made = ok(changeReleases(data, { _tag: "Create", id: "c", name: "  Web 2.6 ", version: "2.6.0", pipeline: "web", startDate: "", targetDate: "2026-04-01" }, "2026-03-05"))
		expect(one(made, "c")).toMatchObject({ name: "Web 2.6", stage: "planned", issues: [] })
		expect(changeReleases(data, { _tag: "Create", id: "c", name: " ", version: "", pipeline: "web", startDate: "", targetDate: "" }, "2026-03-05")).toBe("Name the release.")
		expect(changeReleases(data, { _tag: "Create", id: "c", name: "x", version: "", pipeline: "web", startDate: "2026-04-02", targetDate: "2026-04-01" }, "2026-03-05")).toBe("Start on or before the target day.")
		expect(isDay("2026-02-30")).toBe(false)
	})

	it("reads the schedule against today, and a shipped one by the day it closed", () => {
		expect(scheduleOf(data, one(data, "a"), "2026-03-02")).toBe("in-window")
		expect(scheduleOf(data, one(data, "a"), "2026-03-08")).toBe("due-soon")
		expect(scheduleOf(data, one(data, "a"), "2026-03-11")).toBe("overdue")
		expect(scheduleOf(data, one(data, "b"), "2026-03-02")).toBe("upcoming")
		expect(scheduleOf(data, one(data, "old"), "2026-03-02")).toBe("released-late")
	})

	it("closes on a completed stage with today's date, and then keeps its issues", () => {
		const shipped = ok(changeReleases(data, { _tag: "Move", release: "a", stage: "released" }, "2026-03-09"))
		expect(one(shipped, "a").closedDay).toBe("2026-03-09")
		expect(scheduleOf(shipped, one(shipped, "a"), "2026-03-20")).toBe("released-on-time")
		expect(changeReleases(shipped, { _tag: "Attach", release: "a", issue: "WEB-9" }, "2026-03-09")).toMatch(/closed/u)
		expect(changeReleases(shipped, { _tag: "Detach", release: "a", issue: "WEB-1" }, "2026-03-09")).toMatch(/stay/u)
	})

	it("ships an issue in one open release: adding it elsewhere moves it", () => {
		const moved = ok(changeReleases(data, { _tag: "Attach", release: "b", issue: "WEB-1" }, "2026-03-05"))
		expect(one(moved, "a").issues).toEqual([])
		expect(one(moved, "b").issues).toEqual(["WEB-1"])
		expect(releaseOfIssue(moved, "WEB-1")?.id).toBe("b")
		expect(releaseOfIssue(moved, "WEB-0")?.id).toBe("old")
	})

	it("drafts notes, publishes what's being written, and refuses empty or locked notes", () => {
		expect(changeReleases(data, { _tag: "PublishNotes", release: "b", published: true, body: null }, "2026-03-05")).toBe("Write the notes before publishing them.")
		const published = ok(changeReleases(data, { _tag: "PublishNotes", release: "b", published: true, body: "Faster checkout." }, "2026-03-05"))
		expect(one(published, "b").notes).toEqual({ state: "published", body: "Faster checkout." })
		expect(changeReleases(published, { _tag: "SaveNotes", release: "b", body: "x" }, "2026-03-05")).toMatch(/Unpublish/u)
		const draft = ok(changeReleases(published, { _tag: "PublishNotes", release: "b", published: false, body: null }, "2026-03-05"))
		expect(one(draft, "b").notes.state).toBe("draft")
	})
})
