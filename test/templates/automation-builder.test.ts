import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import {
	changesBetween, changesNote, describeConditions, fixFor, readWorkflowFile, resolveReadable, workflowFile, earlierSteps, editStep, flatten, titleOf, findStep, holds, numbering, problemsOf, publishProblemsOf, resolve,
} from "../../src/templates/automation-builder/domain/Workflow.ts"
import { everything } from "../../src/templates/automation-builder/domain/AuditLog.ts"
import { WorkflowRoute } from "../../src/templates/automation-builder/routes.ts"
import { clockReading } from "../../src/templates/automation-builder/stepSetup.ts"
import { dropPlace, moveStep, removeStep } from "../../src/templates/automation-builder/flowEdits.ts"
import { parseClock } from "../../src/domain/Schedule.ts"
import { Workflows } from "../../src/templates/automation-builder/services/Workflows.ts"
import { seedConnections, seedWorkflows } from "../../src/templates/automation-builder/services/seed.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { daysCsv, usageDays } from "../../src/templates/automation-builder/usageReport.ts"

// The workflow builder's sample service: what a backend must do for the template to work, checked
// against the in-memory implementation, and the domain helpers the editor builds on.

const at = "2026-11-30T14:00:00.000Z"
const run = <A, E>(effect: Effect.Effect<A, E, Workflows>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Workflows.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))))
const lead = seedWorkflows.find((w) => w.id === "lead-intake")!

