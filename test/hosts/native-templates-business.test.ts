import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { me as crmMe, stageLabel } from "../../src/templates/crm/domain/Crm.ts"
import { CrmNative } from "../../src/templates/crm/native/App.ts"
import { CrmRoute } from "../../src/templates/crm/routes.ts"
import { Crm } from "../../src/templates/crm/services/Crm.ts"
import { me, queueOrder, statusLabel } from "../../src/templates/helpdesk/domain/Helpdesk.ts"
import { HelpdeskNative } from "../../src/templates/helpdesk/native/App.ts"
import { HelpdeskRoute } from "../../src/templates/helpdesk/routes.ts"
import { Helpdesk } from "../../src/templates/helpdesk/services/Helpdesk.ts"
import { SchedulingNative } from "../../src/templates/scheduling/native/App.ts"
import { pageOf, slotsOf } from "../../src/templates/scheduling/native/screens/Book.ts"
import { freeSlots } from "../../src/templates/scheduling/native/screens/FindTime.ts"
import { timeZone as teamZone } from "../../src/templates/scheduling/domain/Scheduling.ts"
import { wallTime } from "../../src/dates/DateMath.ts"
import { SchedulingRoute } from "../../src/templates/scheduling/routes.ts"
import { Scheduling } from "../../src/templates/scheduling/services/Scheduling.ts"
import { sampleClock, sampleNow } from "../../src/templates/shared/clock.ts"
import { inStock, priceRange, returnable } from "../../src/templates/storefront/domain/Shop.ts"
import { StorefrontNative } from "../../src/templates/storefront/native/App.ts"
import { StoreRoute } from "../../src/templates/storefront/routes.ts"
import { Store } from "../../src/templates/storefront/services/Store.ts"
import { SampleLatency, SampleOutage } from "../../src/templates/shared/sample.ts"
import { TablesNative } from "../../src/templates/tables/native/App.ts"
import { TablesRoute } from "../../src/templates/tables/routes.ts"
import { Base } from "../../src/templates/tables/services/Base.ts"
import { role } from "./native.ts"

// The business templates on a phone, driven as a person would: the screens over the browser's
// routes, queries and sample services, on a native stack.

const fast = Layer.succeed(SampleLatency, 0)

const layers = (routes: Parameters<typeof RouterStack.layer>[0]) => Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer(routes), fast)

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<ReturnType<typeof layers>>>, routes: Parameters<typeof RouterStack.layer>[0]) =>
	effect.pipe(Effect.scoped, Effect.provide(layers(routes)), Effect.runPromise)

const press = { x: 0, y: 0 }

describe("helpdesk on native", () => {
	it("says when the queue, a ticket, a customer or the articles can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				for (const path of ["/", "/tickets/x", "/customers/x", "/articles"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: HelpdeskRoute },
		))

	it("reports on the last month, and by week over a quarter", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				yield* (yield* Router.Router).navigate("/reports")
				yield* play.expect(role("heading", { name: "Tickets by channel" })).toExist()
				yield* play.expect(Locator.text("Tickets in")).toExist()
				yield* play.fire(role("radio", { name: "90 days" }), "press", press)
				yield* play.expect(Locator.make("by week", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).endsWith(", by week")).slice(-1))).toExist()
			}),
			{ routes: HelpdeskRoute },
		))

	/** the queue's first ticket, as the sample service starts */
	const first = Effect.gen(function* () {
		const desk = yield* Helpdesk
		return queueOrder("unassigned", yield* desk.tickets, me.id, sampleNow)[0]!
	}).pipe(Effect.provide(Helpdesk.sample.pipe(Layer.provide(fast))), Effect.runPromise)

	it("searches the queue, solves two tickets together and puts them back with Undo, then assigns and tags them", async () => {
		const [one, two] = await Effect.gen(function* () {
			const desk = yield* Helpdesk
			return queueOrder("unassigned", yield* desk.tickets, me.id, sampleNow)
		}).pipe(Effect.provide(Helpdesk.sample.pipe(Layer.provide(fast))), Effect.runPromise)
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				yield* play.fire(Locator.testId("queue-search"), "input", { value: `#${one!.id}` })
				yield* play.expect(Locator.testId(`ticket-row-${one!.id}`)).toExist()
				yield* play.expect(Locator.testId(`ticket-row-${two!.id}`)).toBeAbsent()
				yield* play.fire(Locator.testId("queue-search"), "input", { value: "" })

				yield* play.fire(Locator.testId(`ticket-row-${one!.id}`), "longPress", press)
				yield* play.fire(Locator.testId(`ticket-row-${two!.id}`), "press", press)
				yield* play.expect(Locator.text("2 selected")).toExist()
				yield* play.fire(role("button", { name: "Solve" }), "press", press)
				yield* play.expect(Locator.text("Solved 2 tickets")).toExist()
				yield* play.expect(Locator.testId(`ticket-row-${one!.id}`)).toBeAbsent()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(Locator.testId(`ticket-row-${one!.id}`)).toExist()
				yield* play.expect(Locator.testId(`ticket-row-${two!.id}`)).toExist()

				// the same two go to Theo, then get a tag
				yield* play.fire(Locator.testId(`ticket-row-${one!.id}`), "longPress", press)
				yield* play.fire(Locator.testId(`ticket-row-${two!.id}`), "press", press)
				yield* play.fire(role("button", { name: "Assign…" }), "press", press)
				// the team in an inset group, you first
				yield* play.expect(role("button", { name: `${me.name} (you)` })).toExist()
				yield* play.fire(role("button", { name: "Theo Park" }), "press", press)
				yield* play.expect(Locator.text("Assigned 2 tickets to Theo Park")).toExist()
				yield* play.fire(role("button", { name: /^All open/u }), "press", press)
				yield* play.fire(Locator.testId(`ticket-row-${one!.id}`), "longPress", press)
				yield* play.fire(role("button", { name: "Tag…" }), "press", press)
				const tagField = Locator.make("tag field", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Add Tags"))
				yield* play.fire(tagField, "input", { value: "vip," })
				yield* play.fire(Locator.testId("batch-tag"), "press", press)
				yield* play.expect(Locator.text(`Tagged #${one!.id} vip`)).toExist()
			}),
			{ routes: HelpdeskRoute },
		)
	})

	it("merges a ticket into another, opens that one, and takes the merge back with Undo", async () => {
		const [one, two] = await Effect.gen(function* () {
			const desk = yield* Helpdesk
			return queueOrder("unassigned", yield* desk.tickets, me.id, sampleNow)
		}).pipe(Effect.provide(Helpdesk.sample.pipe(Layer.provide(fast))), Effect.runPromise)
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				yield* play.fire(Locator.testId(`ticket-row-${one!.id}`), "press", press)
				yield* play.fire(role("button", { name: "Merge into another ticket" }), "press", press)
				const find = Locator.make("merge search", (root) => Locator.elements(root).filter((n) => n.props?.accessibilityLabel === "Find a ticket" && n.props?.returnKeyType === "search"))
				yield* play.fire(find, "input", { value: two!.id })
				yield* play.fire(Locator.testId(`search-list-${two!.id}`), "press", press)
				yield* play.fire(Locator.testId("merge-submit"), "press", press)
				yield* play.expect(Locator.text(`Merged #${one!.id} into #${two!.id}`)).toExist()
				yield* play.expect(role("heading", { name: `#${two!.id}` })).toExist()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(role("button", { name: "Merge into another ticket" })).toExist()
			}),
			{ routes: HelpdeskRoute },
		)
	})

	it("opens a ticket, sets it Pending, and replies", async () => {
		const ticket = await first
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				yield* play.fire(Locator.testId(`ticket-row-${ticket.id}`), "press", press)
				yield* play.expect(role("heading", { name: `#${ticket.id}` })).toExist()
				yield* play.expect(Locator.text(ticket.subject)).toExist()
				yield* play.expect(role("button", { name: `Status: ${statusLabel(ticket.status)}` })).toExist()
				yield* play.fire(Locator.testId("detail-status"), "press", press)
				yield* play.fire(role("radio", { name: "Pending" }), "press", press)
				yield* play.expect(role("button", { name: "Status: Pending" })).toExist()
				yield* play.fire(Locator.testId("composer-field"), "input", { value: "Thanks, looking into it now." })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Reply sent")).toExist()
				yield* play.expect(Locator.text("Thanks, looking into it now.")).toExist()

				// a note mentions a teammate with @
				yield* play.fire(role("radio", { name: "Note" }), "press", press)
				yield* play.fire(Locator.testId("composer-field"), "input", { value: "@The" })
				yield* play.fire(Locator.testId("composer-field"), "selectionChange", { selection: { start: 4, end: 4 } })
				yield* play.fire(role("button", { name: /^Theo Park/u }), "press", press)
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Note added")).toExist()
			}),
			{ routes: HelpdeskRoute },
		)
	})

	it("answers with a macro, adds an article, and solves the ticket as the reply goes", async () => {
		const ticket = await first
		const { macro, article } = await Effect.gen(function* () {
			const desk = yield* Helpdesk
			const settings = yield* desk.settings
			return { macro: settings.macros[0]!, article: (yield* desk.articles).find((a) => a.status === "published")! }
		}).pipe(Effect.provide(Helpdesk.sample.pipe(Layer.provide(fast))), Effect.runPromise)
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				yield* play.fire(Locator.testId(`ticket-row-${ticket.id}`), "press", press)
				yield* play.fire(role("button", { name: "Macros" }), "press", press)
				yield* play.fire(role("menuitem", { name: macro.name }), "press", press)
				const field = Locator.testId("composer-field")
				const filled = String(Locator.get(play.root.container, field).props?.["value"] ?? "")
				expect(filled.length).toBeGreaterThan(0)
				yield* play.fire(role("button", { name: "Article" }), "press", press)
				yield* play.fire(role("menuitem", { name: article.title }), "press", press)
				expect(String(Locator.get(play.root.container, field).props?.["value"] ?? "")).toContain(article.title)
				yield* play.fire(role("button", { name: /^Then: / }), "press", press)
				yield* play.fire(role("radio", { name: "Solved" }), "press", press)
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Reply sent, ticket solved")).toExist()
				yield* play.expect(role("button", { name: "Status: Solved" })).toExist()
			}),
			{ routes: HelpdeskRoute },
		)
	})

	it("reads an article, and opens the reports", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Articles/u }), "press", press)
				yield* play.expect(role("heading", { name: "Billing and plans" })).toExist()
				yield* play.fire(Locator.testId("article-row-a1"), "press", press)
				yield* play.expect(role("heading", { name: "Refunds and duplicate charges" })).toExist()
				yield* play.expect(Locator.text("the second charge is refunded in full")).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Reports/u }), "press", press)
				yield* play.expect(Locator.testId("reports")).toExist()
			}),
			{ routes: HelpdeskRoute },
		))

	it("changes an SLA target, writes a macro, and turns a channel off", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(HelpdeskNative, RouterStack.props(HelpdeskRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Settings/u }), "press", press)
				yield* play.fire(Locator.testId("sla-urgent-firstReply"), "input", { value: "0.5" })
				yield* play.fire(Locator.testId("sla-save-urgent"), "press", press)
				yield* play.expect(Locator.testId("sla-save-urgent")).toBeAbsent()

				yield* play.fire(role("radio", { name: "Macros" }), "press", press)
				yield* play.fire(Locator.testId("new-macro"), "press", press)
				yield* play.fire(Locator.testId("macro-name"), "input", { value: "Shipping delay" })
				yield* play.fire(role("button", { name: "{{ticket.id}}" }), "press", press)
				yield* play.fire(role("button", { name: "Set Pending" }), "press", press)
				yield* play.fire(Locator.testId("macro-save"), "press", press)
				yield* play.expect(Locator.text("Macro saved")).toExist()
				yield* play.expect(role("button", { name: "Edit Shipping delay" })).toExist()
				yield* play.fire(role("button", { name: "Edit Shipping delay" }), "press", press)
				yield* play.fire(Locator.testId("macro-delete"), "press", press)
				yield* play.fire(Locator.testId("macro-confirm-delete"), "press", press)
				yield* play.expect(Locator.text("Macro deleted")).toExist()
				yield* play.expect(role("button", { name: "Edit Shipping delay" })).toBeAbsent()

				yield* play.fire(role("radio", { name: "Team" }), "press", press)
				yield* play.expect(Locator.testId("revoke-inv1")).toExist()
				yield* play.expect(Locator.testId("resend-inv1")).toBeAbsent()

				yield* play.fire(role("radio", { name: "Channels" }), "press", press)
				yield* play.fire(Locator.testId("setting-form"), "change", { checked: false })
				yield* play.fire(role("radio", { name: "SLAs" }), "press", press)
				yield* play.fire(role("radio", { name: "Channels" }), "press", press)
				expect(Locator.all(play.root.container, Locator.testId("setting-form"))[0]?.props.value).toBe(false)
			}),
			{ routes: HelpdeskRoute },
		))
})

