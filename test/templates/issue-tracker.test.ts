import { hitCommand, searchResults, searchScopes, searchWords, withHits } from "../../src/templates/issue-tracker/domain/Search.ts"
import { Effect, Fiber, Layer, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { defaultView } from "../../src/domain/Record.ts"
import { SampleLatency, sampleTimeAt } from "../../src/templates/shared/sample.ts"
import { sampleClock } from "../../src/templates/shared/clock.ts"
import { scopeIssues, viewOrder } from "../../src/templates/issue-tracker/components/scope.ts"
import { issueFieldsFor, slaOf } from "../../src/templates/issue-tracker/domain/Issue.ts"
import { slaDue, slaStage } from "../../src/domain/Sla.ts"
import { issueValues } from "../../src/templates/issue-tracker/domain/IssueValues.ts"
import { addDays, blankProject, burnUp, capacityUse, changeCycle, childInitiatives, draftOf, projectProblem, projectStatusName, cycleName, cycleState, cycleTotals, healthCounts, initiativeHealth, initiativeOf, initiativeProgress, initiativeProjectIds, initiativeTree, parentProblem, projectProgress, weekdaysLeft } from "../../src/templates/issue-tracker/domain/Workspace.ts"
import { IssueTrackerRoute, viewRoute } from "../../src/templates/issue-tracker/routes.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"
import { paragraph } from "../../src/Blocks.ts"
import { changedSince, DOCUMENT_CHANGED, documentsIn } from "../../src/templates/issue-tracker/domain/Documents.ts"
import { customerSummary, demandFor, requestProblem, requestsOn } from "../../src/templates/issue-tracker/domain/Customers.ts"
import { daysToDone, insightsOf } from "../../src/templates/issue-tracker/domain/Insights.ts"
import { likeness } from "../../src/templates/issue-tracker/domain/Suggestions.ts"
import { sessionAt, STEP_MS } from "../../src/templates/issue-tracker/domain/Agent.ts"
import { importedIssue } from "../../src/templates/issue-tracker/domain/Settings.ts"
import { defaultStates as S, emptyWorkspace } from "../../src/templates/issue-tracker/domain/Workspace.ts"
import { changeTemplates, defaultTemplates, slaLabel, templatesFor } from "../../src/templates/issue-tracker/domain/Team.ts"
import { applyTemplate } from "../../src/templates/issue-tracker/issueTemplates.ts"
import { commandId, commandOf, issueCommands, navigationCommands, relatedValue } from "../../src/templates/issue-tracker/commands.ts"
import { editSaid, unrelatedValue } from "../../src/templates/issue-tracker/domain/Issue.ts"
import { filterRuns, revertSaid } from "../../src/templates/issue-tracker/domain/AiActivity.ts"
import { changeDrafts, draftHeading, draftPreview, isBlankDraft } from "../../src/domain/Drafts.ts"
import { undoOf, undoToastId } from "../../src/templates/issue-tracker/native/screens/Issue.ts"

// The issue tracker's sample service: what a backend must do for the template to work, checked
// against the in-memory implementation; the measures its cycle and project pages draw; and the
// routes every screen links with.

const run = <A, E>(effect: Effect.Effect<A, E, Issues>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Issues.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))

const W = { states: S, teams: emptyWorkspace.teams }

describe("issue tracker: sample workspace", () => {
	it("holds three teams' issues, a triage queue, two cycles and four projects", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const all = yield* issues.list
			expect(all.length).toBeGreaterThanOrEqual(115)
			expect(new Set(all.map((i) => i.values["team"]))).toEqual(new Set(["web", "plat", "mob"]))
			expect(all.filter((i) => i.values["status"] === "triage").length).toBe(9)
			const { cycles, projects } = yield* issues.workspace
			expect(cycles.map((c) => c.number)).toEqual([24, 25])
			expect(projects.map((p) => p.id)).toEqual(["checkout", "offline", "api", "onboarding"])
			expect((yield* issues.views).map((v) => v.id)).toContain("timeline")
		})))

	it("serves the teams by their current names: a rename shows in the issues' team field", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeSettings({ _tag: "RenameTeam", team: "plat", name: "Infrastructure" })
			const workspace = yield* issues.workspace
			expect(workspace.teams.find((t) => t.id === "plat")).toMatchObject({ name: "Infrastructure", key: "PLT" })
			const field = issueFieldsFor(workspace, yield* issues.list).find((f) => f.key === "team")
			expect(field?.options?.find((o) => o.value === "plat")?.label).toBe("Infrastructure")
		})))

	it("numbers a new issue in its team and starts it with the defaults", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const created = yield* issues.create({ title: "  Ship the template  ", values: { team: "plat", priority: "high" } })
			expect(created).toMatchObject({ id: "PLT-69", title: "Ship the template", values: { status: "todo", priority: "high", team: "plat", creator: "kwame" } })
			expect((yield* issues.create({ title: "Next", values: { team: "plat" } })).id).toBe("PLT-70")
			expect((yield* Effect.flip(issues.create({ title: " ", values: {} })))._tag).toBe("IssueRefused")
		})))

	it("refuses Done without an estimate, and stamps when work started and finished", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const created = yield* issues.create({ title: "Measure me", values: { team: "web" } })
			const refused = yield* Effect.flip(issues.update({ id: created.id, key: "status", value: "done" }))
			expect(refused).toMatchObject({ _tag: "IssueRefused", reason: `Estimate ${created.id} before marking it Done.` })
			yield* issues.update({ id: created.id, key: "estimate", value: "2" })
			const done = yield* issues.update({ id: created.id, key: "status", value: "done" })
			expect(done.values["startedAt"]).toEqual(expect.any(String))
			expect(done.values["completedAt"]).toEqual(expect.any(String))
			const reopened = yield* issues.update({ id: created.id, key: "status", value: "started" })
			expect(reopened.values["completedAt"]).toBeNull()
		})))

	it("keeps both sides of a relation, and refuses relating an issue to itself", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.update({ id: "WEB-40", key: "blocks", value: ["WEB-41"] })
			const other = (yield* issues.list).find((i) => i.id === "WEB-41")
			expect(other?.values["blockedBy"]).toContain("WEB-40")
			yield* issues.update({ id: "WEB-40", key: "blocks", value: [] })
			expect((yield* issues.list).find((i) => i.id === "WEB-41")?.values["blockedBy"]).not.toContain("WEB-40")
			expect((yield* Effect.flip(issues.update({ id: "WEB-40", key: "parent", value: "WEB-40" })))._tag).toBe("IssueRefused")
		})))

	it("lists sub-issues by their parent", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const child = yield* issues.create({ title: "A part", values: { team: "web", parent: "WEB-40" } })
			expect((yield* issues.list).filter((i) => i.values["parent"] === "WEB-40").map((i) => i.id)).toContain(child.id)
		})))
})

describe("issue tracker: new-issue drafts", () => {
	it("keeps a closed new issue, replaces it when reopened and saved, and discards one or all", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			expect(yield* issues.issueDrafts).toEqual([])
			const first = yield* issues.saveIssueDraft({ id: null, title: "Checkout fails", body: "", values: { team: "web" }, template: null })
			const second = yield* issues.saveIssueDraft({ id: null, title: "", body: "Steps to repeat", values: {}, template: null })
			expect((yield* issues.issueDrafts).map((d) => d.id)).toEqual([second.id, first.id])
			// reopened and saved again: the same draft, moved to the top
			yield* issues.saveIssueDraft({ id: first.id, title: "Checkout fails on retry", body: "", values: { team: "web" }, template: null })
			const kept = yield* issues.issueDrafts
			expect(kept.map((d) => [d.id, d.title])).toEqual([[first.id, "Checkout fails on retry"], [second.id, ""]])
			yield* issues.discardIssueDrafts([second.id])
			expect((yield* issues.issueDrafts).map((d) => d.id)).toEqual([first.id])
			yield* issues.discardIssueDrafts(null)
			expect(yield* issues.issueDrafts).toEqual([])
		})))

	it("keeps only what has words, heads a card with the title or the body's first line, and replaces a reopened one", () => {
		expect(isBlankDraft({ title: "  ", body: "\n" })).toBe(true)
		expect(isBlankDraft({ title: "", body: "Steps" })).toBe(false)
		const draft = { id: "d", title: "", body: "## Steps\n- open the cart", values: {}, template: null, at: "2026-12-09T00:00:00.000Z" }
		expect(draftHeading(draft)).toBe("Steps")
		expect(draftPreview(draft)).toBe("open the cart")
		expect(draftPreview({ ...draft, title: "Cart" })).toBe("Steps open the cart")
		expect(draftHeading({ ...draft, body: "" })).toBeNull()
		const two = changeDrafts([draft], { _tag: "Keep", id: "e", save: { id: null, title: "Other", body: "", values: {}, template: null }, at: "2026-12-09T01:00:00.000Z" })
		expect(changeDrafts(two, { _tag: "Keep", id: "d", save: { id: "d", title: "Cart", body: "", values: {}, template: null }, at: "2026-12-09T02:00:00.000Z" }).map((d) => d.id)).toEqual(["d", "e"])
	})
})