describe("workflow builder: domain", () => {
	it("numbers steps inside paths and loops", () => {
		const numbers = numbering(lead.steps)
		expect([numbers.get("form"), numbers.get("size"), numbers.get("contact"), numbers.get("notify"), numbers.get("reply"), numbers.get("log")])
			.toEqual(["1", "3", "3A.1", "3A.2", "3B.1", "4"])
	})

	it("offers each step only the data of steps a run finishes before it", () => {
		expect(earlierSteps(lead.steps, "notify")?.map((s) => s.id)).toEqual(["form", "has-email", "contact"])
		expect(earlierSteps(lead.steps, "reply")?.map((s) => s.id)).toEqual(["form", "has-email"])
		expect(earlierSteps(lead.steps, "big")?.map((s) => s.id)).toEqual(["form", "has-email"])
	})

	it("resolves pills to samples and says rules in words", () => {
		expect(resolve("{{form.name}} at {{form.company}}", lead.steps)).toBe("Iris Morrow at Halcyon Health")
		const size = findStep(lead.steps, "size")!
		expect(describeConditions(size.paths[0]!.conditions, lead.steps)).toBe("Company size is more than 200")
	})

	it("lists what needs setup: an expired account, an empty field, data from a removed step", () => {
		expect(problemsOf(lead.steps, seedConnections)).toEqual([{ step: "reply", text: "Reconnect the account" }])
		const broken = editStep(lead.steps, "contact", (s) => ({ ...s, fields: { ...s.fields, email: "{{gone.email}}", name: "" } }))
		expect(problemsOf(broken, seedConnections).map((p) => p.text)).toContain("Uses data that’s gone")
		const churn = seedWorkflows.find((w) => w.id === "churn-alert")!
		expect(problemsOf(churn.steps, seedConnections)).toEqual([{ step: "owner", text: "Fill in Message" }])
	})

	it("reads a schedule trigger's time as people type it, and says when it runs next in its time zone", () => {
		expect(["9", "9:30", "09:00", "5pm", "5:30 PM", "12am", "17:00", "25:00", "9:75", "noon"].map(parseClock))
			.toEqual(["09:00", "09:30", "09:00", "17:00", "17:30", "00:00", "17:00", undefined, undefined, undefined])
		const digest = seedWorkflows.find((w) => w.id === "pipeline-digest")!
		const weekly = findStep(digest.steps, "weekly")!
		// Monday Nov 30 2026, 14:00 UTC is 9:00 in New York: the next Monday is a week on
		expect(clockReading({ ...weekly, fields: { ...weekly.fields, zone: "America/New_York" } }, at)).toEqual({ hint: "Next: Mon, Dec 7, 9:00 AM, then Dec 14 and Dec 21." })
		expect(clockReading({ ...weekly, event: "weekdays", fields: { time: "5pm" } }, at)).toEqual({ hint: "Next: Mon, Nov 30, 5:00 PM, then Dec 1 and Dec 2 (UTC)." })
		const late = editStep(digest.steps, "weekly", (s) => ({ ...s, fields: { ...s.fields, time: "25:00" } }))
		expect(clockReading(findStep(late, "weekly")!, at)).toEqual({ error: "Use a time like 09:00 or 5:30 pm." })
		expect(problemsOf(late, seedConnections)).toEqual([{ step: "weekly", text: "Fix the time" }])
	})

	it("says what changed between two versions in plain words", () => {
		const digest = seedWorkflows.find((w) => w.id === "pipeline-digest")!.steps
		expect(changesBetween(digest, digest)).toEqual([])
		const edited = editStep(moveStep(removeStep(digest, "deal")!.steps, "root", 1, 2), "post", (s) => ({ ...s, fields: { ...s.fields, channel: "#wins" }, disabled: true }))
		expect(changesBetween(digest, edited)).toEqual(["Changed Channel in 2. Send channel message", "Turned off 2. Send channel message", "Moved 3. Wait 5 minutes", "Removed Find the week’s top contact"])
		expect(changesNote(changesBetween(digest, edited))).toBe("Changed Channel in 2. Send channel message, and 3 more changes")
		expect(changesBetween(removeStep(digest, "wait")!.steps, digest)).toEqual(["Added 3. Wait 5 minutes"])
	})

	it("finds where a dragged step lands among its siblings, the trigger staying first", () => {
		const lead = seedWorkflows.find((w) => w.id === "lead-intake")!.steps
		const middles: Record<string, number> = { form: 30, "has-email": 90, size: 150 }
		const middle = (id: string) => middles[id]
		expect(dropPlace(lead, "has-email", middle, 160)).toMatchObject({ from: 1, to: 2 })
		expect(dropPlace(lead, "has-email", middle, 5)).toMatchObject({ from: 1, to: 1, before: "size" })
		expect(dropPlace(lead, "form", middle, 200)).toBeUndefined()
	})

	it("titles a filter by its rule wherever the workflow's steps are known", () => {
		const invoice = seedWorkflows.find((w) => w.id === "deal-invoice")!
		const filter = flatten(invoice.steps).find((s) => s.app === "filter")!
		expect(titleOf(filter)).toBe("Only continue if…")
		expect(titleOf(filter, invoice.steps)).toMatch(/^Only continue if Stage is Won and /u)
	})

	it("reads a number with its separators in text people read", () => {
		const invoice = seedWorkflows.find((w) => w.steps.some((s) => s.app === "approval"))!
		const approval = invoice.steps.find((s) => s.app === "approval")!
		expect(resolveReadable(approval.fields.request!, invoice.steps)).toMatch(/\$\d{1,3},\d{3}/u)
	})

	it("saves a workflow as a file without its accounts or tests, and reads one back", () => {
		const digest = seedWorkflows.find((w) => w.id === "pipeline-digest")!
		const read = readWorkflowFile(workflowFile(digest))
		if (!("file" in read)) throw new Error(read.error)
		expect(read.file.title).toBe("Weekly pipeline digest")
		expect(read.file.steps.map((s) => s.id)).toEqual(digest.steps.map((s) => s.id))
		expect(read.file.steps.every((s) => s.account === null && s.test === null)).toBe(true)
		expect(readWorkflowFile("not json")).toEqual({ error: "This file isn’t a workflow. Export one from a workflow’s menu." })
		expect(readWorkflowFile(JSON.stringify({ kind: "workflow", title: "x", description: "", steps: [] }))).toEqual({ error: "The workflow in this file has no trigger." })
	})
})

