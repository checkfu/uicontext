import { readFileSync } from "node:fs"
import { dirname, relative, resolve } from "node:path"
import { Effect, Layer, Redacted, Stream } from "effect"
import { changePolicySetting, lockedReason, mayChange } from "../../src/domain/ChangePolicy.ts"
import { describe, expect, it } from "vitest"
import { formatStamp } from "../../src/domain/Time.ts"
import { scheduleSentence } from "../../src/ScheduledTasks.ts"
import { appMentions, askedBefore, cardFields, draftFrom, type Entry, expiresWords, modelOf, planSteps, turnState, type GroupSession, sectionOf, mentionedIn, skillCommands, parseSchedule, possessive, routineName } from "../../src/templates/bot-console/domain/Bot.ts"
import { BotsRoute, panelOf, reportHref, routineHref } from "../../src/templates/bot-console/routes.ts"
import { Bots } from "../../src/templates/bot-console/services/Bots.ts"
import { membersOf, taughtByOthers } from "../../src/templates/bot-console/team.ts"
import { accountLine, addOf, loginsOf } from "../../src/templates/bot-console/secrets.ts"
import { channelRowsOf, channelsSummary, threadMeta, threadOutcome } from "../../src/templates/bot-console/channels.ts"
import { resultsOf, snippetOf } from "../../src/templates/bot-console/search.ts"
import { alertsState, checkInHint, fallbackChoices, modelChoices, modelNote, turnModelMenu, turnModelOf } from "../../src/templates/bot-console/settings.ts"
import { notesFrom } from "../../src/templates/bot-console/memoryImport.ts"
import { MembersPage } from "../../src/templates/bot-console/pages/members/MembersPage.ts"
import { JoinPage } from "../../src/templates/bot-console/pages/members/JoinPage.ts"
import { BudgetsPanel } from "../../src/templates/bot-console/components/BudgetsPanel.ts"
import { limitProblem, resetsOn, resetsWords, stopped, withLimit } from "../../src/templates/bot-console/budgets.ts"
import { ActivityPage } from "../../src/templates/bot-console/pages/activity/ActivityPage.ts"
import { activityFilters, activityFor, activityLead, activitySeed } from "../../src/templates/bot-console/activity.ts"
import { cardWhy, covers, decide, mustAskOf, sampleVerdict, SAVE_RULE } from "../../src/templates/bot-console/review.ts"
import { LIVE_POST_AFTER } from "../../src/templates/bot-console/services/Bots.ts"
import { auditToCsv, filterAudit } from "../../src/Audit.ts"
import { PolicyPage } from "../../src/templates/bot-console/pages/policy/PolicyPage.ts"
import { createRefusal, policyChangeOf, policyItems } from "../../src/templates/bot-console/policy.ts"
import { ConnectionsPage } from "../../src/templates/bot-console/pages/connections/ConnectionsPage.ts"
import { ssr, textOf } from "../kit-harness.ts"
import { ChannelsPanelNoDeps } from "../../src/templates/bot-console/components/ChannelsPanel.ts"
import { seed as botSeed } from "../../src/templates/bot-console/services/seed.ts"
import { worstSeed } from "../../src/templates/bot-console/services/worst.ts"
import { Approval } from "../../src/Approval.ts"
import { sessionLimit, totalOf, totalsBy, unpricedNote } from "../../src/templates/bot-console/usage.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { CONVERSATION_PAGE, drawnBlocks, drawnFrom, entryDomId } from "../../src/templates/bot-console/components/Conversation.ts"
import { hugeSeed } from "../../src/templates/bot-console/services/huge.ts"
import { sampleLinkCards } from "../../src/templates/bot-console/services/links.ts"
import { previewLinks } from "../../src/domain/MessageCard.ts"
import { TestClock } from "effect/testing"

const reasonOf = (error: { readonly _tag: string }) => ("reason" in error ? String(error.reason) : error._tag)

// Bots' sample service: what a backend must do for the template to work, checked against the
// in-memory implementation, plus the words its screens read and show.

const run = <A, E>(effect: Effect.Effect<A, E, Bots>) =>
	Effect.runPromise(effect.pipe(Effect.provide(Bots.sample), Effect.provide(Layer.succeed(SampleLatency, 0))))

const first = <A>(stream: Stream.Stream<A, unknown>) => Stream.runHead(stream).pipe(Effect.map((head) => (head._tag === "Some" ? head.value : undefined)), Effect.orDie)
const settled = (bots: Bots["Service"], bot: string) => first(bots.session(bot).pipe(Stream.filter((s) => !s.running)))