/** The first company by name, and an open deal of its, as the sample service starts. */
const book = await Effect.gen(function* () {
	const crm = yield* Crm
	const companies = [...(yield* crm.companies)].sort((a, b) => a.name.localeCompare(b.name))
	const deals = yield* crm.deals
	const company = companies.find((c) => deals.some((d) => d.company === c.id && d.stage !== "won" && d.stage !== "lost"))!
	const deal = deals.find((d) => d.company === company.id && d.stage !== "won" && d.stage !== "lost")!
	const mine = deals.find((d) => d.owner === crmMe.id && d.stage !== "won" && d.stage !== "lost")!
	const email = (yield* crm.emails)[0]!
	return { company, deal, mine, email }
}).pipe(Effect.provide(Crm.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("crm on native", () => {
	it("says when the pipeline, a deal, the inbox, tasks or reports can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				for (const path of ["/", "/deals/x", "/inbox", "/tasks", "/reports"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: CrmRoute },
		))

	it("opens a company, then its deal, moves the deal's stage, and creates a deal", () =>
		run(
			Effect.gen(function* () {
				const { company, deal } = book
				const next = deal.stage === "negotiation" ? "proposal" : "negotiation"
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* play.fire(role("button", { name: /^Companies/u }), "press", press)
				yield* play.expect(role("heading", { name: "Companies" })).toExist()
				yield* play.fire(Locator.testId(`record-${company.id}`), "press", press)
				yield* play.fire(role("link", { name: `${deal.name}, ${stageLabel(deal.stage)}` }), "press", press)
				yield* play.expect(role("button", { name: `Stage: ${stageLabel(deal.stage)}` })).toExist()
				yield* play.fire(Locator.testId("detail-stage"), "press", press)
				yield* play.fire(role("radio", { name: stageLabel(next) }), "press", press)
				yield* play.expect(role("button", { name: `Stage: ${stageLabel(next)}` })).toExist()
				// Back to the company, then to the list
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(role("link", { name: `${deal.name}, ${stageLabel(next)}` })).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(Locator.testId(`record-${company.id}`)).toExist()

				yield* play.fire(role("button", { name: "New deal" }), "press", press)
				yield* play.fire(Locator.testId("new-deal-create"), "press", press)
				yield* play.expect(Locator.text("Give the deal a name.")).toExist()
				yield* play.fire(Locator.testId("new-deal-name"), "input", { value: "Harbor analytics pilot" })
				yield* play.fire(Locator.testId("new-deal-company"), "input", { value: company.name })
				yield* play.fire(Locator.testId("new-deal-amount"), "input", { value: "$24,000" })
				yield* play.fire(Locator.testId("new-deal-create"), "press", press)
				yield* play.expect(Locator.text("Created Harbor analytics pilot")).toExist()
				yield* play.fire(role("button", { name: "Open" }), "press", press)
				yield* play.expect(role("button", { name: "Amount: $24,000" })).toExist()
				yield* play.expect(role("link", { name: `${company.name}, ${company.industry}` })).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("moves a deal on the pipeline board, opens it, puts it back with Undo, adds a task, and says Import is on the web", () =>
		run(
			Effect.gen(function* () {
				const { mine } = book
				const next = mine.stage === "proposal" ? "negotiation" : "proposal"
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* play.expect(role("heading", { name: "Pipeline" })).toExist()
				yield* play.fire(Locator.testId(`card-${mine.id}`), "accessibilityAction", { actionName: "move" })
				yield* play.fire(role("radio", { name: stageLabel(next) }), "press", press)
				yield* play.expect(Locator.text(`Moved to ${stageLabel(next)}`)).toExist()
				yield* play.fire(Locator.testId(`card-${mine.id}`), "press", press)
				yield* play.expect(role("button", { name: `Stage: ${stageLabel(next)}` })).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				// the toast's Undo puts it back where it was
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(role("button", { name: "Undo" })).toBeAbsent()
				yield* play.fire(Locator.testId(`card-${mine.id}`), "press", press)
				yield* play.expect(role("button", { name: `Stage: ${stageLabel(mine.stage)}` })).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)

				yield* play.fire(role("button", { name: /^Tasks/u }), "press", press)
				yield* play.fire(Locator.testId("task-add"), "press", press)
				yield* play.expect(Locator.text("Say what the task is.")).toExist()
				yield* play.fire(Locator.testId("task-title"), "input", { value: "Send the security review" })
				yield* play.fire(Locator.testId("task-add"), "press", press)
				yield* play.expect(Locator.text("Send the security review")).toExist()

				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Import/u }), "press", press)
				yield* play.expect(role("button", { name: "Choose a CSV file" })).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("imports people from a CSV: matches its columns, says which rows can't come in, and adds the rest", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/import")
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* play.fire(role("button", { name: "Choose a CSV file" }), "press", press)
				yield* play.expect(Locator.text("contacts-export.csv · 8 rows")).toExist()

				// each header picks its field; without a name column it can't go on
				yield* play.fire(role("button", { name: "Name" }), "press", press)
				yield* play.fire(role("radio", { name: "Don’t import" }), "press", press)
				yield* play.fire(Locator.testId("import-continue"), "press", press)
				yield* play.expect(Locator.text("Pick the column that holds each person’s name.")).toExist()
				yield* play.fire(role("button", { name: "Don’t import" }), "press", press)
				yield* play.fire(role("radio", { name: "Name" }), "press", press)
				yield* play.fire(Locator.testId("import-continue"), "press", press)

				yield* play.expect(Locator.text("5 ready · 2 can’t be imported · 1 skipped")).toExist()
				yield* play.expect(Locator.text("“lars.pettersen@at-greenfield” isn’t an email address")).toExist()
				yield* play.expect(Locator.text("Listed twice in the file")).toExist()
				yield* play.fire(Locator.testId("import-confirm"), "press", press)
				yield* play.expect(Locator.make("the summary", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).startsWith("Imported 5 people")))).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("logs a call on a deal, and adds a task to follow it up", () =>
		run(
			Effect.gen(function* () {
				const { mine } = book
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* play.fire(Locator.testId(`card-${mine.id}`), "press", press)
				yield* play.fire(Locator.testId("log-activity"), "press", press)
				yield* play.fire(role("radio", { name: "Call" }), "press", press)
				yield* play.fire(Locator.testId("save-log"), "press", press)
				yield* play.expect(Locator.text("Say what happened.")).toExist()
				yield* play.fire(Locator.testId("log-subject"), "input", { value: "Pricing review" })
				yield* play.fire(Locator.testId("log-body"), "input", { value: "They want a two-year term." })
				yield* play.fire(Locator.testId("log-minutes"), "input", { value: "25" })
				yield* play.fire(Locator.testId("save-log"), "press", press)
				yield* play.expect(Locator.text("Call logged")).toExist()
				yield* play.expect(Locator.make("the logged call", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).includes("called: Pricing review")).slice(-1))).toExist()

				yield* play.fire(Locator.testId("add-task"), "press", press)
				yield* play.fire(Locator.testId("save-task"), "press", press)
				yield* play.expect(Locator.text("Say what the task is.")).toExist()
				yield* play.fire(Locator.testId("task-title"), "input", { value: "Send the two-year quote" })
				yield* play.fire(Locator.testId("save-task"), "press", press)
				yield* play.expect(Locator.text("Task added")).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(role("button", { name: /^Tasks/u }), "press", press)
				yield* play.expect(Locator.text("Send the two-year quote")).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("reads an email and adds a follow-up, and shows the reports", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Inbox/u }), "press", press)
				yield* play.fire(Locator.testId(`email-row-${book.email.id}`), "press", press)
				yield* play.expect(role("heading", { name: book.email.subject })).toExist()
				yield* play.fire(Locator.testId("email-follow-up"), "press", press)
				yield* play.expect(Locator.text("Follow-up added for tomorrow")).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Reports/u }), "press", press)
				yield* play.expect(role("heading", { name: "Won and lost by month" })).toExist()
				yield* play.expect(role("heading", { name: "By teammate" })).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("narrows the inbox as you type, keeping the rows still shown", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Inbox/u }), "press", press)
				const host = (yield* TestHost.TestHost).host
				host.clearOperations()
				yield* play.fire(Locator.testId("inbox-search"), "input", { value: book.email.subject.slice(0, 1) })
				yield* TestHost.settle
				// no row is drawn again from scratch
				expect(host.operations().filter((o) => o.startsWith("create"))).toEqual([])
				yield* play.expect(Locator.testId(`email-row-${book.email.id}`)).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("moves a deal on its stage path, sets its next step with a day, and marks it done", () =>
		run(
			Effect.gen(function* () {
				const { deal } = book
				const next = deal.stage === "negotiation" ? "proposal" : "negotiation"
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* (yield* Router.Router).navigate(`/deals/${deal.id}`)
				yield* play.fire(Locator.testId(`stage-${next}`), "press", press)
				yield* TestHost.settle
				yield* play.expect(role("button", { name: `Stage: ${stageLabel(next)}` })).toExist()

				yield* play.fire(Locator.testId("next-step"), "input", { value: "Send the security review" })
				yield* play.fire(Locator.testId("next-step-save"), "press", press)
				yield* TestHost.settle
				yield* play.expect(Locator.testId("next-step-save")).toBeAbsent()
				yield* play.fire(Locator.testId("next-step-done"), "press", press)
				yield* TestHost.settle
				yield* play.expect(Locator.text("Every open deal needs a next step. Add one so it doesn’t stall.")).toExist()
				yield* play.expect(Locator.text("Done: Send the security review")).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("narrows the deals to a close-date period, and clears it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* (yield* Router.Router).navigate("/deals")
				yield* play.fire(role("button", { name: /^Close date, /u }), "press", press)
				yield* play.fire(role("button", { name: "Last month" }), "press", press)
				yield* play.expect(Locator.testId("records-range-clear")).toExist()
				yield* play.fire(Locator.testId("records-range-clear"), "press", press)
				yield* play.expect(Locator.testId("records-range-clear")).toBeAbsent()
			}),
			{ routes: CrmRoute },
		))

	it("creates a deal for a teammate", () =>
		run(
			Effect.gen(function* () {
				const { company } = book
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* play.fire(role("button", { name: "New deal" }), "press", press)
				yield* play.fire(Locator.testId("new-deal-name"), "input", { value: "Harbor renewal" })
				yield* play.fire(Locator.testId("new-deal-company"), "input", { value: company.name })
				yield* play.fire(Locator.testId("new-deal-owner-priya"), "press", press)
				yield* play.fire(Locator.testId("new-deal-create"), "press", press)
				yield* play.expect(Locator.text("Created Harbor renewal")).toExist()
				yield* play.fire(role("button", { name: "Open" }), "press", press)
				yield* play.expect(role("button", { name: /^Owner: Priya Raman/u })).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("pulls the inbox down to fetch it again, and keeps its rows", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* (yield* Router.Router).navigate("/inbox")
				yield* play.expect(Locator.testId(`email-row-${book.email.id}`)).toExist()
				yield* play.fire(Locator.testId("pull-to-refresh"), "refresh", {})
				yield* TestHost.settle
				const spinning = Locator.make("a spinning refresh", (root) => Locator.elements(root).filter((n) => n.props?.["testID"] === "pull-to-refresh" && n.props?.["value"] === true))
				yield* play.expect(spinning).toBeAbsent()
				yield* play.expect(Locator.testId(`email-row-${book.email.id}`)).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("searches the deals by company, and says when nothing matches", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* (yield* Router.Router).navigate("/deals")
				yield* play.fire(Locator.testId("records-search"), "input", { value: book.company.name.slice(0, 8) })
				yield* play.expect(role("button", { name: new RegExp(book.deal.name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"), "u") })).toExist()
				yield* play.fire(Locator.testId("records-search"), "input", { value: "zzzz" })
				yield* play.expect(Locator.text("No deals match “zzzz”")).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("pulls the deals down to fetch them again, and the spinner stops when they're back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* (yield* Router.Router).navigate("/deals")
				yield* play.expect(role("button", { name: "Display" })).toExist()
				yield* play.fire(Locator.testId("pull-to-refresh"), "refresh", {})
				yield* TestHost.settle
				const spinning = Locator.make("a spinning refresh", (root) => Locator.elements(root).filter((n) => n.props?.["testID"] === "pull-to-refresh" && n.props?.["value"] === true))
				yield* play.expect(spinning).toBeAbsent()
				yield* play.expect(Locator.testId("pull-to-refresh")).toExist()
			}),
			{ routes: CrmRoute },
		))

	it("sorts the deals, saves that as a new view, renames it, and deletes it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(CrmNative, RouterStack.props(CrmRoute))
				yield* (yield* Router.Router).navigate("/deals")
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("radio", { name: "Amount" }), "press", press)
				yield* play.fire(role("button", { name: "Save as new" }), "press", press)
				yield* play.fire(Locator.testId("view-name"), "input", { value: "Small deals" })
				yield* play.fire(role("button", { name: "Save view" }), "press", press)
				yield* play.expect(role("button", { name: "Small deals" })).toExist()
				yield* play.expect(role("button", { name: "Save as new" })).toBeAbsent()

				// the shown view's chip opens its sheet
				yield* play.fire(role("button", { name: "Small deals" }), "press", press)
				yield* play.fire(Locator.testId("view-name"), "input", { value: "Smallest deals" })
				yield* play.fire(role("button", { name: "Rename" }), "press", press)
				yield* play.expect(role("button", { name: "Smallest deals" })).toExist()

				yield* play.fire(role("button", { name: "Smallest deals" }), "press", press)
				yield* play.fire(role("button", { name: "Delete view" }), "press", press)
				yield* play.expect(Locator.text("Delete “Smallest deals”?")).toExist()
				yield* play.fire(role("button", { name: "Delete view" }), "press", press)
				yield* play.expect(role("button", { name: "Smallest deals" })).toBeAbsent()
				yield* play.expect(role("button", { name: "Open deals" })).toExist()
			}),
			{ routes: CrmRoute },
		))
})

/** The first company and contact, and an owner the company doesn't have, as the sample base starts. */
const base = await Effect.gen(function* () {
	const base = yield* Base
	const company = (yield* base.records("Companies"))[0]!
	const contact = (yield* base.records("Contacts"))[0]!
	const owner = (yield* base.fields("Companies")).find((f) => f.key === "owner")!.options!.find((o) => o.value !== company.values["owner"])!
	const companies = yield* base.records("Companies")
	// one with no contract on file, which can't be Won
	const bare = companies.find((c) => c.values["stage"] !== "won" && c.values["stage"] !== "proposal" && ((c.values["contracts"] as ReadonlyArray<string> | undefined) ?? []).length === 0)!
	const other = companies.find((c) => c.id !== company.id && c.id !== bare.id)!
	return { company, contact, owner, bare, other }
}).pipe(Effect.provide(Base.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("tables on native", () => {
	it("renames, duplicates and deletes a view from a long press in the drawer", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				const drawer = () => play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* drawer()
				yield* play.fire(role("link", { name: "Pipeline" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Rename…" }), "press", press)
				yield* play.fire(Locator.testId("view-name"), "input", { value: "Deals" })
				yield* play.fire(Locator.testId("view-name-save"), "press", press)
				yield* play.expect(Locator.testId("view-name")).toBeAbsent()
				yield* play.expect(Locator.text("Deals")).toExist()
				yield* drawer()
				yield* play.expect(role("link", { name: "Deals" })).toExist()
				yield* play.fire(role("link", { name: "Deals" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Duplicate" }), "press", press)
				yield* play.expect(role("link", { name: "Deals copy" })).toExist()
				yield* play.fire(role("link", { name: "Deals copy" }), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Delete view…" }), "press", press)
				yield* play.fire(role("button", { name: "Delete view" }), "press", press)
				yield* drawer()
				yield* play.expect(role("link", { name: "Deals copy" })).toBeAbsent()
				yield* play.expect(role("link", { name: "Deals" })).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("says when a table can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				for (const path of ["/tables/Projects"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: TablesRoute },
		))

	it("opens a table and a record, changes its owner, and adds a record", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toExist()
				yield* play.fire(role("button", { name: /^Contacts/u }), "press", press)
				yield* play.expect(Locator.testId(`record-${base.contact.id}`)).toExist()
				yield* play.fire(role("button", { name: /^Companies/u }), "press", press)
				yield* play.fire(Locator.testId(`record-${base.company.id}`), "press", press)
				yield* play.expect(role("button", { name: `Title: ${base.company.title}. Edit` })).toExist()
				yield* play.fire(Locator.testId("detail-owner"), "press", press)
				yield* play.fire(role("radio", { name: base.owner.label }), "press", press)
				yield* play.expect(role("button", { name: `Owner: ${base.owner.label}` })).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(Locator.testId("new-record"), "press", press)
				yield* play.expect(role("button", { name: "Title: New company. Edit" })).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("shows a board view as columns and a calendar view as a month, and opens a card", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* (yield* Router.Router).navigate("/tables/companies/views/pipeline")
				yield* play.expect(Locator.testId(`card-${base.company.id}`)).toExist()
				yield* play.fire(Locator.testId(`card-${base.company.id}`), "press", press)
				yield* play.expect(role("button", { name: `Title: ${base.company.title}. Edit` })).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* (yield* Router.Router).navigate("/tables/companies/views/renewals")
				yield* play.expect(role("button", { name: "Next month" })).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("fills the intake form: says what's missing, then takes the response and offers another", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* (yield* Router.Router).navigate("/tables/companies/views/intake")
				yield* play.expect(role("heading", { name: "Tell us about your company" })).toExist()
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Fix 3 fields to submit")).toExist()
				yield* play.fire(Locator.testId("field-title"), "input", { value: "Kestrel Labs" })
				yield* play.fire(Locator.testId("field-website"), "input", { value: "kestrel" })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Fix 2 fields to submit")).toExist()
				yield* play.fire(Locator.testId("field-website"), "input", { value: "kestrel.example" })
				yield* play.fire(role("button", { name: /^Industry: /u }).pipe(Locator.inside(Locator.testId("question-industry"))), "press", press)
				yield* play.fire(role("radio", { name: "Software" }), "press", press)
				yield* play.fire(Locator.testId("field-headcount"), "input", { value: "40" })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("Thanks! Someone from our team will be in touch tomorrow.")).toExist()
				yield* play.fire(role("button", { name: "Submit another response" }), "press", press)
				yield* play.expect(Locator.testId("field-title")).toExist()

				// the response is a new company in the table's list
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(Locator.testId("table-search"), "input", { value: "Kestrel" })
				yield* play.expect(Locator.text("Kestrel Labs")).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("searches a table, deletes a record from its screen, and deletes two from the list", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toExist()
				yield* play.fire(Locator.testId("table-search"), "input", { value: base.company.title.slice(0, 5) })
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toExist()
				yield* play.fire(Locator.testId("table-search"), "input", { value: "zzzz" })
				yield* play.expect(Locator.text("No companies match “zzzz”")).toExist()
				yield* play.fire(Locator.testId("table-search"), "input", { value: "" })

				yield* play.fire(Locator.testId(`record-${base.company.id}`), "press", press)
				yield* play.fire(role("button", { name: "Delete" }), "press", press)
				yield* play.expect(role("heading", { name: `Delete ${base.company.title}?` })).toExist()
				yield* play.fire(Locator.make("the dialog's Delete", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === "Delete").slice(-1)), "press", press)
				yield* play.expect(Locator.text(`Deleted ${base.company.title}`)).toExist()
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toBeAbsent()

				yield* play.fire(Locator.testId(`record-${base.bare.id}`), "longPress", press)
				yield* play.fire(Locator.testId(`record-${base.other.id}`), "press", press)
				yield* play.fire(role("button", { name: "Delete" }), "press", press)
				yield* play.expect(role("heading", { name: "Delete 2 companies?" })).toExist()
				// the dialog's Delete, drawn after the selection bar's
				yield* play.fire(Locator.make("the dialog's Delete", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === "Delete").slice(-1)), "press", press)
				yield* play.expect(Locator.text("Deleted 2 companies")).toExist()
				yield* play.expect(Locator.testId(`record-${base.bare.id}`)).toBeAbsent()
			}),
			{ routes: TablesRoute },
		))

	it("asks the assistant, accepts one of its edits and undoes it, and opens what another changes", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* play.fire(Locator.testId("open-assistant"), "press", press)
				yield* play.expect(Locator.testId("assistant-panel")).toExist()
				yield* play.fire(Locator.testId("assistant-accept-northline-arr"), "press", press)
				yield* play.expect(Locator.testId("assistant-undo-northline-arr")).toExist()
				yield* play.fire(Locator.testId("assistant-undo-northline-arr"), "press", press)
				yield* play.expect(Locator.testId("assistant-undo-northline-arr")).toBeAbsent()
				yield* play.fire(Locator.testId("assistant-target-grace-role"), "press", press)
				yield* play.expect(Locator.testId("assistant-panel")).toBeAbsent()
				yield* play.expect(Locator.text("Grace Liu")).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("changes a stage from the list's chip, and puts it back when the stage is refused", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				const chip = Locator.testId(`chip-${base.bare.id}-stage`)
				yield* play.fire(chip, "press", press)
				yield* play.fire(role("radio", { name: "Proposal" }), "press", press)
				yield* play.expect(role("button", { name: "Stage: Proposal" }).pipe(Locator.inside(Locator.testId(`record-${base.bare.id}`)))).toExist()
				yield* play.fire(chip, "press", press)
				yield* play.fire(role("radio", { name: "Won" }), "press", press)
				yield* play.expect(Locator.text(`Attach a signed contract to ${base.bare.title} before moving it to Won.`)).toExist()
				yield* play.expect(role("button", { name: "Stage: Proposal" }).pipe(Locator.inside(Locator.testId(`record-${base.bare.id}`)))).toExist()
			}),
			{ routes: TablesRoute },
		))

	it("adds a select field from Display, renames it, deletes it, and saves a sorted view as new", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TablesNative, RouterStack.props(TablesRoute))
				yield* play.expect(Locator.testId(`record-${base.company.id}`)).toExist()
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("button", { name: "+ New field" }), "press", press)
				yield* play.expect(Locator.text("New field")).toExist()
				yield* play.fire(Locator.testId("field-save"), "press", press)
				yield* play.expect(Locator.text("Give the field a name.")).toExist()
				yield* play.fire(Locator.testId("field-name"), "input", { value: "Tier" })
				yield* play.fire(role("button", { name: /Select$/u }), "press", press)
				yield* play.fire(Locator.testId("field-choice-0"), "input", { value: "Gold" })
				yield* play.fire(role("button", { name: "Color of Gold: Gray" }), "press", press)
				yield* play.fire(role("radio", { name: "Blue" }), "press", press)
				yield* play.expect(role("button", { name: "Color of Gold: Blue" })).toExist()
				yield* play.fire(role("button", { name: "+ Add choice" }), "press", press)
				yield* play.fire(Locator.testId("field-choice-1"), "input", { value: "Silver" })
				yield* play.fire(Locator.testId("field-save"), "press", press)
				yield* play.expect(Locator.text("New field")).toBeAbsent()

				// the new field is in Display, with its own Edit
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("button", { name: "Edit field: Tier" }), "press", press)
				yield* play.expect(Locator.text("Edit Tier")).toExist()
				yield* play.fire(Locator.testId("field-name"), "input", { value: "Plan tier" })
				yield* play.fire(Locator.testId("field-save"), "press", press)
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.fire(role("button", { name: "Edit field: Plan tier" }), "press", press)
				yield* play.fire(role("button", { name: "Delete field" }), "press", press)
				yield* play.fire(Locator.testId("field-confirm-delete"), "press", press)
				yield* play.expect(Locator.text("Edit Plan tier")).toBeAbsent()
				yield* play.fire(role("button", { name: "Display" }), "press", press)
				yield* play.expect(role("button", { name: "Edit field: Plan tier" })).toBeAbsent()

				yield* play.fire(role("radio", { name: "Title" }), "press", press)
				yield* play.fire(role("button", { name: "Close" }), "press", press)
				yield* play.fire(role("button", { name: "Save as new" }), "press", press)
				yield* play.fire(Locator.testId("view-name"), "input", { value: "By name" })
				yield* play.fire(role("button", { name: "Save view" }), "press", press)
				yield* play.expect(role("button", { name: "By name" })).toExist()
			}),
			{ routes: TablesRoute },
		))
})

/** The first open time on the sample's Intro call page. */
const firstSlot = await Effect.gen(function* () {
	const s = yield* Scheduling
	const now = new Date(yield* sampleClock).toISOString()
	const page = pageOf({ _tag: "Page", host: "esther", type: "intro" }, { types: yield* s.types, people: yield* s.people, availability: yield* s.availability, bookings: yield* s.bookings })!
	return [...slotsOf(page, yield* s.events, now).values()][0]![0]!
}).pipe(Effect.provide(Scheduling.sample.pipe(Layer.provide(fast))), Effect.runPromise)

/** The first time you and Priya are both free for half an hour, and its day in the team's zone. */
const sharedSlot = await Effect.gen(function* () {
	const s = yield* Scheduling
	const now = new Date(yield* sampleClock).toISOString()
	const month = wallTime(Date.parse(now), teamZone).date.slice(0, 7)
	const slot = freeSlots(yield* s.people, ["esther", "priya"], yield* s.events, yield* s.availability, { month, duration: 30, now }).slots[0]!
	return { ...slot, day: wallTime(Date.parse(slot.start), teamZone).date }
}).pipe(Effect.provide(Scheduling.sample.pipe(Layer.provide(fast))), Effect.runPromise)

/** One of your own single events this month, and an empty weekday to move it to. */
const movable = await Effect.gen(function* () {
	const s = yield* Scheduling
	const now = new Date(yield* sampleClock).toISOString()
	const today = wallTime(Date.parse(now), teamZone).date
	const mine = (yield* s.events).filter((e) => e.calendar === "esther" && e.repeat === undefined && e.allDay !== true && e.locked === undefined)
	const event = mine.find((e) => e.start.slice(0, 7) === today.slice(0, 7) || e.start.slice(0, 10) >= today)!
	const day = wallTime(Date.parse(event.start), teamZone).date
	const to = `${day.slice(0, 8)}${day.slice(8) === "15" ? "16" : "15"}`
	return { event, day, to }
}).pipe(Effect.provide(Scheduling.sample.pipe(Layer.provide(fast))), Effect.runPromise)

describe("scheduling on native", () => {
	it("says when the calendar, find a time and booking can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				for (const path of ["/", "/find-a-time", "/book/ada/intro"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: SchedulingRoute },
		))

	it("makes a booking page, says what it's missing first, edits one, and pauses one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(role("button", { name: "Booking pages" }), "press", press)
				yield* play.fire(Locator.testId("type-new"), "press", press)
				yield* play.fire(Locator.testId("type-length-30"), "press", press)
				yield* play.fire(Locator.testId("type-save"), "press", press)
				yield* play.expect(Locator.text("Give the page a title.")).toExist()
				yield* play.expect(Locator.text("Offer at least one length.")).toExist()
				yield* play.fire(Locator.testId("type-title"), "input", { value: "Pairing session" })
				yield* play.fire(Locator.testId("type-slug"), "input", { value: "Pairing Session" })
				yield* play.fire(Locator.testId("type-length-60"), "press", press)
				yield* play.fire(Locator.testId("type-color-green"), "press", press)
				yield* play.fire(Locator.testId("type-save"), "press", press)
				yield* TestHost.settle
				yield* play.expect(Locator.testId("type-pairing-session")).toExist()
				yield* play.expect(Locator.testId("type-save")).toBeAbsent()
				yield* play.expect(Locator.text("Saved “Pairing session”")).toExist()

				yield* play.fire(Locator.testId("type-intro-edit"), "press", press)
				yield* play.fire(Locator.testId("type-title"), "input", { value: "First call" })
				yield* play.fire(Locator.testId("type-save"), "press", press)
				yield* TestHost.settle
				yield* play.expect(Locator.text("First call")).toExist()

				yield* play.fire(role("switch", { name: "Taking bookings: First call" }), "change", { checked: false })
				yield* TestHost.settle
				yield* play.expect(Locator.text("Paused · 30 min or 15 min")).toExist()
			}),
			{ routes: SchedulingRoute },
		))

	it("picks a time on a booking page, books it, and sees it in bookings", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(role("button", { name: "Booking pages" }), "press", press)
				yield* play.fire(Locator.testId("type-intro"), "press", press)
				yield* play.expect(role("heading", { name: "Intro call" })).toExist()
				yield* play.fire(Locator.testId("book-submit"), "press", press)
				yield* play.expect(Locator.text("Pick a time.")).toExist()
				yield* play.fire(Locator.testId(`slot-${firstSlot.start}`), "press", press)
				yield* play.fire(Locator.testId("book-submit"), "press", press)
				yield* play.expect(Locator.text("Add your name.")).toExist()
				yield* play.fire(Locator.testId("book-name"), "input", { value: "Ada Lovelace" })
				yield* play.fire(Locator.testId("book-email"), "input", { value: "ada@example.com" })
				yield* play.fire(Locator.testId("book-submit"), "press", press)
				yield* play.expect(Locator.text("Booked")).toExist()
				yield* play.expect(role("heading", { name: /^Upcoming/u })).toExist()
				yield* play.expect(Locator.text("Ada Lovelace")).toExist()
			}),
			{ routes: SchedulingRoute },
		))
	it("opens an event, moves it to another day, and puts it back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				const calendar = Locator.testId("calendar-screen")
				for (let i = 0; i < 3 && movable.day.slice(0, 7) !== wallTime(Date.parse(sampleNow), teamZone).date.slice(0, 7); i++) yield* play.fire(Locator.testId("next-month"), "press", press)
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${movable.day}`)), "press", press)
				const row = Locator.inside(calendar, Locator.testId(`record-${movable.event.id}`))
				yield* play.fire(row, "press", press)
				yield* play.expect(Locator.testId("event-details")).toExist()
				yield* play.fire(role("button", { name: "Close" }), "press", press)
				yield* play.fire(row, "accessibilityAction", { actionName: "move" })
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${movable.to}`)), "press", press)
				yield* play.expect(Locator.text(`Moved ${movable.event.title}`)).toExist()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${movable.day}`)), "press", press)
				yield* play.expect(row).toExist()
			}),
			{ routes: SchedulingRoute },
		))

	it("adds an event, asking for a title first, and sees it on today", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(Locator.testId("new-event"), "press", press)
				yield* play.expect(role("heading", { name: "New event" })).toExist()
				yield* play.fire(Locator.testId("save-event"), "press", press)
				yield* play.expect(Locator.text("Add a title.")).toExist()
				yield* play.fire(Locator.testId("event-title"), "input", { value: "Desk move" })
				yield* play.fire(Locator.testId("save-event"), "press", press)
				yield* play.expect(Locator.text("Added Desk move")).toExist()
				const calendar = Locator.testId("calendar-screen")
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${wallTime(Date.parse(sampleNow) + 30 * 60_000, teamZone).date}`)), "press", press)
				yield* play.expect(Locator.inside(calendar, Locator.text("Desk move"))).toExist()
			}),
			{ routes: SchedulingRoute },
		))

	it("renames an event, deletes it, and puts it back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				const calendar = Locator.testId("calendar-screen")
				for (let i = 0; i < 3 && movable.day.slice(0, 7) !== wallTime(Date.parse(sampleNow), teamZone).date.slice(0, 7); i++) yield* play.fire(Locator.testId("next-month"), "press", press)
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${movable.day}`)), "press", press)
				const row = Locator.inside(calendar, Locator.testId(`record-${movable.event.id}`))
				yield* play.fire(row, "press", press)
				yield* play.fire(Locator.testId("edit-event"), "press", press)
				yield* play.fire(Locator.testId("event-title"), "input", { value: "Renamed sync" })
				yield* play.fire(Locator.testId("save-event"), "press", press)
				yield* play.expect(Locator.text("Saved Renamed sync")).toExist()
				yield* play.expect(Locator.inside(calendar, Locator.text("Renamed sync"))).toExist()

				yield* play.fire(row, "press", press)
				yield* play.fire(Locator.testId("delete-event"), "press", press)
				yield* play.expect(Locator.text("Deleted Renamed sync")).toExist()
				yield* play.expect(row).toBeAbsent()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.expect(row).toExist()
			}),
			{ routes: SchedulingRoute },
		))

	it("shows the day's hours, adds an event on an empty one, and puts London beside them", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(role("radio", { name: "Day" }), "press", press)
				const grid = Locator.testId("time-grid")
				yield* play.fire(Locator.inside(grid, role("button", { name: /^New event, .+, 11:00 PM$/u })), "press", press)
				yield* play.expect(role("heading", { name: "New event" })).toExist()
				yield* play.fire(Locator.testId("event-title"), "input", { value: "Late call" })
				yield* play.fire(Locator.testId("save-event"), "press", press)
				yield* play.expect(Locator.text("Added Late call")).toExist()
				yield* play.expect(Locator.inside(grid, Locator.text("Late call"))).toExist()

				yield* play.fire(role("button", { name: "Second time zone" }), "press", press)
				yield* play.fire(role("radio", { name: "London" }), "press", press)
				yield* play.expect(role("button", { name: "Second time zone: London" })).toExist()
				yield* play.fire(role("radio", { name: "Month" }), "press", press)
				yield* play.expect(grid).toBeAbsent()
			}),
			{ routes: SchedulingRoute },
		))

	it("turns Saturday on with working hours, and off again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* (yield* Router.Router).navigate("/availability")
				yield* play.fire(role("switch", { name: "Saturday" }), "change", { checked: true })
				yield* play.expect(Locator.testId("add-hours-6")).toExist()
				yield* play.fire(Locator.testId("day-6"), "change", { checked: false })
				yield* play.expect(Locator.testId("add-hours-6")).toBeAbsent()
			}),
			{ routes: SchedulingRoute },
		))

	it("works a day off after all, and takes a date's other hours away", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* (yield* Router.Router).navigate("/availability")
				yield* play.expect(role("heading", { name: "Date overrides" })).toExist()
				const dates = Locator.make("the date overrides", (root) => Locator.elements(root).filter((n) => /^override-\d{4}-\d{2}-\d{2}$/u.test(String(n.props?.["testID"] ?? ""))))
				const found = Locator.all(play.root.container, dates).map((n) => String(n.props?.["testID"]))
				expect(found.length).toBe(2)
				const [off, other] = found as [string, string]
				yield* play.fire(Locator.testId(off), "change", { checked: true })
				yield* TestHost.settle
				yield* play.expect(Locator.text("Day off")).toBeAbsent()
				yield* play.fire(Locator.testId(`${other}-remove`), "press", press)
				yield* TestHost.settle
				yield* play.expect(Locator.testId(other)).toBeAbsent()
			}),
			{ routes: SchedulingRoute },
		))

	it("shows a teammate's calendar beside yours, and hides it again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.expect(Locator.testId("calendar-sofia")).toExist()
				// the events the month's days count
				const days = Locator.make("the month's days", (root) => Locator.elements(root).filter((n) => /^day-\d{4}-/u.test(String(n.props?.["testID"] ?? ""))))
				const counted = () => Locator.all(play.root.container, days).reduce((sum, n) => sum + Number(/, (\d+)$/u.exec(String(n.props?.["accessibilityLabel"] ?? ""))?.[1] ?? 0), 0)
				const mine = counted()
				yield* play.fire(Locator.testId("calendar-sofia"), "press", press)
				expect(counted()).toBeGreaterThan(mine)
				yield* play.fire(Locator.testId("calendar-sofia"), "press", press)
				expect(counted()).toBe(mine)
			}),
			{ routes: SchedulingRoute },
		))

	it("finds a time with Priya, schedules it, and sees it on the calendar", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(SchedulingNative, RouterStack.props(SchedulingRoute))
				yield* play.fire(Locator.testId("find-time"), "press", press)
				const find = Locator.testId("find-screen")
				yield* play.fire(Locator.testId("person-priya"), "press", press)
				yield* play.fire(Locator.inside(find, Locator.testId(`day-${sharedSlot.day}`)), "press", press)
				yield* play.fire(Locator.testId(`record-${sharedSlot.start}`), "press", press)
				yield* play.expect(role("heading", { name: "New meeting" })).toExist()
				yield* play.fire(Locator.testId("find-schedule"), "press", press)
				yield* play.expect(Locator.text("Give the meeting a title.")).toExist()
				yield* play.fire(Locator.testId("find-title"), "input", { value: "Roadmap review" })
				yield* play.fire(Locator.testId("find-schedule"), "press", press)
				yield* play.expect(Locator.text("Scheduled Roadmap review")).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				const calendar = Locator.testId("calendar-screen")
				yield* play.fire(Locator.inside(calendar, Locator.testId(`day-${sharedSlot.day}`)), "press", press)
				yield* play.expect(Locator.inside(calendar, Locator.text("Roadmap review"))).toExist()
			}),
			{ routes: SchedulingRoute },
		))
})

describe("storefront on native", () => {
	it("says when the shop, the bag and an order can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
				for (const path of ["/", "/cart", "/account/orders/1001"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: StoreRoute },
		))

	/** the newest unfulfilled order and the newest shipped one, as the sample service starts */
	const orders = Effect.gen(function* () {
		const all = [...(yield* (yield* Store).orders)].sort((a, b) => b.placedAt.localeCompare(a.placedAt))
		return { open: all.find((o) => o.fulfillment === "unfulfilled")!, shipped: all.find((o) => o.fulfillment === "fulfilled")! }
	}).pipe(Effect.provide(Store.sample.pipe(Layer.provide(fast))), Effect.runPromise)

	it("finds an order to pack, fulfills it with a tracking number, refunds a unit, and posts a note", async () => {
		const { open } = await orders
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
				yield* (yield* Router.Router).navigate("/admin/orders?status=unfulfilled")
				yield* play.fire(Locator.testId("orders-search"), "input", { value: "zzzz" })
				yield* play.expect(Locator.text("No orders match “zzzz”")).toExist()
				yield* play.fire(Locator.testId("orders-search"), "input", { value: open.number })
				yield* play.fire(Locator.testId(`admin-order-${open.id}`), "press", press)
				yield* play.expect(role("heading", { name: open.number })).toExist()

				yield* play.fire(Locator.testId("order-fulfill"), "press", press)
				yield* play.fire(Locator.testId("sheet-confirm"), "press", press)
				yield* play.expect(Locator.text("Enter the tracking number from the label.")).toExist()
				yield* play.fire(Locator.testId("tracking-number"), "input", { value: "1Z 777" })
				yield* play.fire(Locator.testId("sheet-confirm"), "press", press)
				yield* play.expect(Locator.text(`${open.number} fulfilled`)).toExist()
				yield* play.expect(role("button", { name: "Mark in transit" })).toExist()

				yield* play.fire(Locator.testId("order-refund"), "press", press)
				// every unit starts picked; none picked has nothing to refund
				for (const line of open.lines) yield* play.fire(Locator.testId(`refund-${line.variant}`), "input", { value: "0" })
				yield* play.expect(role("button", { name: "Refund $0.00" })).toExist()
				yield* play.fire(Locator.testId(`refund-${open.lines[0]!.variant}`), "input", { value: "1" })
				yield* play.fire(Locator.testId("sheet-confirm"), "press", press)
				yield* play.expect(Locator.text(`Refunded ${open.number}`)).toExist()

				yield* play.fire(Locator.testId("order-note"), "input", { value: "Customer asked for a gift note." })
				yield* play.fire(role("button", { name: "Post note" }), "press", press)
				yield* play.expect(Locator.text("Customer asked for a gift note.")).toExist()
			}),
			{ routes: StoreRoute },
		)
	})

	/** a customer with an order, as the sample service starts */
	const buyer = Effect.gen(function* () {
		const store = yield* Store
		const all = yield* store.orders
		const customer = [...(yield* store.customers)].sort((a, b) => b.spent - a.spent).find((c) => all.some((o) => o.customer === c.id))!
		return { customer, order: all.find((o) => o.customer === customer.id)! }
	}).pipe(Effect.provide(Store.sample.pipe(Layer.provide(fast))), Effect.runPromise)

	it("runs the store from a phone: the dashboard, a customer's order, and a new discount code", async () => {
		const { customer, order } = await buyer
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
				const router = yield* Router.Router
				yield* router.navigate("/admin")
				yield* play.expect(Locator.text("Total sales")).toExist()
				yield* play.expect(Locator.text("Best sellers, 30 days")).toExist()
				yield* play.fire(Locator.testId("dashboard-fulfill"), "press", press)
				yield* play.expect(Locator.testId("orders-search")).toExist()

				yield* router.navigate("/admin/customers")
				yield* play.fire(Locator.testId("customers-search"), "input", { value: "zzzz" })
				yield* play.expect(Locator.text("No customers match “zzzz”")).toExist()
				yield* play.fire(Locator.testId("customers-search"), "input", { value: customer.email })
				yield* play.fire(Locator.testId(`customer-${customer.id}`), "press", press)
				yield* play.expect(Locator.text("Customer since")).toExist()
				yield* play.fire(Locator.testId(`customer-order-${order.id}`), "press", press)
				yield* play.expect(role("heading", { name: order.number })).toExist()

				yield* router.navigate("/admin/discounts")
				yield* play.fire(Locator.testId("discount-create"), "press", press)
				yield* play.fire(Locator.testId("sheet-confirm"), "press", press)
				yield* play.expect(Locator.text("Use 3 to 24 letters, numbers, dashes or underscores.")).toExist()
				yield* play.fire(Locator.testId("discount-suggest"), "press", press)
				yield* play.fire(Locator.testId("discount-value"), "input", { value: "15" })
				yield* play.fire(Locator.testId("sheet-confirm"), "press", press)
				yield* play.expect(Locator.text("COZY10 created")).toExist()
				yield* play.fire(role("switch", { name: "COZY10 on" }), "change", { checked: false })
				yield* play.expect(Locator.text("Code switched off")).toExist()
				yield* play.fire(Locator.testId("discount-delete-COZY10"), "press", press)
				yield* play.fire(Locator.testId("sheet-confirm"), "press", press)
				yield* play.expect(Locator.text("COZY10 deleted")).toExist()
			}),
			{ routes: StoreRoute },
		)
	})

	/** the shop's first product, as the sample service starts: in stock first, then the most reviewed */
	const first = Effect.gen(function* () {
		const store = yield* Store
		return [...(yield* store.catalog)].sort((a, b) => Number(inStock(b)) - Number(inStock(a)) || b.reviews - a.reviews)[0]!
	}).pipe(Effect.provide(Store.sample.pipe(Layer.provide(fast))), Effect.runPromise)

	it("opens a product, adds it to the bag, and checks out", async () => {
		const product = await first
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
				yield* play.expect(role("heading", { name: "Shop" })).toExist()
				yield* play.fire(Locator.testId(`product-row-${product.handle}`), "press", press)
				yield* play.expect(role("heading", { name: product.title })).toExist()
				// its reviews filter by stars
				yield* play.fire(Locator.testId("product-reviews-bar-5"), "press", press)
				yield* play.expect(Locator.testId("product-reviews-all")).toExist()
				yield* play.fire(Locator.testId("product-reviews-all"), "press", press)
				yield* play.expect(Locator.testId("product-reviews-all")).toBeAbsent()
				// two at once
				yield* play.fire(role("button", { name: "Increase Quantity" }), "press", press)
				yield* play.fire(Locator.testId("add-to-bag"), "press", press)
				yield* play.expect(Locator.text(`Added ${product.title}`)).toExist()
				yield* play.fire(role("button", { name: "View bag" }), "press", press)
				yield* play.expect(role("heading", { name: "Bag" })).toExist()
				yield* play.expect(Locator.text("Subtotal · 2 items")).toExist()
				yield* play.fire(Locator.testId("bag-checkout"), "press", press)
				yield* play.expect(role("heading", { name: "Checkout" })).toExist()
				// another saved address fills the form
				yield* play.fire(Locator.testId("checkout-saved-a2"), "press", press)
				const studio = Locator.make("the address field with the studio's street", (root) => Locator.elements(root).filter((n) => n.props?.["testID"] === "checkout-line1" && JSON.stringify(n.props).includes("1120 NW Couch St")))
				yield* play.expect(studio).toExist()
				yield* play.fire(Locator.testId("checkout-place"), "press", press)
				yield* play.expect(role("heading", { name: "Thanks for your order" })).toExist()
				yield* play.fire(role("button", { name: /^Bag(,|$)/u }), "press", press)
				yield* play.expect(Locator.text("Your bag is empty")).toExist()
			}),
			{ routes: StoreRoute },
		)
	})

	it("takes a discount code in the bag, says why a bad one fails, and takes it off", async () => {
		const product = await first
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
				yield* play.fire(Locator.testId(`product-row-${product.handle}`), "press", press)
				yield* play.fire(Locator.testId("add-to-bag"), "press", press)
				yield* play.fire(role("button", { name: "View bag" }), "press", press)
				yield* play.fire(Locator.testId("bag-apply"), "press", press)
				yield* play.expect(Locator.text("Enter a code.")).toExist()
				yield* play.fire(Locator.testId("bag-code"), "input", { value: "NOPE" })
				yield* play.fire(Locator.testId("bag-apply"), "press", press)
				yield* play.expect(Locator.text("That code isn’t valid.")).toExist()
				yield* play.fire(Locator.testId("bag-code"), "input", { value: "WELCOME10" })
				yield* play.fire(Locator.testId("bag-apply"), "press", press)
				yield* play.expect(Locator.text("Code applied")).toExist()
				yield* play.expect(Locator.text("Discount (WELCOME10)")).toExist()
				yield* play.fire(Locator.testId("bag-remove-code"), "press", press)
				yield* play.expect(Locator.testId("bag-code")).toExist()
			}),
			{ routes: StoreRoute },
		)
	})

	it("swipes a product's pictures, and a new color starts them at the front", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
				yield* (yield* Router.Router).navigate("/products/steel-travel-flask")
				yield* play.fire(Locator.testId("product-gallery"), "layout", { layout: { x: 0, y: 0, width: 320, height: 420 } })
				const pictures = Locator.testId("product-pictures")
				// the dots under the pictures say which is in view
				const dots = (n: number) => Locator.make(`picture ${n}`, (root) => Locator.elements(root).filter((e) => e.props?.["accessibilityLabel"] === `Picture ${n} of 4`))
				yield* play.expect(dots(1)).toExist()
				yield* play.fire(pictures, "momentumScrollEnd", { x: 640, y: 0, width: 320, height: 400, contentWidth: 1280, contentHeight: 400 })
				yield* play.expect(dots(3)).toExist()
				yield* play.fire(role("button", { name: "Rust" }), "press", press)
				yield* play.expect(dots(1)).toExist()
			}),
			{ routes: StoreRoute },
		))

	it("searches the shop, sorts it by price, and filters to what's in stock", async () => {
		const catalog = await Effect.gen(function* () {
			return yield* (yield* Store).catalog
		}).pipe(Effect.provide(Store.sample.pipe(Layer.provide(fast))), Effect.runPromise)
		const named = catalog.find((p) => p.title.split(" ").length > 1)!
		const cheapest = [...catalog].sort((a, b) => priceRange(a).min - priceRange(b).min)[0]!
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
				yield* play.fire(Locator.testId("shop-search"), "input", { value: named.title })
				yield* play.expect(Locator.testId(`product-row-${named.handle}`)).toExist()
				yield* play.fire(Locator.testId("shop-search"), "input", { value: "zzzz" })
				yield* play.expect(Locator.text("No products match")).toExist()
				yield* play.fire(Locator.testId("shop-clear"), "press", press)
				yield* play.fire(role("button", { name: /^Sort: / }), "press", press)
				yield* play.fire(role("radio", { name: "Price, low to high" }), "press", press)
				const rows = Locator.elements(play.root.container).filter((n) => String(n.props?.["testID"] ?? "").startsWith("product-row-"))
				expect(rows[0]?.props?.["testID"]).toBe(`product-row-${cheapest.handle}`)
				yield* play.fire(Locator.testId("shop-filters"), "press", press)
				yield* play.fire(Locator.testId("filter-stock"), "change", { checked: true })
				// the top of the price comes down a dollar: a second filter
				yield* play.fire(Locator.testId("filter-price-1"), "accessibilityAction", { actionName: "decrement" })
				yield* play.fire(Locator.testId("filters-show"), "press", press)
				yield* play.expect(role("button", { name: "Filters (2)" })).toExist()
				const sold = catalog.find((p) => !inStock(p))
				if (sold !== undefined) yield* play.expect(Locator.testId(`product-row-${sold.handle}`)).toBeAbsent()
			}),
			{ routes: StoreRoute },
		)
	})

	/** the first line that can go back, as the sample service starts: delivered, with units left */
	const returnLine = Effect.gen(function* () {
		const store = yield* Store
		const returns = yield* store.returns
		const order = [...(yield* store.myOrders)].sort((a, b) => b.placedAt.localeCompare(a.placedAt)).find((o) => o.fulfillment === "delivered" && o.lines.some((l) => returnable(l, returns.filter((r) => r.order === o.id)) > 0))!
		const line = order.lines.find((l) => returnable(l, returns.filter((r) => r.order === order.id)) > 0)!
		return { order: order.id, number: order.number, variant: line.variant }
	}).pipe(Effect.provide(Store.sample.pipe(Layer.provide(fast))), Effect.runPromise)

	it("adds an address from the account, and starts a return", async () => {
		const line = await returnLine
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
				yield* play.expect(role("heading", { name: "Shop" })).toExist()
				yield* play.fire(role("button", { name: /^Account/u }), "press", press)
				yield* play.fire(Locator.testId("account-addresses"), "press", press)
				yield* play.expect(role("heading", { name: "Addresses" })).toExist()
				yield* play.fire(Locator.testId("address-add"), "press", press)
				yield* play.fire(Locator.testId("address-save"), "press", press)
				yield* play.expect(Locator.text("Enter the name to deliver to.")).toExist()
				yield* play.fire(Locator.testId("address-label"), "input", { value: "Cabin" })
				for (const [field, value] of [["name", "Ada Park"], ["line1", "12 Ridge Rd"], ["city", "Bend"], ["region", "OR"], ["postal", "97701"]] as const) {
					yield* play.fire(Locator.testId(`address-${field}`), "input", { value })
				}
				yield* play.fire(Locator.testId("address-save"), "press", press)
				yield* play.expect(Locator.text("Added Cabin")).toExist()
				yield* play.expect(role("button", { name: /^Cabin\. Ada Park/u })).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(Locator.testId("account-returns"), "press", press)
				yield* play.expect(role("heading", { name: "Returns" })).toExist()
				yield* play.fire(Locator.testId(`return-start-${line.order}-${line.variant}`), "press", press)
				yield* play.fire(Locator.testId("return-send"), "press", press)
				yield* play.expect(Locator.text("Pick a reason.")).toExist()
				yield* play.fire(role("radio", { name: "Changed my mind" }), "press", press)
				yield* play.fire(Locator.testId("return-send"), "press", press)
				yield* play.expect(Locator.text(`Return started for order ${line.number}`)).toExist()
			}),
			{ routes: StoreRoute },
		)
	})

	it("finds a product, selects and archives it, puts it back with Undo, edits its price and stock, and adds a new one", async () => {
		const product = await first
		await run(
			Effect.gen(function* () {
				const play = yield* Play.make(StorefrontNative, RouterStack.props(StoreRoute))
				yield* (yield* Router.Router).navigate("/admin/products")
				yield* play.fire(Locator.testId("products-search"), "input", { value: "zzzz" })
				yield* play.expect(Locator.text("No products match “zzzz”")).toExist()
				yield* play.fire(Locator.testId("products-search"), "input", { value: product.title })
				yield* play.fire(Locator.testId(`product-${product.id}`), "longPress", press)
				yield* play.expect(Locator.text("1 selected")).toExist()
				yield* play.fire(Locator.testId("selected-archived"), "press", press)
				yield* play.expect(Locator.text(`${product.title} archived`)).toExist()
				yield* play.expect(Locator.text("1 selected")).toBeAbsent()
				yield* play.fire(role("button", { name: "Undo" }), "press", press)
				yield* play.fire(Locator.testId("products-tab-archived"), "press", press)
				yield* play.expect(Locator.testId(`product-${product.id}`)).toBeAbsent()
				yield* play.fire(Locator.testId("products-tab-all"), "press", press)

				// with any selected, a tap selects; Select all takes every product shown
				yield* play.fire(Locator.testId("products-search"), "input", { value: product.kind })
				yield* play.fire(Locator.testId(`product-${product.id}`), "longPress", press)
				yield* play.fire(Locator.testId("selected-all"), "press", press)
				yield* play.expect(Locator.testId("selected-all")).toBeAbsent()
				yield* play.fire(Locator.testId("selected-clear"), "press", press)
				yield* play.fire(Locator.testId("products-search"), "input", { value: product.title })

				yield* play.fire(Locator.testId(`product-${product.id}`), "press", press)
				yield* play.expect(Locator.testId("product-editor")).toExist()
				yield* play.expect(Locator.text("No changes")).toExist()
				// Discard and Save sit in the bar, live once there's a change; Discard takes it back
				yield* play.expect(role("button", { name: "Save" })).toExist()
				expect(play.root.all(Locator.testId("bar-save"))[0]?.props?.["accessibilityState"]).toMatchObject({ disabled: true })
				yield* play.fire(Locator.testId("variant-stock-0"), "input", { value: "7" })
				yield* play.expect(Locator.text("1 unsaved change")).toExist()
				yield* play.fire(Locator.testId("bar-discard"), "press", press)
				yield* play.expect(Locator.text("No changes")).toExist()
				yield* play.fire(Locator.testId("product-price"), "input", { value: "abc" })
				yield* play.fire(Locator.testId("product-apply-price"), "press", press)
				yield* play.expect(Locator.text("Enter a price like 48 or 48.50 to apply it to every variant.")).toExist()
				yield* play.fire(Locator.testId("product-price"), "input", { value: "52" })
				yield* play.fire(Locator.testId("product-apply-price"), "press", press)
				yield* play.fire(Locator.testId("variant-stock-0"), "input", { value: "9" })
				yield* play.expect(Locator.text("1 unsaved change")).toExist()
				yield* play.fire(Locator.testId("bar-save"), "press", press)
				yield* play.expect(Locator.text("Product saved")).toExist()

				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(Locator.testId("products-new"), "press", press)
				yield* play.fire(Locator.testId("product-title"), "input", { value: "Linen Apron" })
				yield* play.expect(Locator.text("fernwood.example/products/linen-apron")).toExist()
				yield* play.fire(Locator.testId("variant-price-0"), "input", { value: "36" })
				// photos from the phone: the first is the cover, and another can take its place
				yield* play.fire(role("button", { name: "Add photos" }), "press", press)
				yield* play.expect(role("button", { name: "Remove IMG 2042" })).toExist()
				yield* play.fire(role("button", { name: "Make cover" }), "press", press)
				yield* play.expect(Locator.make("the cover", (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === "IMG 2042, cover"))).toExist()
				yield* play.fire(role("button", { name: "Remove IMG 2041" }), "press", press)
				yield* play.expect(role("button", { name: "Remove IMG 2041" })).toBeAbsent()
				yield* play.fire(Locator.testId("bar-save"), "press", press)
				yield* play.expect(Locator.text("Product added")).toExist()
			}),
			{ routes: StoreRoute },
		)
	})
})