describe("workflow builder: sample Workflows service", () => {
	it("lists the workflows with their runs and what needs setup", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const all = yield* workflows.list
			expect(all).toHaveLength(11)
			const byId = Object.fromEntries(all.map((w) => [w.id, w]))
			expect(byId["lead-intake"]).toMatchObject({ status: "draft", runs: 2, problems: 1, folder: "sales", failing: 0 })
			expect(byId["pipeline-digest"]).toMatchObject({ status: "on", live: 3, runs: 4, problems: 0 })
			// three runs met the renamed sheet; the time-out's autoreplay worked, so it doesn't count
			expect(byId["event-signups"]?.failing).toBe(3)
			expect(byId["urgent-tickets"]?.failing).toBe(0)
			expect(byId["lead-intake"]?.lastRun?.status).toBe("failed")
			expect(new Set(all.map((w) => w.folder))).toEqual(new Set((yield* workflows.folders).map((f) => f.id)))
			expect((yield* Effect.flip(workflows.get("nope")))._tag).toBe("WorkflowNotFound")
		})))

	it("plays seed runs through the paths: the small company fails at the expired account, the big one succeeds", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const [failed, passed] = yield* workflows.runs("lead-intake")
			const failedSteps = (yield* workflows.run("lead-intake", failed!.id))!.steps
			expect(failedSteps.map((s) => [s.id, s.status])).toEqual([["form", "succeeded"], ["has-email", "succeeded"], ["size", "succeeded"], ["reply", "failed"], ["log", "skipped"]])
			expect(failedSteps.find((s) => s.id === "reply")?.fix?.label).toBe("Reconnect Mail")
			// the failed step still shows what it was given, so its input can be checked
			expect(JSON.parse(failedSteps.find((s) => s.id === "reply")?.input ?? "{}")).toMatchObject({ To: "tomas@reyes.example" })
			expect(failed?.cost).toEqual({ value: 1, unit: "task" })
			const passedSteps = (yield* workflows.run("lead-intake", passed!.id))!.steps
			expect(passedSteps.map((s) => s.id)).toEqual(["form", "has-email", "size", "contact", "notify", "log"])
			expect(passed?.status).toBe("succeeded")
		})))

	it("runs a step's error handler in place of the steps after it, and ends handled", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const churn = seedWorkflows.find((w) => w.id === "churn-alert")!
			expect(numbering(churn.steps).get("tell-cs")).toBe("2E.1")
			// the handler reads the step that failed, for its error
			expect(earlierSteps(churn.steps, "tell-cs")?.map((s) => s.id)).toEqual(["canceled", "update"])
			const ok = yield* workflows.test("churn-alert", at)
			const okSteps = (yield* workflows.run("churn-alert", ok.id))!.steps
			expect(okSteps.find((s) => s.id === "tell-cs")).toMatchObject({ status: "skipped", reason: "the step didn’t fail" })
			yield* workflows.saveSteps("churn-alert", editStep(churn.steps, "update", (s) => ({ ...s, fields: { ...s.fields, email: "" } })))
			const handled = yield* workflows.test("churn-alert", at)
			expect(handled).toMatchObject({ status: "succeeded", statusLabel: "Handled" })
			const steps = (yield* workflows.run("churn-alert", handled.id))!.steps
			expect(steps.map((s) => [s.id, s.status])).toEqual([["canceled", "succeeded"], ["update", "failed"], ["tell-cs", "succeeded"], ["owner", "skipped"]])
			expect(JSON.parse(steps.find((s) => s.id === "tell-cs")?.input ?? "{}").Message).toContain("refused the change: The app refused")
		})))

	it("tests a step with the samples before it, and refuses one that isn't set up", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const ok = yield* workflows.testStep("lead-intake", "notify", at)
			expect(ok.status).toBe("succeeded")
			expect(ok.input.message).toContain("Iris Morrow from Halcyon Health (240 people)")
			const bad = yield* workflows.testStep("lead-intake", "reply", at)
			expect(bad.status).toBe("failed")
			expect(bad.error).toContain("sign-in expired")
		})))

	it("publishes only when every step is set up, then turns on and off", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const refused = yield* Effect.flip(workflows.publish("lead-intake", "", at))
			// setup first, then every step that was never tested
			expect(refused._tag === "NotReadyToPublish" && refused.problems).toEqual([
				{ step: "reply", text: "Reconnect the account" }, { step: "has-email", text: "Test this step" }, { step: "notify", text: "Test this step" },
			])
			expect((yield* Effect.flip(workflows.setOn("lead-intake", true)))._tag).toBe("NeverPublished")
			yield* workflows.connect("mail", "mail-tariq")
			for (const step of ["has-email", "notify", "reply"]) expect((yield* workflows.testStep("lead-intake", step, at)).status).toBe("succeeded")
			const published = yield* workflows.publish("lead-intake", "First version", at)
			expect(published).toMatchObject({ live: 1, status: "on", changed: false })
			expect((yield* workflows.setOn("lead-intake", false)).status).toBe("off")
			expect((yield* workflows.versions("lead-intake")).map((v) => [v.number, v.note])).toEqual([[1, "First version"]])
		})))

	it("restores an earlier version into the draft", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const restored = yield* workflows.restore("pipeline-digest", 1)
			expect(restored.steps.map((s) => s.id)).toEqual(["weekly", "post"])
			expect(restored.changed).toBe(true)
		})))

	it("replays a run from a step, reusing the steps before it", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const [failed] = yield* workflows.runs("lead-intake")
			yield* workflows.connect("mail", "mail-tariq")
			const replay = yield* workflows.replayFromStep("lead-intake", failed!.id, "size", at)
			const steps = (yield* workflows.run("lead-intake", replay.id))!.steps
			expect(steps.filter((s) => s.reused === true).map((s) => s.id)).toEqual(["form", "has-email"])
			expect((yield* workflows.runs("lead-intake")).find((r) => r.id === failed!.id)?.replayCount).toBe(1)
		})))

	it("applies and undoes the assistant's proposals on a step's field", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const email = () => Effect.map(workflows.get("lead-intake"), (w) => findStep(w.steps, "contact")?.fields.email)
			yield* workflows.answer("lead-intake", "accept", ["work-email"])
			expect(yield* email()).toBe("{{form.work_email}}")
			yield* workflows.answer("lead-intake", "undo", ["work-email"])
			expect(yield* email()).toBe("{{form.email}}")
		})))

	it("turns a request that names an app step into a proposal to add it, on the path it points at", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			yield* workflows.ask("lead-intake", { text: "Also add a Task Board task for big companies", mode: "build", at })
			const { changes, messages } = yield* workflows.assistant("lead-intake")
			const added = changes.at(-1)!
			expect(added).toMatchObject({ title: "Add “Create task” in Task Board", status: "proposed", target: { label: "Path · Large company" } })
			expect(messages.at(-1)?.body).toContain("Large company")
			const big = () => Effect.map(workflows.get("lead-intake"), (w) => findStep(w.steps, "size")!.paths[0]!.steps.map((s) => s.app))
			yield* workflows.answer("lead-intake", "accept", [added.id])
			expect(yield* big()).toEqual(["crm", "chat", "tasks"])
			yield* workflows.answer("lead-intake", "undo", [added.id])
			expect(yield* big()).toEqual(["crm", "chat"])
			yield* workflows.ask("lead-intake", { text: "make it nicer", mode: "build", at })
			expect((yield* workflows.assistant("lead-intake")).messages.at(-1)?.body).toContain("The proposals below")
		})))

	it("creates a draft with an empty trigger", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const created = yield* workflows.create({ title: "Renewal reminder" })
			expect(created).toMatchObject({ title: "Renewal reminder", status: "draft", live: null })
			expect(created.steps.map((s) => [s.kind, s.app])).toEqual([["trigger", ""]])
		})))
})