describe("issue tracker: triage", () => {
	it("accepts, declines and merges an incoming issue, once", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			expect((yield* issues.triage("MOB-60", { _tag: "Accept" })).values["status"]).toBe("todo")
			expect((yield* issues.triage("WEB-61", { _tag: "Decline" })).values["status"]).toBe("canceled")
			const merged = yield* issues.triage("WEB-62", { _tag: "Merge", into: "WEB-40" })
			expect(merged.values).toMatchObject({ status: "canceled", duplicateOf: "WEB-40" })
			expect((yield* issues.get("WEB-40")).activity.at(-1)?.action).toBe("merged WEB-62 into this issue")
			const again = yield* Effect.flip(issues.triage("MOB-60", { _tag: "Decline" }))
			expect(again).toMatchObject({ _tag: "IssueRefused", reason: "MOB-60 was already triaged." })
			expect((yield* Effect.flip(issues.triage("PLT-63", { _tag: "Merge", into: "PLT-63" })))._tag).toBe("IssueRefused")
		})))
})

describe("issue tracker: cycles and projects", () => {
	it("moves a cycle's unfinished issues to the next, and leaves finished ones", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const before = yield* issues.list
			const open = before.filter((i) => i.values["cycle"] === "c24" && !["done", "canceled"].includes(String(i.values["status"])))
			const done = before.filter((i) => i.values["cycle"] === "c24" && i.values["status"] === "done")
			expect(yield* issues.rollover("c24", "c25")).toBe(open.length)
			const after = yield* issues.list
			expect(after.filter((i) => i.values["cycle"] === "c24").length).toBe(done.length + before.filter((i) => i.values["cycle"] === "c24" && i.values["status"] === "canceled").length)
			expect((yield* issues.get(open[0]!.id)).activity.at(-1)?.action).toBe("moved it to the next cycle")
		})))

	it("posts a project update, which becomes its health, and refuses an empty one", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.postUpdate({ project: "api", health: "atRisk", body: " Webhooks slip a week. " })
			const api = (yield* issues.workspace).projects.find((p) => p.id === "api")
			expect(api?.updates.at(-1)).toMatchObject({ health: "atRisk", body: "Webhooks slip a week.", author: "kwame" })
			expect((yield* Effect.flip(issues.postUpdate({ project: "api", health: "onTrack", body: "  " })))._tag).toBe("IssueRefused")
		})))

	it("measures a cycle day by day, and a project's progress", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const all = yield* issues.list
			const { cycles } = yield* issues.workspace
			const c24 = cycles[0]!
			const now = `${c24.start.slice(0, 10)}T12:00:00.000Z`
			const days = burnUp(c24, all, `${c24.end}T12:00:00.000Z`, S)
			expect(days.length).toBe(14)
			// scope never shrinks below what's completed, and completed never shrinks
			for (let i = 1; i < days.length; i++) expect(days[i]!.completed).toBeGreaterThanOrEqual(days[i - 1]!.completed)
			expect(days.at(-1)!.completed).toBe(cycleTotals(c24, all, S).completed)
			expect(cycleState(c24, now)).toBe("current")
			expect(cycleState(cycles[1]!, now)).toBe("upcoming")
			expect(weekdaysLeft(c24, `${c24.end}T09:00:00.000Z`)).toBeLessThanOrEqual(1)
			const progress = projectProgress("checkout", all, S)
			expect(progress.issues).toBeGreaterThan(0)
			expect(progress.share).toBeGreaterThanOrEqual(0)
			expect(progress.share).toBeLessThanOrEqual(1)
		})))

	it("rolls an initiative's health up from its projects: the worst sets it", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const { projects, initiatives } = yield* issues.workspace
			const [anywhere, partners, selfServe] = ["anywhere", "partners", "self-serve"].map((id) => initiatives.find((i) => i.id === id))
			// checkout is at risk, offline on track
			const rollUp = initiativeHealth(anywhere!, projects)
			expect(rollUp).toMatchObject({ health: "atRisk", onTrack: 1, atRisk: 1, offTrack: 0, quiet: 0 })
			expect(healthCounts(rollUp)).toBe("1 on track, 1 at risk")
			expect(initiativeHealth(partners!, projects).health).toBe("onTrack")
			expect(initiativeHealth(selfServe!, projects).health).toBeUndefined()
			expect(healthCounts(initiativeHealth(selfServe!, projects))).toBe("1 without an update")
			expect(initiativeOf("offline", initiatives)?.id).toBe("anywhere")
			const all = yield* issues.list
			const both = initiativeProgress(anywhere!, all, S)
			expect(both.issues).toBe(projectProgress("checkout", all, S).issues + projectProgress("offline", all, S).issues)
			expect(initiativeProgress(selfServe!, all, S)).toEqual({ issues: 0, done: 0, share: 0 })
		})))

	it("rolls a parent initiative up from the ones under it", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const { projects, initiatives } = yield* issues.workspace
			const growth = initiatives.find((i) => i.id === "growth")!
			expect(childInitiatives("growth", initiatives).map((i) => i.id)).toEqual(["anywhere", "self-serve"])
			expect(initiativeProjectIds(growth, initiatives)).toEqual(["checkout", "offline", "onboarding"])
			expect(initiativeHealth(growth, projects, initiatives).health).toBe("atRisk")
			expect(initiativeTree(initiatives).map((x) => `${x.depth}:${x.initiative.id}`)).toEqual(["0:growth", "1:anywhere", "1:self-serve", "0:partners"])
			// a parent can't go under one of its own
			expect(parentProblem(initiatives, "growth", "anywhere")).toMatch(/part of this initiative/)
			expect(parentProblem(initiatives, "growth", "growth")).toMatch(/part of this initiative/)
			expect(parentProblem(initiatives, "partners", "growth")).toBeUndefined()
		})))

	it("posts an initiative update, reacts to it, and moves an initiative under another", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const refused = yield* Effect.flip(issues.changeInitiative("partners", { _tag: "Post", health: "onTrack", body: "  " }))
			expect(refused.reason).toMatch(/Say how/)
			yield* issues.changeInitiative("partners", { _tag: "Post", health: "atRisk", body: "Webhooks slip a week." })
			let partners = (yield* issues.workspace).initiatives.find((i) => i.id === "partners")!
			const posted = partners.updates!.at(-1)!
			expect(posted).toMatchObject({ health: "atRisk", body: "Webhooks slip a week.", author: "kwame" })
			yield* issues.changeInitiative("partners", { _tag: "React", update: posted.id, emoji: "👍", on: true })
			partners = (yield* issues.workspace).initiatives.find((i) => i.id === "partners")!
			expect(partners.updates!.at(-1)!.reactions).toEqual([{ emoji: "👍", count: 1, mine: true, names: ["Kwame Asare"] }])
			yield* issues.changeInitiative("partners", { _tag: "Parent", parent: "growth" })
			expect((yield* issues.workspace).initiatives.find((i) => i.id === "partners")!.parent).toBe("growth")
			const loop = yield* Effect.flip(issues.changeInitiative("growth", { _tag: "Parent", parent: "partners" }))
			expect(loop.reason).toMatch(/part of this initiative/)
		})))
})

