import { hitCommand, searchResults, searchScopes, searchWords, withHits } from "../../src/templates/issue-tracker/domain/Search.ts"
import { Effect, Fiber, Layer, Stream } from "effect"
import { describe, expect, it } from "vitest"
import { defaultView, type SavedView } from "../../src/domain/Record.ts"
import { favoriteLinkId, favoriteMove } from "../../src/templates/issue-tracker/favorites.ts"
import { SampleLatency, sampleTimeAt } from "../../src/templates/shared/sample.ts"
import { sampleClock } from "../../src/templates/shared/clock.ts"
import { scopeIssues, viewOrder } from "../../src/templates/issue-tracker/components/scope.ts"
import { issueFieldsFor, tabViews } from "../../src/templates/issue-tracker/domain/Issue.ts"
import { issueValues } from "../../src/templates/issue-tracker/domain/IssueValues.ts"
import { updateChanges, addDays, addMilestone, blankProject, changeMilestone, removeMilestone, withPriority, projectDraftWorthKeeping, blockerChoices, burnUp, changeCycle, targetLabel, draftOf, projectProblem, projectStatusName, cycleName, cycleState, cycleTotals, projectProgress, weekdaysLeft } from "../../src/templates/issue-tracker/domain/Workspace.ts"
import { IssueTrackerRoute, viewRoute } from "../../src/templates/issue-tracker/routes.ts"
import { projectBreakdowns } from "../../src/templates/issue-tracker/domain/CycleEntry.ts"
import { isOverdue, nextMilestone, projectCompletion, projectFields, projectRecords } from "../../src/templates/issue-tracker/domain/ProjectBoard.ts"
import { withinCompleted } from "../../src/domain/Completion.ts"
import { filterItems, sortItems } from "../../src/domain/RecordQuery.ts"
import { seedProjects } from "../../src/templates/issue-tracker/services/seed.ts"
import { Issues } from "../../src/templates/issue-tracker/services/Issues.ts"
import { likeness } from "../../src/templates/issue-tracker/domain/Suggestions.ts"
import { autoAddItems, importedIssue, teamCycles, withAutoAdd } from "../../src/templates/issue-tracker/domain/Settings.ts"
import { defaultStates as S, emptyWorkspace } from "../../src/templates/issue-tracker/domain/Workspace.ts"
import { changeTemplates, defaultTemplates, templatesFor } from "../../src/templates/issue-tracker/domain/Team.ts"
import { applyTemplate } from "../../src/templates/issue-tracker/issueTemplates.ts"
import { projectDraftCard } from "../../src/templates/issue-tracker/projectForm.ts"
import { issueRefsIn, newlyMentioned } from "../../src/templates/issue-tracker/rich-text.ts"
import { issueMore, commandId, commandOf, issueCommands, joinCommands, navigationCommands, relatedValue } from "../../src/templates/issue-tracker/commands.ts"
import { branchName, editSaid, subIssueStart, unrelatedValue } from "../../src/templates/issue-tracker/domain/Issue.ts"
import { changeDrafts, draftHeading, draftPreview, isBlankDraft } from "../../src/domain/Drafts.ts"
import { undoOf, undoToastId } from "../../src/templates/issue-tracker/native/screens/Issue.ts"
import { rowAction, rowMenu, withColumn } from "../../src/templates/issue-tracker/components/rowMenu.ts"
import { archivedEntries, deletedBanner, deletedIssueEntries, deletedProjectEntries } from "../../src/templates/issue-tracker/archive.ts"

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
			expect(projects.map((p) => p.id)).toEqual(["checkout", "offline", "api", "onboarding", "magic-links"])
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

	it("carries each issue's description as a summary for a peek, and keeps it current", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const listed = (id: string) => Effect.map(issues.list, (all) => all.find((i) => i.id === id))
			expect((yield* listed("WEB-40"))?.summary).toBe("Clicking Pay after a field error clears the error, but the button stays disabled until a reload.\nSeen on Safari and Chrome. Every retry after the first.")
			expect((yield* listed("WEB-41"))?.summary).toBe("Count who reaches each step and who leaves, per device, so we know which step to fix first.")
			// most say something; a few are left bare, so an empty description shows too
			const all = yield* issues.list
			const bare = all.filter((i) => i.summary === undefined).map((i) => i.id)
			expect(bare).toContain("WEB-28")
			expect(bare.length).toBeLessThan(all.length / 4)
			// an edit keeps it, a new description replaces it, an empty one takes it off
			expect((yield* issues.update({ id: "WEB-40", key: "priority", value: "high" })).summary).toMatch(/^Clicking Pay/)
			yield* issues.describe("WEB-40", [{ id: "b", type: "paragraph", content: [{ text: "Only this now." }] }])
			expect((yield* listed("WEB-40"))?.summary).toBe("Only this now.")
			yield* issues.describe("WEB-40", [])
			expect((yield* listed("WEB-40"))?.summary).toBeUndefined()
			const created = yield* issues.create({ title: "Long one", values: { team: "web" }, description: "x".repeat(500) })
			expect(created.summary).toBe(`${"x".repeat(400)}…`)
		})))

	it("lists sub-issues by their parent", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const child = yield* issues.create({ title: "A part", values: { team: "web", parent: "WEB-40" } })
			expect((yield* issues.list).filter((i) => i.values["parent"] === "WEB-40").map((i) => i.id)).toContain(child.id)
		})))

	it("relates the issues a comment or the description names, both ways, once", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const all = yield* issues.list
			const [a, b, c] = all.filter((i) => i.values["team"] === "web" && (Array.isArray(i.values["related"]) ? i.values["related"].length === 0 : true))
			yield* issues.comment({ issue: a!.id, thread: null, body: `Same cause as ${b!.id}, see [${b!.id}](/issues/${b!.id}). Not ${a!.id}, not WEB-99999.` })
			const related = (id: string) => Effect.map(issues.get(id), (d) => d.issue.values["related"])
			expect(yield* related(a!.id)).toEqual([b!.id])
			expect(yield* related(b!.id)).toContain(a!.id)
			expect((yield* issues.get(a!.id)).activity.at(-1)?.action).toBe(`linked ${b!.id} as related`)
			// the description: only keys new to it count, so a removed link stays removed
			yield* issues.describe(a!.id, [{ id: "p", type: "paragraph", content: [{ text: `Blocked on ${c!.id} too.` }] }])
			expect(yield* related(a!.id)).toEqual([b!.id, c!.id])
			yield* issues.update({ id: a!.id, key: "related", value: [b!.id] })
			yield* issues.describe(a!.id, [{ id: "p", type: "paragraph", content: [{ text: `Blocked on ${c!.id} too, still.` }] }])
			expect(yield* related(a!.id)).toEqual([b!.id])
		})))

	it("offers a copy, a reminder and Delete behind an issue's More actions, and a reminder waits in the inbox", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const issue = (yield* issues.list)[0]!
			const more = issueMore(issue, "2026-12-10T12:00:00.000Z")
			expect(more.map((e) => ("label" in e ? e.label : e._tag))).toEqual(["Make a copy", "Remind me", "Convert to project", "Show description history", "Separator", "Delete issue"])
			expect(commandOf((more[0] as { value: string }).value)).toEqual({ _tag: "copy" })
			expect(issueMore({ ...issue, values: { ...issue.values, deletedAt: "2026-12-10T12:00:00.000Z" } }, "2026-12-10T12:00:00.000Z")).toEqual([])
			yield* issues.remind(issue.id, "2026-12-11T09:00:00.000Z")
			yield* issues.remind(issue.id, "2026-12-14T09:00:00.000Z")
			const reminders = (yield* issues.notifications).filter((n) => n.kind === "reminder")
			expect(reminders).toEqual([expect.objectContaining({ issue: issue.id, snoozedUntil: "2026-12-14T09:00:00.000Z", read: false })])
		})))

	it("says what changed since the last update, and keeps replies and reactions on an update", () =>
		run(Effect.gen(function* () {
			expect(updateChanges(undefined, { done: 1, issues: 2, share: 0.5, target: null, status: "Planned" })).toEqual([])
			expect(updateChanges(
				{ done: 2, issues: 9, share: 0.18, target: "2027-01-15", status: "Planned" },
				{ done: 4, issues: 12, share: 0.31, target: "2027-01-29", status: "In progress" },
			)).toEqual(["Progress 18% → 31%", "2 more issues done", "3 issues added", "Target Jan 15 → Jan 29", "Status Planned → In progress"])
			const issues = yield* Issues
			const posted = yield* issues.postUpdate({ project: "checkout", health: "onTrack", body: "Rounding fixed." })
			expect(posted.snapshot).toMatchObject({ status: "In progress" })
			yield* issues.changeUpdate("checkout", posted.id, { _tag: "React", comment: null, emoji: "🎉", on: true })
			yield* issues.changeUpdate("checkout", posted.id, { _tag: "Post", body: "Nice work." })
			const update = (yield* issues.workspace).projects.find((p) => p.id === "checkout")!.updates.at(-1)!
			expect(update.reactions).toEqual([expect.objectContaining({ emoji: "🎉", count: 1, mine: true })])
			expect(update.comments?.map((c) => c.body)).toEqual(["Nice work."])
			yield* issues.changeUpdate("checkout", posted.id, { _tag: "Edit", comment: update.comments![0]!.id, body: "Nice work, all." })
			expect((yield* issues.workspace).projects.find((p) => p.id === "checkout")!.updates.at(-1)!.comments?.[0]).toMatchObject({ body: "Nice work, all.", edited: true })
			yield* issues.changeUpdate("checkout", posted.id, { _tag: "Delete", comment: update.comments![0]!.id })
			expect((yield* issues.workspace).projects.find((p) => p.id === "checkout")!.updates.at(-1)!.comments).toEqual([])
			const refused = yield* Effect.flip(issues.changeUpdate("checkout", "nope", { _tag: "Post", body: "Hi" }))
			expect(refused.reason).toBe("This update no longer exists.")
		})))

	it("adds a project's resources and takes them off, refusing what isn't a new web address", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.changeResources("checkout", { _tag: "Attach", url: "docs.example/launch-plan", title: " Launch plan " })
			const added = (yield* issues.workspace).projects.find((p) => p.id === "checkout")!.resources!.at(-1)!
			expect(added).toMatchObject({ url: "https://docs.example/launch-plan", title: "Launch plan" })
			expect((yield* Effect.flip(issues.changeResources("checkout", { _tag: "Attach", url: "https://docs.example/launch-plan", title: "" }))).reason).toBe("That link is already on Checkout redesign.")
			expect((yield* Effect.flip(issues.changeResources("checkout", { _tag: "Attach", url: "not a link", title: "" }))).reason).toBe("That isn’t a web address.")
			yield* issues.changeResources("checkout", { _tag: "Detach", link: added.id })
			expect((yield* issues.workspace).projects.find((p) => p.id === "checkout")!.resources!.map((l) => l.id)).toEqual(["res-checkout-1", "res-checkout-2"])
		})))

	it("finds issue keys in text, not inside words or addresses", () => {
		expect(issueRefsIn("WEB-1, (PLT-22) and xWEB-3 /issues/WEB-4 WEB-5", ["WEB", "PLT"])).toEqual(["WEB-1", "PLT-22", "WEB-5"])
		const issue = { id: "WEB-1", values: { related: ["WEB-2"] } }
		const all = [{ id: "WEB-1" }, { id: "WEB-2" }, { id: "WEB-3" }]
		expect(newlyMentioned(issue, "WEB-3", "WEB-1 WEB-2 WEB-3 WEB-404", all)).toEqual([])
		expect(newlyMentioned(issue, "", "WEB-3", all)).toEqual(["WEB-3"])
	})

	it("starts a sub-issue from its parent: unstarted, the parent's priority and assignee, in its place", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const workspace = yield* issues.workspace
			const all = yield* issues.list
			const parent = all.find((i) => i.values["project"] != null && i.values["priority"] != null)!
			const start = subIssueStart(parent, issueFieldsFor(workspace, all), workspace.states)
			expect(start.fields.map((f) => f.key)).toEqual(["status", "priority", "assignee"])
			expect(start.fields[0]!.options!.some((o) => o.value === "triage")).toBe(false)
			expect(start.values).toMatchObject({ status: "todo", priority: parent.values["priority"], project: parent.values["project"], team: parent.values["team"], parent: parent.id })
			const child = yield* issues.create({ title: "A part", description: "Two steps.", values: start.values })
			expect(child.values).toMatchObject({ parent: parent.id, project: parent.values["project"], status: "todo" })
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
			// split by assignee, a project's issues add up to its progress, one each
			const [assignees] = projectBreakdowns("checkout", all, { ...emptyWorkspace, states: S })
			expect(assignees!.rows.reduce((n, r) => n + r.total, 0)).toBe(progress.issues)
			expect(assignees!.rows.reduce((n, r) => n + r.done, 0)).toBe(progress.done)
			expect(progress.share).toBeGreaterThanOrEqual(0)
			expect(progress.share).toBeLessThanOrEqual(1)
		})))

	it("offers as blockers only projects that wouldn't close a loop", () =>
		run(Effect.gen(function* () {
			const { projects } = yield* (yield* Issues).workspace
			const choices = blockerChoices(projects, "checkout").map((p) => p.id)
			expect(choices).not.toContain("checkout")
			// onboarding already waits on checkout
			expect(choices).not.toContain("onboarding")
			expect(blockerChoices(projects, "onboarding").map((p) => p.id)).not.toContain("checkout")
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

describe("issue tracker: branch name", () => {
	it("names a git branch for an issue: first name, key, then the title's first words", () => {
		expect(branchName("WEB-12", "Export invoices as CSV", "Kwame Asare")).toBe("kwame/web-12-export-invoices-as-csv")
		expect(branchName("WEB-3", "Café: “fix” the menu!", "Noor")).toBe("noor/web-3-cafe-fix-the-menu")
		expect(branchName("WEB-4", "!!!", "Noor")).toBe("noor/web-4")
		expect(branchName("WEB-5", "Show a clear error when the card on file has expired during checkout", "Noor")).toBe("noor/web-5-show-a-clear-error-when-the-card-on")
	})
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
		expect(IssueTrackerRoute.print(IssueTrackerRoute.Views({ search: { tab: "projects" } }))).toBe("/views?tab=projects")
		const views = IssueTrackerRoute.parse("/views")
		expect(views._tag === "Some" && views.value._tag).toBe("Views")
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
		// the issue itself is never a relation choice
		expect(decoded).not.toContainEqual({ _tag: "relate", key: "blocks", target: "WEB-1" })
	})

	// a page drawn again (a key typed in it) hands its menu the same list, so ten thousand issues
	// aren't listed and compared again on every key
	it("are the same list for the same inputs, and a new one when the issues change", () => {
		const issue = { id: "WEB-1", title: "One", values: { status: "todo" } }
		const issues = [issue, { id: "WEB-2", title: "Two", values: {} }]
		const fields = issueFieldsFor({ ...emptyWorkspace, states: S }, issues)
		const views: ReadonlyArray<SavedView> = []
		const page = () => joinCommands(issueCommands(issue, fields, issues, null), navigationCommands(issues, views, undefined, "2026-01-01"))
		expect(page()).toBe(page())
		const more = [...issues, { id: "WEB-3", title: "Three", values: {} }]
		const after = joinCommands(issueCommands(issue, fields, more, null), navigationCommands(more, views, undefined, "2026-01-01"))
		expect(after).not.toBe(page())
		expect(after.map((c) => commandOf(c.id))).toContainEqual({ _tag: "relate", key: "related", target: "WEB-3" })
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
			// a priority, then none; completing stamps the day, reopening clears it
			const urgent = yield* issues.saveProject({ id: made.id, draft: withPriority(draftOf(moved), "urgent") })
			expect(urgent.priority).toBe("urgent")
			expect((yield* issues.saveProject({ id: made.id, draft: withPriority(draftOf(urgent), "") })).priority).toBeUndefined()
			const done = yield* issues.saveProject({ id: made.id, draft: { ...draftOf(moved), status: "completed", statusId: "completed" } })
			expect(done.completedAt).toBeTypeOf("string")
			expect((yield* issues.saveProject({ id: made.id, draft: { ...draftOf(done), status: "started", statusId: "started" } })).completedAt).toBeUndefined()
			// milestones from the form: named and dated, saved in date order, a removed one's issues kept on none
			const two = addMilestone(addMilestone({ ...draftOf(moved), target: "2027-02-01" }))
			expect(projectProblem(two, projects, made.id)).toBe("Name each milestone, or remove it.")
			const named = changeMilestone(changeMilestone(two, 0, { name: "Launch" }), 1, { name: " Beta ", target: "2027-01-10" })
			const planned = yield* issues.saveProject({ id: made.id, draft: named })
			expect(planned.milestones.map((m) => [m.name, m.target])).toEqual([["Beta", "2027-01-10"], ["Launch", "2027-02-01"]])
			const beta = planned.milestones[0]!
			const first = (yield* issues.list)[0]!
			yield* issues.update({ id: first.id, key: "project", value: made.id })
			yield* issues.update({ id: first.id, key: "milestone", value: beta.id })
			const kept = yield* issues.saveProject({ id: made.id, draft: removeMilestone(draftOf(planned), 0) })
			expect(kept.milestones.map((m) => m.name)).toEqual(["Launch"])
			expect(kept.milestones[0]!.id).toBe(planned.milestones[1]!.id)
			expect((yield* issues.list).find((i) => i.id === first.id)!.values).toMatchObject({ project: made.id, milestone: null })
			// a target can stand for the end of a quarter, and reads as one
			const quarter = yield* issues.saveProject({ id: made.id, draft: { ...draftOf(moved), target: "2027-03-31", targetPeriod: "quarter" } })
			expect(draftOf(quarter)).toMatchObject({ target: "2027-03-31", targetPeriod: "quarter" })
			expect(targetLabel(quarter)).toBe("Q1 2027")
			expect(targetLabel({ target: "2027-06-30", targetPeriod: "half" })).toBe("H1 2027")
			expect(targetLabel({ target: "2027-05-31", targetPeriod: "month" })).toBe("May 2027")
			expect(targetLabel({ target: "2027-12-31", targetPeriod: "year" })).toBe("2027")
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

	it("takes members, the projects it waits on and a description from the form, and keeps drafts", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const { projects } = yield* issues.workspace
			const open = projects.find((p) => p.status !== "completed" && p.trashed !== true)!
			const done = projects.find((p) => p.status === "completed")
			const draft = { ...blankProject("kwame", "web", "2026-12-01"), name: "Offline sync", members: ["noor", "sam"], blockedBy: [open.id], description: "## Scope\n\nRead first, write later." }
			expect(projectProblem({ ...draft, members: ["nobody"] }, projects, null)).toBe("Pick members from the workspace.")
			if (done !== undefined) expect((yield* Effect.flip(issues.saveProject({ id: null, draft: { ...draft, blockedBy: [done.id] } }))).reason).toMatch(/can't block it/u)
			// the form puts the lead first; a new lead keeps the old one on as a member
			const made = yield* issues.saveProject({ id: null, draft })
			expect(made).toMatchObject({ members: ["kwame", "noor", "sam"], blockedBy: [open.id], description: "## Scope\n\nRead first, write later." })
			expect(draftOf(made)).toMatchObject({ members: ["noor", "sam"], blockedBy: [open.id] })
			const handed = yield* issues.saveProject({ id: made.id, draft: { ...draftOf(made), lead: "ada", members: ["noor"], blockedBy: [], description: "" } })
			expect(handed.members).toEqual(["kwame", "noor", "ada"])
			expect(handed.blockedBy).toBeUndefined()
			expect(handed.description).toBeUndefined()
			const log = yield* issues.projectActivity(made.id)
			expect(log.map((e) => e.action)).toEqual(expect.arrayContaining(["edited the description", "removed a member", "added a member"]))
			// drafts: words make one worth keeping; keeping again replaces it; finishing it ends it
			expect(projectDraftWorthKeeping(blankProject("kwame", "web", "2026-12-01"))).toBe(false)
			const kept = yield* issues.keepProjectDraft({ id: null, draft: { ...draft, name: "Search v2" } })
			const again = yield* issues.keepProjectDraft({ id: kept.id, draft: { ...draft, name: "Search v3" } })
			expect(again.id).toBe(kept.id)
			expect((yield* issues.projectDrafts).map((d) => d.draft.name)).toEqual(["Search v3"])
			expect(projectDraftCard(again, (yield* issues.workspace).projectStatuses, "now")).toMatchObject({ heading: "Search v3", preview: "Planned · Scope Read first, write later." })
			yield* issues.saveProject({ id: null, draft: again.draft, kept: again.id })
			expect(yield* issues.projectDrafts).toEqual([])
			yield* issues.keepProjectDraft({ id: null, draft })
			yield* issues.discardProjectDrafts(null)
			expect(yield* issues.projectDrafts).toEqual([])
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

	it("keeps a team's cycles: on, a schedule, and where issues go on their own", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const web = teamCycles(yield* issues.settings, "web")
			expect(web.enabled).toBe(true)
			expect(autoAddItems(web).map((i) => [i.id, i.value])).toEqual([["started", "current"], ["completed", "current"]])
			expect(withAutoAdd(web, "completed", "sometime")).toBe(web)
			const next = { ...withAutoAdd(web, "started", "next"), schedule: { ...web.schedule, weeks: 3 } }
			yield* issues.changeSettings({ _tag: "TeamCycles", team: "web", cycles: next })
			expect(teamCycles(yield* issues.settings, "web")).toEqual(next)
			const gone = yield* Effect.flip(issues.changeSettings({ _tag: "TeamCycles", team: "nope", cycles: next }))
			expect(gone.reason).toBe("That team doesn’t exist.")
		})))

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

	it("keeps the description's versions, one per sitting, and lists them newest first", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const before = yield* issues.descriptionHistory("WEB-47")
			const para = (id: string, text: string) => ({ id, type: "paragraph" as const, content: [{ text }] })
			yield* issues.describe("WEB-47", [para("a", "First go")])
			yield* issues.describe("WEB-47", [para("a", "First go, then more")])
			const after = yield* issues.descriptionHistory("WEB-47")
			// two saves in one sitting are one version
			expect(after.length).toBe(before.length + 1)
			expect(after[0]?.blocks).toEqual([para("a", "First go, then more")])
			expect(after[1]?.id).toBe(before[0]?.id)
		})))

	it("makes a project of an issue: its sub-issues join it, and the issue goes to the trash", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const parent = (yield* issues.get("WEB-47")).issue
			const project = yield* issues.convertToProject("WEB-47")
			expect(project.name).toBe(parent.title.slice(0, 60))
			const all = yield* issues.putAway
			expect(all.issues.some((i) => i.id === "WEB-47")).toBe(true)
			const children = (yield* issues.list).filter((i) => ["WEB-43", "WEB-44", "WEB-45"].includes(i.id))
			expect(children.map((c) => [c.values["project"], c.values["parent"]])).toEqual(children.map(() => [project.id, null]))
		})))

	it("logs what happens to a project: updates, edits, and issues coming and going", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const before = yield* issues.projectActivity("checkout")
			expect(before[0]?.action).toBe("created the project")
			yield* issues.postUpdate({ project: "checkout", health: "atRisk", body: "Rounding fix slipped a week." })
			const outside = (yield* issues.list).find((i) => i.values["project"] !== "checkout")!
			yield* issues.update({ id: outside.id, key: "project", value: "checkout" })
			const after = yield* issues.projectActivity("checkout")
			expect(after.slice(before.length).map((e) => e.action)).toEqual(["posted an update", `added ${outside.id}`])
		})))

	it("shows four views as tabs: the first three and the one on screen, else the fourth", () => {
		const views = ["all", "active", "backlog", "board", "timeline", "urgent"].map((id) => ({ id, label: id, view: defaultView("list") }))
		expect(tabViews(views, "all").map((v) => v.id)).toEqual(["all", "active", "backlog", "board"])
		expect(tabViews(views, "urgent").map((v) => v.id)).toEqual(["all", "active", "backlog", "urgent"])
		expect(tabViews(views.slice(0, 3), "all")).toHaveLength(3)
	})

	it("turns a drag in the sidebar's Favorites into a move, and ignores other sections", () => {
		const list = [{ kind: "issue", target: "WEB-40", label: "WEB-40" }, { kind: "project", target: "checkout", label: "Checkout" }, { kind: "view", target: "board", label: "Board" }]
		expect(favoriteMove(list, { section: "favorites", item: favoriteLinkId(list[2]!), before: favoriteLinkId(list[0]!) })).toEqual({ _tag: "Move", kind: "view", target: "board", before: "issue:WEB-40" })
		// dropped on the "Edit favorites" link: the end
		expect(favoriteMove(list, { section: "favorites", item: favoriteLinkId(list[0]!), before: "favorites" })).toEqual({ _tag: "Move", kind: "issue", target: "WEB-40", before: null })
		expect(favoriteMove(list, { section: "views", item: favoriteLinkId(list[0]!), before: null })).toBeNull()
	})

	it("keeps the projects list's saved views apart from the issues'", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const before = (yield* issues.views).length
			const made = yield* issues.saveView({ id: null, label: "Mobile work", view: defaultView("board"), of: "projects" })
			expect(made.id).toBe("projects-mobile-work")
			expect((yield* issues.views).length).toBe(before)
			yield* issues.saveView({ id: made.id, label: "Phone work", view: made.view })
			yield* issues.markView(made.id, { icon: "star", tone: "blue" })
			const kept = (yield* issues.projectViews).find((v) => v.id === made.id)
			expect([kept?.label, kept?.icon, kept?.tone]).toEqual(["Phone work", "star", "blue"])
			yield* issues.deleteView(made.id)
			expect((yield* issues.projectViews).some((v) => v.id === made.id)).toBe(false)
			expect((yield* issues.views).length).toBe(before)
		})))

	it("gives a saved view an icon and a color, and takes them off", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.markView("active", { icon: "target", tone: "green" })
			const marked = (yield* issues.views).find((v) => v.id === "active")
			expect([marked?.icon, marked?.tone]).toEqual(["target", "green"])
			yield* issues.markView("active", { icon: null, tone: null })
			const bare = (yield* issues.views).find((v) => v.id === "active")
			expect(bare !== undefined && ("icon" in bare || "tone" in bare)).toBe(false)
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

describe("issue tracker: row menus", () => {
	it("copies, stars, and archives only closed issues, from a row's menu or the selection's", () =>
		run(Effect.gen(function* () {
			const all = yield* (yield* Issues).list
			const open = all.find((i) => i.values["status"] === "todo")!
			const done = all.find((i) => i.values["status"] === "done" && i.values["archivedAt"] === undefined)!
			expect(rowMenu.entries.flatMap((e) => ("value" in e ? [e.value] : []))).toEqual(["copy-id", "copy-link", "copy-branch", "duplicate", "convert", "favorite", "archive", "delete"])
			expect(rowAction("copy-id", [open, done], { states: S }, "")).toEqual({ _tag: "Copy", text: `${open.id}\n${done.id}`, what: "IDs" })
			expect(rowAction("copy-link", [open], { states: S }, "https://x.test")).toEqual({ _tag: "Copy", text: `https://x.test/issues/${open.id}`, what: "link" })
			expect(rowAction("favorite", [open], { states: S }, "")).toMatchObject({ _tag: "Favorite", issues: [{ id: open.id }], toast: `Added ${open.id} to favorites` })
			expect(rowAction("duplicate", [open], { states: S }, "")).toEqual({ _tag: "Duplicate", id: open.id })
			expect(rowAction("convert", [open], { states: S }, "")).toEqual({ _tag: "Convert", id: open.id })
			expect(rowAction("convert", [open, done], { states: S }, "")?._tag).toBe("Refuse")
			expect(rowAction("archive", [open], { states: S }, "")).toEqual({ _tag: "Refuse", toast: "Only done or canceled issues can be archived." })
			expect(rowAction("archive", [open, done], { states: S }, "")).toEqual({ _tag: "Archive", ids: [done.id], toast: `Archived ${done.id}` })
			expect(rowAction("archive", [], { states: S }, "")).toBeNull()
			expect(rowAction("delete", [open, done], { states: S }, "")).toEqual({ _tag: "Delete", ids: [open.id, done.id], toast: "Deleted 2 issues" })
		})))

	it("deletes an issue out of the lists and the search, and restores it from Recently deleted", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const [first] = yield* issues.list
			yield* issues.update({ id: first!.id, key: "deletedAt", value: "2026-11-30T12:00:00.000Z" })
			expect((yield* issues.list).some((i) => i.id === first!.id)).toBe(false)
			expect((yield* issues.search(first!.title)).some((h) => h.issue === first!.id)).toBe(false)
			const away = (yield* issues.putAway).issues
			expect(deletedIssueEntries(away, S).map((e) => e.id)).toContain(first!.id)
			// the sample's own: three archived, one deleted lately and one nearly out of time
			expect(archivedEntries(away, S, "2026-11-30T13:45:00.000Z").map((e) => e.id)).toEqual(["WEB-4", "MOB-6", "PLT-7"])
			expect(deletedBanner((yield* issues.get(first!.id)).issue, "2026-12-01T12:00:00.000Z")).toBe("Deleted. Restore it within 29 days, or it's gone for good.")
			yield* issues.update({ id: first!.id, key: "deletedAt", value: null })
			expect((yield* issues.list).some((i) => i.id === first!.id)).toBe(true)
		})))

	it("stamps a trashed project, so Recently deleted counts its days", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			yield* issues.trashProject({ id: "onboarding", trashed: true })
			expect(deletedProjectEntries((yield* issues.putAway).projects).map((e) => e.id)).toEqual(["onboarding", "help-center"])
			yield* issues.trashProject({ id: "onboarding", trashed: false })
			expect(deletedProjectEntries((yield* issues.putAway).projects).map((e) => e.id)).toEqual(["help-center"])
		})))

	it("hides a board's columns per field it groups by, and shows them again", () => {
		const hidden = withColumn(withColumn({}, "status", "review", true), "priority", "low", true)
		expect(hidden).toEqual({ status: ["review"], priority: ["low"] })
		expect(withColumn(hidden, "status", "review", false)).toEqual({ status: [], priority: ["low"] })
		expect(withColumn(hidden, "status", "review", true)).toEqual(hidden)
	})

	it("offers a new label in the labels picker", () =>
		run(Effect.gen(function* () {
			const issues = yield* Issues
			const labels = issueFieldsFor(yield* issues.workspace, yield* issues.list).find((f) => f.key === "labels")
			expect(labels?.create).toBe("New label")
		})))
})