describe("workflow builder: folder access", () => {
	it("reads what you may do from the folder, unless you own the workflow, and only a folder's owner shares it", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const access = Object.fromEntries((yield* workflows.list).map((w) => [w.id, w.access]))
			// Dev's folder lets everyone look; Tariq owns his own workflows wherever they are
			expect(access).toMatchObject({ "urgent-tickets": "viewer", "churn-alert": "viewer", "lead-intake": "owner", "deal-invoice": "editor" })
			expect((yield* workflows.get("urgent-tickets")).access).toBe("viewer")
			const refused = yield* Effect.flip(workflows.shareFolder("success", { _tag: "Everyone", role: "editor" }))
			expect(refused).toMatchObject({ _tag: "NotAllowed", reason: "Only Dev Patel can share Customer success." })
			const sales = yield* workflows.shareFolder("sales", { _tag: "Add", member: "amara", role: "viewer" })
			expect(sales.shares).toEqual([{ member: "amara", role: "viewer" }])
			expect((yield* workflows.shareFolder("sales", { _tag: "Role", member: "amara", role: "editor" })).shares).toEqual([{ member: "amara", role: "editor" }])
			expect((yield* workflows.shareFolder("sales", { _tag: "Remove", member: "amara" })).shares).toEqual([])
			expect((yield* workflows.auditExport(everything))[0]?.action).toBe("Removed Amara Nwosu from Sales")
		})))
})