describe("issue tracker: delegating to the agent", () => {
	it("plays the agent's session step by step, with the person's messages in among its steps", () => {
		const run = { session: "r", startedAt: 0, said: [{ at: STEP_MS * 1.5, body: "Keep the old API" }], stoppedAt: null, pull: 400 }
		expect(sessionAt("WEB-1", run, 0).status).toBe("queued")
		const midway = sessionAt("WEB-1", run, STEP_MS * 3)
		expect(midway).toMatchObject({ status: "running", now: "Changing the code" })
		expect(midway.steps.map((s) => s.title)).toEqual(["Read WEB-1 and its comments", "Keep the old API", "Found where it happens", "Wrote a failing test"])
		expect(midway.plan.map((p) => p.status)).toEqual(["done", "in-progress", "not-started"])
		const done = sessionAt("WEB-1", run, STEP_MS * 10)
		expect(done).toMatchObject({ status: "succeeded", answer: expect.stringContaining("#400") })
		expect(done.plan.every((p) => p.status === "done")).toBe(true)
		expect(sessionAt("WEB-1", { ...run, stoppedAt: STEP_MS * 2 }, STEP_MS * 10)).toMatchObject({ status: "stopped", steps: expect.any(Array) })
	})

	it("delegates once at a time, takes messages while it works, and stops it", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			expect(yield* issues.agentWork("WEB-41")).toBeNull()
			yield* issues.delegate("WEB-41")
			expect((yield* issues.agentWork("WEB-41"))?.status).toMatch(/^(queued|running)$/u)
			expect(yield* Effect.flip(issues.delegate("WEB-41"))).toMatchObject({ reason: "Scout is already working on WEB-41." })
			yield* issues.promptAgent("WEB-41", "Keep the old API")
			yield* issues.stopAgent("WEB-41")
			expect((yield* issues.agentWork("WEB-41"))?.status).toBe("stopped")
			expect((yield* Effect.flip(issues.promptAgent("WEB-41", "More"))).reason).toBe("Scout has finished. Delegate again to give it more.")
			expect((yield* issues.get("WEB-41")).activity.at(-1)).toMatchObject({ action: "stopped", to: { label: "Scout" } })
			// WEB-40 was handed over as the workspace opened
			expect(yield* issues.agentWork("WEB-40")).not.toBeNull()
		})))
})

describe("issue tracker: comments", () => {
	it("subscribes whoever a comment mentions, and takes reactions", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const comment = yield* issues.comment({ issue: "WEB-41", thread: null, body: "@Priya Das can you look?", mentions: ["priya", "nobody"] })
			const after = yield* issues.get("WEB-41")
			expect(after.issue.values["subscribers"]).toContain("priya")
			expect(after.issue.values["subscribers"]).not.toContain("nobody")
			yield* issues.reactToComment("WEB-41", comment.id, "👍", true)
			const reacted = (yield* issues.get("WEB-41")).threads.flatMap((t) => t.comments).find((c) => c.id === comment.id)
			expect(reacted?.reactions).toEqual([expect.objectContaining({ emoji: "👍", count: 1, mine: true })])
			yield* issues.reactToComment("WEB-41", comment.id, "👍", false)
			expect((yield* issues.get("WEB-41")).threads.flatMap((t) => t.comments).find((c) => c.id === comment.id)?.reactions ?? []).toEqual([])
		})))
})

describe("issue tracker: live events", () => {
	it("pushes a mentioned teammate's reply and its notification", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const heard = yield* Effect.forkChild(Stream.runCollect(Stream.take(issues.events, 2)))
			yield* Effect.yieldNow
			const comment = yield* issues.comment({ issue: "WEB-41", thread: null, body: "@Priya Das can you look?", mentions: ["priya"] })
			expect(Array.from(yield* Fiber.join(heard)).map((e) => e._tag)).toEqual(["Commented", "Notified"])
			const thread = (yield* issues.get("WEB-41")).threads.find((t) => t.comments.some((c) => c.id === comment.id))!
			expect(thread.comments.at(-1)).toMatchObject({ actor: { id: "priya" }, mine: false })
			expect((yield* issues.notifications)[0]).toMatchObject({ issue: "WEB-41", actor: "priya", read: false })
		})), 10_000)
})

describe("issue tracker: SLA", () => {
	it("starts a clock for urgent and high issues, keeps its start through a priority change, and stops when done", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const created = yield* issues.create({ title: "Checkout is down", values: { priority: "urgent", estimate: "1" } })
			const urgent = slaOf(created, S)!
			expect(Date.parse(urgent.due) - Date.parse(urgent.start)).toBe(24 * 3_600_000)
			const high = slaOf(yield* issues.update({ id: created.id, key: "priority", value: "high" }), S)!
			expect(high.start).toBe(urgent.start)
			expect(high.due).toBe(slaDue(urgent.start, { amount: 3, unit: "businessDays" }))
			expect(slaOf(yield* issues.update({ id: created.id, key: "priority", value: "low" }), S)).toBeNull()
			yield* issues.update({ id: created.id, key: "priority", value: "urgent" })
			const done = slaOf(yield* issues.update({ id: created.id, key: "status", value: "done" }), S)!
			expect(slaStage(done, done.metAt!)).toBe("met")
			// the sample's open urgent and high issues stand at more than one stage
			const now = new Date(yield* sampleClock).toISOString()
			const stages = new Set((yield* issues.list).flatMap((i) => { const c = slaOf(i, S); return c === null || c.metAt != null ? [] : [slaStage(c, now)] }))
			expect(stages.size).toBeGreaterThan(1)
		})))

	it("follows the team's rules: a new rule times new issues, and a cleared one gives none", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeSla("web", "medium", { amount: 2, unit: "days" })
			yield* issues.changeSla("web", "urgent", null)
			const medium = slaOf(yield* issues.create({ title: "Slow search", values: { priority: "medium" } }), S)!
			expect(Date.parse(medium.due) - Date.parse(medium.start)).toBe(2 * 86_400_000)
			expect(slaOf(yield* issues.create({ title: "Outage", values: { priority: "urgent" } }), S)).toBeNull()
			expect((yield* issues.workspace).slaRules["web"]).toEqual({ high: { amount: 3, unit: "businessDays" }, medium: { amount: 2, unit: "days" } })
			// another team keeps its own rules
			expect(slaOf(yield* issues.create({ title: "Outage", values: { team: "plat", priority: "urgent" } }), S)).not.toBeNull()
			expect(slaOf(yield* issues.create({ title: "Slow build", values: { team: "plat", priority: "medium" } }), S)).toBeNull()
			const refused = yield* Effect.flip(issues.changeSla("web", "someday", { amount: 1, unit: "days" }))
			expect(refused.reason).toBe("That priority doesn’t exist.")
			expect((yield* Effect.flip(issues.changeSla("ops", "urgent", null))).reason).toBe("That team doesn’t exist.")
			expect([slaLabel(undefined), slaLabel({ amount: 3, unit: "businessDays" }), slaLabel({ amount: 1, unit: "days" })]).toEqual(["No SLA", "3 business days", "1 day"])
		})))
})