describe("bots: sample service", () => {
	it("starts with six bots, one primary, each with a week of runs and reports", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const list = (yield* first(bots.bots)) ?? []
			expect(list.map((b) => b.id).sort()).toEqual(["juno", "mae", "otto", "pip", "sol", "wren"])
			expect(list.filter((b) => b.primary).map((b) => b.id)).toEqual(["juno"])
			const routines = (yield* first(bots.routines)) ?? []
			const briefing = routines.find((r) => r.id === "briefing")
			expect(briefing?.runs.length).toBeGreaterThanOrEqual(7)
			const reports = (yield* first(bots.reports)) ?? []
			expect(reports.filter((r) => r.bot === "sol").length).toBeGreaterThanOrEqual(7)
			expect(routines.find((r) => r.id === "stock")?.runs.some((x) => x.status === "failed")).toBe(true)
			expect(((yield* first(bots.waiting)) ?? []).map((w) => w.bot).sort()).toEqual(["mae", "otto", "pip", "wren"])
		})))

	it("says how a turn went: a failed one names why and what it ran on; asked again, it answers with its model and cost", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const before = (yield* first(bots.session("sol")))!
			const failed = before.entries.find((e) => e.id === "s4")!
			expect(failed).toMatchObject({ _tag: "Reply", failed: "The orders app didn't answer in time. Nothing was changed.", model: "Quill 4", fellBack: true })
			expect(failed._tag === "Reply" && turnState(failed)).toBe("failed")
			const asked = askedBefore(before.entries, "s4")
			expect(asked).toBe("How did the wholesale orders do last week?")
			yield* bots.send("sol", asked!, [])
			const after = (yield* settled(bots, "sol"))!
			const answer = after.entries.at(-1)!
			expect(answer).toMatchObject({ _tag: "Reply", status: "done", model: "Quill 4" })
			expect(answer._tag === "Reply" && answer.failed).toBe(undefined)
			expect(answer._tag === "Reply" && answer.cost! > 0 && answer.startedAt !== undefined).toBe(true)
		})))

	it("ticks off a working reply's plan up to the step it's on", () => {
		const reply = { _tag: "Reply" as const, id: "r", from: "sol", text: "", at: "2026-12-07T09:00:00.000Z", status: "working" as const, doing: "Compare", plan: ["Read", "Compare", "Write"] }
		expect(planSteps(reply).map((x) => x.status)).toEqual(["done", "in-progress", "not-started"])
		expect(turnState({ ...reply, status: "stopped" })).toBe("stopped")
	})

	it("answers a bot's question once: it says what it heard, and the card stops waiting", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const empty = yield* Effect.flip(bots.answer("wren", "wren-cafes", " "))
			expect(empty.reason).toBe("Write an answer first.")
			yield* bots.answer("wren", "wren-cafes", "lantern, harbor")
			const session = yield* settled(bots, "wren")
			const question = session?.entries.find((e) => e.id === "wren-cafes")
			expect(question).toMatchObject({ _tag: "Question", answer: "lantern, harbor" })
			expect(session?.entries.at(-1)).toMatchObject({ _tag: "Reply", text: "Got it: Lantern Roasters and Harbor & Pine. I'll go from there." })
			expect(((yield* first(bots.waiting)) ?? []).some((w) => w.entry === "wren-cafes")).toBe(false)
			const again = yield* Effect.flip(bots.answer("wren", "wren-cafes", "fieldnote"))
			expect(again.reason).toBe("This was already answered.")
		})))

	it("keeps pages: shares one by a new address each time, turns the link off, and removes one", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const pages = yield* bots.pages
			expect(pages.map((p) => p.id)).toEqual(["support-week", "green-coffee"])
			expect(pages.find((p) => p.id === "green-coffee")?.url).toBeNull()
			yield* bots.changePage("green-coffee", "Share")
			const first = (yield* bots.pages).find((p) => p.id === "green-coffee")?.url
			expect(first).toMatch(/^https:\/\/pages\./u)
			yield* bots.changePage("green-coffee", "Unshare")
			expect((yield* bots.pages).find((p) => p.id === "green-coffee")?.url).toBeNull()
			yield* bots.changePage("green-coffee", "Share")
			expect((yield* bots.pages).find((p) => p.id === "green-coffee")?.url).not.toBe(first)
			yield* bots.changePage("support-week", "Remove")
			expect((yield* bots.pages).map((p) => p.id)).toEqual(["green-coffee"])
			expect((yield* Effect.flip(bots.changePage("support-week", "Share"))).reason).toBe("That page is gone.")
		})))

	it("seats a team: invites, changes roles, keeps an owner, and lists the bot for the company", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			expect((yield* bots.team("sol")).seats.map((x) => `${x.id}:${x.role}`)).toEqual(["bea:owner"])
			const mae = yield* bots.team("mae")
			expect(mae.shared).toBe(true)
			expect(mae.seats.map((x) => x.role)).toEqual(["owner", "collaborator", "manager"])
			expect((yield* Effect.flip(bots.changeTeam("mae", { _tag: "Invite", email: "nope", role: "collaborator" }))).reason).toBe("That isn't an email address.")
			expect((yield* Effect.flip(bots.changeTeam("mae", { _tag: "Invite", email: "Ana@northfield.example", role: "manager" }))).reason).toBe("ana@northfield.example already has a seat.")
			yield* bots.changeTeam("mae", { _tag: "Invite", email: "lu@northfield.example", role: "manager" })
			expect((yield* bots.team("mae")).invited.map((i) => i.email)).toEqual(["kei@northfield.example", "lu@northfield.example"])
			expect((yield* Effect.flip(bots.changeTeam("mae", { _tag: "Remove", person: "bea" }))).reason).toBe("A bot needs an owner. Make someone else owner first.")
			yield* bots.changeTeam("mae", { _tag: "Role", person: "tomas", role: "owner" })
			yield* bots.changeTeam("mae", { _tag: "Remove", person: "bea" })
			expect((yield* bots.team("mae")).seats.map((x) => x.id)).toEqual(["ana", "tomas"])
			yield* bots.changeTeam("sol", { _tag: "Share", on: true })
			expect((yield* bots.team("sol")).shared).toBe(true)
		})))

	it("says what collaborators taught that waits for a manager", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			expect(taughtByOthers(yield* bots.memory("mae")).map((e) => e.author)).toEqual(["Ana Ruiz"])
			expect(membersOf(yield* bots.team("mae")).editable).toEqual(["ana", "tomas"])
		})))

	it("keeps secrets by name and site, signs logins in, and never hands a value back", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const value = Redacted.make("sk-live-123")
			expect(loginsOf(yield* bots.secrets("otto")).map((l) => `${l.host}:${l.stage.label}`)).toEqual(["halden.example:Signed in", "millworks.example:Rejected"])
			expect((yield* Effect.flip(bots.changeSecret("otto", { _tag: "Add", kind: "key", name: "my key", host: "api.portline.example", value }))).reason).toBe("Name it in capitals and underscores, like PORTLINE_API_KEY.")
			expect((yield* Effect.flip(bots.changeSecret("otto", { _tag: "Add", kind: "key", name: "PORTLINE_API_KEY", host: "api.portline.example", value }))).reason).toBe("PORTLINE_API_KEY already exists. Replace its value instead.")
			yield* bots.changeSecret("otto", addOf("key", { name: Redacted.make("roastmap_key"), host: Redacted.make("https://api.roastmap.example/v1"), value }))
			const added = (yield* bots.secrets("otto")).find((x) => x.name === "ROASTMAP_KEY")
			expect(added?.host).toBe("api.roastmap.example")
			expect(JSON.stringify(yield* bots.secrets("otto"))).not.toContain("sk-live-123")
			// a rejected login takes a new password, then signs in; Halden asks for the person
			expect((yield* Effect.flip(bots.changeSecret("otto", { _tag: "SignIn", secret: "s-millworks" }))).reason).toBe("millworks.example turned this password away. Replace it first.")
			yield* bots.changeSecret("otto", { _tag: "Replace", secret: "s-millworks", value })
			yield* bots.changeSecret("otto", { _tag: "SignIn", secret: "s-millworks" })
			yield* bots.changeSecret("otto", { _tag: "SignIn", secret: "s-halden" })
			const stages = Object.fromEntries((yield* bots.secrets("otto")).map((x) => [x.id, x.stage]))
			expect([stages["s-millworks"], stages["s-halden"]]).toEqual(["signedIn", "needsPerson"])
			yield* bots.changeSecret("otto", { _tag: "Remove", secret: "s-portline" })
			expect((yield* Effect.flip(bots.changeSecret("otto", { _tag: "Remove", secret: "s-portline" }))).reason).toBe("That secret is gone.")
		})))

	it("searches what you asked and what bots answered, across conversations and groups", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const hits = yield* bots.search("guji")
			expect(hits.length).toBeGreaterThan(0)
			expect(hits.every((x) => x.text.toLowerCase().includes("guji"))).toBe(true)
			expect(hits.some((x) => x.in._tag === "Group")).toBe(true)
			expect([...hits].map((x) => x.at)).toEqual([...hits].map((x) => x.at).sort().reverse())
			expect((yield* bots.search("guji from:@otto")).every((x) => x.from === "otto")).toBe(true)
			expect(yield* bots.search("   ")).toEqual([])
			const list = (yield* first(bots.bots)) ?? []
			const results = resultsOf(hits, "guji", list, (yield* first(bots.groups)) ?? [], new Date().toISOString())
			// yours first, then the replies
			const sources = results.map((r) => r.source)
			expect(sources).toEqual([...sources].sort((a, b) => Number(a === "Replies") - Number(b === "Replies")))
			expect(results.every((r) => r.href?.startsWith("/bots/") || r.href?.startsWith("/groups/"))).toBe(true)
		})))

	it("cuts a long message down to the words around the match", () => {
		const long = `${"a ".repeat(80)}the Guji lot ships Monday${" b".repeat(80)}`
		const snippet = snippetOf(long, "guji")
		expect(snippet.startsWith("…")).toBe(true)
		expect(snippet.endsWith("…")).toBe(true)
		expect(snippet).toContain("Guji lot")
		expect(snippetOf("Short one", "guji")).toBe("Short one")
	})

	it("gives a routine a webhook whose key shows once, a new key on request, and removes it", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const hookOf = () => Effect.map(first(bots.routines), (all) => all?.find((r) => r.id === "briefing")?.webhook)
			expect((yield* Effect.flip(bots.changeWebhook("briefing", "Rotate"))).reason).toBe("This routine has no webhook.")
			const made = (yield* bots.changeWebhook("briefing", "Create"))!
			const hook = (yield* hookOf())!
			expect(hook.url).toBe(made.url)
			// the routine keeps the address, never the key
			expect(JSON.stringify(hook)).not.toContain(Redacted.value(made.key))
			const again = (yield* bots.changeWebhook("briefing", "Rotate"))!
			expect(again.url).toBe(made.url)
			expect(Redacted.value(again.key)).not.toBe(Redacted.value(made.key))
			expect(yield* bots.changeWebhook("briefing", "Remove")).toBeNull()
			expect(yield* hookOf()).toBeUndefined()
			expect((yield* Effect.flip(bots.changeWebhook("nope", "Create"))).reason).toBe("This routine is gone.")
		})))

	it("runs what would ask when an app's event started the run and nobody can answer, unless review is required", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const events = () => Effect.map(first(bots.session("pip")), (s) => s!.entries.filter((e) => e._tag === "Event").map((e) => (e as Extract<Entry, { _tag: "Event" }>).text))
			const key = (yield* bots.changeAppEvent!("post", { _tag: "Listen", app: "issues" }))!.key
			yield* bots.receiveAppEvent!({ routine: "post", app: "issues", secret: Redacted.value(key), summary: "Launch filed" })
			yield* settled(bots, "pip")
			expect(yield* events()).toContain("Ran with nobody to ask")
			const log = (yield* bots.activity).entries
			expect(log.find((e) => e.action === "Ran an action" && e.place === "Pip")).toMatchObject({ result: { status: "succeeded", label: "Ran with nobody to ask" } })
			yield* bots.requireAutoReview(true)
			yield* bots.receiveAppEvent!({ routine: "post", app: "issues", secret: Redacted.value(key), summary: "Launch moved" })
			yield* settled(bots, "pip")
			expect(yield* events()).toContain("Nobody was there to ask, and your team requires review")
			expect((yield* bots.activity).entries.find((e) => e.place === "Pip" && e.result?.status === "refused")).toMatchObject({ result: { reason: "Nobody was there to ask, and your team requires review" } })
		})))

	it("runs a routine on one app's signed events, refusing an event without its secret", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const routineOf = () => Effect.map(first(bots.routines), (all) => all?.find((r) => r.id === "briefing"))
			expect((yield* Effect.flip(bots.changeAppEvent!("briefing", { _tag: "Rotate" }))).reason).toBe("No app runs this routine yet.")
			const made = (yield* bots.changeAppEvent!("briefing", { _tag: "Listen", app: "issues" }))!
			const listening = (yield* routineOf())!.appEvent!
			expect(listening.app).toBe("issues")
			expect(JSON.stringify(listening)).not.toContain(Redacted.value(made.key))
			const refused = yield* Effect.flip(bots.receiveAppEvent!({ routine: "briefing", app: "issues", secret: "whsec_wrong", summary: "Issue filed" }))
			expect(refused.reason).toBe("The event wasn't signed with this routine's secret.")
			// a new secret stops the old one
			const fresh = (yield* bots.changeAppEvent!("briefing", { _tag: "Rotate" }))!
			expect((yield* Effect.flip(bots.receiveAppEvent!({ routine: "briefing", app: "issues", secret: Redacted.value(made.key), summary: "Issue filed" }))).reason).toMatch(/signed/u)
			yield* bots.receiveAppEvent!({ routine: "briefing", app: "issues", secret: Redacted.value(fresh.key), summary: "Issue filed" })
			const after = (yield* routineOf())!
			expect(after.runs[0]!.startedBy).toBe("Issue tracker: Issue filed")
			expect(after.appEvent!.lastEventAt).toBeDefined()
			expect(yield* bots.changeAppEvent!("briefing", { _tag: "Stop" })).toBeNull()
			expect((yield* routineOf())!.appEvent).toBeUndefined()
		})))

	it("pins a bot, turns its alerts off, and sets when it checks in next", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const otto = () => Effect.map(first(bots.bots), (list) => list?.find((b) => b.id === "otto"))
			const before = (yield* otto())!
			expect(sectionOf(before, [])).toBe("On request")
			expect(alertsState(before, "granted")).toBe("on")
			expect(alertsState(before, "denied")).toBe("blocked")
			expect(alertsState(before, "unsupported")).toBe("unsupported")
			yield* bots.changeSettings("otto", { _tag: "Pin", on: true })
			yield* bots.changeSettings("otto", { _tag: "Alerts", on: false })
			yield* bots.changeSettings("otto", { _tag: "CheckIn", rhythm: "weekly" })
			const after = (yield* otto())!
			expect(sectionOf(after, [])).toBe("Pinned")
			expect(alertsState(after, "denied")).toBe("off")
			// a week out, where every 4 hours was due within the next few
			expect(Date.parse(after.nextCheckIn!) - Date.parse(before.nextCheckIn!)).toBeGreaterThan(6 * 24 * 3_600_000)
			expect(checkInHint(after)).toMatch(/^Next check-in /u)
			yield* bots.changeSettings("otto", { _tag: "CheckIn", rhythm: "off" })
			expect(checkInHint((yield* otto())!)).toBe("Otto writes only when it has something for you.")
			expect((yield* Effect.flip(bots.changeSettings("nobody", { _tag: "Pin", on: true }))).reason).toBe("This bot is gone.")
		})))

	it("picks the model a bot runs on and one to fall back on; its next reply names the model", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const otto = () => Effect.map(first(bots.bots), (list) => list!.find((b) => b.id === "otto")!)
			expect(modelOf(yield* otto())).toBe("quill-4")
			expect(fallbackChoices(yield* otto()).map((c) => c.value)).toEqual(["", "quill-4-deep", "ember-pro", "ember-lite"])
			yield* bots.changeSettings("otto", { _tag: "Model", model: "ember-pro" })
			yield* bots.changeSettings("otto", { _tag: "Fallback", model: "ember-lite" })
			expect(modelNote(yield* otto())).toBe("A change reaches Otto's next turn. When Ember Pro is busy, it tries Ember Lite.")
			expect((yield* Effect.flip(bots.changeSettings("otto", { _tag: "Fallback", model: "ember-pro" }))).reason).toBe("Pick a different model to fall back on.")
			expect((yield* Effect.flip(bots.changeSettings("otto", { _tag: "Model", model: "ember-lite" }))).reason).toBe("That's its fallback. Pick another fallback first.")
			expect((yield* Effect.flip(bots.changeSettings("otto", { _tag: "Model", model: "nope" }))).reason).toBe("That model isn’t offered here.")
			yield* bots.changeSettings("otto", { _tag: "Fallback", model: "" })
			expect((yield* otto()).fallback).toBeUndefined()
			expect(modelChoices().find((c) => c.value === "ember-lite")?.description).toBe("Low cost · Fast")
			yield* bots.send("otto", "How many bags of Guji are left?", [])
			const session = yield* settled(bots, "otto")
			const reply = [...(session?.entries ?? [])].reverse().find((e) => e._tag === "Reply")
			expect(reply?._tag === "Reply" ? reply.model : undefined).toBe("Ember Pro")
		})))

	it("runs one message on a model picked in the composer; the next goes back to the bot's own", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const otto = (yield* first(bots.bots))!.find((b) => b.id === "otto")!
			const menu = turnModelMenu(otto, "")
			expect(menu.label).toBe("Quill 4")
			expect(menu.entries[0]!.options.find((o) => o.value === "quill-4")?.label).toBe("Quill 4 (Otto's own)")
			expect(turnModelMenu(otto, "ember-lite").label).toBe("Ember Lite, this message")
			expect(turnModelOf(otto, "quill-4")).toBe("")
			expect(reasonOf(yield* Effect.flip(bots.send("otto", "Hi", [], undefined, [], "nope")))).toBe("That model isn’t offered here.")
			const lastReply = (entries: ReadonlyArray<{ readonly _tag: string }>) => [...entries].reverse().find((e) => e._tag === "Reply")
			yield* bots.send("otto", "How many bags of Guji are left?", [], undefined, [], "ember-lite")
			const once = lastReply((yield* settled(bots, "otto"))!.entries)
			expect(once).toMatchObject({ model: "Ember Lite" })
			yield* bots.send("otto", "And the Kochere?", [])
			const back = lastReply((yield* settled(bots, "otto"))!.entries)
			expect(back).toMatchObject({ model: "Quill 4" })
		})))

	it("keeps Auto Review rules, saves one from an approved card, and runs a matching action without asking", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const review = () => first(bots.autoReview).pipe(Effect.map((r) => r!))
			const start = yield* review()
			expect(start).toMatchObject({ on: true, required: false, admin: true })
			expect(reasonOf(yield* Effect.flip(bots.addReviewRule("mine", "ask_first", "  ")))).toBe("Say what the bot wants to do.")
			expect(reasonOf(yield* Effect.flip(bots.addReviewRule("mine", "ask_first", "x".repeat(1001))))).toBe("A rule is at most 1,000 characters.")
			yield* bots.addReviewRule("team", "ask_first", "Delete a file from the shared drive")
			expect((yield* review()).team.map((r) => r.text)).toContain("Delete a file from the shared drive")
			yield* bots.requireAutoReview(true)
			expect(reasonOf(yield* Effect.flip(bots.setAutoReview(false)))).toBe("Your admin requires Auto Review. You can't turn it off.")
			yield* bots.requireAutoReview(false)
			// approving a card offers to allow the same next time
			yield* bots.answer("mae", "mae-refund", "send")
			yield* settled(bots, "mae")
			const card = () => Effect.map(first(bots.session("mae")), (s) => s!.entries.find((e) => e.id === "mae-refund"))
			expect(yield* card()).toMatchObject({ rule: "offer" })
			yield* bots.answer("mae", "mae-refund", SAVE_RULE)
			expect(yield* card()).toMatchObject({ rule: "saved" })
			expect((yield* review()).mine.at(-1)).toMatchObject({ effect: "allow_automatically", tool: "helpdesk.reply" })
			expect(reasonOf(yield* Effect.flip(bots.answer("mae", "mae-refund", SAVE_RULE)))).toBe("That rule is already saved.")
			// the next reply runs on the rule: no card, and the log says why
			yield* bots.send("mae", "Draft a reply to the late order", [])
			const after = (yield* settled(bots, "mae"))!.entries
			expect(after.filter((e) => e._tag === "Action" && e.state._tag === "Pending")).toHaveLength(0)
			expect(after.find((e) => e._tag === "Event" && e.text === "Allowed by your rule")).toBeDefined()
			const log = (yield* bots.activity).entries
			expect(log.find((e) => e.action === "Ran an action on an Allow rule")).toMatchObject({ kind: "approval", target: { label: "Reply to Sam Ortiz" } })
			expect(log.find((e) => e.action === "Added an Allow rule")).toMatchObject({ kind: "setting" })
			// off, actions run unreviewed, and say so
			yield* bots.setAutoReview(false)
			yield* bots.send("pip", "Draft a teaser post for the new roast", [])
			const off = (yield* settled(bots, "pip"))!.entries
			expect(off.find((e) => e._tag === "Event" && e.text === "Ran without review")).toBeDefined()
		})))

	it("puts what Auto Review says to watch for, and why it asks, on the card", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			yield* bots.send("pip", "Draft a teaser post for the new roast", [])
			const entries = (yield* settled(bots, "pip"))!.entries
			const card = entries.findLast((e) => e._tag === "Action" && e.state._tag === "Pending")
			expect(card).toMatchObject({ warnings: ["Anyone can see it once it's posted."], why: "Auto Review wants your OK before this happens." })
			expect(cardFields(card as Extract<typeof card, { _tag: "Action" }>).at(-1)).toEqual({ label: "Why", value: "Auto Review wants your OK before this happens." })
			const page = textOf(yield* Effect.promise(() => ssr(Approval, { id: "a", title: "Publish", digest: "a", actor: { id: "pip", name: "Pip", kind: "agent" }, fields: [], choices: [], can: [], state: { _tag: "Pending" }, warnings: ["It can't be unsent."] })))
			expect(page).toContain("It can't be unsent.")
		})))

	it("reads a rule for what it means, and decides as review does: built-in checks, Ask first over Allow, off runs unreviewed", () => {
		const rule = (id: string, effect: "ask_first" | "allow_automatically", text: string) => ({ id, effect, text, locked: false })
		const outside = rule("r1", "ask_first", "Send an email to someone outside our company")
		const book = { mine: [rule("r2", "allow_automatically", "Email a vendor")], team: [outside] }
		// no word in common with the rule but its sense
		expect(covers(outside, { title: "Mail Halden Imports about the late bags", tool: "mail.compose", fields: [{ label: "To", value: "orders@halden.example (supplier)" }] })).toBe(true)
		expect(covers(outside, { title: "Reply to Sam Ortiz", tool: "helpdesk.reply" })).toBe(false)
		const both = sampleVerdict(book, { title: "Write to our vendor", tool: "mail.send" })
		expect(both).toMatchObject({ verdict: "allow", askFirst: outside })
		expect(decide({ on: true, required: false }, both)).toMatchObject({ _tag: "Card", cause: "ask_first_rule", rule: outside, offerRule: false })
		expect(decide({ on: false, required: false }, both)).toEqual({ _tag: "Run", by: "review_off" })
		expect(decide({ on: false, required: true }, both)._tag).toBe("Card")
		// nobody to answer a card: it runs, unless it must always ask or the team requires review
		expect(decide({ on: true, required: false }, both, false, true)).toEqual({ _tag: "Run", by: "nobody_to_ask" })
		expect(decide({ on: false, required: true }, both, false, true)).toMatchObject({ _tag: "Stop", by: "nobody_to_ask" })
		expect(decide({ on: false, required: false }, both, true, true)).toMatchObject({ _tag: "Stop", by: "nobody_to_ask" })
		// in team chat: an app's post has nobody behind it; a member who asked answers the card in the thread
		const order = { title: "Order 5 bags of Colombia Huila", tool: "supplier.order", fields: [{ label: "Total", value: "$2,970.00" }] }
		const app = { from: "Roastery sheet", app: true, text: "@Otto reorder 5 bags." }
		const rules = { mine: [], team: [] }
		expect(threadOutcome({ on: true, required: false, ...rules }, "Otto", app, order)).toMatchObject({ state: "ran", label: "Ran with nobody to ask" })
		expect(threadOutcome({ on: true, required: true, ...rules }, "Otto", app, order)).toMatchObject({ state: "stopped", label: "Stopped: nobody to ask" })
		expect(threadOutcome({ on: true, required: false, ...rules }, "Otto", { from: "Tomás Lind", text: "@Otto order 5 bags." }, order)).toMatchObject({ state: "waiting", label: "Waiting on Tomás Lind" })
		const leak = sampleVerdict(book, { title: "Post the deploy key", fields: [{ label: "Text", value: "whk_0123456789abcdef" }] })
		expect(decide({ on: false, required: false }, leak)).toMatchObject({ _tag: "Stop", by: "built_in_check" })
		expect(decide({ on: true, required: false }, sampleVerdict(book, { title: "Look up tomorrow's weather" }))).toEqual({ _tag: "Run", by: "auto_review" })
		expect(decide({ on: true, required: false }, { verdict: "unavailable", builtIn: false, warnings: [] })).toMatchObject({ _tag: "Card", cause: "reviewer_unavailable", offerRule: true })
		expect(decide({ on: true, required: false }, { verdict: "allow", builtIn: false, warnings: [] }, true)).toMatchObject({ _tag: "Card", cause: "must_ask" })
		expect(sampleVerdict(book, { title: "Refund order 4471", tool: "shop.refund" })).toMatchObject({ verdict: "ask", warnings: ["It spends money."] })
	})

	it("adds a bot to team chat, picks its channels, and takes it out again", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const sol = () => Effect.map(first(bots.bots), (list) => list!.find((b) => b.id === "sol")!)
			expect((yield* Effect.flip(bots.changeChannels("sol", { _tag: "Join", channel: "orders", on: true }))).reason).toBe("Add Sol to Northfield first.")
			yield* bots.changeChannels("sol", { _tag: "Connect" })
			yield* bots.changeChannels("sol", { _tag: "Join", channel: "orders", on: true })
			yield* bots.changeChannels("sol", { _tag: "Join", channel: "cafes", on: true })
			yield* bots.changeChannels("sol", { _tag: "AnswerAll", channel: "orders", on: true })
			expect((yield* Effect.flip(bots.changeChannels("sol", { _tag: "Join", channel: "leadership", on: true }))).reason).toBe("#leadership is private. Invite Sol from inside it.")
			// the sample's team chat: Otto answers every message in #roastery, where the inventory sheet posts
			const otto = (yield* first(bots.bots))!.find((b) => b.id === "otto")!
			expect(otto.threads?.map((t) => [threadMeta(t).replace(/[\u2068\u2069]/gu, "").split(" · ").slice(0, 2).join(" · "), t.outcome.label])).toEqual([
				["#roastery · Roastery sheet, an app", "Ran with nobody to ask"],
				["#roastery · Tomás Lind", "Waiting on Tomás Lind"],
			])
			const joined = yield* sol()
			expect(joined.where).toEqual(["Direct messages", "#cafes", "#orders"])
			expect(channelRowsOf(joined).filter((r) => r.joined).map((r) => `${r.name}:${r.answersAll}`)).toEqual(["orders:true", "cafes:false"])
			expect(channelsSummary(joined)).toBe("In #orders and #cafes. Answers every message in #orders, and elsewhere when mentioned.")
			yield* bots.changeChannels("sol", { _tag: "Disconnect" })
			const out = yield* sol()
			expect(out.where).toEqual(["Direct messages"])
			expect(out.connections).not.toContain("chat")
		})))

	it("sends files with a message, or files alone, and refuses an empty one", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const file = { id: "f1", name: "Q4 orders.csv", size: 18_400, type: "text/csv" }
			expect(yield* Effect.flip(bots.send("sol", "  ", []))).toMatchObject({ reason: "Write something or attach a file." })
			yield* bots.send("sol", "", [], undefined, [file])
			const mine = (yield* settled(bots, "sol"))!.entries.filter((e) => e._tag === "Person").at(-1)
			expect(mine?._tag === "Person" && mine.files).toEqual([file])
		})))

	it("reads notes from another assistant's export: lists under headings, or JSON", () => {
		const md = "# Work\n- Ships on Tuesdays\n- ships on tuesdays\n\n```\nnot a note\n```\n## Home\n1. Two cats\n"
		expect(notesFrom("memory.md", md)).toEqual([{ text: "Ships on Tuesdays", group: "Work" }, { text: "Two cats", group: "Home" }])
		expect(notesFrom("export.json", JSON.stringify({ memories: [{ content: "Likes short replies" }, "Vegetarian", 4] }))).toEqual([{ text: "Likes short replies" }, { text: "Vegetarian" }])
		expect(notesFrom("broken.json", "- Still read as text")).toEqual([{ text: "Still read as text" }])
	})

	it("imports notes as proposals, skipping what the bot remembers already", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const known = (yield* bots.memory("juno"))[0]!.text
			yield* bots.changeMemory("juno", { _tag: "Import", notes: [{ text: known.toUpperCase() }, { text: "Bea is vegetarian", group: "Bea" }], from: "notes.md" })
			const added = (yield* bots.memory("juno")).filter((e) => e.source?.label === "Imported from notes.md")
			expect(added).toMatchObject([{ text: "Bea is vegetarian", state: "proposed", group: "Bea" }])
			expect((yield* Effect.flip(bots.changeMemory("juno", { _tag: "Import", notes: [{ text: known }], from: "again.md" }))).reason).toBe("Nothing new in again.md: it's all remembered already.")
		})))

	it("refuses handing back a screen you don't have", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			expect(yield* Effect.flip(bots.control("sol", "agent"))).toMatchObject({ reason: "You don't have Sol's screen." })
			yield* bots.control("sol", "person")
			yield* bots.control("sol", "agent")
		})))

	it("takes its screen back after 5 quiet minutes; a click starts the quiet time again", async () => {
		await run(Effect.gen(function* () {
			const bots = yield* Bots
			const screen = () => Effect.map(first(bots.session("sol")), (s) => s!.screen)
			expect(yield* Effect.flip(bots.keepControl!("sol"))).toMatchObject({ reason: "You don't have Sol's screen." })
			yield* bots.control("sol", "person")
			yield* TestClock.adjust("4 minutes")
			yield* bots.keepControl!("sol")
			yield* TestClock.adjust("4 minutes")
			expect((yield* screen()).control).toBe("person")
			yield* TestClock.adjust("61 seconds")
			expect((yield* screen()).control).toBe("agent")
			const last = (yield* first(bots.session("sol")))!.entries.at(-1)
			expect(last).toMatchObject({ _tag: "Reply", from: "sol", text: expect.stringContaining("You stopped using my screen for 5 minutes, so I took it back") })
		}).pipe(Effect.provide(TestClock.layer())))
	})

	it("expires a card raised with nobody watching after 30 minutes; the bot doesn't act", async () => {
		// the service is built under the test clock, so its expiry watch sleeps on it
		await Effect.runPromise(Effect.gen(function* () {
			const bots = yield* Bots
			const card = () => Effect.map(first(bots.session("pip")), (s) => s!.entries.find((e) => e.id === "pip-teaser") as Extract<Entry, { _tag: "Action" }>)
			const start = yield* card()
			expect(expiresWords(start, new Date(Date.parse(start.expiresAt!) - 18 * 60_000).toISOString())).toBe("Expires in 18 minutes")
			expect(expiresWords(start, new Date(Date.parse(start.expiresAt!) - 30_000).toISOString())).toBe("Expires in 1 minute")
			yield* TestClock.adjust("17 minutes")
			expect((yield* card()).state._tag).toBe("Pending")
			yield* TestClock.adjust("61 seconds")
			expect((yield* card()).state).toEqual({ _tag: "Expired" })
			expect(expiresWords(yield* card(), new Date().toISOString())).toBeUndefined()
			const entries = (yield* first(bots.session("pip")))!.entries
			expect(entries.find((e) => e._tag === "Event" && e.text === "Expired after 30 minutes with no answer")).toBeDefined()
			expect(reasonOf(yield* Effect.flip(bots.answer("pip", "pip-teaser", "approve")))).toBe("This card expired after 30 minutes with no answer. Ask again if you still want it.")
			expect((yield* bots.activity).entries.find((e) => e.result.label === "Expired")).toMatchObject({ kind: "approval", target: { label: "Publish: holiday blend teaser" } })
			// a card raised in chat, with the person there, doesn't expire
			expect((yield* first(bots.session("mae")))!.entries.find((e) => e.id === "mae-refund")).not.toHaveProperty("expiresAt")
		}).pipe(Effect.provide(Bots.sample), Effect.provide(Layer.succeed(SampleLatency, 0)), Effect.provide(TestClock.layer())))
	})

	it("lists the apps bots use, who uses each, and the one whose sign-in expired", () =>
		run(Effect.gen(function* () {
			const bots = (yield* first((yield* Bots).bots)) ?? []
			const text = textOf(yield* Effect.promise(() => ssr(ConnectionsPage, { bots, sidebarId: "sidebar" })))
			expect(text).toContain("Used by Mae")
			expect(text).toContain("Juno and Sol can't use it until you connect it.")
			expect(text).toContain("Its sign-in expired. Pip can't use it until you reconnect.")
			expect(text).toContain("Reconnect")
		})))

	it("shares an app's account with the bot's team, and hands it back to each person", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const mae = yield* bots.accounts("mae")
			// team chat is the workspace, not an account
			expect(mae.map((a) => a.app)).toEqual(["helpdesk", "mail", "store"])
			const helpdesk = mae.find((a) => a.app === "helpdesk")!
			expect(accountLine("Mae", helpdesk)).toBe("Everyone on Mae's team uses help.northfield.example. Shared by Tomás Lind.")
			yield* bots.shareAccount("mae", "helpdesk", false)
			yield* bots.shareAccount("mae", "mail", true)
			const after = yield* bots.accounts("mae")
			expect(accountLine("Mae", after.find((a) => a.app === "helpdesk")!)).toBe("Each person signs in with their own account.")
			expect(after.find((a) => a.app === "mail")?.sharedBy).toBe("Bea Navarro")
			expect((yield* Effect.flip(bots.shareAccount("mae", "social", true))).reason).toBe("Mae doesn't use that app anymore.")
		})))

	it("adds up what the bots cost, apart from requests with no price, and says when a month is partial", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const week = yield* bots.usage("7d")
			expect(week.truncated).toBe(false)
			expect(week.scope).toBe("everyone")
			const byBot = totalsBy(week.rows, "bot")
			expect(byBot.map((t) => t.cost)).toEqual([...byBot.map((t) => t.cost)].sort((a, b) => b - a))
			// only Wren's research calls a model with no price
			expect(byBot.filter((t) => t.unpriced > 0).map((t) => t.id)).toEqual(["wren"])
			expect(totalsBy(week.rows, "person").map((t) => t.id).sort()).toEqual(["Ana Ruiz", "Bea Navarro", "Tomás Lind"])
			const month = yield* bots.usage("30d")
			expect(month.truncated).toBe(true)
			expect(totalOf(month.rows).sessions).toBeGreaterThanOrEqual(sessionLimit)
			expect(totalOf(month.rows).sessions).toBeLessThan(sessionLimit + 10)
			expect(unpricedNote(0)).toBeUndefined()
			expect(unpricedNote(1)).toBe("1 request used a model with no known price, so the cost leaves it out.")
		})))

	it("offers a bot's skills on \"/\" and its apps on \"@\" in the composer", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			// Risk sweep is a draft, so it isn't offered
			expect(skillCommands(yield* bots.skills("juno"))).toEqual([{ name: "handoff", description: "Hand off" }, { name: "plan", description: "Weekly plan" }])
			const mae = ((yield* first(bots.bots)) ?? []).find((b) => b.id === "mae")!
			expect(appMentions(mae).map((m) => m.name)).toEqual(["Help desk", "Mail", "Store", "Team chat"])
		})))

	it("adds a bot a coworker shared, with a conversation of your own, once", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			expect((yield* bots.teamBots).map((b) => b.id)).toEqual(["tally", "lark"])
			yield* bots.addTeamBot("tally")
			expect((yield* bots.teamBots).map((b) => b.id)).toEqual(["lark"])
			expect(((yield* first(bots.bots)) ?? []).find((b) => b.id === "tally")).toMatchObject({ owner: "Tomás Lind", unread: true })
			expect((yield* settled(bots, "tally"))?.entries[0]).toMatchObject({ _tag: "Reply", text: expect.stringContaining("Tomás Lind shared me with the team.") })
			expect((yield* Effect.flip(bots.addTeamBot("tally"))).reason).toBe("That bot isn't shared anymore.")
		})))

	it("lets only a shared bot's owner, or its managers if the owner allows, change it", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			yield* bots.addTeamBot("tally")
			const tally = () => Effect.map(first(bots.bots), (all) => (all ?? []).find((b) => b.id === "tally"))
			expect((yield* tally())?.locked).toBe("Only Tomás Lind and managers can change Tally.")
			// you have a seat to talk to it, not to change it
			expect((yield* bots.team("tally")).seats.map((s) => [s.name, s.role])).toEqual([["Tomás Lind", "owner"], ["Bea Navarro", "collaborator"]])
			const refused = "Only Tomás Lind and managers can change Tally."
			expect((yield* Effect.flip(bots.setPaused("tally", true))).reason).toBe(refused)
			expect((yield* Effect.flip(bots.changeMemory("tally", { _tag: "Reset" }))).reason).toBe(refused)
			expect((yield* Effect.flip(bots.createRoutine("tally"))).reason).toBe(refused)
			expect((yield* Effect.flip(bots.changeTeam("tally", { _tag: "Policy", policy: "anyone" }))).reason).toBe("Only Tomás Lind can change this.")
			expect((yield* Effect.flip(bots.changeTeam("tally", { _tag: "Invite", email: "kei@northfield.example", role: "collaborator" }))).reason).toBe("Only an owner or manager can change who has a seat.")
			// using it stays open: pin it, and its owner's own bots are unaffected
			yield* bots.changeSettings("tally", { _tag: "Pin", on: true })
			expect((yield* tally())?.pinned).toBe(true)
			// on Mae, Bea is the owner: managers lose the say once she keeps it to herself
			yield* bots.changeTeam("mae", { _tag: "Policy", policy: "owner" })
			expect((yield* bots.team("mae")).policy).toBe("owner")
			expect(((yield* first(bots.bots)) ?? []).find((b) => b.id === "mae")?.locked).toBeUndefined()
		})))

	it("leaves a coworker's bot, which goes back on the shelf, and deletes only a bot you own", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			yield* bots.addTeamBot("tally")
			expect((yield* Effect.flip(bots.remove("tally"))).reason).toBe("Only Tomás Lind can delete Tally.")
			yield* bots.leave("tally")
			expect(((yield* first(bots.bots)) ?? []).some((b) => b.id === "tally")).toBe(false)
			expect((yield* bots.teamBots).map((b) => b.id)).toEqual(["lark", "tally"])
			// added again, it starts a new conversation with you as a collaborator
			yield* bots.addTeamBot("tally")
			expect((yield* bots.team("tally")).seats.find((s) => s.id === "bea")?.role).toBe("collaborator")
			expect((yield* Effect.flip(bots.leave("mae"))).reason).toBe("You made Mae. Delete it instead.")
		})))

	it("says who may change a shared thing under each policy", () => {
		expect(mayChange("owner", "manager")).toBe(false)
		expect(mayChange("managers", "manager")).toBe(true)
		expect(mayChange("managers", "member")).toBe(false)
		expect(mayChange("anyone", "member")).toBe(true)
		expect(lockedReason({ policy: "owner", standing: "manager", owner: "Ana Ruiz", name: "Lark" })).toBe("Only Ana Ruiz can change Lark.")
		expect(lockedReason({ policy: "managers", standing: "owner", owner: "Ana Ruiz", name: "Lark" })).toBeUndefined()
		expect(changePolicySetting({ id: "policy", value: "managers", standing: "manager", owner: "Ana Ruiz" }).readOnly).toBe("Only Ana Ruiz can change this.")
	})

	it("prints and reads the pages' addresses", () => {
		expect(BotsRoute.print(BotsRoute.Page({ params: { page: "green-coffee" } }))).toBe("/pages/green-coffee")
		expect(BotsRoute.parse("/pages")._tag).toBe("Some")
	})

	it("makes a bot from a draft, with its routine, and refuses a taken name", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const draft = draftFrom("Every Monday at 9, check what competitors charge for 12 oz bags and post it in #pricing, called Scout")
			const bot = yield* bots.create(draft)
			expect(bot).toMatchObject({ name: "Scout", role: "Research", where: ["#pricing"] })
			const routines = (yield* first(bots.routines)) ?? []
			expect(routines.find((r) => r.bot === bot.id)?.schedules).toEqual([{ repeat: "weekly", time: "09:00", day: 1 }])
			expect((yield* Effect.flip(bots.create({ ...draft, name: " sol " }))).reason).toBe("You already have a bot called sol.")
		})))

	it("runs a routine now: running, then a report, then done", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			yield* bots.runRoutine("briefing")
			const routine = (yield* first(bots.routines.pipe(Stream.map((all) => all.find((r) => r.id === "briefing")), Stream.filter((r) => r?.runs[0]?.status === "succeeded"))))
			const report = routine?.runs[0]?.report
			expect(report).toBeDefined()
			const session = yield* settled(bots, "sol")
			expect(session?.entries.some((e) => e._tag === "Reply" && e.report === report)).toBe(true)
			expect(((yield* first(bots.reports)) ?? [])[0]?.id).toBe(report)
		})))

	it("follows up on a report in the same conversation", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const report = ((yield* first(bots.reports)) ?? []).find((r) => r.bot === "sol")!
			yield* bots.send("sol", "Why were sales down?", [], report.id)
			const session = yield* settled(bots, "sol")
			const mine = session?.entries.find((e) => e._tag === "Person" && e.text === "Why were sales down?")
			expect(mine).toMatchObject({ about: report.id })
			expect(session?.entries.at(-1)).toMatchObject({ _tag: "Reply", status: "done" })
		})))

	it("has the primary bot hand work to the bot whose job it is, and pass on the answer", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			yield* bots.send("juno", "Look into what other roasters charge for a holiday blend", [])
			const juno = yield* settled(bots, "juno")
			expect(juno?.entries.some((e) => e._tag === "Event" && e.text === "Handed to" && e.subject === "Wren")).toBe(true)
			expect(juno?.entries.at(-1)).toMatchObject({ _tag: "Reply", text: expect.stringContaining("Wren's done") })
			const wren = yield* settled(bots, "wren")
			expect(wren?.entries.some((e) => e._tag === "Event" && e.text === "Asked by" && e.subject === "Juno")).toBe(true)
		})))

	it("pauses a bot: it takes no messages or runs until it's resumed", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			yield* bots.setPaused("otto", true)
			const refused = yield* Effect.flip(bots.send("otto", "How's stock?", []))
			expect(refused._tag === "BotRefused" ? refused.reason : refused._tag).toContain("paused")
			expect((yield* Effect.flip(bots.runRoutine("stock"))).reason).toContain("paused")
			yield* bots.setPaused("otto", false)
			yield* bots.send("otto", "How's stock?", [])
			expect((yield* settled(bots, "otto"))?.entries.at(-1)).toMatchObject({ _tag: "Reply", status: "done" })
		})))

	it("answers a group question: each mentioned bot in its own voice, the bot whose job it is, then the primary bot decides", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			yield* bots.setPaused("otto", true)
			const question = "What should we post about the new reviews? @Mae and @Otto weigh in too."
			yield* bots.sendGroup("holiday-blend", question, ["mae", "otto"])
			const done = (g: GroupSession) => {
				const after = g.entries.slice(g.entries.findIndex((e) => e._tag === "Person" && e.text === question))
				const handoff = after.find((e) => e._tag === "Event" && e.text === "Handed to")
				const owner = handoff?._tag === "Event" ? handoff.bot : undefined
				return g.working.length === 0 && owner !== undefined && after.some((e) => e._tag === "Reply" && e.from === owner)
			}
			const session = yield* first(bots.groupSession("holiday-blend").pipe(Stream.filter(done)))
			const after = session!.entries.slice(session!.entries.findIndex((e) => e._tag === "Person" && e.text === question))
			const replies = after.filter((e): e is Extract<typeof e, { _tag: "Reply" }> => e._tag === "Reply")
			expect(after.some((e) => e._tag === "Event" && e.text === "Added" && e.subject === "Mae")).toBe(true)
			expect(after.some((e) => e._tag === "Event" && e.text === "Otto is paused")).toBe(true)
			expect(replies.map((r) => r.from)).toEqual(["mae", "pip", "juno"])
			expect(replies[0]?.text).toMatch(/support/iu)
			expect(replies[1]?.text).toMatch(/post/iu)
			expect(replies[2]?.text).toMatch(/^Decided: @Pip/u)
			for (const reply of replies) {
				expect(reply.text).toContain("the new reviews")
				expect(reply.text).not.toMatch(/someone else|not mine|nothing on that|I'll take that/iu)
			}
		})))

	it("writes a believable report for a new bot's first run, from its line of work", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const bot = yield* bots.create(draftFrom("Every weekday at 8, read new reviews of our cafés and post a summary in #cafes, called Critic"))
			const routine = ((yield* first(bots.routines)) ?? []).find((r) => r.bot === bot.id)!
			yield* bots.runRoutine(routine.id)
			const report = yield* first(bots.reports.pipe(Stream.map((all) => all.find((r) => r.bot === bot.id)), Stream.filter((r) => r !== undefined)))
			expect(report?.metrics.map((m) => m.label)).toEqual(["New reviews", "Average", "Lowest café"])
			expect(report?.chart?.points).toHaveLength(4)
			expect(report?.sections.map((s) => s.heading)).toEqual(["What you asked", "In their words", "Themes", "Suggested post for #cafes", "Next step"])
			expect(JSON.stringify(report)).not.toMatch(/Did the work|Read the instruction/u)
		})))

	it("refuses a schedule without a time", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			expect((yield* Effect.flip(bots.saveRoutine("briefing", { name: "Briefing", instruction: "Brief me.", schedules: ["Fridays"] }))).reason).toContain("needs a time")
		})))
})

