import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { SampleLatency, sampleTimeAt } from "../../src/templates/shared/sample.ts"
import { emptyWorkspace, type Project, seedProjectStatuses, type Workspace } from "../../src/templates/issue-tracker/domain/Workspace.ts"
import { RoadmapPageNoDeps } from "../../src/templates/issue-tracker/pages/roadmap/RoadmapPage.ts"
import { blockerChoices, forecast, groupProjects, roadmapOf } from "../../src/templates/issue-tracker/roadmap.ts"
import { RoadmapMessage } from "../../src/templates/issue-tracker/roadmap-board.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"
import { seedInitiatives, seedProjects } from "../../src/templates/issue-tracker/services/seed.ts"
import { ScheduleProject } from "../../src/templates/issue-tracker/writes.ts"

// The roadmap: projects as bars under their initiatives, what holds up what, and where a late blocker
// pushes a project. Dragging a bar moves its dates; a refusal puts it back.

const now = "2026-12-09T12:00:00.000Z"
const time = sampleTimeAt(Date.parse(now))
const workspace: Workspace = { ...emptyWorkspace, projects: seedProjects(time), initiatives: seedInitiatives(time), projectStatuses: seedProjectStatuses }
const project = (id: string, start: string, target: string, blockedBy: ReadonlyArray<string> = []): Project =>
	({ id, name: id.toUpperCase(), summary: "", color: "#000", status: "planned", lead: "ada", members: [], teams: ["web"], start, target, milestones: [], updates: [], blockedBy })

const run = <A, E>(effect: Effect.Effect<A, E, Issues | TestClock.TestClock>) =>
	effect.pipe(Effect.provide(Issues.sample), Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())), Effect.runPromise)

describe("issue tracker: roadmap", () => {
	it("pushes a project by its blocker's late finish, down a chain", () => {
		const lands = forecast([project("a", "2027-01-01", "2027-01-31"), project("b", "2027-01-20", "2027-02-10", ["a"]), project("c", "2027-02-11", "2027-03-01", ["b"])])
		expect(lands.get("a")?.slip).toBe(0)
		expect(lands.get("b")).toMatchObject({ start: "2027-02-01", slip: 12, lateBlockers: ["a"] })
		// b's slip reaches c, which was on time against b's plan
		expect(lands.get("c")).toMatchObject({ slip: 12, lateBlockers: ["b"] })
	})

	it("never offers a blocker that would close a loop", () => {
		const projects = [project("a", "", ""), project("b", "", "", ["a"]), project("c", "", "", ["b"])]
		expect(blockerChoices(projects, "a").map((p) => p.id)).toEqual([])
		expect(blockerChoices(projects, "c").map((p) => p.id)).toEqual(["a"])
	})

	it("groups by named status, in the workspace's order", () => {
		const groups = groupProjects(workspace.projects, workspace.initiatives, "status", (id) => id, workspace.projectStatuses)
		expect(groups.map((g) => [g.name, g.projects.map((p) => p.id)])).toEqual([["Planned", ["onboarding"]], ["In progress", ["checkout", "offline"]], ["In review", ["api"]]])
	})

	it("groups under initiatives, and says what slips", () => {
		const groups = groupProjects(workspace.projects, workspace.initiatives, "initiative", (id) => id)
		expect(groups.map((g) => [g.name, g.projects.map((p) => p.id)])).toContainEqual(["Buy from anywhere", ["checkout", "offline"]])
		const shown = roadmapOf(workspace, { grouping: "initiative", filters: { health: "", status: "", lead: "", hideCompleted: false }, range: null }, now, (id) => `/projects/${id}`)
		expect(shown.dependencies).toEqual([{ from: "checkout", to: "onboarding" }])
		expect(shown.forecast.map((l) => l.text)).toEqual(["Self-serve signup finishes 19 days late: Checkout redesign ends after it's meant to start."])
	})

	it("moves a bar's dates, and refuses a target before the start", () => Effect.runPromise(Effect.scoped(Effect.gen(function* () {
		const s = yield* Story.make(RoadmapPageNoDeps, { now })
		s.loaded("workspace", workspace)
		s.send(RoadmapMessage.RequestedEdit({ request: "r1", item: "onboarding", key: "start", value: "2027-02-01" }))
		expect(s.current.pending.find((p) => p.command.name.includes("ScheduleProject"))?.command.args).toEqual({ request: "r1", id: "onboarding", start: "2027-02-01", target: workspace.projects.find((p) => p.id === "onboarding")?.target.slice(0, 10) })
		s.resolve(ScheduleProject, { request: "r1" })
		expect(s.current.model.outcomes).toEqual([{ _tag: "Accepted", request: "r1" }])
		s.send(RoadmapMessage.RequestedEdit({ request: "r2", item: "onboarding", key: "target", value: "2026-01-01" }))
		expect(s.current.model.outcomes.at(-1)).toMatchObject({ _tag: "Refused", request: "r2" })
	}))))

	it("keeps loops out on the backend too", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.setBlockers("api", ["onboarding"])
			const refused = yield* Effect.flip(issues.setBlockers("checkout", ["onboarding"]))
			expect(refused.reason).toBe("Self-serve signup already waits on this one.")
			yield* issues.scheduleProject("onboarding", "2027-02-01", "2027-04-01")
			const after = (yield* issues.workspace).projects.find((p) => p.id === "onboarding")
			expect([after?.start, after?.target]).toEqual(["2027-02-01", "2027-04-01"])
		})))
})