describe("workflow builder: the workspace", () => {
	it("pauses every workflow: runs that arrive are refused, tests still run, and resuming lets them through", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const failed = (yield* workflows.runs("event-signups")).find((r) => r.status === "failed")!
			yield* workflows.pauseAll("Billing is down", at)
			expect((yield* workflows.workspace).paused).toMatchObject({ reason: "Billing is down", by: { name: "Tariq Hassan" } })
			const [refused] = yield* workflows.replay("event-signups", [failed.id], "failed", at)
			expect(refused).toMatchObject({ status: "refused", statusLabel: "Paused", reason: "Every workflow is paused: Billing is down" })
			expect((yield* workflows.test("event-signups", at)).test).toBe(true)
			yield* workflows.resumeAll(at)
			expect((yield* workflows.workspace).paused).toBeNull()
			expect((yield* workflows.replay("event-signups", [failed.id], "failed", at))[0]?.status).not.toBe("refused")
			const audit = yield* workflows.auditExport(everything)
			expect(audit.slice(0, 2).map((e) => e.action)).toEqual(["Resumed every workflow", "Paused every workflow"])
			expect(audit.some((e) => e.action.startsWith("Published v") && e.target?.label === "Event sign-ups to a sheet")).toBe(true)
		})))

	it("lists each workflow's trigger and when it last fired", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const triggers = yield* workflows.triggers
			expect(triggers.length).toBe((yield* workflows.list).length)
			expect(triggers.every((t) => t.summary !== "")).toBe(true)
			expect(triggers.filter((t) => t.lastFired !== null).length).toBeGreaterThan(0)
		})))
})