describe("bots: team chat, live", () => {
	const live = <A, E>(effect: Effect.Effect<A, E, Bots>) =>
		// the service is built under the test clock, so the live post waits on it
		Effect.runPromise(effect.pipe(Effect.provide(Bots.sample), Effect.provide(Layer.succeed(SampleLatency, 0)), Effect.provide(TestClock.layer())))
	const otto = (bots: Bots["Service"]) => Effect.map(first(bots.bots), (all) => all!.find((b) => b.id === "otto")!)

	it("brings a new post in #roastery while the page is open; Otto answers it as review is set then", () =>
		live(Effect.gen(function* () {
			const bots = yield* Bots
			expect((yield* otto(bots)).threads).toHaveLength(2)
			yield* TestClock.adjust(LIVE_POST_AFTER)
			const threads = (yield* otto(bots)).threads!
			expect(threads).toHaveLength(3)
			expect(threads[0]).toMatchObject({ channel: "roastery", from: "Roastery sheet", app: true, action: { title: "Order 3 bags of Ethiopia Guji" }, outcome: { state: "ran", label: "Ran with nobody to ask" } })
			expect(threads[0]!.reply).toMatch(/^Ordered 3 bags of Ethiopia Guji/u)
			expect((yield* bots.activity).entries[0]).toMatchObject({ place: "#roastery", target: { label: "Order 3 bags of Ethiopia Guji" }, result: { label: "Ran with nobody to ask" } })
		})))

	it("opens a thread in the panel: the post, the reply, the action and why it ran", async () => {
		const bot = botSeed(Date.now()).bots.find((b) => b.id === "otto")!
		const list = textOf(await ssr(ChannelsPanelNoDeps as never, { bot } as never))
		expect(list).toContain("Lately in team chat")
		const page = textOf(await ssr(ChannelsPanelNoDeps as never, { bot, thread: "thread-huila" } as never))
		expect(page).toContain("← Channels #roastery")
		expect(page).toContain("Order 5 bags of Colombia Huila Supplier Halden Imports Total $2,970.00 Ran with nobody to ask")
		expect(textOf(await ssr(ChannelsPanelNoDeps as never, { bot, thread: "gone" } as never))).toContain("This thread isn't here any more.")
	})

	it("brings no post when the workspace keeps bots out of team chat", () =>
		live(Effect.gen(function* () {
			const bots = yield* Bots
			yield* bots.changePolicy({ _tag: "TeamChat", on: false })
			yield* TestClock.adjust(LIVE_POST_AFTER)
			expect((yield* otto(bots)).threads).toHaveLength(2)
		})))
})

