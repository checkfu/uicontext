import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { undoId, undoOf, unmergeId, unmergeOf } from "../../src/templates/helpdesk/components/commands.ts"
import { fillMacro, inView, queueOrder, type SlaClock, slaOf, slaState, slaText, unfilled } from "../../src/templates/helpdesk/domain/Helpdesk.ts"
import { HelpdeskRoute, ticketRoute } from "../../src/templates/helpdesk/routes.ts"
import { Helpdesk, HelpdeskFixture } from "../../src/templates/helpdesk/services/Helpdesk.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { sampleClock } from "../../src/templates/shared/clock.ts"

// the sample time, as the services read it
const sampleMillis = () => Effect.runSync(sampleClock)

// The helpdesk's sample service: what a backend must do for the template to work, checked against the
// in-memory implementation, and the pure pieces the screens lean on (the SLA clock, macros, undo).

const run = <A, E>(effect: Effect.Effect<A, E, Helpdesk>, fixture: "sample" | "worst" | "empty" = "sample") =>
	Effect.runPromise(effect.pipe(Effect.provide(Helpdesk.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(HelpdeskFixture, fixture)))))))

describe("helpdesk: sample service", () => {
	it("holds 80 tickets, each from a real customer, with SLA clocks only where the team owes a reply", () =>
		run(Effect.gen(function* () {
			const desk = yield* Helpdesk
			const tickets = yield* desk.tickets
			const customers = yield* desk.customers
			expect(tickets.length).toBe(80)
			for (const t of tickets) {
				expect(customers.some((c) => c.id === t.requester)).toBe(true)
				expect(t.sla === null).toBe(!(t.status === "new" || t.status === "open"))
			}
			const now = new Date(sampleMillis()).toISOString()
			// some breached, one a few seconds from its first-reply target
			expect(tickets.filter((t) => t.sla !== null && slaState(t.sla, now) === "breached").length).toBeGreaterThan(3)
			const ticking = tickets.find((t) => t.id === "4820")!
			expect(ticking.sla?.kind).toBe("first-reply")
			expect(Date.parse(ticking.sla!.due) - sampleMillis()).toBeGreaterThan(0)
			expect(Date.parse(ticking.sla!.due) - sampleMillis()).toBeLessThan(60_000)
		})))

	it("replies: answers the customer, stops the next-reply clock, and refuses unfilled variables", () =>
		run(Effect.gen(function* () {
			const desk = yield* Helpdesk
			const before = (yield* desk.ticket("4818")).ticket
			expect(before.sla?.kind).toBe("next-reply")
			const refused = yield* Effect.flip(desk.post({ ticket: "4818", kind: "reply", body: "Hi {{custmer.name}}", attachments: [], status: null, tags: [] }))
			expect(refused).toMatchObject({ _tag: "HelpdeskRefused" })
			yield* desk.post({ ticket: "4818", kind: "note", body: "Checked the jobs.", attachments: [], status: null, tags: [] })
			yield* desk.post({ ticket: "4818", kind: "reply", body: "Fixed, Rosa.", attachments: [], status: "pending", tags: ["fixed"] })
			const after = yield* desk.ticket("4818")
			expect(after.ticket).toMatchObject({ status: "pending", awaitingSince: null, sla: null })
			expect(after.ticket.tags).toContain("fixed")
			expect(after.posts.slice(-2).map((p) => p.kind)).toEqual(["note", "reply"])
			// the note doesn't count as a message the customer saw
			expect(after.ticket.preview).toBe("Fixed, Rosa.")
		})))

	it("solves an unowned ticket for whoever solved it, sends the survey, and restores on undo", () =>
		run(Effect.gen(function* () {
			const desk = yield* Helpdesk
			yield* desk.update({ id: "4820", key: "status", value: "solved" })
			const solved = (yield* desk.ticket("4820")).ticket
			expect(solved).toMatchObject({ status: "solved", assignee: "ana", sla: null })
			expect(solved.satisfaction?.rating).toBeNull()
			expect(yield* Effect.flip(desk.update({ id: "4820", key: "status", value: "new" }))).toMatchObject({ reason: expect.stringContaining("can’t go back to New") })
			yield* desk.restore("4820", { status: "new", assignee: null })
			expect((yield* desk.ticket("4820")).ticket).toMatchObject({ status: "new", assignee: null, satisfaction: null })
		})))

	it("offers the duplicate, merges it with its conversation, and takes the merge back", () =>
		run(Effect.gen(function* () {
			const desk = yield* Helpdesk
			expect((yield* desk.ticket("4818")).duplicate?.id).toBe("4816")
			const posts = (yield* desk.ticket("4816")).posts.length
			yield* desk.merge("4816", "4818")
			const into = yield* desk.ticket("4818")
			expect(into.posts.filter((p) => p.mergedFrom === "4816").length).toBe(posts)
			expect((yield* desk.ticket("4816")).ticket).toMatchObject({ mergedInto: "4818", status: "solved" })
			expect(yield* Effect.flip(desk.post({ ticket: "4816", kind: "reply", body: "Hi", attachments: [], status: null, tags: [] }))).toMatchObject({ reason: expect.stringContaining("merged into #4818") })
			yield* desk.unmerge("4816")
			expect((yield* desk.ticket("4816")).ticket).toMatchObject({ mergedInto: null, status: "new" })
			expect((yield* desk.ticket("4816")).posts.length).toBe(posts)
		})))

	it("drafts a reply only from published articles that fit the question", () =>
		run(Effect.gen(function* () {
			const desk = yield* Helpdesk
			const drafted = (yield* desk.ticket("4818")).suggestion
			expect(drafted?.sources.map((s) => s.id)).toEqual(["a3"])
			expect(drafted?.body.startsWith("Hi Rosa,")).toBe(true)
			// a refund-permissions question gets no draft rather than a wrong one
			expect((yield* desk.ticket("4780")).suggestion).toBeNull()
		})))

	it("validates settings: SLA targets, macro variables and the last channel", () =>
		run(Effect.gen(function* () {
			const desk = yield* Helpdesk
			expect((yield* Effect.flip(desk.changeSettings({ _tag: "SetSla", priority: "high", firstReply: 600, nextReply: 60, resolution: 120 }))).reason).toContain("first reply")
			yield* desk.changeSettings({ _tag: "SetSla", priority: "urgent", firstReply: 30, nextReply: 60, resolution: 240 })
			expect((yield* desk.tickets).find((t) => t.id === "4820")?.sla?.minutes).toBe(30)
			expect((yield* Effect.flip(desk.changeSettings({ _tag: "SaveMacro", id: null, name: "Bad", body: "Hi {{nme}}", status: null, tags: [] }))).reason).toContain("{{nme}}")
			yield* desk.changeSettings({ _tag: "SetChannel", id: "chat", on: false })
			yield* desk.changeSettings({ _tag: "SetChannel", id: "form", on: false })
			expect((yield* Effect.flip(desk.changeSettings({ _tag: "SetChannel", id: "email", on: false }))).reason).toContain("at least one channel")
		})))

	it("starts empty, or with 483 tickets and a 50-message conversation in the worst case", async () => {
		expect(await run(Effect.gen(function* () { return yield* (yield* Helpdesk).tickets }), "empty")).toEqual([])
		const worst = await run(Effect.gen(function* () {
			const desk = yield* Helpdesk
			return { tickets: (yield* desk.tickets).length, posts: (yield* desk.ticket("9001")).posts.length }
		}), "worst")
		expect(worst).toEqual({ tickets: 483, posts: 50 })
	})
})