describe("projects list", () => {
	const signup = seedProjects(sampleTimeAt(Date.parse("2027-03-10T09:00:00.000Z"))).find((p) => p.id === "onboarding")!
	const milestone = signup.milestones[0]!
	it("names the next milestone until its date passes", () => {
		expect(nextMilestone(signup, milestone.target)?.name).toBe("Invite flow")
		expect(nextMilestone(signup, addDays(milestone.target, 1))).toBeUndefined()
	})
	it("calls a project overdue past its target, unless it's completed", () => {
		expect(isOverdue(signup, signup.target)).toBe(false)
		expect(isOverdue(signup, addDays(signup.target, 1))).toBe(true)
		expect(isOverdue({ ...signup, status: "completed" }, addDays(signup.target, 1))).toBe(false)
	})
	it("hides finished projects, orders by priority and flags an overdue one, as Display asks", () => {
		const now = "2026-12-01T09:00:00.000Z"
		const projects = seedProjects(sampleTimeAt(Date.parse(now)))
		const workspace = { ...emptyWorkspace, projects }
		const fields = projectFields(workspace)
		const records = projectRecords(projects, [], workspace, now, (id) => `/projects/${id}`)
		expect(withinCompleted(records, { completed: "all" }, projectCompletion, now.slice(0, 10)).map((r) => r.id)).toContain("magic-links")
		expect(withinCompleted(records, { completed: "none" }, projectCompletion, now.slice(0, 10)).map((r) => r.id)).not.toContain("magic-links")
		expect(sortItems(records, fields, [{ key: "priority", direction: "asc" }], "en-US").map((r) => r.values["priority"])).toEqual(["urgent", "high", "medium", "medium", "low"])
		expect(filterItems(records, { match: "all", conditions: [{ key: "priority", op: "is", value: ["low"] }] }, fields).map((r) => r.id)).toEqual(["onboarding"])
		const late = projectRecords([{ ...signup, target: "2026-11-01" }], [], workspace, now, (id) => id)[0]!
		expect(late).toMatchObject({ note: "Overdue", attention: true })
	})
})