describe("bots: the edge fixture", () => {
	it("holds worst-case team chat, routines, reports, pages, members and activity", () => {
		const edge = worstSeed(Date.now())
		const otto = edge.bots.find((b) => b.id === "otto")!
		expect(otto.threads!.map((t) => t.id).slice(0, 2)).toEqual(["w-thread-long", "w-thread-rtl"])
		expect(otto.threads![1]!.text).toMatch(/[\u0600-\u06FF]/u)
		// an Arabic name in a bidi isolate, so the time after it stays put
		expect(threadMeta(otto.threads![1]!)).toContain("\u2068ليلى حداد\u2069 · ")
		for (const text of [edge.routines[0]!.name, edge.reports[0]!.title, edge.pages[0]!.title, edge.activity[0]!.target!.label]) expect(text.split(" ").some((w) => w.length > 60)).toBe(true)
		expect(edge.admin.members.map((m) => m.name)).toContain("ليلى حداد")
	})
})

describe("bots: actions that always ask", () => {
	it("knows a forward, by its tool or its words, and a file it can't open", () => {
		expect(mustAskOf({ title: "Send the photo", tool: "mail.forward_message" })).toBe("forward")
		expect(mustAskOf({ title: "Forward the invoice to Sam" })).toBe("forward")
		expect(mustAskOf({ title: "Say we look forward to the tasting" })).toBeNull()
		expect(mustAskOf({ title: "Reply to Sam", fields: [{ label: "Attachment", value: "receipt.pdf" }] })).toBe("unreadable_attachment")
		expect(mustAskOf({ title: "Reply to Sam", fields: [{ label: "Attachment", value: " " }] })).toBeNull()
		expect(cardWhy("must_ask", "forward")).toBe("This kind of action always asks. It forwards something you received.")
	})

	it("asks before a forward even with Auto Review off, and offers no Allow rule", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			yield* bots.setAutoReview(false)
			yield* bots.send("mae", "Forward Dana's photo to Halden", [])
			const entries = (yield* settled(bots, "mae"))!.entries
			const card = entries.findLast((e) => e._tag === "Action" && e.state._tag === "Pending")
			expect(card).toMatchObject({ title: "Forward Dana's photo to Halden Imports", why: "This kind of action always asks. It forwards something you received." })
			expect(entries.find((e) => e._tag === "Event" && e.text === "This always asks")).toBeDefined()
		})))

	it("stops one on an app's post in team chat: nobody could answer a card", () => {
		const forward = { title: "Forward the supplier's invoice to accounting", tool: "mail.forward" }
		expect(threadOutcome({ on: false, required: false, mine: [], team: [] }, "Otto", { from: "Roastery sheet", app: true, text: "@Otto forward this" }, forward))
			.toMatchObject({ state: "stopped", label: "Stopped: nobody to ask", why: expect.stringContaining("it always asks: it forwards something you received.") })
	})
})