describe("issue tracker: templates", () => {
	it("saves, renames and removes a template, and refuses a nameless or twin one", () => {
		const added = changeTemplates(defaultTemplates, { _tag: "Save", id: null, name: " Spike ", title: "", description: "", team: null, status: null, priority: null, assignee: null, estimate: null, labels: [] }, "t1")
		expect("templates" in added && added.templates.at(-1)).toMatchObject({ id: "t1", name: "Spike" })
		expect(changeTemplates(defaultTemplates, { _tag: "Save", id: null, name: "bug report", title: "", description: "", team: null, status: null, priority: null, assignee: null, estimate: null, labels: [] }, "t2"))
			.toEqual({ problem: "There's already a template called Bug report." })
		expect(changeTemplates(defaultTemplates, { _tag: "Save", id: "bug", name: "  ", title: "", description: "", team: null, status: null, priority: null, assignee: null, estimate: null, labels: [] }, "t3")).toEqual({ problem: "Name the template." })
		const removed = changeTemplates(defaultTemplates, { _tag: "Remove", id: "bug" }, "t4")
		expect("templates" in removed && removed.templates.map((t) => t.id)).toEqual(["feature", "incident"])
	})

	it("fills what's untouched, and swaps one template's priority and labels for another's", () => {
		const [bug, feature] = defaultTemplates as [typeof defaultTemplates[number], typeof defaultTemplates[number]]
		const first = applyTemplate({ title: "", description: "", values: { labels: ["design"] } }, undefined, bug)
		expect(first).toMatchObject({ description: bug.description, values: { priority: "high", labels: ["design", "bug"] } })
		// a typed title stays; the description no one touched follows the template
		const second = applyTemplate({ ...first, title: "Login loops" }, bug, feature)
		expect(second).toMatchObject({ title: "Login loops", description: feature.description, values: { priority: null, labels: ["design", "feature"] } })
		// a description someone wrote stays when the template goes
		expect(applyTemplate({ ...second, description: "Mine" }, feature, undefined).description).toBe("Mine")
	})

	it("sets status, assignee and estimate, and offers a team's own templates first", () => {
		const incident = defaultTemplates.find((t) => t.id === "incident")!
		const applied = applyTemplate({ title: "", description: "", values: { assignee: null } }, undefined, incident)
		expect(applied.values).toMatchObject({ status: "todo", assignee: "noor", estimate: "2", priority: "urgent" })
		// a person's pick since the template stays when it goes; what it set and nobody changed clears
		expect(applyTemplate({ ...applied, values: { ...applied.values, assignee: "kwame" } }, incident, undefined).values).toMatchObject({ status: null, assignee: "kwame", estimate: null })
		expect(templatesFor(defaultTemplates, "plat").map((t) => t.id)).toEqual(["incident", "bug", "feature"])
		expect(templatesFor(defaultTemplates, "web").map((t) => t.id)).toEqual(["bug", "feature"])
		// the same name can live in two teams, not beside everyone's
		const spike = { _tag: "Save", id: null, name: "Spike", title: "", description: "", team: "web", status: null, priority: null, assignee: null, estimate: null, labels: [] } as const
		const once = changeTemplates(defaultTemplates, spike, "t1")
		expect("templates" in once && "templates" in changeTemplates(once.templates, { ...spike, team: "mob" }, "t2")).toBe(true)
		expect(changeTemplates(defaultTemplates, { ...spike, name: "Incident follow-up", team: "plat" }, "t3")).toEqual({ problem: "There's already a template called Incident follow-up." })
	})

	it("serves the templates, and saves one through the service", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeTemplates({ _tag: "Save", id: null, name: "Spike", title: "Spike: ", description: "", team: null, status: null, priority: "low", assignee: null, estimate: null, labels: [] })
			expect((yield* issues.workspace).templates.map((t) => t.name)).toEqual(["Bug report", "Feature request", "Incident follow-up", "Spike"])
		})))
})

describe("issue tracker: links", () => {
	it("attaches a link once, records it, and removes it", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			expect((yield* issues.get("WEB-40")).links.length).toBe(2)
			yield* issues.attachLink("WEB-41", { url: "https://code.example/northwind/web/pull/490", title: "" })
			const after = yield* issues.get("WEB-41")
			expect(after.links).toEqual([expect.objectContaining({ url: "https://code.example/northwind/web/pull/490" })])
			expect(after.activity.at(-1)?.action).toBe("linked code.example/northwind/web/pull/490")
			expect(yield* Effect.flip(issues.attachLink("WEB-41", { url: "https://code.example/northwind/web/pull/490", title: "Again" }))).toMatchObject({ reason: "That link is already on WEB-41." })
			expect(yield* Effect.flip(issues.attachLink("WEB-41", { url: "javascript:alert(1)", title: "" }))).toMatchObject({ reason: "That isn’t a web address." })
			yield* issues.detachLink("WEB-41", after.links[0]!.id)
			expect((yield* issues.get("WEB-41")).links).toEqual([])
		})))
})

describe("issue tracker: triage suggestions", () => {
	it("suggests values for issues in triage, never over a person's, and spots a duplicate", () => {
		expect(likeness("Webhook retries flood our endpoint", "Retry webhooks with exponential backoff")).toBeGreaterThanOrEqual(0.5)
		return run(Effect.gen(function* () {
			const all = yield* (yield* Issues).suggestions
			expect(all.length).toBeGreaterThan(0)
			expect(all.every((s) => s.status === "pending" && s.reason !== "")).toBe(true)
			expect(all.find((s) => s.key === "duplicateOf")).toMatchObject({ issue: "PLT-63", value: { value: "PLT-44" } })
		}))
	})

	it("applies an accepted value, merges an accepted duplicate, and refuses an answered one", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const all = yield* issues.suggestions
			const label = all.find((s) => s.key === "labels")!
			yield* issues.decideSuggestion(label.id, { accept: true, value: "bug" })
			expect((yield* issues.get(label.issue)).issue.values["labels"]).toContain("bug")
			expect((yield* issues.suggestions).find((s) => s.id === label.id)?.status).toBe("accepted")
			expect((yield* Effect.flip(issues.decideSuggestion(label.id, { accept: false, value: "" }))).reason).toBe("This suggestion no longer applies.")
			const dup = all.find((s) => s.key === "duplicateOf")!
			yield* issues.decideSuggestion(dup.id, { accept: true, value: dup.value.value })
			expect((yield* issues.get(dup.issue)).issue.values).toMatchObject({ status: "canceled", duplicateOf: dup.value.value })
			// a closed issue has nothing left to suggest
			expect((yield* issues.suggestions).filter((s) => s.issue === dup.issue)).toEqual([])
		})))
})

describe("issue tracker: inbox", () => {
	it("marks read, snoozes, wakes and clears notifications", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const [first] = yield* issues.notifications
			yield* issues.markRead([first!.id], true)
			yield* issues.snooze(first!.id, "2030-01-01T09:00:00.000Z")
			let found = (yield* issues.notifications).find((n) => n.id === first!.id)
			expect(found).toMatchObject({ read: true, snoozedUntil: "2030-01-01T09:00:00.000Z" })
			yield* issues.snooze(first!.id, null)
			found = (yield* issues.notifications).find((n) => n.id === first!.id)
			expect(found?.snoozedUntil).toBeUndefined()
			yield* issues.archive(first!.id)
			expect((yield* issues.notifications).some((n) => n.id === first!.id)).toBe(false)
		})))
})

describe("issue tracker: views", () => {
	it("orders a sub-grouped view by group, then sub-group", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const all = scopeIssues(yield* issues.list, { _tag: "Team", team: "web" }, S)
			expect(all.every((i) => i.values["team"] === "web" && i.values["status"] !== "triage")).toBe(true)
			const fields = issueFieldsFor(yield* issues.workspace, all)
			const order = viewOrder(all, defaultView("list", { groupBy: "status", subGroupBy: "priority" }), fields)
			const statuses = order.map((i) => String(i.values["status"]))
			// each status is one run of rows
			expect(new Set(statuses).size).toBe(statuses.filter((s, i) => s !== statuses[i - 1]).length)
		})))

	it("adds to a relation list without repeats, and sets a single relation", () => {
		const issue = { id: "WEB-1", title: "x", values: { blocks: ["WEB-2"] } }
		expect(relatedValue(issue, "blocks", "WEB-3")).toEqual(["WEB-2", "WEB-3"])
		expect(relatedValue(issue, "blocks", "WEB-2")).toEqual(["WEB-2"])
		expect(relatedValue(issue, "parent", "WEB-9")).toBe("WEB-9")
	})
})

describe("sample times", () => {
	it("move to when the service starts, keeping their distance from the sample's now", () => {
		const time = sampleTimeAt(Date.parse("2027-03-10T09:00:00.000Z"))
		expect(time.instant("2026-11-30T13:30:00.000Z")).toBe("2027-03-10T08:45:00.000Z")
		expect(time.day("2026-12-04")).toBe("2027-03-14")
	})
})

describe("issue tracker: routes", () => {
	it("prints and parses every screen", () => {
		expect(IssueTrackerRoute.print(IssueTrackerRoute.Issues())).toBe("/")
		expect(IssueTrackerRoute.print(IssueTrackerRoute.Triage())).toBe("/triage")
		expect(IssueTrackerRoute.print(IssueTrackerRoute.Cycle({ params: { id: "c24" } }))).toBe("/cycles/c24")
		expect(IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id: "api" } }))).toBe("/projects/api")
		expect(IssueTrackerRoute.print(viewRoute({ _tag: "Team", team: "web" }, "board", "all"))).toBe("/teams/web/views/board")
		expect(IssueTrackerRoute.print(viewRoute({ _tag: "Mine" }, "my-assigned", "my-assigned"))).toBe("/my-issues")
		const parsed = IssueTrackerRoute.parse("/issues/WEB-42")
		expect(parsed._tag === "Some" && parsed.value._tag).toBe("Issue")
		const unknown = IssueTrackerRoute.parse("/nowhere/at/all")
		expect(unknown._tag === "Some" && unknown.value._tag).toBe("NotFound")
	})
})