describe("workflow builder: runs across workflows", () => {
	it("lists every run newest first, with believable causes and why", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const history = yield* workflows.history
			const times = history.map((e) => e.run.startedAt)
			expect(times).toEqual(times.toSorted().toReversed())
			const failed = history.filter((e) => e.run.status === "failed" && e.run.test !== true)
			expect(new Set(failed.map((e) => e.workflow))).toEqual(new Set(["event-signups", "failed-payment", "deal-invoice", "meeting-prep", "urgent-tickets"]))
			const sheet = failed.find((e) => e.workflow === "event-signups")!
			const steps = (yield* workflows.run("event-signups", sheet.run.id))!.steps
			expect(steps.find((s) => s.status === "failed")).toMatchObject({ id: "row", fix: { label: "Open the step" } })
			expect(steps.find((s) => s.status === "failed")?.why).toContain("renamed")
		})))

	it("autoreplays a time-out once, and a rate limit that fails again waits", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const urgent = yield* workflows.runs("urgent-tickets")
			expect(urgent.find((r) => r.trigger === "Autoreplay")?.status).toBe("succeeded")
			expect(urgent.find((r) => r.status === "failed")?.replayCount).toBe(1)
			const payment = yield* workflows.runs("failed-payment")
			expect(payment.filter((r) => r.status === "failed").map((r) => r.trigger)).toEqual(["Autoreplay", "Payment failed"])
			expect((yield* workflows.settings).autoreplay).toBe(true)
			expect((yield* workflows.updateSettings({ autoreplay: false })).autoreplay).toBe(false)
		})))

	it("turns a live workflow off after the failures in a row its policy allows, and on again clears why", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			expect((yield* workflows.get("event-signups")).status).toBe("on")
			yield* workflows.update("event-signups", { policy: { retries: 0, pauseAfter: 3, budget: null, unit: "tasks" } })
			// a policy the rules refuse isn't kept
			yield* workflows.update("event-signups", { policy: { retries: 9, pauseAfter: 3, budget: null, unit: "tasks" } })
			expect((yield* workflows.get("event-signups")).policy.retries).toBe(0)
			const [failed] = (yield* workflows.runs("event-signups")).filter((r) => r.status === "failed")
			for (let i = 0; i < 3; i++) yield* workflows.replay("event-signups", [failed!.id], "failed", at)
			const paused = yield* workflows.get("event-signups")
			expect(paused.status).toBe("off")
			expect(paused.paused).toMatch(/^Turned off after \d+ failed runs in a row/u)
			const on = yield* workflows.setOn("event-signups", true)
			expect(on).toMatchObject({ status: "on", paused: null })
		})))

	it("keeps failing on a renamed sheet until the step chooses it again, then a replay works", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const [failed] = (yield* workflows.runs("event-signups")).filter((r) => r.status === "failed")
			expect((yield* workflows.replay("event-signups", [failed!.id], "failed", at))[0]?.status).toBe("failed")
			expect((yield* workflows.testStep("event-signups", "row", at)).status).toBe("failed")
			const w = yield* workflows.get("event-signups")
			yield* workflows.saveSteps("event-signups", editStep(w.steps, "row", (s) => ({ ...s, fields: { ...s.fields, sheet: "events-archive" } })))
			expect((yield* workflows.replay("event-signups", [failed!.id], "failed", at))[0]?.status).toBe("succeeded")
		})))

	it("has the assistant explain a watched workflow's failure once and propose a fix that changes the draft", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const { fixes, changes, messages } = yield* workflows.assistant("event-signups")
			// three runs failed on the renamed sheet; the assistant looked once
			expect(fixes).toHaveLength(1)
			const fix = fixes[0]!
			expect(fix).toMatchObject({ status: "pending", title: "Choose “Event sign-ups (archive)” as the sheet in step 2", remedy: { _tag: "Change", field: "Sheet", before: "Event sign-ups", after: "Event sign-ups (archive)" } })
			expect(changes.find((c) => c.id === fix.id)?.status).toBe("proposed")
			expect(messages.at(-1)?.body).toMatch(/^A run failed at step 2/u)
			const failed = (yield* workflows.runs("event-signups")).filter((r) => r.status === "failed")
			expect(failed.every((r) => fixFor(fixes, r)?.id === fix.id)).toBe(true)
			const answered = yield* workflows.answerFix("event-signups", fix.id, "accept", failed[0]!.id, at)
			expect(answered.fix.status).toBe("accepted")
			expect(findStep((yield* workflows.get("event-signups")).steps, "row")?.fields.sheet).toBe("events-archive")
			expect((yield* workflows.assistant("event-signups")).changes.find((c) => c.id === fix.id)?.status).toBe("accepted")
			expect((yield* workflows.replay("event-signups", [failed[0]!.id], "failed", at))[0]?.status).toBe("succeeded")
		})))

	it("looks at the newest failure when it's turned on, replays a passing one, and says when the fix is outside the workflow", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			expect((yield* workflows.assistant("deal-invoice")).fixes[0]).toMatchObject({ remedy: { _tag: "Elsewhere" }, title: "Fix the data, then replay" })
			expect((yield* workflows.assistant("failed-payment")).fixes).toEqual([])
			const policy = (yield* workflows.get("failed-payment")).policy
			yield* workflows.update("failed-payment", { policy: { ...policy, watch: true } })
			const [fix] = (yield* workflows.assistant("failed-payment")).fixes
			expect(fix).toMatchObject({ remedy: { _tag: "Replay" }, status: "pending" })
			// its new version waits for Tariq's yes to use his team mail
			const [asked] = yield* workflows.yesRequests
			yield* workflows.answerYes(asked!.id, "approved", at)
			const answered = yield* workflows.answerFix("failed-payment", fix!.id, "accept", fix!.run, at)
			expect(answered.run).not.toBeNull()
			expect((yield* workflows.runs("failed-payment"))[0]).toMatchObject({ id: answered.run, status: "succeeded" })
			// answered once; a second answer changes nothing
			expect((yield* workflows.answerFix("failed-payment", fix!.id, "dismiss", fix!.run, at)).fix.status).toBe("accepted")
		})))

	it("keeps what each run's trigger received, so a search finds a run by its data, and counts runs by day", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const history = yield* workflows.history
			const halcyon = history.filter((e) => e.data?.includes("Halcyon") === true)
			// the same customer turns up in the runs of every workflow it passed through
			expect(new Set(halcyon.map((e) => e.workflow))).toEqual(new Set(["deal-invoice", "lead-intake", "meeting-prep"]))
			const days = usageDays(history, at)
			expect(days).toHaveLength(30)
			expect(days.at(-1)?.day).toBe("2026-11-30")
			expect(days.reduce((n, d) => n + d.runs, 0)).toBe(history.filter((e) => e.run.test !== true).length)
			expect(daysCsv(days).split("\r\n")[0]).toBe("Day,Runs,Succeeded,Failed,Tasks")
		})))

	it("counts this month's tasks by workflow, tests left out", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const usage = yield* workflows.usage
			expect(usage.used).toBe(usage.byWorkflow.reduce((n, w) => n + w.tasks, 0))
			expect(usage.byWorkflow.some((w) => w.id === "lead-intake")).toBe(false)
			expect(usage.byWorkflow.map((w) => w.tasks)).toEqual(usage.byWorkflow.map((w) => w.tasks).toSorted((a, b) => b - a))
		})))
})