describe("bots: links in replies", () => {
	it("finds a reply's links, cards only what the person may read, and a card follows its thing", async () => {
		expect(previewLinks("See https://docs.northfield.example/weekly-plan. And (https://a.example/x), https://a.example/x again")).toEqual(["https://docs.northfield.example/weekly-plan", "https://a.example/x"])
		await run(Effect.gen(function* () {
			const bots = yield* Bots
			const urls = ["https://tracker.northfield.example/issues/NF-212", "https://docs.northfield.example/payroll", "https://help.northfield.example/tickets/4127"]
			const cards = yield* bots.linkCards!(urls)
			expect(cards.map((c) => [c.site, c.state])).toEqual([["Issue tracker", "In review"], ["Help desk", "Open"]])
			yield* TestClock.adjust("61 seconds")
			expect((yield* bots.linkCards!(urls))[0]!.state).toBe("Done")
		}).pipe(Effect.provide(TestClock.layer())))
		expect(sampleLinkCards(["https://tracker.northfield.example/issues/NF-212"], 0)[0]!.state).toBe("In review")
	})
})

describe("bots: members and joining", () => {
	it("invites, changes roles and the join domain; a link joins once and then says it's used", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const first = yield* bots.members
			expect(first.members.map((m) => m.role)).toEqual(["owner", "admin", "member", "member", "member"])
			yield* bots.changeMembers({ _tag: "Invite", email: "", role: "member" })
			const code = (yield* bots.members).invitations.at(-1)!.id
			expect((yield* Effect.flip(bots.changeMembers({ _tag: "Invite", email: "ana@northfield.example", role: "member" }))).reason).toBe("ana@northfield.example is already in the workspace.")
			expect((yield* Effect.flip(bots.changeMembers({ _tag: "JoinDomain", domain: "northfield" }))).reason).toBe("northfield isn't a domain. Write it as example.com.")
			const invite = yield* bots.invitation(code)
			expect(invite).toEqual({ workspace: "Northfield Coffee", role: "Member", from: "Bea Navarro" })
			expect((yield* bots.invitation("rio")).closed).toBe("This invitation has expired.")
			expect((yield* Effect.flip(bots.join(code, "  "))).reason).toBe("Add your name.")
			yield* bots.join(code, "Kai Moreno")
			const after = yield* bots.members
			expect(after.members.at(-1)).toMatchObject({ name: "Kai Moreno", role: "member" })
			expect(after.invitations.some((i) => i.id === code)).toBe(false)
			expect((yield* bots.invitation(code)).closed).toBe("This invitation was used or taken back.")
			expect((yield* Effect.flip(bots.join(code, "Kai Moreno"))).reason).toContain("used or taken back")
		})))

	it("draws the members page and an invitation link in the browser", () =>
		Effect.runPromise(Effect.gen(function* () {
			const members = textOf(yield* Effect.promise(() => ssr(MembersPage, { sidebarId: "sidebar" })))
			expect(members).toContain("Allowed email domain")
			const join = textOf(yield* Effect.promise(() => ssr(JoinPage, { code: "kei" })))
			expect(join).toContain("Join Northfield Coffee")
		})))
})

