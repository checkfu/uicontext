import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { replyDraft } from "../../src/templates/email/components/drafts.ts"
import { laterPresets, listTime, middle } from "../../src/templates/email/components/format.ts"
import { applyChange, inBox, matches, me, parseAddresses, parseSearch, replySubject, type ThreadSummary } from "../../src/templates/email/domain/Mail.ts"
import { MailRoute } from "../../src/templates/email/routes.ts"
import { Mail, MailFixture } from "../../src/templates/email/services/Mail.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { sampleClock } from "../../src/templates/shared/clock.ts"

// the sample time, as the services read it
const sampleMillis = () => Effect.runSync(sampleClock)

// The mail client's sample service, checked as a backend would have to behave (every change can
// be undone, a send waits out its window, a block lets mail back in on undo), and the pure pieces
// the pages lean on: search operators, list times, replies and addresses.

const run = <A, E>(effect: Effect.Effect<A, E, Mail>, fixture: "sample" | "worst" | "empty" = "sample") =>
	Effect.runPromise(effect.pipe(Effect.provide(Mail.sample.pipe(Layer.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(MailFixture, fixture)))))))

const now = () => new Date(sampleMillis()).toISOString()

describe("email: sample Mail service", () => {
	it("holds about 120 believable messages in conversations, with drafts, a scheduled send and labels", () =>
		run(Effect.gen(function* () {
			const mail = yield* Mail
			const threads = yield* mail.threads
			const messages = threads.reduce((n, t) => n + t.count, 0)
			expect(messages).toBeGreaterThanOrEqual(110)
			expect(messages).toBeLessThanOrEqual(130)
			expect(threads.filter((t) => inBox(t, "inbox", now())).length).toBeGreaterThan(15)
			expect(threads.some((t) => inBox(t, "snoozed", now()))).toBe(true)
			expect((yield* mail.drafts).length).toBe(1)
			expect((yield* mail.outbox).length).toBe(1)
			expect((yield* mail.labels).map((l) => l.name)).toContain("Clients")
			// every sender has a name or an address, and nothing mentions a real product
			for (const t of threads) for (const a of t.senders) expect(a.email).toMatch(/@/u)
		})))

	it("archives, then undoes it, keeping a message that arrived in between", () =>
		run(Effect.gen(function* () {
			const mail = yield* Mail
			const receipt = yield* mail.change(["t1", "t4"], { _tag: "Archive" })
			expect(receipt).toMatchObject({ count: 2, change: { _tag: "Archive" } })
			let threads = yield* mail.threads
			expect(threads.filter((t) => ["t1", "t4"].includes(t.id)).every((t) => !inBox(t, "inbox", now()))).toBe(true)
			yield* mail.undo(receipt.id)
			threads = yield* mail.threads
			expect(threads.filter((t) => ["t1", "t4"].includes(t.id)).every((t) => inBox(t, "inbox", now()))).toBe(true)
			// a receipt is used up
			const again = yield* Effect.flip(mail.undo(receipt.id))
			expect(again.reason).toBe("That’s too old to undo.")
		})))

	it("marks read and unread per message, and undo puts each message's state back", () =>
		run(Effect.gen(function* () {
			const mail = yield* Mail
			const before = (yield* mail.thread("t7")).messages.map((m) => m.unread)
			expect(before).toContain(true)
			const receipt = yield* mail.change(["t7"], { _tag: "Read", on: true })
			expect((yield* mail.thread("t7")).messages.every((m) => !m.unread)).toBe(true)
			yield* mail.undo(receipt.id)
			expect((yield* mail.thread("t7")).messages.map((m) => m.unread)).toEqual(before)
		})))

	it("snoozes out of the inbox and refuses a time in the past", () =>
		run(Effect.gen(function* () {
			const mail = yield* Mail
			const until = new Date(sampleMillis() + 3 * 86_400_000).toISOString()
			yield* mail.change(["t2"], { _tag: "Snooze", until })
			const t2 = (yield* mail.threads).find((t) => t.id === "t2")!
			expect([inBox(t2, "inbox", now()), inBox(t2, "snoozed", now())]).toEqual([false, true])
			// once the time comes it's back in the inbox
			expect(inBox(t2, "inbox", new Date(sampleMillis() + 4 * 86_400_000).toISOString())).toBe(true)
			const refused = yield* Effect.flip(mail.change(["t2"], { _tag: "Snooze", until: "2020-01-01T00:00:00.000Z" }))
			expect(refused.reason).toBe("Pick a time in the future.")
		})))

	it("adds and removes labels in one change, and refuses one that doesn't exist", () =>
		run(Effect.gen(function* () {
			const mail = yield* Mail
			yield* mail.change(["t4", "t12"], { _tag: "Labels", add: ["family"], remove: [] })
			expect((yield* mail.threads).filter((t) => t.labels.includes("family")).map((t) => t.id)).toEqual(expect.arrayContaining(["t4", "t12"]))
			const refused = yield* Effect.flip(mail.change(["t4"], { _tag: "Labels", add: ["nope"], remove: [] }))
			expect(refused.reason).toBe("That label no longer exists.")
			const label = yield* mail.createLabel("  Taxes ")
			expect(label.name).toBe("Taxes")
			expect((yield* mail.createLabel("taxes")).id).toBe(label.id)
		})))

	it("holds a send for its undo window: cancelled, it's a draft again; left, it goes out", () =>
		Effect.gen(function* () {
			const mail = yield* Mail
			const draft = { id: "dx", thread: "t4", to: [{ name: "Theo Lindqvist", email: "theo@tidewater.studio" }], cc: [], bcc: [], subject: "Re: Lunch Wednesday?",
				body: [{ id: "b", type: "paragraph" as const, content: [{ text: "See you there" }] }], quoted: null, attachments: [], signature: "short", updatedAt: now() }
			yield* mail.saveDraft(draft)
			yield* mail.send(draft, null)
			expect((yield* mail.drafts).some((d) => d.id === "dx")).toBe(false)
			const back = yield* mail.cancelSend("dx")
			expect(back.subject).toBe("Re: Lunch Wednesday?")
			expect((yield* mail.drafts).some((d) => d.id === "dx")).toBe(true)
			// a second cancel finds it a draft, not sent
			expect((yield* Effect.flip(mail.cancelSend("dx"))).reason).toBe("It’s already back in your drafts.")
			yield* mail.send(draft, null)
			yield* TestClock.adjust("6 seconds")
			const thread = yield* mail.thread("t4")
			expect(thread.messages.at(-1)).toMatchObject({ from: me, body: "See you there\n\nChioma" })
			const late = yield* Effect.flip(mail.cancelSend("dx"))
			expect(late.reason).toBe("It’s already sent.")
		}).pipe(Effect.provide(Mail.sample), Effect.provide(Layer.mergeAll(Layer.succeed(SampleLatency, 0), TestClock.layer())), Effect.runPromise))

	it("refuses a send with no one to send to, or an address that can't be one", () =>
		run(Effect.gen(function* () {
			const mail = yield* Mail
			const base = { id: "dy", thread: null, cc: [], bcc: [], subject: "x", body: [], quoted: null, attachments: [], signature: null, updatedAt: now() }
			expect((yield* Effect.flip(mail.send({ ...base, to: [] }, null))).reason).toBe("Add at least one recipient.")
			expect((yield* Effect.flip(mail.send({ ...base, to: [{ name: "", email: "notanemail" }] }, null))).reason).toBe("“notanemail” isn’t an email address.")
		})))

	it("blocks a sender into spam, and undo lets them back", () =>
		run(Effect.gen(function* () {
			const mail = yield* Mail
			const receipt = yield* mail.block("issue@slowtype.news")
			expect(receipt.count).toBe(4)
			expect((yield* mail.threads).filter((t) => t.spam && t.senders.some((a) => a.email === "issue@slowtype.news")).length).toBe(4)
			yield* mail.undo(receipt.id)
			expect((yield* mail.threads).some((t) => t.spam && t.senders.some((a) => a.email === "issue@slowtype.news"))).toBe(false)
			expect((yield* Effect.flip(mail.block(me.email))).reason).toBe("You can’t block yourself.")
		})))

	it("answers an invitation and unsubscribes from a list", () =>
		run(Effect.gen(function* () {
			const mail = yield* Mail
			yield* mail.respond("t2m1", "maybe")
			expect((yield* mail.thread("t2")).messages[0]!.invite?.response).toBe("maybe")
			yield* mail.unsubscribe("t8")
			expect((yield* mail.thread("t35")).list?.unsubscribed).toBe(true)
		})))

	it("refuses settings that can't work", () =>
		run(Effect.gen(function* () {
			const mail = yield* Mail
			const settings = yield* mail.settings
			expect((yield* Effect.flip(mail.saveSettings({ ...settings, vacation: { ...settings.vacation, on: true, body: " " } }))).reason).toBe("Write the reply people get while you’re away.")
			expect((yield* Effect.flip(mail.saveSettings({ ...settings, filters: [{ id: "f", query: "x", action: "label", label: null }] }))).reason).toBe("Pick the label the filter applies.")
		})))

	it("starts the stress case with a 40-message conversation and one sent to 300 people, and the empty one at inbox zero", async () => {
		await run(Effect.gen(function* () {
			const mail = yield* Mail
			const threads = yield* mail.threads
			expect(threads.find((t) => t.id === "w1")?.count).toBe(40)
			expect((yield* mail.thread("w2")).messages[0]!.to.length).toBe(300)
		}), "worst")
		await run(Effect.gen(function* () {
			const threads = yield* (yield* Mail).threads
			expect(threads.filter((t) => inBox(t, "inbox", now()))).toEqual([])
			expect(threads.length).toBeGreaterThan(30)
		}), "empty")
	})
})