describe("issue tracker: command ids", () => {
	it("decode to the command they were made from, and a page of choices to nothing", () => {
		const issue = { id: "WEB-1", title: "One", values: { status: "todo", labels: ["bug"] } }
		const other = { id: "WEB-2", title: "Two", values: {} }
		const fields = issueFieldsFor({ ...emptyWorkspace, states: S }, [issue, other])
		const commands = [...issueCommands(issue, fields, [issue, other]), ...navigationCommands([issue], [], undefined, "2026-01-01")]
		const decoded = commands.map((c) => commandOf(c.id))
		expect(decoded).toContainEqual({ _tag: "create" })
		expect(decoded).toContainEqual({ _tag: "go", route: IssueTrackerRoute.Issue({ params: { id: "WEB-1" } }) })
		expect(decoded).toContainEqual({ _tag: "set", key: "status", value: "todo" })
		expect(decoded).toContainEqual({ _tag: "relate", key: "blocks", target: "WEB-2" })
		expect(commandOf("field|status")).toBeUndefined()
	})
})

describe("issue tracker: taking back relations and archiving", () => {
	it("offers each relation held to remove, Remove duplicate, and Archive on a finished issue", () => {
		const issue = { id: "WEB-1", title: "One", values: { status: "done", blocks: ["WEB-2"], related: ["WEB-3"], duplicateOf: "WEB-4" } }
		const others = [{ id: "WEB-2", title: "Two", values: {} }, { id: "WEB-3", title: "Three", values: {} }, { id: "WEB-4", title: "Four", values: {} }]
		const fields = issueFieldsFor({ ...emptyWorkspace, states: S }, [issue, ...others])
		const commands = issueCommands(issue, fields, [issue, ...others], "archive")
		const decoded = commands.map((c) => commandOf(c.id))
		expect(commands.find((c) => c.id === "relation|remove")?.label).toBe("Remove relation…")
		expect(commands.filter((c) => c.parent === "relation|remove").map((c) => c.label)).toEqual(["Blocks Two", "Related to Three"])
		expect(decoded).toContainEqual({ _tag: "unrelate", key: "duplicateOf", target: "WEB-4" })
		expect(decoded).toContainEqual({ _tag: "archive", on: true })
		expect(issueCommands({ ...issue, values: { status: "todo" } }, fields, others).some((c) => c.id === "relation|remove")).toBe(false)
		expect(unrelatedValue(issue, "blocks", "WEB-2")).toEqual([])
		expect(unrelatedValue(issue, "duplicateOf", "WEB-4")).toBeNull()
		expect(editSaid({ item: "WEB-1", key: "blocks", before: ["WEB-2", "WEB-5"], after: ["WEB-5"] })).toBe("WEB-1: no longer blocking WEB-2")
		expect(editSaid({ item: "WEB-1", key: "archivedAt", before: null, after: "2026-01-01" })).toBe("Archived WEB-1")
		expect(editSaid({ item: "WEB-1", key: "priority", before: 1, after: 2 })).toBeUndefined()
		expect(commandOf(commandId({ _tag: "archive", on: false }))).toEqual({ _tag: "archive", on: false })
		const undo = { item: "WEB-1", key: "blocks", value: ["WEB-2", "WEB-5"] }
		expect(undoOf(undoToastId(undo))).toEqual(undo)
		expect(undoOf("created:WEB-1")).toBeUndefined()
	})

	it("archives only a finished issue, takes it out of the list, and brings it back", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const all = yield* issues.list
			const open = all.find((i) => i.values["status"] === "todo")!
			expect(yield* Effect.flip(issues.update({ id: open.id, key: "archivedAt", value: "2026-01-01T00:00:00.000Z" }))).toMatchObject({ reason: `Finish or cancel ${open.id} before archiving it.` })
			const done = all.find((i) => i.values["status"] === "done")!
			yield* issues.update({ id: done.id, key: "archivedAt", value: "2026-01-01T00:00:00.000Z" })
			expect((yield* issues.list).some((i) => i.id === done.id)).toBe(false)
			expect((yield* issues.get(done.id)).issue.values["archivedAt"]).toBe("2026-01-01T00:00:00.000Z")
			yield* issues.update({ id: done.id, key: "archivedAt", value: null })
			expect((yield* issues.list).some((i) => i.id === done.id)).toBe(true)
		})))

	it("takes a blocking relation back from both sides", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const [a, b] = (yield* issues.list).slice(0, 2)
			yield* issues.update({ id: a!.id, key: "blocks", value: [b!.id] })
			expect((yield* issues.get(b!.id)).issue.values["blockedBy"]).toContain(a!.id)
			yield* issues.update({ id: a!.id, key: "blocks", value: [] })
			expect((yield* issues.get(b!.id)).issue.values["blockedBy"] ?? []).not.toContain(a!.id)
		})))
})

describe("issue tracker: values read by name", () => {
	it("are typed by their Schema, and none when they don't match it", () => {
		expect(issueValues({ values: { status: "todo", team: "web", subscribers: ["ana"], points: 3 } })).toEqual({ status: "todo", team: "web", subscribers: ["ana"] })
		expect(issueValues({ values: { status: 3 } })).toEqual({})
	})
})

describe("issue tracker: pull requests", () => {
	it("merges only what's ready, re-runs a failed check, and closes the issue with its last pull request", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const pr = () => Effect.map(issues.get("WEB-40"), (d) => d.pullRequests[0]!)
			expect(yield* Effect.flip(issues.mergePullRequest("WEB-40", "pr-482"))).toMatchObject({ reason: "Required checks must pass first." })
			yield* issues.rerunCheck("WEB-40", "pr-482", "Unit tests")
			expect((yield* pr()).checks.every((c) => c.status === "passed")).toBe(true)
			yield* issues.mergePullRequest("WEB-40", "pr-482")
			const after = yield* issues.get("WEB-40")
			expect(after.pullRequests[0]!.state).toBe("merged")
			expect(after.issue.values["status"]).toBe("done")
			expect(after.activity.map((a) => a.action)).toContain("merged #482")
			expect(yield* Effect.flip(issues.mergePullRequest("PLT-44", "pr-1207"))).toMatchObject({ reason: "It needs an approving review." })
		})))
})

describe("issue tracker: discussion summary", () => {
	it("summarizes the open threads with citations, and refuses an issue with no discussion", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const withComments = (yield* issues.list).find((i) => i.id === "PLT-44")!
			yield* issues.summarize(withComments.id)
			const { summary, threads } = yield* issues.get(withComments.id)
			expect(summary).not.toBeNull()
			expect(summary!.comments).toBe(threads.reduce((n, t) => n + t.comments.length, 0))
			expect(summary!.sources.length).toBeGreaterThan(0)
			expect(summary!.text).toContain("[1]")
			const quiet = (yield* issues.list).find((i) => i.id === "WEB-41")!
			if ((yield* issues.get(quiet.id)).threads.length === 0) {
				expect(yield* Effect.flip(issues.summarize(quiet.id))).toMatchObject({ reason: "There’s no discussion to summarize yet." })
			}
		})))
})