describe("bots: budgets", () => {
	it("sets a bot's limit, refuses a turn at it, and lifts it", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const first = yield* bots.budgets
			expect(first.canSet).toBe(true)
			expect(first.team.limit).not.toBeNull()
			const wren = first.bots.find((b) => b.bot === "wren")!
			expect(wren.used / wren.limit!).toBeGreaterThanOrEqual(0.8)
			expect((yield* Effect.flip(bots.setLimit("pip", 0))).reason).toBe("Enter an amount above $0.")
			expect((yield* Effect.flip(bots.setLimit("nobody", 5))).reason).toBe("That bot is gone.")
			// a limit under what Pip already spent stops its next turn, in words
			yield* bots.setLimit("pip", 0.01)
			expect(stopped((yield* bots.budgets).bots.find((b) => b.bot === "pip")!)).toBe(true)
			const refusal = reasonOf(yield* Effect.flip(bots.send("pip", "Draft the newsletter", [])))
			expect(refusal).toMatch(/^Pip has used its \$0\.01 monthly budget \(\$[\d.,]+ so far\)\. It runs again when the month turns/u)
			yield* bots.setLimit("pip", null)
			expect((yield* bots.budgets).bots.find((b) => b.bot === "pip")!.limit).toBeNull()
			yield* bots.send("pip", "Draft the newsletter", [])
			// the team's limit stops every bot
			yield* bots.setLimit(null, 0.01)
			expect(reasonOf(yield* Effect.flip(bots.send("juno", "Hello", [])))).toMatch(/^The team has used its \$0\.01 monthly budget/u)
		})))

	it("draws the budgets on the usage page", () =>
		Effect.runPromise(Effect.gen(function* () {
			const page = textOf(yield* Effect.promise(() => ssr(BudgetsPanel, { bots: [{ id: "wren", name: "Wren" }] })))
			expect(page).toContain("Monthly budgets")
			expect(page).toContain("Near the limit")
		})))

	it("words a month's reset and checks a limit", () => {
		expect(resetsOn(Date.UTC(2026, 11, 9))).toBe("2027-01-01")
		expect(resetsWords("2027-01-01")).toBe("Resets Jan 1")
		expect(limitProblem(200_000)).toBe("The limit can't be above $100,000.")
		expect(limitProblem(null)).toBeUndefined()
		expect(withLimit({ team: 100, bots: { wren: 10 } }, "wren", null)).toEqual({ team: 100, bots: {} })
	})
})