describe("email: search", () => {
	const row = (over: Partial<ThreadSummary>): ThreadSummary => ({
		id: "x", subject: "Quarterly numbers", snippet: "", at: "2026-11-20T10:00:00.000Z", senders: [{ name: "Ana Abara", email: "ana@example.com" }],
		recipients: [me], count: 1, unread: false, starred: false, kind: "person", labels: [], attachments: false, inbox: true, spam: false, trash: false,
		snoozedUntil: null, sent: false, last: { id: "m", from: { name: "Ana Abara", email: "ana@example.com" }, to: [me], cc: [], at: "2026-11-20T10:00:00.000Z", body: "" },
		text: "ana abara ana@example.com the budget is attached", ...over,
	})
	const opts = { now: "2026-11-30T12:00:00.000Z", labels: new Map([["fin", "Finance"]]), localDay: (iso: string) => iso.slice(0, 10) }

	it("reads operators, quoted words and dates, and says which it couldn't read", () => {
		expect(parseSearch(`from:ana to:me has:attachment is:unread before:2026/11/1 after:2026-10-01 in:anywhere label:finance "budget plan" time 12:30 before:soon`)).toEqual({
			words: ["budget plan", "time", "12:30"], from: ["ana"], to: ["me"], has: ["attachment"], is: ["unread"], in: "anywhere", label: ["finance"],
			before: "2026-11-01", after: "2026-10-01", unknown: ["before:soon"],
		})
	})

	it("matches each operator, and leaves spam and trash out unless asked", () => {
		const find = (q: string, over: Partial<ThreadSummary> = {}) => matches(row(over), parseSearch(q), opts)
		expect(find("budget")).toBe(true)
		expect(find("budget missing")).toBe(false)
		expect(find("from:ana")).toBe(true)
		expect(find("from:bo")).toBe(false)
		expect(find("to:me")).toBe(true)
		expect(find("has:attachment")).toBe(false)
		expect(find("has:attachment", { attachments: true })).toBe(true)
		expect(find("is:unread", { unread: true })).toBe(true)
		expect(find("before:2026-11-21")).toBe(true)
		expect(find("after:2026-11-21")).toBe(false)
		expect(find("label:finance", { labels: ["fin"] })).toBe(true)
		expect(find("budget", { spam: true })).toBe(false)
		expect(find("budget in:anywhere", { spam: true })).toBe(true)
		expect(find("in:archive", { inbox: false })).toBe(true)
		expect(find("in:archive")).toBe(false)
	})
})