describe("issue tracker: search", () => {
	it("finds issues by title, then description, then comments, with the words around the match", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const hits = yield* issues.search("retry-after")
			expect(hits.map((h) => h.issue)).toContain("PLT-44")
			const plt = hits.find((h) => h.issue === "PLT-44")!
			expect(plt.snippet.toLowerCase()).toContain("retry-after")
			expect(yield* issues.search("x")).toEqual([])
			const where = (yield* issues.search("the")).map((h) => h.where)
			expect(where).toEqual([...where].sort((a, b) => ["title", "description", "comment"].indexOf(a) - ["title", "description", "comment"].indexOf(b)))
		})))

	it("puts hits first and lets a hit replace the page's command for the same issue", () => {
		const page = [{ id: "a", label: "Go to Inbox" }, { id: "open-1", label: "Fix the thing" }]
		const hit = hitCommand({ issue: "WEB-1", title: "Fix the thing", where: "comment", snippet: "…" }, "open-1", "parser")
		expect(withHits(page, [hit]).map((c) => c.id)).toEqual(["open-1", "a"])
		expect(hit).toMatchObject({ group: "Search results", hint: "WEB-1 · in a comment", keywords: ["parser", "WEB-1"] })
	})

	it("the search page narrows hits by status, team and assignee, and lists by scopes alone", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const all = yield* issues.list
			expect(searchWords("retry-after is:todo")).toBe("retry-after")
			expect(searchWords("is:todo x")).toBeUndefined()
			const hits = yield* issues.search("the")
			const plat = searchResults("the team:plt", hits, all, W)
			expect(plat.length).toBeGreaterThan(0)
			expect(plat.every((r) => issueValues(all.find((i) => i.id === r.id)!).team === "plat")).toBe(true)
			const mine = searchResults("assignee:me is:todo", [], all, W)
			expect(mine.length).toBeGreaterThan(0)
			expect(mine.map((r) => r.id).sort()).toEqual(all.filter((i) => i.values["assignee"] === "kwame" && issueValues(i).status === "todo").map((i) => i.id).sort())
			expect(mine[0]).toMatchObject({ href: `/issues/${mine[0]!.id}`, glyph: { _tag: "Ring" } })
			const [comment] = searchResults("parser", [{ issue: all[0]!.id, title: all[0]!.title, where: "comment", snippet: "…the parser…" }], all, W)
			expect(comment).toMatchObject({ snippet: "…the parser…", meta: "In a comment" })
			expect(searchResults("x", hits, all, W)).toEqual([])
		})))

	it("numbers a new team's issues with its key, and offers it to team:, unless archived", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeSettings({ _tag: "CreateTeam", name: "Quality" })
			const workspace = yield* issues.workspace
			const quality = workspace.teams.find((t) => t.name === "Quality")!
			expect(quality.key).toBe("QUA")
			const made = yield* issues.create({ title: "Flaky login test", values: { team: quality.id } })
			expect(made.id).toBe("QUA-1")
			expect(searchScopes(workspace).find((s) => s.token === "team:")?.values).toContainEqual({ value: "qua", label: "Quality" })
			expect(searchResults("team:qua", [], yield* issues.list, workspace).map((r) => r.id)).toEqual(["QUA-1"])
			yield* issues.changeSettings({ _tag: "ArchiveTeam", team: quality.id, archived: true })
			expect(searchScopes(yield* issues.workspace).find((s) => s.token === "team:")?.values.map((v) => v.value)).not.toContain("qua")
		})))
})

describe("issue tracker: projects", () => {
	it("creates a project by the rules, edits it, and trashes and restores it", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const { projects } = yield* issues.workspace
			const checkout = projects.find((p) => p.id === "checkout")!
			const draft = blankProject("kwame", "web", "2026-12-01")
			expect(draft).toMatchObject({ status: "planned", lead: "kwame", teams: ["web"], start: "2026-12-01", target: "2027-01-12" })
			expect(projectProblem(draft, projects, null)).toBe("Give the project a name.")
			expect(projectProblem({ ...draft, name: " checkout REDESIGN " }, projects, null)).toBe("There's already a project called Checkout redesign.")
			expect(projectProblem({ ...draft, name: "Search", teams: [] }, projects, null)).toBe("Pick at least one team.")
			expect(projectProblem({ ...draft, name: "Search", target: "2026-11-01" }, projects, null)).toBe("The target comes after the start.")
			expect(projectProblem(draftOf(checkout), projects, checkout.id)).toBeNull()
			const refused = yield* Effect.flip(issues.saveProject({ id: null, draft }))
			expect(refused.reason).toBe("Give the project a name.")
			const made = yield* issues.saveProject({ id: null, draft: { ...draft, name: "  Search  ", lead: "noor" } })
			expect(made).toMatchObject({ name: "Search", lead: "noor", members: ["noor"], milestones: [], updates: [] })
			const moved = yield* issues.saveProject({ id: made.id, draft: { ...draftOf(made), status: "started", lead: "ada" } })
			expect(moved).toMatchObject({ status: "started", lead: "ada", members: ["noor", "ada"] })
			yield* issues.trashProject({ id: made.id, trashed: true })
			expect((yield* issues.workspace).projects.some((p) => p.id === made.id)).toBe(false)
			// a name in the trash is free again
			expect(projectProblem({ ...draft, name: "Search" }, [{ ...made, trashed: true }], null)).toBeNull()
			yield* issues.trashProject({ id: made.id, trashed: false })
			expect((yield* issues.workspace).projects.find((p) => p.id === made.id)).toMatchObject({ name: "Search" })
		})))

	it("names project statuses within a kind, and labels projects", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const api = (yield* issues.workspace).projects.find((p) => p.id === "api")!
			expect(projectStatusName(api, (yield* issues.workspace).projectStatuses)).toBe("In review")
			expect((yield* Effect.flip(issues.defineProjectStatus({ name: " in REVIEW ", category: "started" }))).reason).toBe("There's already a status called In review.")
			const blocked = yield* issues.defineProjectStatus({ name: "Blocked", category: "paused" })
			// it sits with its kind, so menus and groups keep the kinds in order
			expect((yield* issues.workspace).projectStatuses.map((s) => s.name)).toEqual(["Planned", "In progress", "In review", "Paused", "Blocked", "Completed"])
			const label = yield* issues.addProjectLabel("Security")
			const saved = yield* issues.saveProject({ id: api.id, draft: { ...draftOf(api), statusId: blocked.id, status: "paused", labels: [label.id] } })
			expect(saved).toMatchObject({ status: "paused", statusId: blocked.id, labels: [label.id] })
			// a kind picked without a named status takes the kind's own
			expect(yield* issues.saveProject({ id: api.id, draft: { ...draftOf(saved), status: "completed" } })).toMatchObject({ status: "completed", statusId: "completed" })
			expect((yield* Effect.flip(issues.saveProject({ id: api.id, draft: { ...draftOf(saved), labels: ["gone"] } }))).reason).toBe("That label isn't available any more.")
		})))
})

describe("issue tracker: changing a cycle", () => {
	it("renames, moves an upcoming cycle's dates, starts and ends cycles by the rules", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const now = new Date(yield* sampleClock).toISOString()
			const today = now.slice(0, 10)
			const { cycles } = yield* issues.workspace
			const current = cycles.find((c) => cycleState(c, now) === "current")!
			const upcoming = cycles.find((c) => cycleState(c, now) === "upcoming")!
			const edit = (c: typeof current, over: Partial<{ name: string; start: string; end: string; capacity: number }>) =>
				({ _tag: "Edit" as const, name: c.name ?? "", start: c.start, end: c.end, capacity: c.capacity, ...over })
			expect(changeCycle(cycles, current.id, edit(current, { start: addDays(current.start, 1) }), now)).toEqual({ problem: "A running cycle keeps its start date." })
			expect(changeCycle(cycles, upcoming.id, edit(upcoming, { start: current.end }), now)).toMatchObject({ problem: expect.stringMatching(/overlap|after today/u) })
			expect(changeCycle(cycles, upcoming.id, edit(upcoming, { end: addDays(upcoming.start, -1) }), now)).toEqual({ problem: "The end comes after the start." })
			expect(changeCycle(cycles, upcoming.id, edit(upcoming, { capacity: 2.5 }), now)).toEqual({ problem: "Capacity is a whole number of points." })
			expect(changeCycle(cycles, upcoming.id, { _tag: "StartNow" }, now)).toMatchObject({ problem: `${cycleName(current)} is still running. End it first.` })
			expect(changeCycle(cycles, upcoming.id, { _tag: "EndToday" }, now)).toEqual({ problem: "This cycle hasn't started." })

			const renamed = yield* issues.changeCycle(upcoming.id, edit(upcoming, { name: " Holiday freeze ", capacity: 120 }))
			expect(cycleName(renamed)).toBe("Holiday freeze")
			expect(renamed.capacity).toBe(120)
			const ended = yield* issues.changeCycle(current.id, { _tag: "EndToday" })
			expect(ended.end).toBe(today)
			expect(capacityUse(10, 12)).toEqual({ over: true, text: "12 of 10 points, 2 over" })
		})))
})