describe("workflow builder: templates, folders and connections", () => {
	it("makes a draft from a template with the same step ids, untested, on working accounts", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const made = yield* workflows.useTemplate("event-sheet", "ops")
			expect(made).toMatchObject({ title: "Event sign-ups to a sheet", folder: "ops", status: "draft", live: null })
			expect(made.steps.map((s) => [s.id, s.test, s.account])).toEqual([["signup", null, null], ["row", null, "sheets-ops"], ["confirm", null, "mail-team"]])
			expect(publishProblemsOf(made.steps, seedConnections).map((p) => p.text)).toEqual(["Test this step", "Test this step", "Test this step"])
		})))

	it("files a workflow in a new folder", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			const folder = yield* workflows.createFolder("  Marketing ")
			expect(folder.name).toBe("Marketing")
			expect((yield* workflows.move("event-signups", folder.id)).folder).toBe(folder.id)
		})))

	it("counts the workflows each account signs in for, and disconnects one", () =>
		run(Effect.gen(function* () {
			const workflows = yield* Workflows
			expect((yield* workflows.connections).find((c) => c.id === "mail-tariq")?.usedIn).toBe(2)
			yield* workflows.disconnect("mail-team")
			expect((yield* workflows.connections).some((c) => c.id === "mail-team")).toBe(false)
			expect((yield* workflows.list).find((w) => w.id === "event-signups")?.problems).toBe(1)
		})))
})

describe("workflow builder: rules", () => {
	const steps = seedWorkflows.find((w) => w.id === "urgent-tickets")!.steps
	const rules = findStep(steps, "urgent")!.fields.conditions!
	it("says rules in words, joining the \"or\" groups", () => {
		expect(describeConditions(rules, steps)).toBe("Priority is Urgent, or Subject contains down and Priority is not Low")
	})
	it("holds when any one group holds for the sample", () => {
		expect(holds(rules, steps)).toBe(true)
		expect(holds(rules, editStep(steps, "ticket", (s) => ({ ...s, sample: "t-40912", test: null })))).toBe(false)
	})
	it("asks a lone trigger for a step after it", () => {
		expect(publishProblemsOf([findStep(steps, "ticket")!], seedConnections)).toEqual([{ step: "ticket", text: "Add a step after the trigger" }])
	})
})

describe("workflow builder: routes", () => {
	it("prints and parses every screen", () => {
		expect(WorkflowRoute.print(WorkflowRoute.Workflows())).toBe("/")
		expect(WorkflowRoute.print(WorkflowRoute.Workflow({ params: { id: "lead-intake" } }))).toBe("/workflows/lead-intake")
		expect(WorkflowRoute.print(WorkflowRoute.Workflow({ params: { id: "lead-intake" }, search: { step: "reply" } }))).toBe("/workflows/lead-intake?step=reply")
		expect(WorkflowRoute.print(WorkflowRoute.Runs({ params: { id: "lead-intake" } }))).toBe("/workflows/lead-intake/runs")
		expect(WorkflowRoute.print(WorkflowRoute.Run({ params: { id: "lead-intake", run: "run-1" } }))).toBe("/workflows/lead-intake/runs/run-1")
		expect(WorkflowRoute.print(WorkflowRoute.History({ search: { status: "failed", workflow: "event-signups" } }))).toBe("/history?status=failed&workflow=event-signups")
		expect(WorkflowRoute.print(WorkflowRoute.Workflows({ search: { folder: "sales" } }))).toBe("/?folder=sales")
		expect(WorkflowRoute.print(WorkflowRoute.Templates())).toBe("/templates")
		const unknown = WorkflowRoute.parse("/nowhere/at/all")
		expect(unknown._tag === "Some" && unknown.value._tag).toBe("NotFound")
	})
})
