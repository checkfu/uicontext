import { describe, expect, it } from "vitest"
import { defaultReleaseStages, releasesIn, type Releases, scheduleOf, scheduleTone, stageCounts } from "../src/domain/Release.ts"

const none = { state: "none", body: "" } as const
const base = { version: "", startDate: "", closedDay: "", issues: [] as ReadonlyArray<string>, notes: none }
const data: Releases = {
	pipelines: [{ id: "ios", name: "App Store", stages: defaultReleaseStages }, { id: "android", name: "Play Store", stages: defaultReleaseStages }],
	releases: [
		{ ...base, id: "later", name: "4.2", pipeline: "ios", stage: "planned", targetDate: "2027-01-08" },
		{ ...base, id: "undated", name: "4.3", pipeline: "ios", stage: "planned", targetDate: "" },
		{ ...base, id: "soon", name: "4.1", pipeline: "ios", stage: "in-progress", targetDate: "2026-12-11" },
		{ ...base, id: "old", name: "3.9", pipeline: "ios", stage: "released", targetDate: "2026-10-01", closedDay: "2026-10-01" },
		{ ...base, id: "newer", name: "4.0", pipeline: "ios", stage: "released", targetDate: "2026-11-24", closedDay: "2026-11-26" },
		{ ...base, id: "droid", name: "4.1", pipeline: "android", stage: "planned", targetDate: "2026-12-20" },
	],
}

describe("release pipeline", () => {
	it("lists a pipeline's open releases by target day, undated last, then closed ones newest first", () => {
		expect(releasesIn(data, "ios").map((r) => r.id)).toEqual(["soon", "later", "undated", "newer", "old"])
		expect(releasesIn(data, "nowhere")).toEqual([])
	})

	it("counts each stage's releases in the pipeline's order, empty stages too", () => {
		expect(stageCounts(data, "ios").map(({ stage, count }) => [stage.id, count])).toEqual([["planned", 2], ["in-progress", 1], ["released", 2], ["canceled", 0]])
		expect(stageCounts(data, "nowhere")).toEqual([])
	})

	it("tints a standing by what it means", () => {
		const soon = data.releases.find((r) => r.id === "soon")!
		const late = data.releases.find((r) => r.id === "newer")!
		expect(scheduleTone[scheduleOf(data, soon, "2026-12-09")]).toBe("warning")
		expect(scheduleTone[scheduleOf(data, soon, "2026-12-12")]).toBe("danger")
		expect(scheduleTone[scheduleOf(data, late, "2026-12-09")]).toBe("warning")
		expect(scheduleTone[scheduleOf(data, data.releases.find((r) => r.id === "old")!, "2026-12-09")]).toBe("success")
	})
})