describe("issue tracker: documents", () => {
	it("lists a project's documents newest edit first, creates, saves, discusses and trashes them", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const checkout = { _tag: "Project", project: "checkout" } as const
			const before = documentsIn(yield* issues.documents, checkout)
			expect(before.live.map((d) => d.id)).toEqual(["doc-checkout-spec", "doc-checkout-research"])
			expect(before.trashed.map((d) => d.id)).toEqual(["doc-checkout-old"])
			expect(documentsIn(yield* issues.documents, { _tag: "Issue", issue: "WEB-40" }).live).toHaveLength(1)
			expect((yield* Effect.flip(issues.createDocument({ home: checkout, title: "  " }))).reason).toBe("Give the document a title.")
			const id = yield* issues.createDocument({ home: checkout, title: " Launch plan " })
			expect(documentsIn(yield* issues.documents, checkout).live[0]).toMatchObject({ id, title: "Launch plan", updatedBy: "kwame" })
			yield* issues.saveDocument({ id, title: "Launch plan v2", icon: "🚀", blocks: [paragraph("b1", "Ship it")] })
			yield* issues.changeDocumentComment(id, { _tag: "Post", thread: null, body: "Looks good" })
			const saved = yield* issues.document(id)
			expect(saved).toMatchObject({ title: "Launch plan v2", icon: "🚀" })
			expect(saved.threads[0]?.comments[0]).toMatchObject({ body: "Looks good", mine: true })
			yield* issues.trashDocument({ id, trashed: true })
			expect((yield* Effect.flip(issues.saveDocument({ id, title: "x", icon: "", blocks: [] }))).reason).toBe("Restore the document to change it.")
			expect(documentsIn(yield* issues.documents, checkout).trashed.map((d) => d.id)).toContain(id)
			yield* issues.trashDocument({ id, trashed: false })
			expect((yield* issues.document(id)).trashed).toBe(false)
			expect(IssueTrackerRoute.print(IssueTrackerRoute.Document({ params: { id } }))).toBe(`/documents/${id}`)
		})))

	it("refuses a save made against a version someone else has since saved over", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const id = "doc-checkout-spec"
			const base = (yield* issues.document(id)).edits ?? 0
			// someone saves first; a save from the version both started at would undo theirs
			yield* issues.saveDocument({ id, title: "Checkout spec", icon: "", blocks: [paragraph("b1", "Theirs")], base })
			expect((yield* Effect.flip(issues.saveDocument({ id, title: "Checkout spec", icon: "", blocks: [paragraph("b1", "Mine")], base }))).reason).toBe(DOCUMENT_CHANGED)
			expect(changedSince(yield* issues.document(id), base)).toBe(true)
			// saved against the newest, it goes
			yield* issues.saveDocument({ id, title: "Checkout spec", icon: "", blocks: [paragraph("b1", "Mine")], base: base + 1 })
			expect((yield* issues.document(id)).edits).toBe(base + 2)
		})))
})

describe("issue tracker: insights", () => {
	it("adds up a team's weeks, cycle time and workload from its issues", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const all = yield* issues.list
			const { cycles } = yield* issues.workspace
			const now = new Date(yield* sampleClock).toISOString()
			const it = insightsOf(all, "web", { cycles, states: S }, now)
			const web = all.filter((i) => issueValues(i).team === "web")
			expect(it.weeks).toHaveLength(6)
			expect(it.weeks.at(-1)!.start).toBe(addDays(now, -6))
			// every closed point in the window lands in one week
			const closed = web.filter((i) => issueValues(i).status === "done" && typeof i.values["completedAt"] === "string" && (i.values["completedAt"] as string) >= it.weeks[0]!.start)
			expect(it.weeks.reduce((n, w) => n + w.issues, 0)).toBe(closed.length)
			expect(it.cycleTimes.reduce((n, b) => n + b.value, 0)).toBe(closed.length)
			expect(it.cycleTime).not.toBeNull()
			expect(it.open).toBe(it.workload.reduce((n, l) => n + l.issues, 0))
			expect(it.workload.map((l) => l.value)).toEqual([...it.workload.map((l) => l.value)].sort((a, b) => b - a))
			expect(it.cycle?.id).toBe(cycles.find((c) => cycleState(c, now) === "current")?.id)
			expect(daysToDone({ id: "x", values: { startedAt: "2026-11-02T10:00:00.000Z", completedAt: "2026-11-04T16:00:00.000Z" } } as never)).toBe(2.3)
		})))

	it("links to insights per team", () => {
		expect(IssueTrackerRoute.print(IssueTrackerRoute.Insights({ search: { team: "plat" } }))).toBe("/insights?team=plat")
	})
})

describe("issue tracker: customers and requests", () => {
	it("ties customers' requests to issues, and logs and removes one", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const data = yield* issues.customers
			expect(requestsOn("PLT-42", data).map((r) => r.customer.id)).toEqual(["halden", "orbit"])
			expect(demandFor("PLT-42", data)).toEqual({ customers: 2, revenue: 310_000 })
			// a customer asking twice counts once
			expect(demandFor("WEB-11", data).customers).toBe(2)
			const refused = yield* Effect.flip(issues.addRequest({ issue: "WEB-40", customer: "nook", body: "  " }))
			expect(refused.reason).toBe("Write what they asked for.")
			yield* issues.addRequest({ issue: "WEB-40", customer: "nook", body: "Please fix" })
			const after = yield* issues.customers
			const added = requestsOn("WEB-40", after)
			expect(added).toHaveLength(1)
			expect(customerSummary("nook", after, yield* issues.list, S).requests).toHaveLength(2)
			yield* issues.removeRequest(added[0]!.request.id)
			expect(requestsOn("WEB-40", yield* issues.customers)).toHaveLength(0)
			expect(requestProblem(null, "x")).toBe("Pick the customer who asked.")
		})))
})