describe("helpdesk: pure pieces", () => {
	const at = (minutes: number) => new Date(Date.parse("2026-12-01T12:00:00Z") + minutes * 60_000).toISOString()
	const clock: SlaClock = { kind: "first-reply", due: at(0), minutes: 240 }

	it("counts the SLA down, warns in the last quarter or hour, and never rounds a breach to zero", () => {
		expect([slaText(clock, at(-300)), slaText(clock, at(-45)), slaText(clock, at(-0.5)), slaText(clock, at(0.2)), slaText(clock, at(75)), slaText(clock, at(-3000))])
			.toEqual(["5h 00m", "45m", "<1m", "−1m", "−1h 15m", "2d 2h"])
		expect([slaState(clock, at(-300)), slaState(clock, at(-50)), slaState(clock, at(1))]).toEqual(["ok", "risk", "breached"])
	})

	it("runs the first reply, then the next, and stops while pending", () => {
		const base = { id: "1", subject: "", status: "open" as const, priority: "high" as const, channel: "email" as const, requester: "c1", assignee: null, group: null, tags: [],
			createdAt: at(0), updatedAt: at(0), due: null, firstReplyAt: null, solvedAt: null, awaitingSince: null, preview: "", messages: 1, satisfaction: null, mergedInto: null }
		const policies = [{ priority: "high" as const, firstReply: 60, nextReply: 120, resolution: 600 }]
		expect(slaOf(base, policies)).toMatchObject({ kind: "first-reply", due: at(60) })
		expect(slaOf({ ...base, firstReplyAt: at(10), awaitingSince: at(30) }, policies)).toMatchObject({ kind: "next-reply", due: at(150) })
		expect(slaOf({ ...base, firstReplyAt: at(10) }, policies)).toMatchObject({ kind: "resolution", due: at(600) })
		expect(slaOf({ ...base, status: "pending" }, policies)).toBeNull()
		const ticket = { ...base, sla: { kind: "first-reply" as const, due: at(60), minutes: 60 } }
		expect([inView("breaching", ticket, "ana", at(61)), inView("unassigned", ticket, "ana", at(0)), inView("mine", ticket, "ana", at(0))]).toEqual([true, true, false])
		expect(queueOrder("open", [{ ...ticket, id: "late", sla: { ...ticket.sla, due: at(90) } }, ticket], "ana", at(0)).map((t) => t.id)).toEqual(["1", "late"])
	})

	it("fills macro variables and keeps the ones it doesn't know, so they're caught", () => {
		const filled = fillMacro("Hi {{customer.first_name}}, re {{ticket.id}} at {{org.name}}. {{agent.first_name}} {{oops}}", { customer: "Rosa Delgado", org: null, agent: "Ana Lima", ticket: "4818" })
		expect(filled).toBe("Hi Rosa, re #4818 at your team. Ana {{oops}}")
		expect(unfilled(filled)).toEqual(["{{oops}}"])
	})

	it("carries Undo in toast ids", () => {
		const done = [{ id: "4820", status: "new" as const, assignee: null }, { id: "4819", status: "open" as const, assignee: "priya" }]
		expect(undoOf(undoId(3, done))).toEqual(done)
		expect(undoOf("tagged:3")).toBeUndefined()
		expect(unmergeOf(unmergeId(4, "4816"))).toBe("4816")
	})

	it("prints and parses every route", () => {
		for (const route of [HelpdeskRoute.Queue(), HelpdeskRoute.View({ params: { view: "mine" } }), ticketRoute("4818", "open"), HelpdeskRoute.Org({ params: { id: "o1" } }), HelpdeskRoute.SettingsTab({ params: { tab: "macros" } })]) {
			const parsed = HelpdeskRoute.parse(HelpdeskRoute.print(route))
			expect(parsed._tag === "Some" ? parsed.value._tag : "None").toBe(route._tag)
		}
	})
})