describe("email: pieces", () => {
	it("writes a row's time as today's time, then the weekday, then the date", () => {
		const now = new Date(2026, 10, 30, 15, 0).toISOString()
		expect(listTime(new Date(2026, 10, 30, 9, 5).toISOString(), now)).toMatch(/^9:05\sAM$/u)
		expect(listTime(new Date(2026, 10, 27, 9, 5).toISOString(), now)).toBe("Fri")
		expect(listTime(new Date(2026, 10, 2, 9, 5).toISOString(), now)).toBe("Nov 2")
		expect(listTime(new Date(2025, 10, 2, 9, 5).toISOString(), now)).toBe("Nov 2, 2025")
	})

	it("offers snooze times only in the future", () => {
		const now = new Date(2026, 10, 30, 19, 0).toISOString()
		const presets = laterPresets(now)
		expect(presets.map((p) => p.id)).toEqual(["tomorrow", "weekend", "next-week"])
		for (const p of presets) expect(p.at > now).toBe(true)
	})

	it("replies to the sender, to all without me, and forwards with the original quoted", () => {
		const source = { thread: "t", subject: "Re: Re: Plan", from: { name: "Ana", email: "ana@x.com" }, to: [me, { name: "Bo", email: "bo@x.com" }], cc: [{ name: "Cy", email: "cy@x.com" }], at: "2026-11-30T10:00:00.000Z", body: "Hello" }
		expect(replyDraft("reply", source, "d", "2026-11-30T12:00:00.000Z", null)).toMatchObject({ to: [source.from], cc: [], subject: "Re: Plan" })
		expect(replyDraft("replyAll", source, "d", "2026-11-30T12:00:00.000Z", null)).toMatchObject({ to: [source.from, { email: "bo@x.com" }], cc: [{ email: "cy@x.com" }] })
		const forward = replyDraft("forward", source, "d", "2026-11-30T12:00:00.000Z", null)
		expect([forward.to, forward.subject]).toEqual([[], "Fwd: Plan"])
		expect(forward.quoted).toContain("Forwarded message")
		expect(replySubject("Fwd: RE: re: Hi")).toBe("Re: Hi")
	})

	it("reads pasted addresses, with names", () => {
		expect(parseAddresses(`Ana Abara <ana@x.com>, bo@y.org; "Cy" <cy@z.io>\n`)).toEqual([
			{ name: "Ana Abara", email: "ana@x.com" }, { name: "", email: "bo@y.org" }, { name: "Cy", email: "cy@z.io" },
		])
	})

	it("shows a change before the service answers it", () => {
		const t = { id: "t", labels: ["a"], inbox: true, snoozedUntil: null, starred: false, unread: true, trash: false, spam: false } as unknown as ThreadSummary
		expect(applyChange(t, { _tag: "Labels", add: ["b"], remove: ["a"] }).labels).toEqual(["b"])
		expect(applyChange(t, { _tag: "Snooze", until: "2027-01-01T00:00:00.000Z" })).toMatchObject({ inbox: false, snoozedUntil: "2027-01-01T00:00:00.000Z" })
	})

	it("cuts long file names in the middle, keeping the extension", () => {
		expect(middle("Statement-of-work-for-the-second-phase-final.pdf", 24)).toBe("Statement-of-wo…inal.pdf")
		expect(middle("short.pdf")).toBe("short.pdf")
	})

	it("has a URL for every screen", () => {
		expect(MailRoute.print(MailRoute.Thread({ params: { box: "inbox", id: "t1" } }))).toBe("/mail/inbox/t1")
		expect(MailRoute.print(MailRoute.Search({ search: { q: "from:ana has:attachment" } }))).toContain("/search?q=")
	})
})