describe("issue tracker: settings", () => {
	it("reads states by category, so a renamed or added state works like the old ones", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeWorkflow({ _tag: "Rename", state: "done", name: "Shipped" })
			yield* issues.changeWorkflow({ _tag: "Add", category: "started", name: "QA", color: "#a855f7" })
			const { states } = yield* issues.workspace
			const qa = states.find((s) => s.name === "QA")!
			expect(states.map((s) => s.name)).toEqual(["Triage", "Backlog", "Todo", "In Progress", "In Review", "QA", "Shipped", "Canceled"])
			const created = yield* issues.create({ title: "Through QA", values: { team: "web", estimate: "2" } })
			const started = yield* issues.update({ id: created.id, key: "status", value: qa.id })
			expect(started.values["startedAt"]).not.toBeNull()
			const refused = yield* Effect.flip(issues.create({ title: "Lost", values: { team: "web", status: "nowhere" } }))
			expect(refused.reason).toBe("That status isn’t in the workflow anymore.")
		})))

	it("moves a removed state's issues to the state picked, and keeps one state per category", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const before = (yield* issues.list).filter((i) => i.values["status"] === "review")
			expect(before.length).toBeGreaterThan(0)
			yield* issues.changeWorkflow({ _tag: "Remove", state: "review", into: "started" })
			const after = yield* issues.list
			expect(after.some((i) => i.values["status"] === "review")).toBe(false)
			for (const issue of before) expect(after.find((i) => i.id === issue.id)!.values["status"]).toBe("started")
			const page = yield* issues.get(before[0]!.id)
			expect(page.activity.at(-1)!.action).toBe("moved it to In Progress when In Review was removed")
			const last = yield* Effect.flip(issues.changeWorkflow({ _tag: "Remove", state: "started", into: "todo" }))
			expect(last.reason).toBe("Started needs at least one state.")
			expect((yield* Effect.flip(issues.changeWorkflow({ _tag: "Remove", state: "triage", into: "todo" }))).reason).toBe("Triage can't be removed.")
		})))

	it("keeps one Type label per issue, and takes a removed label off every issue", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const created = yield* issues.create({ title: "Labelled", values: { team: "web", labels: ["bug", "docs"] } })
			const swapped = yield* issues.update({ id: created.id, key: "labels", value: ["bug", "docs", "feature"] })
			expect(swapped.values["labels"]).toEqual(["docs", "feature"])
			yield* issues.changeLabels({ _tag: "Rename", label: "docs", name: "Documentation" })
			yield* issues.changeLabels({ _tag: "AddGroup", name: "Platform", exclusive: true })
			const { labels } = yield* issues.workspace
			expect(labels.labels.find((l) => l.id === "docs")!.name).toBe("Documentation")
			const platform = labels.groups.find((g) => g.name === "Platform")!
			yield* issues.changeLabels({ _tag: "Move", label: "docs", group: platform.id })
			yield* issues.changeLabels({ _tag: "Remove", label: "docs" })
			expect((yield* issues.list).some((i) => Array.isArray(i.values["labels"]) && i.values["labels"].includes("docs"))).toBe(false)
			expect((yield* Effect.flip(issues.changeLabels({ _tag: "Rename", label: "bug", name: "feature" }))).reason).toBe("There's already a label called Feature.")
		})))

	it("turns a spreadsheet row into an issue, leaving words it doesn't know for triage", () => {
		expect(importedIssue({ title: " Cache the index ", status: "in progress", priority: "URGENT", assignee: "jonas keller", labels: "Performance; bug, Nope", estimate: "5" }, "plat", S)).toEqual({
			title: "Cache the index",
			values: { team: "plat", status: "started", priority: "urgent", assignee: "jonas", labels: ["performance", "bug"], estimate: 5, source: "Import" },
		})
		const bare = importedIssue({ title: "Export", status: "Someday", assignee: "Someone new", estimate: "-1", team: "Mobile", description: "As CSV" }, "web", S)
		expect(bare.values).toMatchObject({ team: "mob", status: "triage", priority: null, assignee: null, labels: [], estimate: null })
		expect(bare.description).toBe("As CSV")
	})

	it("invites, keeps an owner, makes a key once and revokes it", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeSettings({ _tag: "Invite", email: " Mina2@Northstar.dev ", role: "member" })
			expect((yield* issues.settings).invitations.map((i) => i.email)).toContain("mina2@northstar.dev")
			const twice = yield* Effect.flip(issues.changeSettings({ _tag: "Invite", email: "noor@northstar.dev", role: "member" }))
			expect(twice.reason).toBe("noor@northstar.dev is already in the workspace.")
			const owner = yield* Effect.flip(issues.changeSettings({ _tag: "Role", person: "kwame", role: "admin" }))
			expect(owner.reason).toBe("The workspace needs an owner. Make someone else owner first.")
			const value = yield* issues.changeSettings({ _tag: "CreateKey", name: "Release script", access: "write", expires: "30" })
			const keys = (yield* issues.settings).keys
			const made = keys.find((k) => k.name === "Release script")!
			expect(value?.startsWith(made.prefix)).toBe(true)
			expect(made.expires).toBe("Expires in 30 days")
			yield* issues.changeSettings({ _tag: "RevokeKey", id: made.id })
			expect((yield* issues.settings).keys.some((k) => k.id === made.id)).toBe(false)
		})))

	it("the owner changes the workspace's look; anyone keeps their own", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeSettings({ _tag: "Appearance", appearance: { theme: "midnight", scheme: "dark", density: "compact" } })
			yield* issues.changeSettings({ _tag: "PersonalAppearance", personal: { scheme: "light", density: "workspace" } })
			const { appearance, personal } = yield* issues.settings
			expect(appearance.theme).toBe("midnight")
			expect(personal.scheme).toBe("light")
			yield* issues.changeSettings({ _tag: "Role", person: "elliot", role: "owner" })
			yield* issues.changeSettings({ _tag: "Role", person: "kwame", role: "member" })
			const refused = yield* Effect.flip(issues.changeSettings({ _tag: "Appearance", appearance: { ...appearance, theme: "paper" } }))
			expect(refused.reason).toBe("Only owners and admins can change the workspace's look.")
		})))

	it("an owner suspends and restores a member; a member can't change who's here", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeSettings({ _tag: "Suspend", person: "noor", suspended: true })
			expect((yield* issues.settings).members.find((m) => m.id === "noor")?.suspended).toBe(true)
			yield* issues.changeSettings({ _tag: "Suspend", person: "noor", suspended: false })
			expect((yield* issues.settings).members.find((m) => m.id === "noor")?.suspended).toBeUndefined()
			const self = yield* Effect.flip(issues.changeSettings({ _tag: "Suspend", person: "kwame", suspended: true }))
			expect(self.reason).toBe("You can't suspend yourself.")
			yield* issues.changeSettings({ _tag: "Role", person: "elliot", role: "owner" })
			yield* issues.changeSettings({ _tag: "Role", person: "kwame", role: "member" })
			const member = yield* Effect.flip(issues.changeSettings({ _tag: "Suspend", person: "noor", suspended: true }))
			expect(member.reason).toBe("Only owners and admins can change who's here.")
		})))

	it("shares a saved view with everyone, and makes it private again", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.shareView("urgent-bugs", true)
			expect((yield* issues.views).find((v) => v.id === "urgent-bugs")?.shared).toBe(true)
			yield* issues.shareView("urgent-bugs", false)
			expect((yield* issues.views).find((v) => v.id === "urgent-bugs")?.shared).toBeUndefined()
		})))

	it("an owner makes, renames and archives a team and picks who's in it; names stay unique", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeSettings({ _tag: "CreateTeam", name: "Design" })
			const made = (yield* issues.settings).teams.find((t) => t.name === "Design")!
			expect(made.members).toEqual(["kwame"])
			const taken = yield* Effect.flip(issues.changeSettings({ _tag: "RenameTeam", team: made.id, name: "web" }))
			expect(taken.reason).toBe("There's already a team called Web.")
			yield* issues.changeSettings({ _tag: "TeamMember", team: made.id, person: "noor", member: true })
			yield* issues.changeSettings({ _tag: "ArchiveTeam", team: "mob", archived: true })
			const after = (yield* issues.settings).teams
			expect(after.find((t) => t.id === made.id)?.members).toEqual(["kwame", "noor"])
			expect(after.find((t) => t.id === "mob")?.archived).toBe(true)
		})))
})

describe("issue tracker: AI activity", () => {
	it("puts back what the AI changed, but never over a person's newer edit", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const first = yield* issues.aiActivity
			const assigned = first.runs.find((r) => r.feature === "ask")!
			expect(assigned.changes.map((c) => c.stage)).toEqual(["applied", "applied", "edited"])
			// a person edits one of them: it stays theirs
			const edited = assigned.changes[0]!
			yield* issues.update({ id: edited.issue, key: "assignee", value: "kwame" })
			const second = (yield* issues.aiActivity).runs.find((r) => r.id === assigned.id)!
			expect(second.changes[0]?.stage).toBe("edited")
			expect(yield* issues.revertAi({ run: assigned.id, change: null })).toBe("Put back 1. 1 edited since stays.")
			const after = (yield* issues.aiActivity).runs.find((r) => r.id === assigned.id)!
			expect(after.changes.map((c) => c.stage)).toEqual(["edited", "reverted", "edited"])
			expect((yield* issues.get(assigned.changes[1]!.issue)).issue.values["assignee"] ?? null).toBeNull()
			expect((yield* Effect.flip(issues.revertAi({ run: assigned.id, change: null }))).reason).toBe("Nothing here can be put back.")
		})))

	it("runs a held write once approved, as a run of its own that can be put back", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const held = (yield* issues.aiActivity).held[0]!
			expect(held.stage).toBe("waiting")
			expect(yield* issues.answerHeld({ id: held.id, approve: true })).toBe(`Approved. It changed ${held.issues.length} issues.`)
			expect((yield* Effect.flip(issues.answerHeld({ id: held.id, approve: false }))).reason).toBe("That write was already answered.")
			for (const id of held.issues) expect((yield* issues.get(id)).issue.values["status"]).toBe("canceled")
			const made = (yield* issues.aiActivity).runs.find((r) => r.summary === held.summary)!
			expect(made.changes).toHaveLength(held.issues.length)
			yield* issues.revertAi({ run: made.id, change: made.changes[0]!.id })
			expect((yield* issues.get(made.changes[0]!.issue)).issue.values["status"]).toBe("backlog")
		})))

	it("keeps a thumbs up or down on a run, and takes it back", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.rateAi({ run: "ai-r2", rating: "down" })
			expect((yield* issues.aiActivity).runs.find((r) => r.id === "ai-r2")?.rating).toBe("down")
			yield* issues.rateAi({ run: "ai-r2", rating: null })
			expect((yield* issues.aiActivity).runs.find((r) => r.id === "ai-r2")?.rating).toBeUndefined()
		})))

	it("filters runs by feature and by what can still be put back", () => {
		const runs = [
			{ id: "a", feature: "ask" as const, at: "2026-01-02", changes: [{ stage: "applied" as const }] },
			{ id: "b", feature: "loop" as const, at: "2026-01-03", changes: [{ stage: "reverted" as const }] },
		]
		expect(filterRuns(runs, "all", "all").map((r) => r.id)).toEqual(["b", "a"])
		expect(filterRuns(runs, "all", "open").map((r) => r.id)).toEqual(["a"])
		expect(filterRuns(runs, "loop", "reverted").map((r) => r.id)).toEqual(["b"])
		expect(revertSaid(0, 1)).toBe("Not put back: someone edited it since.")
	})
})