describe("bots: activity", () => {
	it("records turns, refusals, approvals and changes, never what was said", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const first = (yield* bots.activity).entries
			expect(first.map((e) => e.result.status)).toContain("waiting")
			yield* bots.send("pip", "Draft the newsletter about the holiday blend", [])
			yield* bots.setLimit("juno", 0.01)
			yield* Effect.flip(bots.send("juno", "Plan the week", []))
			yield* bots.changeMembers({ _tag: "Suspend", person: "jo", suspended: true })
			const log = (yield* bots.activity).entries
			expect(log.slice(0, 4).map((e) => [e.action, e.result.status])).toEqual([
				["Suspended a member", "succeeded"],
				["Didn't start a turn", "refused"],
				["Set a monthly limit", "succeeded"],
				["Started a turn", "succeeded"],
			])
			expect(log[1]!.result.reason).toBe("Over its monthly budget")
			expect(log[2]!.target?.label).toBe("Juno · $0.01")
			// what was said stays out of the log
			expect(JSON.stringify(log)).not.toContain("newsletter")
			const filters = activityFilters(log)
			expect(filters.map((f) => f.id)).toEqual(["kind", "actor", "status"])
			expect(filterAudit(log, filters, { status: "refused" }).every((e) => e.result.status === "refused")).toBe(true)
			// the export is the rows the filters show, one per entry under a header, and still not what was said
			const refused = filterAudit(log, filters, { status: "refused" })
			const csv = auditToCsv(refused).split("\r\n").filter((line) => line !== "")
			expect(csv[0]).toBe("Time,Who,Kind,On behalf of,Via,What,Target,Where,Outcome,Reason,Detail")
			expect(csv).toHaveLength(refused.length + 1)
			expect(auditToCsv(log)).not.toContain("newsletter")
		})))

	it("records memory, skill and routine changes by the person, with the bot and the thing, not the note's words", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const note = (yield* bots.memory("juno"))[0]!
			yield* bots.changeMemory("juno", { _tag: "Forget", entry: note.id })
			const skill = (yield* bots.skills("juno"))[0]!
			yield* bots.changeSkill("juno", { _tag: "Enable", skill: skill.id, on: false })
			yield* bots.setRoutineActive("briefing", false)
			yield* bots.changeWebhook("briefing", "Create")
			const made = yield* bots.createRoutine("sol")
			yield* bots.deleteRoutine(made)
			const { entries, scope } = yield* bots.activity
			expect(scope).toBe("everyone")
			expect(entries.slice(0, 6).map((e) => [e.kind, e.action, e.target?.label])).toEqual([
				["routine", "Deleted a routine", "Sol · New routine"],
				["routine", "Made a routine", "Sol · New routine"],
				["routine", "Added a webhook", "Sol · Morning briefing"],
				["routine", "Turned off a routine", "Sol · Morning briefing"],
				["skill", "Turned off a skill", `Juno · ${skill.name}`],
				["memory", "Removed a memory note", note.group === undefined ? "Juno · a note" : `Juno · ${note.group}`],
			])
			expect(JSON.stringify(entries)).not.toContain(note.text)
		})))

	it("shows a member only their own entries; owners and admins see everyone's", () => {
		const entries = activitySeed(Date.parse("2026-12-09T12:00:00Z"))
		expect(activityFor(entries, true, "Ana Ruiz")).toEqual({ entries, scope: "everyone" })
		const mine = activityFor(entries, false, "Ana Ruiz")
		expect(mine.scope).toBe("mine")
		expect(mine.entries.map((e) => e.id)).toEqual(["act-3", "act-9", "act-10"])
		expect(activityLead("mine")).toMatch(/Owners and admins see everyone's/u)
	})

	it("holds members to the workspace's policy: creating, sharing a bot, and shared logins", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const policy = () => first(bots.policy).pipe(Effect.map((p) => p!))
			expect(yield* policy()).toEqual({ policy: { membersMayCreate: true, sharing: "everyone", sharedLogins: true, teamChat: true }, admin: true })
			yield* bots.changePolicy({ _tag: "Create", on: false })
			yield* bots.changePolicy({ _tag: "Sharing", sharing: "admins" })
			// the owner isn't held to it
			const draft = { ...draftFrom("Every Friday, sum up the week's refunds"), name: "Refunds" }
			yield* bots.create(draft)
			const log = (yield* bots.activity).entries
			expect(log.find((e) => e.action === "Limited creating bots to owners and admins")).toMatchObject({ kind: "setting", place: "Policy" })
			// shared logins off holds for everyone
			yield* bots.changePolicy({ _tag: "Logins", on: false })
			expect(reasonOf(yield* Effect.flip(bots.shareAccount("mae", "mail", true)))).toBe("Shared logins are off in this workspace. Each person signs in to the app on their own.")
			// Bea hands the workspace to Tomás and is a member now
			yield* bots.changeMembers({ _tag: "Role", person: "tomas", role: "owner" })
			yield* bots.changeMembers({ _tag: "Role", person: "bea", role: "member" })
			const member = yield* policy()
			expect(member.admin).toBe(false)
			expect(createRefusal(member)).toBe("Only owners and admins can create bots here.")
			expect(reasonOf(yield* Effect.flip(bots.create({ ...draft, name: "Another" })))).toBe("Only owners and admins can create bots here.")
			expect(reasonOf(yield* Effect.flip(bots.changeTeam("mae", { _tag: "Share", on: true })))).toBe("Only owners and admins can share a bot with the team here.")
			expect(reasonOf(yield* Effect.flip(bots.changePolicy({ _tag: "Create", on: true })))).toBe("Only owners and admins change the policy.")
		})))

	it("keeps bots out of team chat while the policy says so, owners included, and still lets one leave", () =>
		run(Effect.gen(function* () {
			const bots = yield* Bots
			const off = "Bots are off in team chat here. An owner or admin turns them on in Policy."
			yield* bots.changeChannels("sol", { _tag: "Connect" })
			yield* bots.changeChannels("sol", { _tag: "Join", channel: "orders", on: true })
			yield* bots.changePolicy({ _tag: "TeamChat", on: false })
			expect((yield* bots.activity).entries.find((e) => e.action === "Turned off bots in team chat")).toMatchObject({ kind: "setting", place: "Policy" })
			expect(reasonOf(yield* Effect.flip(bots.changeChannels("sol", { _tag: "Join", channel: "cafes", on: true })))).toBe(off)
			expect(reasonOf(yield* Effect.flip(bots.changeChannels("sol", { _tag: "AnswerAll", channel: "orders", on: true })))).toBe(off)
			expect(reasonOf(yield* Effect.flip(bots.changeChannels("mae", { _tag: "Connect" })))).toBe(off)
			// taking a bot out is never held back
			yield* bots.changeChannels("sol", { _tag: "Join", channel: "orders", on: false })
			yield* bots.changeChannels("sol", { _tag: "Disconnect" })
			yield* bots.changePolicy({ _tag: "TeamChat", on: true })
			yield* bots.changeChannels("sol", { _tag: "Connect" })
		})))

	it("reads the policy's rows and the change each asks for", () => {
		const view = { policy: { membersMayCreate: false, sharing: "admins" as const, sharedLogins: true }, admin: false }
		expect(policyItems(view).map((i) => [i.id, i.on ?? i.value])).toEqual([["create", false], ["sharing", "admins"], ["logins", true], ["team-chat", true]])
		expect(policyChangeOf("team-chat", false)).toEqual({ _tag: "TeamChat", on: false })
		expect(policyChangeOf("sharing", "everyone")).toEqual({ _tag: "Sharing", sharing: "everyone" })
		expect(policyChangeOf("sharing", "nobody")).toBeNull()
		expect(policyChangeOf("create", true)).toEqual({ _tag: "Create", on: true })
	})

	it("draws the policy in the browser", () =>
		Effect.runPromise(Effect.gen(function* () {
			const page = textOf(yield* Effect.promise(() => ssr(PolicyPage, { sidebarId: "sidebar" })))
			expect(page).toContain("Members may create bots")
			expect(page).toContain("Who may share a bot with the team")
		})))

	it("draws the activity log in the browser", () =>
		Effect.runPromise(Effect.gen(function* () {
			const page = textOf(yield* Effect.promise(() => ssr(ActivityPage, { sidebarId: "sidebar" })))
			expect(page).toContain("Asked to refund an order")
			expect(page).toContain("Posting waits for a person's OK")
		})))
})

describe("bots: words", () => {
	it("drafts a bot from one sentence", () => {
		const draft = draftFrom("Every weekday at 9, check new support tickets and post the urgent ones in #support")
		expect(draft).toMatchObject({ role: "Support triage", where: ["#support"], schedule: { repeat: "weekdays", time: "09:00" } })
		expect(draft.tools).toContain("tickets")
		expect(draft.connections).toContain("helpdesk")
		expect(draftFrom("Summarize the news, called Morning Owl").name).toBe("Morning Owl")
	})

	it("reads schedules and names routines", () => {
		expect(scheduleSentence(parseSchedule("brief me every morning")!)).toBe("Every day at 8:00 AM")
		expect(scheduleSentence(parseSchedule("every weekday at 6pm")!)).toBe("Every weekday at 6:00 PM")
		expect(scheduleSentence(parseSchedule("on Fridays at 4:30")!)).toBe("Every Friday at 4:30 PM")
		expect(parseSchedule("thanks")).toBeUndefined()
		expect(routineName("Please check the inbox every evening at 6")).toBe("Check the inbox")
		expect(mentionedIn("@Wren and @juno, look", [{ id: "wren", name: "Wren" }, { id: "juno", name: "Juno" }] as never)).toEqual(["wren", "juno"])
		expect(possessive("Otto")).toBe("Otto's")
	})

	it("says when a bot last spoke", () => {
		const format = { timeZone: "America/New_York", locale: "en-US" }
		expect(formatStamp("2026-11-30T13:41:00.000Z", "2026-11-30T19:00:00.000Z", format)).toBe("8:41 AM")
	})

	it("routes each panel and report", () => {
		expect(routineHref("sol", "briefing")).toBe("/bots/sol/routines/briefing")
		expect(reportHref("sol", "r1")).toBe("/bots/sol/reports/r1")
		expect(panelOf(BotsRoute.Routine({ params: { bot: "sol", routine: "briefing" } }))).toEqual({ _tag: "Routine", routine: "briefing" })
		expect(panelOf(BotsRoute.Bot({ params: { bot: "sol" } }))).toEqual({ _tag: "Profile" })
	})
})

describe("bot console: a long history", () => {
	const entries = hugeSeed(Date.parse("2026-11-30T14:00:00.000Z")).sessions["juno"]!.entries

	it("draws the newest page, a page more each time the reader reaches the top, and leaves what was drawn as it was", () => {
		expect(entries.length).toBeGreaterThan(5000)
		const newest = drawnFrom(entries, 0, undefined)
		expect(entries.length - newest).toBe(CONVERSATION_PAGE)
		const page = drawnBlocks(entries, entries[newest]!.id)
		const twoPages = drawnBlocks(entries, entries[drawnFrom(entries, 1, undefined)]!.id)
		expect(page.length).toBeLessThan(CONVERSATION_PAGE + 10)
		// the blocks drawn before keep their keys at the end of the longer stretch, so the reader's row stays put
		expect(twoPages.slice(-page.length).map((b) => b.key)).toEqual(page.map((b) => b.key))
	})

	it("reaches back to an unread message far up", () => {
		expect(drawnFrom(entries, 0, entryDomId(entries[100]!.id))).toBe(90)
	})
})

describe("bots: opening the app", () => {
	// Every module the first screen's code imports statically, followed through relative imports.
	const staticGraph = (entry: string): ReadonlySet<string> => {
		const seen = new Set<string>()
		const visit = (file: string) => {
			if (seen.has(file)) return
			seen.add(file)
			const text = readFileSync(file, "utf8")
			for (const [, spec] of text.matchAll(/^(?:import|export)\s[^;]*?\bfrom\s+"(\.{1,2}\/[^"]+\.ts)"/gmu)) visit(resolve(dirname(file), spec!))
		}
		visit(resolve(entry))
		return seen
	}

	it("fetches only what Today draws: every other page loads on its first visit", () => {
		const graph = [...staticGraph("src/templates/bot-console/App.ts")].map((f) => relative(resolve("src/templates/bot-console"), f))
		const pages = graph.filter((f) => f.startsWith("pages/")).map((f) => f.split("/")[1])
		expect([...new Set(pages)].sort()).toEqual(["directory", "today"])
		// the bot page's conversation and the search, pages and activity screens wait for their visit
		expect(graph.some((f) => f.endsWith("Search.ts") || f.endsWith("PublicLink.ts") || f.endsWith("AuditLog.ts"))).toBe(false)
	})
})
