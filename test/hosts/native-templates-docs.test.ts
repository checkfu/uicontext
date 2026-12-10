import { TestDevice } from "@effect/ui-native/testing"
import { Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schedule, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { BotConsoleNative } from "../../src/templates/bot-console/native/App.ts"
import { BotsRoute } from "../../src/templates/bot-console/routes.ts"
import { DocWorkspaceNative } from "../../src/templates/doc-workspace/native/App.ts"
import { DocWorkspaceRoute } from "../../src/templates/doc-workspace/routes.ts"
import { TestClock } from "effect/testing"
import { SampleLatency, SampleOutage } from "../../src/templates/shared/sample.ts"
import { Docs } from "../../src/templates/doc-workspace/services/Docs.ts"
import { inboxBadge } from "../../src/templates/doc-workspace/domain/Doc.ts"
import { WorkNative } from "../../src/templates/work/native/App.ts"
import { WorkRoute } from "../../src/templates/work/routes.ts"
import { TeamAssistantNative } from "../../src/templates/team-assistant/native/App.ts"
import { TeamAssistantRoute } from "../../src/templates/team-assistant/routes.ts"
import { role } from "./native.ts"
import { languages } from "../../src/native/tokens.ts"

// The docs and agent templates on a phone, driven as a person would: the screens over the browser's
// routes, queries and sample services, on a native stack.

const fast = Layer.succeed(SampleLatency, 0)

const layers = (routes: Parameters<typeof RouterStack.layer>[0]) => Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"), RouterStack.layer(routes), fast)

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | Layer.Success<ReturnType<typeof layers>>>, routes: Parameters<typeof RouterStack.layer>[0]) =>
	effect.pipe(Effect.scoped, Effect.provide(layers(routes)), Effect.runPromise)

const press = { x: 0, y: 0 }

describe("work on a phone", () => {
	it("says when the tasks or the schedule can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WorkNative, RouterStack.props(WorkRoute))
				for (const path of ["/", "/scheduled"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: WorkRoute },
		))

	it("opens a task that needs you, approves its email, and pauses a scheduled task", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WorkNative, RouterStack.props(WorkRoute))
				yield* play.expect(role("heading", { name: "What do you want done?" })).toExist()
				yield* play.fire(Locator.testId("task-row-november-invoices"), "press", press)
				const ask = Locator.testId("approval-november-invoices-6")
				yield* play.expect(role("heading", { name: "Email the 3 vendors about their invoices" })).toExist()
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(ask)), "press", press)
				yield* play.expect(role("button", { name: "Send" }).pipe(Locator.inside(ask))).toBeAbsent()
				yield* play.expect(Locator.text("Send · Callum Reid").pipe(Locator.inside(ask))).toExist()

				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(role("button", { name: /^Scheduled/u }), "press", press)
				const triage = Locator.testId("scheduled-morning-triage")
				yield* play.expect(role("heading", { name: "Morning inbox triage" })).toExist()
				yield* play.fire(role("switch", { name: "Run Morning inbox triage on schedule" }), "change", { checked: false })
				yield* play.expect(Locator.text("· Paused").pipe(Locator.inside(triage))).toExist()
			}),
			{ routes: WorkRoute },
		))

	it("opens a task's file across the screen and pages it, and sets an app to Always allow", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WorkNative, RouterStack.props(WorkRoute))
				yield* (yield* Router.Router).navigate("/tasks/halden-forecast")
				yield* play.fire(Locator.testId("file-halden-forecast-file"), "press", press)
				yield* play.expect(Locator.testId("deliverable-viewer")).toExist()
				yield* play.fire(Locator.testId("deliverable-next"), "press", press)
				yield* play.expect(Locator.testId("deliverable-previous")).toExist()
				yield* play.expect(Locator.make("the page count", (root) => Locator.elements(root).filter((n) => /^2 \/ \d+$/u.test(Locator.textOf(n))))).toExist()
				yield* play.fire(Locator.testId("deliverable-close"), "press", press)
				yield* play.expect(Locator.testId("deliverable-viewer")).toBeAbsent()

				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: /^Permissions/u }), "press", press)
				const mail = Locator.testId("permission-mail")
				yield* play.expect(mail).toExist()
				yield* play.fire(role("radio", { name: "Always allow" }).pipe(Locator.inside(mail)), "press", press)
				const chosen = Locator.make("the chosen access", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "radio" && (n.props["accessibilityState"] as { readonly selected?: boolean; readonly checked?: boolean } | undefined)?.checked === true))
				yield* play.expect(chosen.pipe(Locator.inside(mail))).toHaveText("Always allow")
			}),
			{ routes: WorkRoute },
		))

	it("starts a task from a command in Ask, and opens a task's file from its rail", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WorkNative, RouterStack.props(WorkRoute))
				yield* play.fire(role("button", { name: "Work" }), "press", press)
				yield* play.fire(role("radio", { name: /^Ask, /u }), "press", press)
				yield* play.expect(role("button", { name: "Ask" })).toExist()
				yield* play.fire(role("button", { name: /^\/research-prospect,/u }), "press", press)
				yield* play.fire(Locator.testId("composer-send"), "press", press)
				yield* play.expect(Locator.text("Research Larkspur Labs before Thursday's call and give me a one-page brief.")).toExist()

				yield* (yield* Router.Router).navigate("/tasks/halden-forecast")
				yield* play.fire(Locator.testId("task-rail-halden-forecast"), "press", press)
				yield* play.expect(role("button", { name: /^Progress, \d+ of \d+$/u })).toExist()
				yield* play.fire(Locator.testId("rail-output-halden-forecast-file"), "press", press)
				yield* play.expect(Locator.testId("deliverable-viewer")).toExist()
			}),
			{ routes: WorkRoute },
		))

	it("schedules a new task, asking for what it's missing first, and repeats a task on a schedule", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(WorkNative, RouterStack.props(WorkRoute))
				yield* play.fire(role("button", { name: /^Scheduled/u }), "press", press)
				yield* play.fire(Locator.testId("schedule-new"), "press", press)
				yield* play.fire(Locator.testId("schedule-submit"), "press", press)
				yield* play.expect(Locator.text("Name it, so you can find it later.")).toExist()
				yield* play.fire(Locator.testId("schedule-title"), "input", { value: "Friday KPI sheet" })
				yield* play.fire(Locator.testId("schedule-instruction"), "input", { value: "Refresh the KPI sheet and tell me what changed." })
				yield* play.fire(role("button", { name: /^Repeats: /u }), "press", press)
				yield* play.fire(role("radio", { name: "Every day" }), "press", press)
				yield* play.expect(Locator.testId("schedule-sentence")).toHaveText(/^Every day at /u)
				yield* play.fire(Locator.testId("schedule-submit"), "press", press)
				yield* play.expect(Locator.text("Scheduled Friday KPI sheet")).toExist()
				yield* play.expect(role("heading", { name: "Friday KPI sheet" })).toExist()

				yield* (yield* Router.Router).navigate("/tasks/november-invoices")
				yield* play.fire(Locator.testId("task-repeat"), "press", press)
				yield* play.fire(Locator.testId("schedule-submit"), "press", press)
				yield* play.expect(Locator.make("the scheduled toast", (root) => Locator.elements(root).filter((n) => Locator.textOf(n).startsWith("Scheduled ")).slice(-1))).toExist()
			}),
			{ routes: WorkRoute },
		))
})

describe("team assistant on a phone", () => {
	it("saves a new name from Save in the bar, live only while there's a change", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/settings")
				const play = yield* Play.make(TeamAssistantNative, RouterStack.props(TeamAssistantRoute))
				yield* play.expect(Locator.testId("settings-name")).toExist()
				expect(play.root.all(Locator.testId("bar-save"))[0]?.props?.["accessibilityState"]).toMatchObject({ disabled: true })
				yield* play.fire(Locator.testId("settings-name"), "input", { value: "Wren" })
				yield* play.expect(Locator.text("Members ask it with @Wren.")).toExist()
				yield* play.fire(Locator.testId("bar-discard"), "press", press)
				yield* play.expect(Locator.text("Members ask it with @Scout.")).toExist()
				yield* play.fire(Locator.testId("settings-name"), "input", { value: "Wren" })
				yield* play.fire(Locator.testId("bar-save"), "press", press)
				yield* play.expect(Locator.text("The agent uses these from its next reply.")).toExist()
			}),
			{ routes: TeamAssistantRoute },
		))

	it("opens #triage, approves Scout's request, asks it for a summary, and replies in a thread", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamAssistantNative, RouterStack.props(TeamAssistantRoute))
				yield* play.fire(Locator.testId("channel-row-triage"), "press", press)
				yield* play.expect(Locator.text("Move 3 issues to Payments")).toExist()
				yield* play.fire(role("button", { name: "Approve" }), "press", press)
				yield* play.expect(Locator.text("✓ Moved 3 issues to Payments")).toExist()
				yield* play.expect(role("button", { name: "Approve" })).toBeAbsent()

				const channel = Locator.testId("channel-triage")
				yield* play.fire(Locator.testId("composer-field").pipe(Locator.inside(channel)), "input", { value: "@Scout summarize this channel" })
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(channel)), "press", press)
				yield* play.expect(Locator.text("Here's #triage since yesterday")).toExist()

				// the list lays out on a screen tall enough for the whole channel
				yield* play.fire(Locator.tag("scroll").pipe(Locator.inside(channel)), "layout", { layout: { x: 0, y: 0, width: 390, height: 2000 } })
				yield* play.fire(role("button", { name: "3 replies to Yuna Sato" }), "press", press)
				yield* play.expect(Locator.text("I'm rolling it back now")).toExist()
				const thread = Locator.testId("thread-t2")
				yield* play.fire(Locator.testId("composer-field").pipe(Locator.inside(thread)), "input", { value: "Thanks all" })
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(thread)), "press", press)
				yield* play.expect(Locator.text("4 replies")).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(channel).toExist()
			}),
			{ routes: TeamAssistantRoute },
		))

	it("attaches a photo from the picker, removes another, and sends it with a message", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamAssistantNative, RouterStack.props(TeamAssistantRoute))
				yield* play.fire(Locator.testId("channel-row-triage"), "press", press)
				const channel = Locator.testId("channel-triage")
				yield* play.fire(role("button", { name: "Attach files" }).pipe(Locator.inside(channel)), "press", press)
				yield* play.fire(role("menuitem", { name: "Photos" }), "press", press)
				yield* play.expect(role("button", { name: "Remove IMG_2042.jpg" })).toExist()
				yield* play.fire(role("button", { name: "Remove IMG_2042.jpg" }), "press", press)
				yield* play.fire(Locator.testId("composer-field").pipe(Locator.inside(channel)), "input", { value: "The mug, for the shop page" })
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(channel)), "press", press)
				yield* play.expect(Locator.text("The mug, for the shop page")).toExist()
				yield* play.expect(role("list", { name: "Attachments" })).toExist()
				yield* play.expect(role("button", { name: "Remove IMG_2041.jpg" })).toBeAbsent()
			}),
			{ routes: TeamAssistantRoute },
		))

	it("joins a reaction, adds one from the sheet, and takes it back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamAssistantNative, RouterStack.props(TeamAssistantRoute))
				yield* play.fire(Locator.testId("channel-row-triage"), "press", press)
				yield* play.fire(Locator.tag("scroll").pipe(Locator.inside(Locator.testId("channel-triage"))), "layout", { layout: { x: 0, y: 0, width: 390, height: 2000 } })
				const message = Locator.testId("message-t1")
				yield* play.fire(role("button", { name: /^👀 2: /u }), "press", press)
				yield* play.expect(role("button", { name: /^👀 3: .*including you$/u })).toExist()
				// a message without reactions offers them on a long press
				yield* play.expect(role("button", { name: "Add a reaction" }).pipe(Locator.inside(message))).toBeAbsent()
				yield* play.fire(message, "longPress", press)
				yield* play.fire(role("button", { name: "React with 🚀" }), "press", press)
				const mine = role("button", { name: /^🚀 1: .*including you$/u })
				yield* play.expect(mine).toExist()
				yield* play.fire(mine, "press", press)
				yield* play.expect(mine).toBeAbsent()
			}),
			{ routes: TeamAssistantRoute },
		))
})

describe("bot console on a phone", () => {
	it("says when today, the bots or the routines can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				for (const path of ["/", "/bots", "/routines"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: BotsRoute },
		))

	it("lists the workspace's members, suspends one, and joins from an invitation link", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/members")
				yield* play.expect(Locator.testId("member-tomas")).toExist()
				yield* play.fire(Locator.testId("suspend-jo"), "press", press)
				yield* play.expect(Locator.testId("restore-jo")).toExist()
				yield* (yield* Router.Router).navigate("/join/kei")
				yield* play.expect(Locator.text("Join Northfield Coffee")).toExist()
				yield* play.fire(Locator.testId("join-name"), "input", { value: "Kei Sato" })
				yield* play.fire(Locator.testId("join"), "press", press)
				yield* play.expect(Locator.text("You’re in Northfield Coffee")).toExist()
				yield* (yield* Router.Router).navigate("/join/rio")
				yield* play.expect(Locator.text("This invitation has expired. Ask Tomás Lind for a new one.")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("sets a bot's monthly limit from usage, refusing an amount that isn't one, and removes it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/usage")
				yield* play.expect(Locator.text("Monthly budgets")).toExist()
				yield* play.fire(Locator.testId("budget-pip"), "press", press)
				yield* play.expect(Locator.text("Monthly limit for Pip")).toExist()
				yield* play.fire(Locator.testId("budget-limit"), "input", { value: "0" })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				yield* play.expect(Locator.text("Enter an amount above $0.")).toExist()
				yield* play.fire(Locator.testId("budget-limit"), "input", { value: "25" })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				yield* play.expect(role("button", { name: /^Pip, \$[\d.]+ of \$25\.00$/u })).toExist()
				yield* play.fire(Locator.testId("budget-pip"), "press", press)
				yield* play.fire(role("button", { name: "Remove limit" }), "press", press)
				yield* play.expect(role("button", { name: /^Pip, \$[\d.]+ · no limit$/u })).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("reads the activity log and narrows it to refusals", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/activity")
				yield* play.expect(Locator.text("Asked to refund an order")).toExist()
				yield* play.fire(role("button", { name: "Filter" }), "press", press)
				yield* play.fire(role("radio", { name: /^Refused/u }), "press", press)
				yield* play.expect(Locator.text("Asked to refund an order")).toBeAbsent()
				yield* play.expect(Locator.text("Tried to post to Instagram")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("opens a group from the bots, asks one bot by name, and starts a new group", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/bots")
				yield* play.fire(Locator.testId("group-row-holiday-blend"), "press", press)
				yield* play.expect(Locator.testId("group-holiday-blend")).toExist()
				yield* play.expect(Locator.text("and you", { exact: false })).toExist()
				yield* play.fire(Locator.testId("composer-field"), "input", { value: "@Otto how many bags are left?" })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(Locator.text("@Otto how many bags are left?")).toExist()
				// a link to a new group opens its sheet; two bots make one, named for them
				yield* (yield* Router.Router).navigate("/new/group")
				yield* play.fire(role("checkbox", { name: /^Sol/u }), "press", press)
				yield* play.fire(Locator.testId("start-group"), "press", press)
				yield* play.expect(Locator.text("Juno, Sol and you")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("opens New bot from its link, not the browser", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/new")
				yield* play.expect(role("heading", { name: "New bot" })).toExist()
				yield* play.expect(Locator.text("Open in the browser", { exact: false })).toBeAbsent()
			}),
			{ routes: BotsRoute },
		))

	it("picks a bot's model and the one it falls back on, from its settings", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/bots/otto/settings")
				// the model's choices come first, then the fallback's
				const nth = (name: string, at: number) => Locator.make(`${name} #${at}`, (r) => Locator.elements(r).filter((n) => n.props?.role === "radio" && String(n.props?.accessibilityLabel ?? "").startsWith(name)).slice(at, at + 1))
				yield* play.fire(nth("Ember Pro", 0), "press", press)
				yield* play.fire(nth("Ember Lite", 1), "press", press)
				yield* play.expect(Locator.text("When Ember Pro is busy, it tries Ember Lite.", { exact: false })).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("keeps what a bot proposes to remember, and forgets an entry after asking", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/bots/mae/memory")
				yield* play.expect(role("heading", { name: "To review (2)" })).toExist()
				yield* play.fire(role("button", { name: /^Approve: Refunds under \$25/u }), "press", press)
				yield* play.expect(role("heading", { name: "To review (1)" })).toExist()
				const forget = role("button", { name: /^Forget: Refunds under \$25/u })
				yield* play.fire(forget, "press", press)
				yield* play.fire(role("button", { name: "Forget" }), "press", press)
				yield* play.expect(forget).toBeAbsent()
			}),
			{ routes: BotsRoute },
		))

	it("shows a bot's memory and skills under the screen's own title, once", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/bots/mae/memory")
				yield* play.expect(role("heading", { name: "To review (2)" })).toExist()
				yield* play.expect(role("heading", { name: "Memory" })).toBeAbsent()
				yield* (yield* Router.Router).navigate("/bots/juno/skills")
				yield* play.expect(Locator.text("Hand off")).toExist()
				yield* play.expect(role("heading", { name: "Skills" })).toBeAbsent()
			}),
			{ routes: BotsRoute },
		))

	it("fades the end of a bot's Memory, Skills and Settings row, so the cut one reads as more", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/bots/otto")
				yield* play.expect(role("toolbar", { name: "About Otto" })).toExist()
				// the toolbar's box holds the row and, on iOS, a fade over its end that takes no touches
				const box = Locator.make("toolbar box", (root) => Locator.elements(root).filter((n) => (n.children ?? []).some((c) => c.props?.role === "toolbar")))
				yield* play.expect(box).toExist()
				const fade = Locator.make("fade", (root) => Locator.elements(root).filter((n) => n.props?.pointerEvents === "none" && JSON.stringify(n.props ?? {}).includes("linear-gradient")))
				yield* play.expect(fade.pipe(Locator.inside(box))).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("says a bot needs you on its row, but not on a page it keeps", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/bots")
				yield* play.expect(role("button", { name: /^Wren\b.*Needs you/u })).toExist()
				yield* (yield* Router.Router).navigate("/pages")
				yield* play.expect(Locator.testId("page-row-green-coffee")).toExist()
				yield* play.expect(role("button", { name: /^Green coffee prices/u })).toExist()
				yield* play.expect(role("button", { name: /^Green coffee prices.*Needs you/u })).toBeAbsent()
			}),
			{ routes: BotsRoute },
		))

	it("marks a bot unread in the list, and reads a reply that lands while its chat is open", () =>
		run(
			Effect.gen(function* () {
				const router = yield* Router.Router
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* router.navigate("/bots")
				yield* play.expect(role("button", { name: /^Sol\. Unread\b/u })).toExist()
				yield* router.navigate("/bots/sol")
				yield* play.expect(Locator.testId("composer-field")).toExist()
				yield* play.fire(Locator.testId("composer-field"), "input", { value: "How did yesterday go?" })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* play.expect(role("button", { name: "Stop" })).toBeAbsent()
				yield* router.navigate("/bots")
				yield* play.expect(role("button", { name: /^Sol\b/u })).toExist()
				yield* play.expect(role("button", { name: /^Sol\. Unread\b/u })).toBeAbsent()
			}),
			{ routes: BotsRoute },
		))

	it("shows a bot's team, what others taught it, and lists it for the company", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/bots/sol/team")
				yield* play.expect(Locator.text("Only the people below can find Sol.")).toExist()
				yield* play.fire(Locator.testId("team-shared"), "change", { checked: true })
				yield* play.expect(Locator.text("Anyone at the company can find Sol and ask for a seat.")).toExist()
				yield* (yield* Router.Router).navigate("/bots/mae/team")
				yield* play.expect(Locator.text("1 thing taught by others waits for a manager")).toExist()
				yield* play.expect(Locator.text("Ana Ruiz")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("opens a card that needs you from Today, answers it, and finds the routines", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.expect(role("heading", { name: "Needs input · 4" })).toExist()
				yield* play.fire(Locator.testId("waiting-mae-refund"), "press", press)
				const card = Locator.testId("approval-mae-refund")
				yield* play.expect(role("heading", { name: "Reply to Dana Whitfield" })).toExist()
				yield* play.fire(role("button", { name: "Refund & send" }).pipe(Locator.inside(card)), "press", press)
				yield* play.expect(role("button", { name: "Refund & send" }).pipe(Locator.inside(card))).toBeAbsent()
				yield* play.expect(Locator.text("Refund & send · Bea Navarro").pipe(Locator.inside(card))).toExist()

				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(role("heading", { name: "Needs input · 3" })).toExist()
				// a question answers in place too
				yield* play.fire(Locator.testId("waiting-wren-cafes"), "press", press)
				const question = Locator.testId("ask-wren-cafes")
				yield* play.fire(role("checkbox", { name: /^Harbor & Pine/u }).pipe(Locator.inside(question)), "press", press)
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(question)), "press", press)
				yield* play.expect(role("checkbox", { name: /^Harbor & Pine/u }).pipe(Locator.inside(question))).toBeAbsent()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(role("heading", { name: "Needs input · 2" })).toExist()
				yield* play.fire(role("button", { name: /^Routines/u }), "press", press)
				yield* play.expect(role("heading", { name: "Mae" })).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("says which logins were turned away, and removes a key after asking", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/bots/otto/secrets")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				const millworks = Locator.testId("login-s-millworks")
				yield* play.expect(Locator.text("Rejected").pipe(Locator.inside(millworks))).toExist()
				yield* play.expect(role("button", { name: "Sign in" }).pipe(Locator.inside(millworks))).toBeAbsent()
				const portline = Locator.testId("secret-s-portline")
				yield* play.fire(role("button", { name: "Remove" }).pipe(Locator.inside(portline)), "press", press)
				yield* play.expect(Locator.text("Remove PORTLINE_API_KEY?")).toExist()
				yield* play.fire(role("button", { name: "Remove key" }), "press", press)
				yield* play.expect(portline).toBeAbsent()
			}),
			{ routes: BotsRoute },
		))

	it("shares a bot's app account with its team, and switches it back off", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/bots/mae/secrets")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.expect(Locator.text("Shared by Tomás Lind.")).toExist()
				yield* play.fire(Locator.testId("share-helpdesk"), "change", { checked: false })
				yield* play.expect(Locator.text("Shared by Tomás Lind.")).toBeAbsent()
				yield* play.fire(Locator.testId("share-mail"), "change", { checked: true })
				yield* play.expect(Locator.text("uses bea@northfield.example. Shared by Bea Navarro.")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("adds a bot a coworker shared to the list", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/bots")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.expect(Locator.text("Bookkeeping · shared by Tomás Lind")).toExist()
				yield* play.fire(role("button", { name: "Add Tally" }).pipe(Locator.inside(Locator.testId("shelf-tally"))), "press", press)
				yield* play.expect(Locator.testId("shelf-tally")).toBeAbsent()
				yield* play.expect(Locator.testId("bot-row-tally")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("shows a coworker's bot read-only, with the reason, on each screen that changes it", () =>
		run(
			Effect.gen(function* () {
				const router = yield* Router.Router
				yield* router.navigate("/bots")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.fire(role("button", { name: "Add Tally" }).pipe(Locator.inside(Locator.testId("shelf-tally"))), "press", press)
				yield* play.expect(Locator.testId("bot-row-tally")).toExist()
				const reason = Locator.text("Only Tomás Lind and managers can change Tally.")
				yield* router.navigate("/bots/tally/secrets")
				yield* play.expect(reason).toExist()
				yield* play.expect(Locator.text("Add a secret or change a value on the web.")).toBeAbsent()
				yield* router.navigate("/bots/tally/channels")
				yield* play.expect(reason).toExist()
				yield* play.expect(role("button", { name: "Add to Northfield" })).toBeAbsent()
				yield* router.navigate("/bots/tally/skills")
				yield* play.expect(reason).toExist()
				yield* play.expect(Locator.text("Add Tally to Northfield so people can mention it and bring it into channels.")).toBeAbsent()
				yield* router.navigate("/bots/tally/team")
				yield* play.expect(Locator.text("Only Tomás Lind can change this.")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("lets the owner say only they can change a bot", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/bots/mae/team")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.fire(Locator.testId("setting-policy"), "press", press)
				yield* play.fire(role("radio", { name: "Only the owner" }), "press", press)
				yield* play.expect(role("button", { name: "Who can change it: Only the owner" })).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("adds a bot to team chat and brings it into a channel", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/bots/sol/channels")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.fire(role("button", { name: "Add to Northfield" }), "press", press)
				yield* play.expect(Locator.text("in no channels yet")).toExist()
				yield* play.fire(Locator.testId("channel-orders"), "change", { checked: true })
				yield* play.expect(Locator.text("In #orders. Answers when mentioned.")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("shows what the bots cost, and says a month's totals are partial", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/usage")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.expect(Locator.text("requests used a model with no known price")).toExist()
				yield* play.expect(role("heading", { name: "By person" })).toExist()
				yield* play.expect(Locator.text("there were more")).toBeAbsent()
				yield* play.fire(role("radio", { name: "Last 30 days" }), "press", press)
				yield* play.expect(Locator.text("These totals count the newest 300 sessions; there were more.")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("searches past work and opens the conversation a hit came from", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/search")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.fire(Locator.tag("input").pipe(Locator.inside(Locator.testId("search"))), "input", { value: "guji from:@otto" })
				yield* Effect.sleep("300 millis")
				yield* play.expect(Locator.text("Replies")).toExist()
				yield* play.expect(Locator.text("Your messages")).toBeAbsent()
				yield* play.fire(role("link", { name: /^Otto, /u }), "press", press)
				expect((yield* Router.Router).location().url).toMatch(/^\/(?:bots|groups)\//u)
			}),
			{ routes: BotsRoute },
		))

	it("pins a bot to the top of the list and changes how often it checks in", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/bots/otto/settings")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.expect(Locator.text("Next check-in ")).toExist()
				yield* play.fire(role("radio", { name: "Off" }), "press", press)
				yield* play.expect(Locator.text("Otto writes only when it has something for you.")).toExist()
				yield* play.fire(Locator.testId("setting-pin"), "change", { checked: true })
				yield* (yield* Router.Router).navigate("/bots")
				yield* play.expect(role("heading", { name: "Pinned · 2" })).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("watches a bot's computer and asks before taking it over", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/bots/otto")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.fire(role("button", { name: "Screen" }), "press", press)
				yield* play.expect(role("heading", { name: "Otto's computer" })).toExist()
				yield* play.fire(role("button", { name: "Take control" }), "press", press)
				yield* play.expect(Locator.text("Take control from the agent?")).toExist()
				yield* play.fire(role("button", { name: "Conversation" }), "press", press)
				yield* play.expect(role("heading", { name: "Otto's computer" })).toBeAbsent()
			}),
			{ routes: BotsRoute },
		))

	it("makes a bot and says so", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.fire(Locator.testId("new-bot"), "press", press)
				yield* play.fire(Locator.testId("new-bot-sentence"), "input", { value: "Every Monday at 9, check competitor prices and post a summary in #pricing" })
				yield* play.fire(Locator.testId("new-bot-draft"), "press", press)
				yield* play.fire(Locator.testId("new-bot-create"), "press", press)
				yield* play.expect(Locator.text("Made ")).toExist()
			}),
			{ routes: BotsRoute },
		))

	it("lists the apps bots use on the phone, and connects one", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/connections")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.expect(role("heading", { name: "Connections" })).toExist()
				yield* play.expect(Locator.text("Its sign-in expired. Pip can't use it until you reconnect.")).toExist()
				yield* play.expect(Locator.text("Juno and Sol can't use it until you connect it.")).toExist()
				yield* play.fire(Locator.testId("connect-calendar"), "press", press)
				yield* play.expect(Locator.text("Juno and Sol can't use it until you connect it.")).toBeAbsent()
			}),
			{ routes: BotsRoute },
		))

	it("brings another bot into a message with @", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/bots/juno")
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* play.fire(Locator.testId("composer-field"), "input", { value: "@Wr" })
				yield* play.fire(Locator.testId("composer-field"), "selectionChange", { selection: { start: 3, end: 3 } })
				yield* play.expect(role("button", { name: /^Wren/u })).toExist()
				yield* play.expect(role("button", { name: /^Juno/u })).toBeAbsent()
			}),
			{ routes: BotsRoute },
		))
})

describe("agent studio on a phone", () => {
	it("marks unread workspaces and bots with the platform's blue, as its own lists do", () =>
		run(
			Effect.gen(function* () {
				const blue = languages.default.color.info[0]
				const dotIn = (row: RegExp) => Locator.make(`blue dot in ${row}`, (r) => Locator.elements(r).filter((n) =>
					n.props?.role === "button" && row.test(String(n.props?.accessibilityLabel ?? "")) && Locator.elements(n).some((d) => d.props?.width === 8 && d.props?.backgroundColor === blue)))
				const studio = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* studio.expect(dotIn(/, unread\b/u)).toExist()
			}),
			{ routes: StudioRoute },
		).then(() => run(
			Effect.gen(function* () {
				const blue = languages.default.color.info[0]
				const play = yield* Play.make(BotConsoleNative, RouterStack.props(BotsRoute))
				yield* (yield* Router.Router).navigate("/bots")
				yield* play.expect(Locator.make("Sol's blue dot", (r) => Locator.elements(r).filter((n) =>
					/^Sol\. Unread\b/u.test(String(n.props?.accessibilityLabel ?? "")) && Locator.elements(n).some((d) => d.props?.width === 8 && d.props?.backgroundColor === blue)))).toExist()
			}),
			{ routes: BotsRoute },
		)))

	it("shows usage by person and each repository's monthly limit", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/usage")
				yield* play.expect(Locator.text("Repository limits")).toExist()
				yield* play.expect(Locator.text("By person")).toExist()
				yield* play.expect(Locator.text("Mei Tan")).toExist()
				// a name sits level with its figures: it doesn't stretch down its row
				const name = Locator.elements(play.root.container).find((n) => n.tag === "text" && Locator.textOf(n) === "Mei Tan")!
				expect(name.props?.["flex"]).toBeUndefined()
			}),
			{ routes: StudioRoute },
		))

	it("says when the workspaces or usage can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				for (const path of ["/", "/usage"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: StudioRoute },
		))

	it("starts a workspace on a branch found by search", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* play.expect(role("heading", { name: "Workspaces" })).toExist()
				yield* play.fire(Locator.testId("new-workspace"), "press", press)
				yield* play.expect(Locator.text("Starts from")).toExist()
				yield* play.fire(Locator.testId("new-workspace-branch"), "press", press)
				yield* play.fire(Locator.testId("search-list-field"), "input", { value: "onboarding" })
				yield* play.fire(Locator.testId("search-list-rohan/onboarding-copy"), "press", press)
				yield* play.expect(Locator.text("Works on")).toExist()
				yield* play.fire(Locator.testId("new-workspace-task"), "input", { value: "Shorten the onboarding copy" })
				yield* play.fire(Locator.testId("new-workspace-start"), "press", press)
				yield* play.expect(Locator.text("rohan/onboarding-copy")).toExist()
			}),
			{ routes: StudioRoute },
		))

	// the composer sat over the tab bar: two bars of chrome under the chat on a phone
	it("gives the tab bar's room to a workspace's composer on a phone, and brings it back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				const tabs = Locator.make("tab bar", (root) => Locator.elements(root).filter((n) => n.props?.role === "tablist" && n.props?.accessibilityLabel === undefined))
				yield* play.expect(Locator.testId("workspace-row-audit-export")).toExist()
				const before = Locator.all(play.root.container, tabs).length
				yield* play.fire(Locator.testId("workspace-row-audit-export"), "press", press)
				yield* play.expect(Locator.testId("composer-field")).toExist()
				expect(Locator.all(play.root.container, tabs).length).toBe(before - 1)
				yield* (yield* Router.Router).navigate("/")
				yield* play.expect(Locator.testId("workspace-row-audit-export")).toExist()
				expect(Locator.all(play.root.container, tabs).length).toBe(before)
			}),
			{ routes: StudioRoute },
		))

	// at the largest text sizes the time beside the title left it a word or two
	it("stacks a workspace row's facts under its title at the largest text sizes", () =>
		run(
			Effect.gen(function* () {
				;(yield* TestDevice.TestDevice).setFontScale(1.65)
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* play.expect(Locator.testId("workspace-facts-audit-export")).toExist()
				const title = Locator.all(play.root.container, Locator.text("Export the audit log as CSV"))[0]!
				expect(title.props?.["numberOfLines"]).toBe(2)
			}),
			{ routes: StudioRoute },
		))

	it("leads back to the workspaces from one that's gone", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/w/no-such-workspace")
				yield* play.expect(Locator.text("This workspace is gone.")).toExist()
				yield* play.fire(role("button", { name: "Back to workspaces" }), "press", press)
				yield* play.expect(Locator.testId("workspace-row-audit-export")).toExist()
			}),
			{ routes: StudioRoute },
		))

	it("opens a workspace that needs you, approves its migration, and sends a follow-up", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* play.expect(role("heading", { name: "Workspaces" })).toExist()
				yield* play.fire(Locator.testId("workspace-row-audit-export"), "press", press)
				yield* play.expect(role("heading", { name: "Export the audit log as CSV" })).toExist()
				yield* play.expect(Locator.text("Run a database migration")).toExist()
				yield* play.expect(Locator.text("Agent wants to")).toExist()
				// a message sent before answering is refused, and goes back in the field rather than vanishing
				yield* play.fire(Locator.testId("composer-field"), "input", { value: "Add a test for an empty log" })
				yield* play.fire(role("button", { name: "Queue" }), "press", press)
				yield* play.expect(Locator.text("Answer the agent’s question first.")).toExist()
				yield* play.expect(Locator.make("the field, holding the refused message", (r) => Locator.elements(r).filter((n) => n.props?.testID === "composer-field" && n.props?.value === "Add a test for an empty log"))).toExist()
				// waiting on the card, not working: no clock counting up under it
				yield* play.expect(Locator.text("Working ·", { exact: false })).toBeAbsent()
				yield* play.fire(role("button", { name: "Run it" }), "press", press)
				yield* play.expect(Locator.testId("gate")).toBeAbsent()
				yield* play.fire(Locator.testId("composer-field"), "input", { value: "Add a test for an empty log" })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				// the chat draws the rows near its end: a screen tall enough holds the new turn whole
				yield* play.fire(Locator.make("chat", (r) => Locator.elements(r).filter((n) => n.tag === "scroll" && n.props?.accessibilityLabel === "Chat with the agent")), "layout", { layout: { x: 0, y: 0, width: 390, height: 4000 } })
				yield* play.expect(Locator.text("Add a test for an empty log")).toExist()
				yield* play.fire(role("radio", { name: "Checks" }), "press", press)
				yield* play.expect(Locator.text("No pull request yet")).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				// the turn ended while it was open: back on the list, it isn't unread
				const label = (unread: boolean) => Locator.make(`audit row, ${unread ? "unread" : "read"}`, (r) => Locator.elements(r).filter((n) =>
					n.props?.testID === "workspace-row-audit-export" && String(n.props?.accessibilityLabel ?? "").includes("unread") === unread))
				yield* play.expect(label(false)).toExist()
				yield* play.expect(label(true)).toBeAbsent()
			}),
			{ routes: StudioRoute },
		))

	it("gives queued follow-ups back to the composer when you stop the agent", () =>
		run(
			Effect.gen(function* () {
				// the sample agent's pace follows the latency, and the test clock holds it mid-turn
				const tick = TestClock.adjust("400 millis")
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/w/invoices-paging")
				yield* tick
				yield* play.expect(Locator.testId("composer-field")).toExist()
				yield* play.fire(Locator.testId("composer-field"), "input", { value: "Tidy the header" })
				yield* play.fire(role("button", { name: "Send" }), "press", press)
				yield* tick
				yield* play.fire(Locator.testId("composer-field"), "input", { value: "And the nav" })
				yield* play.fire(role("button", { name: "Queue" }), "press", press)
				yield* tick
				yield* play.expect(Locator.text("Queued: And the nav")).toExist()
				yield* play.fire(role("button", { name: "Stop" }), "press", press)
				yield* tick
				yield* play.expect(Locator.text("Queued: And the nav")).toBeAbsent()
				const field = Locator.make("the field, holding what waited", (r) => Locator.elements(r).filter((n) => n.props?.testID === "composer-field" && n.props?.value === "And the nav"))
				yield* play.expect(field).toExist()
			}).pipe(Effect.provideService(SampleLatency, 160), Effect.provide(TestClock.layer())),
			{ routes: StudioRoute },
		))

	it("shares a workspace read-only from a phone, then turns the link off", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/w/audit-export")
				yield* play.fire(role("button", { name: "Workspace actions" }), "press", press)
				yield* play.fire(role("menuitem", { name: /^Share,/u }), "press", press)
				yield* play.fire(role("button", { name: "Make a link" }), "press", press)
				yield* play.expect(role("button", { name: "Turn off link" })).toExist()
				yield* play.fire(role("button", { name: "Turn off link" }), "press", press)
				yield* play.fire(role("button", { name: "Turn off link" }), "press", press)
				yield* play.expect(role("button", { name: "Make a link" })).toExist()
			}),
			{ routes: StudioRoute },
		))

	it("reads a teammate’s workspace it can’t change, and the owner picks who can change theirs", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/w/date-picker-zone")
				yield* play.expect(Locator.text("Only Sam Ortiz can change this workspace.")).toExist()
				yield* play.fire(role("button", { name: "Workspace actions" }), "press", press)
				yield* play.expect(role("menuitem", { name: /^Organize,/u })).toExist()
				yield* play.expect(role("menuitem", { name: "Archive" })).toBeAbsent()
				yield* play.expect(role("menuitem", { name: /^Share,/u })).toBeAbsent()
				yield* (yield* Router.Router).navigate("/w/dark-mode")
				yield* play.fire(role("button", { name: "Workspace actions" }).pipe(Locator.inside(Locator.testId("workspace-dark-mode"))), "press", press)
				yield* play.fire(role("menuitem", { name: /^Share,/u }), "press", press)
				yield* play.expect(Locator.text("Who can change it")).toExist()
			}),
			{ routes: StudioRoute },
		))

	it("folds the subagent a turn started into its transcript", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/w/dark-mode")
				yield* play.fire(role("button", { name: /^Subagent, Find every hard-coded color under src\/settings/u }), "press", press)
				yield* play.expect(Locator.text("Two files set colors by hand", { exact: false })).toExist()
			}),
			{ routes: StudioRoute },
		))

	it("picks workspaces on the list, archives them, and files the rest in a new section", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* play.fire(Locator.testId("select"), "press", press)
				yield* play.fire(Locator.testId("workspace-row-dark-mode"), "press", press)
				yield* play.fire(Locator.testId("workspace-row-date-picker-zone"), "press", press)
				yield* play.expect(Locator.text("2 selected")).toExist()
				// a teammate's workspace is refused by name; the person's own goes
				yield* play.fire(Locator.testId("bulk-archive"), "press", press)
				yield* play.expect(Locator.text("Archived 1 workspace.", { exact: false })).toExist()
				yield* play.expect(Locator.text("1 selected")).toExist()
				yield* play.fire(Locator.testId("bulk-more"), "press", press)
				yield* play.fire(Locator.testId("new-section"), "input", { value: "Later" })
				yield* play.fire(Locator.testId("add-section"), "press", press)
				yield* play.fire(role("radio", { name: "Later" }), "press", press)
				yield* play.expect(role("heading", { name: "Later" })).toExist()
				yield* play.fire(Locator.testId("select-done"), "press", press)
				yield* play.expect(Locator.testId("bulk-archive")).toBeAbsent()
			}),
			{ routes: StudioRoute },
		))

	it("groups the list by status with archived last, filters it, and restores an archived one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* play.fire(role("button", { name: "View" }), "press", press)
				yield* play.fire(role("radio", { name: /^Status/u }), "press", press)
				yield* play.expect(role("heading", { name: "In review · 2" })).toExist()
				yield* play.fire(role("radio", { name: "Sam Ortiz" }), "press", press)
				yield* play.expect(role("heading", { name: "Done · 1" })).toExist()
				yield* play.expect(Locator.testId("workspace-row-dark-mode")).toBeAbsent()
				yield* play.fire(role("radio", { name: "Anyone" }), "press", press)
				yield* play.fire(Locator.testId("select"), "press", press)
				yield* play.fire(Locator.testId("workspace-row-webhook-retries"), "press", press)
				yield* play.fire(Locator.testId("bulk-archive"), "press", press)
				yield* play.expect(role("heading", { name: "Archived · 1" })).toExist()
				// an archived one can be picked here, and goes back as it was
				yield* play.fire(Locator.testId("select"), "press", press)
				yield* play.fire(Locator.testId("workspace-row-webhook-retries"), "press", press)
				yield* play.fire(Locator.testId("bulk-restore"), "press", press)
				yield* play.expect(Locator.text("Restored 1 workspace.", { exact: false })).toExist()
				yield* play.expect(role("heading", { name: "Archived · 1" })).toBeAbsent()
			}),
			{ routes: StudioRoute },
		))

	it("searches every chat from the list and opens the workspace a hit is in", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* play.fire(role("button", { name: "Search chats or go to…" }), "press", press)
				yield* play.fire(Locator.testId("command-query"), "input", { value: "exponential backoff" })
				yield* play.fire(Locator.testId("command-hit:webhook-retries:main:0"), "press", press)
				yield* play.expect(role("heading", { name: "Retry webhook deliveries" })).toExist()
			}),
			{ routes: StudioRoute },
		))

	it("revokes an outside tool's grant from a phone, after asking", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/settings")
				yield* play.fire(Locator.testId("revoke-grant-laptop"), "press", press)
				yield* play.expect(Locator.text("Revoke Editor on my laptop?")).toExist()
				yield* play.fire(role("button", { name: "Revoke grant" }), "press", press)
				yield* play.expect(Locator.testId("revoke-grant-laptop")).toBeAbsent()
				yield* play.expect(Locator.text("Read and drive · fieldwork/web · revoked")).toExist()
			}),
			{ routes: StudioRoute },
		))

	it("opens a workspace whose turns each called tools", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/w/webhook-retries")
				yield* play.expect(role("heading", { name: "Retry webhook deliveries" })).toExist()
				yield* play.expect(Locator.text("Open a pull request.")).toExist()
			}),
			{ routes: StudioRoute },
		))

	it("runs a repository action in a terminal tab and stops it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/w/dark-mode?pane=terminal")
				yield* play.expect(role("radio", { name: "Agent" })).toExist()
				yield* play.fire(role("radio", { name: "2" }), "press", press)
				yield* play.expect(Locator.text("Press Run to start dev.")).toExist()
				yield* play.fire(Locator.testId("run"), "press", press)
				yield* play.expect(Locator.testId("run-stop")).toExist()
				yield* play.fire(Locator.testId("run-stop"), "press", press)
				yield* play.expect(Locator.text("dev: Stopped")).toExist()
			}),
			{ routes: StudioRoute },
		))

	it("shows the page a served port serves, in a sheet, until the run stops", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/w/dark-mode?pane=terminal")
				yield* play.fire(role("radio", { name: "2" }), "press", press)
				yield* play.fire(Locator.testId("run"), "press", press)
				yield* play.expect(Locator.text("dev: Serving on port 5173")).toExist()
				yield* play.fire(Locator.testId("run-preview"), "press", press)
				yield* play.expect(Locator.text("http://localhost:5173/")).toExist()
				yield* play.fire(Locator.testId("run-stop"), "press", press)
				yield* play.expect(Locator.testId("run-preview")).toBeAbsent()
			}),
			{ routes: StudioRoute },
		))

	it("marks a changed file viewed, which folds it until the mark comes off", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AgentStudioNative, RouterStack.props(StudioRoute))
				yield* (yield* Router.Router).navigate("/w/webhook-retries?pane=changes")
				yield* play.expect(Locator.testId("viewed-src/webhooks/send.ts")).toExist()
				yield* play.fire(Locator.testId("viewed-src/webhooks/send.ts"), "press", press)
				yield* play.expect(role("checkbox", { name: "Viewed, src/webhooks/send.ts", checked: true })).toExist()
				yield* play.fire(Locator.testId("viewed-src/webhooks/send.ts"), "press", press)
				yield* play.expect(role("checkbox", { name: "Viewed, src/webhooks/send.ts", checked: false })).toExist()
			}),
			{ routes: StudioRoute },
		))
})

describe("doc workspace on a phone", () => {
	it("says when the home page, the inbox or the trash can't load, and offers to try again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				for (const path of ["/", "/inbox", "/trash"]) {
					yield* (yield* Router.Router).navigate(path)
					yield* play.expect(role("button", { name: "Try again" })).toExist()
				}
			}).pipe(Effect.provideService(SampleOutage, true)),
			{ routes: DocWorkspaceRoute },
		))

	it("sets the agent to edit owned pages, and opens members and appearance", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/settings")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(role("radio", { name: /^Edit pages I have full access to/u }), "press", press)
				yield* play.expect(role("radio", { name: /^Edit pages I have full access to/u, checked: true })).toExist()
				yield* play.fire(Locator.testId("settings-tabs-members"), "press", press)
				yield* play.expect(Locator.text("Ana Ruiz")).toExist()
				yield* play.fire(Locator.testId("settings-tabs-appearance"), "press", press)
				yield* play.expect(Locator.text("Ana Ruiz")).toBeAbsent()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("connects an app from Settings and shares it", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/settings")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(Locator.testId("settings-tabs-apps"), "press", press)
				yield* play.expect(Locator.testId("connector-crm")).toBeAbsent()
				yield* play.expect(Locator.text("Ana Ruiz’s, shared with the workspace")).toExist()
				yield* play.fire(Locator.testId("connect-chat"), "press", press)
				const chat = Locator.testId("connector-chat")
				yield* play.expect(Locator.text("Yours, only you use it").pipe(Locator.inside(chat))).toExist()
				yield* play.expect(role("button", { name: "Disconnect" }).pipe(Locator.inside(chat))).toExist()
				yield* play.fire(role("button", { name: "Share with the workspace" }).pipe(Locator.inside(chat)), "press", press)
				yield* play.expect(Locator.text("Yours, shared with the workspace")).toHaveCount(2)
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("makes a token for an AI tool from Settings, shown once, and revokes one after the alert", () =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/settings/connections")
				yield* play.expect(Locator.text("Assistant on my laptop")).toExist()
				yield* play.fire(Locator.testId("api-keys-new"), "press", press)
				yield* play.fire(Locator.testId("api-key-create"), "press", press)
				yield* play.expect(Locator.text("Name the token, so you know what uses it.")).toExist()
				yield* play.fire(Locator.testId("api-key-name"), "input", { value: "Editor on my desktop" })
				yield* play.fire(Locator.testId("api-key-create"), "press", press)
				yield* play.expect(Locator.text("Editor on my desktop is ready")).toExist()
				yield* play.expect(Locator.testId("api-key-value")).toExist()
				yield* play.fire(Locator.testId("api-key-done"), "press", press)
				yield* play.expect(Locator.testId("api-key-value")).toBeAbsent()
				yield* play.expect(Locator.text("Editor on my desktop")).toExist()

				// Keep leaves the token; Revoke takes it
				yield* play.fire(Locator.testId("revoke-token-editor"), "press", press)
				device.answerAlert("Keep")
				yield* play.expect(Locator.text("Code editor")).toExist()
				yield* play.fire(Locator.testId("revoke-token-editor"), "press", press)
				device.answerAlert("Revoke")
				yield* play.expect(Locator.text("Code editor")).toBeAbsent()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("opens an agent from the drawer's Agents, runs it, and allows the write it waits on", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/settings/agents")
				yield* play.expect(Locator.text("Incident tidy-up")).toExist()
				yield* play.fire(Locator.testId("agent-agent-digest"), "press", press)
				yield* play.expect(role("heading", { name: "Weekly digest" })).toExist()
				yield* play.expect(Locator.text("Weekly notes")).toExist()
				yield* play.fire(Locator.testId("agent-run"), "press", press)
				yield* play.expect(role("button", { name: "Allow" })).toExist()
				yield* play.fire(role("button", { name: "Allow" }), "press", press)
				yield* play.expect(Locator.text("Wrote to Weekly notes.")).toHaveCount(2)
				yield* play.fire(Locator.testId("agents-back"), "press", press)
				yield* play.expect(Locator.text("Incident tidy-up")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("reopens a past Ask chat from History, and asks within a teamspace", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/ask")
				yield* play.fire(role("button", { name: "History" }), "press", press)
				// the pinned chat sits first, under Pinned
				yield* play.expect(Locator.text("Pinned")).toExist()
				yield* play.fire(role("button", { name: "How do I file an expense?" }), "press", press)
				yield* play.expect(Locator.text("What's the limit for meals?")).toExist()
				yield* play.fire(role("button", { name: "All sources" }), "press", press)
				yield* play.fire(role("radio", { name: /Engineering/u }), "press", press)
				yield* play.expect(role("button", { name: "Engineering" })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("renames and unpins a past Ask chat from History", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/ask")
				yield* play.fire(role("button", { name: "History" }), "press", press)
				yield* play.fire(role("button", { name: "Options for Who is on call this week?" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Rename" }), "press", press)
				yield* play.fire(Locator.testId("conversation-title"), "input", { value: "On call" })
				yield* play.fire(role("button", { name: "Save" }), "press", press)
				yield* play.expect(role("button", { name: "On call" })).toExist()
				yield* play.fire(role("button", { name: "Options for How do I file an expense?" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Unpin" }), "press", press)
				yield* play.expect(Locator.text("Pinned")).toBeAbsent()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("opens a past chat from its address", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/ask/chat-oncall")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.expect(Locator.text("Who is on call this week?")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("attaches a page to an Ask question, and says so under the answer", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/ask")
				yield* play.fire(role("button", { name: "Attach" }), "press", press)
				// the sheet's search finds a page among many
				const search = Locator.make("the menu's search", (root) => Locator.elements(root).filter((n) => n.props?.["testID"] === "menu-search"))
				yield* play.fire(search, "input", { value: "nothing like it" })
				yield* play.expect(Locator.text("No pages match.")).toExist()
				yield* play.fire(search, "input", { value: "paid" })
				yield* play.expect(role("menuitem", { name: "📎 A file…" })).toBeAbsent()
				yield* play.fire(role("menuitem", { name: /Paid time off$/u }), "press", press)
				yield* play.expect(role("button", { name: "Remove Paid time off" })).toExist()
				yield* play.fire(role("button", { name: "How many days of paid time off do we get?" }), "press", press)
				yield* play.expect(Locator.text("with Paid time off")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("answers from the web on the phone, opens the web page, and leaves the web out once it's off", () =>
		run(
			Effect.gen(function* () {
				const device = yield* TestDevice.TestDevice
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/ask")
				const field = Locator.make("the question", (root) => Locator.elements(root).filter((n) => n.props?.["testID"] === "ask-field"))
				const ask = (question: string) => Effect.gen(function* () {
					yield* play.fire(field, "input", { value: question })
					yield* play.fire(role("button", { name: "Ask" }), "press", press)
				})
				yield* ask("What is the mileage rate for 2026?")
				const source = role("link", { name: /^Source 1: Mileage rates for 2026, travel\.example/u })
				yield* play.expect(source).toExist()
				yield* play.fire(source, "press", press)
				expect(device.log()).toContainEqual({ _tag: "OpenURL", url: "https://travel.example/mileage-rates-2026" })
				// the sources menu lists the web and the apps Ask may search
				yield* play.fire(role("button", { name: "Sources" }), "press", press)
				yield* play.expect(role("checkbox", { name: "Shared drive" })).toExist()
				yield* play.fire(role("checkbox", { name: "The web" }), "press", press)
				yield* play.expect(role("button", { name: "Sources · 1" })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("attaches files from the phone to an Ask question, and cites them", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/ask")
				yield* play.fire(role("button", { name: "Attach" }), "press", press)
				yield* play.fire(role("menuitem", { name: "📎 A file…" }), "press", press)
				yield* play.expect(role("button", { name: "Remove Launch plan.md" })).toExist()
				yield* play.fire(Locator.testId("ask-field"), "input", { value: "When do we ship the beta?" })
				yield* play.fire(Locator.testId("ask-send"), "press", press)
				yield* play.expect(Locator.text("with Launch plan.md, Tasks.csv", { exact: false })).toExist()
				yield* play.expect(Locator.text("📎 Launch plan.md")).toExist()
				// the answer's [1] is a number to press, and the question stays above it
				yield* play.expect(Locator.text("When do we ship the beta?")).toExist()
				yield* play.expect(role("link", { name: "Source 1: Launch plan.md" })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("narrows Ask to pages edited lately, and says so under the answer", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/ask")
				yield* play.fire(role("button", { name: "Sources" }), "press", press)
				yield* play.fire(role("radio", { name: "Last 90 days" }), "press", press)
				yield* play.expect(role("button", { name: "Sources · 1" })).toExist()
				yield* play.fire(role("button", { name: "How many days of paid time off do we get?" }), "press", press)
				yield* play.expect(Locator.text(" · last 90 days")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("sets a page in serif from its More sheet", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/pages/p-onboarding")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(role("button", { name: "More" }), "press", press)
				yield* play.fire(Locator.testId("page-font-serif"), "press", press)
				yield* play.expect(role("radio", { name: "Serif", checked: true })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("lists a page's More actions in inset groups, trash on its own", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/pages/p-onboarding")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(role("button", { name: "More" }), "press", press)
				for (const name of [/^(Verify for 90 days|Remove verification)$/u, "New page inside", "Export as Markdown", "Move to trash"]) yield* play.expect(role("button", { name })).toExist()
				yield* play.expect(role("link", { name: "Publish to web" })).toExist()
				yield* play.expect(role("heading", { name: "Notify me" })).toExist()
				yield* play.expect(role("heading", { name: "Text" })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("imports a zip and a file picked together under one page", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/import")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				// the sample picker hands over its handbook zip and a Markdown note, read as bytes
				yield* play.fire(role("button", { name: "Choose files" }), "press", press)
				yield* play.expect(role("heading", { name: "Imported files" })).toExist()
				// the zip's three files and the note
				yield* play.expect(Locator.text("Imported 4 files.")).toExist()
				yield* play.expect(Locator.text("Handbook")).toExist()
				// a folder reads as its pages, not as an empty page
				yield* play.fire(role("link", { name: /Handbook/u }), "press", press)
				yield* play.expect(role("heading", { name: "Handbook" })).toExist()
				yield* play.expect(Locator.text("Time off")).toExist()
				yield* play.expect(Locator.text("This page is empty")).toBeAbsent()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("imports from the menu's Import", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				yield* play.fire(role("link", { name: "Import" }), "press", press)
				// the newest import screen: one leaving may still be drawn under it
				const choose = Locator.make("the top Choose", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === "Choose files").slice(-1))
				yield* play.fire(choose, "press", press)
				yield* play.expect(role("heading", { name: "Imported files" })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("offers questions to start Ask with, and answers one with its sources on a tap", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/ask")
				yield* play.fire(role("button", { name: "How many days of paid time off do we get?" }), "press", press)
				yield* play.expect(role("link", { name: /^Source 1: /u })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("draws an answer's Markdown: its command as code, not in backticks", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/ask")
				yield* play.fire(role("button", { name: "How do I roll back a deploy?" }), "press", press)
				yield* play.expect(Locator.text("Rolling back takes about 3 minutes")).toExist()
				yield* play.expect(Locator.text("previous` [1]")).toBeAbsent()
				// its source quotes the command as code too, in the list and in the [1] that opens it
				const source = role("link", { name: /^Source 1: /u })
				const sources = play.root.all(source)
				expect(sources.length).toBeGreaterThan(0)
				for (const one of sources) expect(one.props?.["accessibilityLabel"]).not.toContain("`")
				expect(play.root.all(Locator.text("`").pipe(Locator.inside(source)))).toHaveLength(0)
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("shows the inbox's number as the web does: everything waiting", () =>
		run(
			Effect.gen(function* () {
				const waiting = yield* Effect.gen(function* () { return yield* (yield* Docs).inbox }).pipe(Effect.provide(Docs.sample))
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const tab = Locator.make("the inbox tab", (root) => Locator.elements(root).filter((n) => /^Inbox, \d+/u.test(String(n.props?.["accessibilityLabel"] ?? ""))))
				yield* play.expect(tab).toExist()
				const said = String(play.root.all(tab)[0]?.props?.["accessibilityLabel"])
				expect(Number(/\d+/u.exec(said)?.[0])).toBe(inboxBadge(waiting).count)
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("reads a mention by opening it, then marks the rest read, and the inbox's number follows", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const tab = Locator.make("the inbox tab", (root) => Locator.elements(root).filter((n) => /^Inbox\b/u.test(String(n.props?.["accessibilityLabel"] ?? "")) && n.props?.["role"] !== "heading"))
				const count = () => Number(/\d+/u.exec(String(play.root.all(tab)[0]?.props?.["accessibilityLabel"] ?? ""))?.[0] ?? 0)
				yield* play.expect(tab).toExist()
				yield* (yield* Router.Router).navigate("/inbox")
				const unread = role("link", { name: /^Unread: .+ mentioned you in/u })
				yield* play.expect(unread).toExist()
				const first = count()
				const before = play.root.all(unread).length
				const firstUnread = Locator.make("the first unread mention", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "link" && /^Unread: .+ mentioned you in/u.test(String(n.props?.["accessibilityLabel"] ?? ""))).slice(0, 1))
				yield* play.fire(firstUnread, "press", press)
				yield* (yield* Router.Router).back
				yield* play.expect(role("button", { name: "Mark all as read" })).toExist()
				expect(play.root.all(unread).length).toBe(before - 1)
				expect(count()).toBe(first - 1)
				yield* play.fire(role("button", { name: "Mark all as read" }), "press", press)
				yield* play.expect(role("button", { name: "Mark all as read" })).toBeAbsent()
				expect(play.root.all(unread)).toHaveLength(0)
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("keeps a page's title out of the bar until the page's own title scrolls under it", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/pages/p-spec")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.expect(Locator.testId("page-p-spec")).toExist()
				const nodes = play.root.all(Locator.make("every element", (root) => Locator.elements(root)))
				const scroll = nodes.find((n) => typeof n.props?.["animationSource"] === "string" && String(n.props["animationSource"]).startsWith("page:"))
				expect(scroll, "the page names its scroll for the bar").toBeDefined()
				// the bar's title fades in on that scroll, past the page's own title
				const faded = nodes.find((n) => JSON.stringify(n.props?.["animation"] ?? null).includes(String(scroll!.props!["animationSource"])))
				expect(faded).toBeDefined()
				const range = JSON.stringify(faded!.props!["animation"]).match(/"inputRange":\[(-?[\d.]+),(-?[\d.]+)\]/u)
				expect(Number(range?.[2])).toBeGreaterThan(100)
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("deletes a page in the trash for good from a long press, and marks a mention read from one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/trash")
				yield* play.fire(Locator.testId("trash-p-pricing-old"), "longPress", press)
				yield* play.fire(role("menuitem", { name: "Delete forever" }), "press", press)
				yield* play.expect(Locator.text("Delete “Pricing draft (old)” forever?")).toExist()
				const confirm = Locator.make("the confirm button", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "button" && n.props?.["accessibilityLabel"] === "Delete forever").slice(-1))
				yield* play.fire(confirm, "press", press)
				yield* play.expect(Locator.testId("trash-p-pricing-old")).toBeAbsent()

				yield* (yield* Router.Router).navigate("/inbox")
				const unread = role("link", { name: /^Unread: .+ mentioned you in/u })
				yield* play.expect(unread).toExist()
				const before = play.root.all(unread).length
				const first = Locator.make("the first unread mention", (root) => Locator.elements(root).filter((n) => n.props?.["role"] === "link" && /^Unread: .+ mentioned you in/u.test(String(n.props?.["accessibilityLabel"] ?? ""))).slice(0, 1))
				yield* play.fire(first, "longPress", press)
				yield* play.fire(role("menuitem", { name: "Mark as read" }), "press", press)
				yield* play.expect(role("menuitem", { name: "Mark as read" })).toBeAbsent()
				expect(play.root.all(unread).length).toBe(before - 1)
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("a long press on a page's link in the drawer or in a page offers Open, Copy link, Move to and Move to trash, and says what it did", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				// in a page: a mention moves into Private from its menu, and says so
				yield* play.fire(role("link", { name: /Paid time off$/u }), "longPress", press)
				for (const name of ["Open", "Copy link", "Move to", "Move to trash"]) yield* play.expect(role("menuitem", { name })).toExist()
				yield* play.fire(role("menuitem", { name: "Move to" }), "press", press)
				yield* play.fire(role("menuitem", { name: "Private" }), "press", press)
				yield* play.expect(Locator.text("Moved to Private")).toExist()
				yield* play.expect(role("menuitem", { name: "Private" })).toBeAbsent()

				// in the drawer: a page goes to the trash from one (a place, such as Notifications, takes none)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", press)
				// the drawer's link goes; the page's mention of it stays, as words
				const links = () => play.root.all(role("link", { name: "💡 Product" })).length
				const before = links()
				const drawer = Locator.make("the drawer", (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === "Oakline navigation"))
				const product = role("link", { name: "💡 Product" }).pipe(Locator.inside(drawer))
				yield* play.fire(product, "longPress", press)
				yield* play.fire(role("menuitem", { name: "Move to trash" }), "press", press)
				yield* play.expect(role("menuitem", { name: "Move to trash" })).toBeAbsent()
				expect(links()).toBe(before - 1)
				// the drawer sits outside the toasts' provider, and still says so
				yield* play.expect(Locator.text("Moved to trash")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("shares a page with a teamspace drawn by its icon, lined up with the people", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(role("button", { name: "Share" }), "press", press)
				yield* play.expect(Locator.text("Product teamspace")).toExist()
				// a symbol in the font came out a speck on Android
				yield* play.expect(Locator.text("◎")).toBeAbsent()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("browses teamspaces, joins an open one and asks to join a closed one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/teamspaces")
				yield* play.expect(Locator.testId("teamspace-t-company")).toExist()
				yield* play.fire(Locator.testId("ask-t-finance"), "press", press)
				yield* play.expect(Locator.text("Asked")).toExist()
				yield* play.fire(Locator.testId("join-t-design"), "press", press)
				yield* play.expect(Locator.testId("join-t-design")).toBeAbsent()
				yield* play.fire(Locator.testId("teamspace-t-design"), "press", press)
				yield* play.expect(role("heading", { name: "Design" })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("finds a page with search, edits a line, stars it, and goes back to the wiki", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.expect(role("heading", { name: "Oakline wiki" })).toExist()
				yield* play.fire(Locator.testId("search"), "press", press)
				yield* play.fire(Locator.testId("search-field"), "input", { value: "carry over" })
				yield* play.fire(Locator.testId("hit-p-pto"), "press", press)
				yield* play.expect(role("heading", { name: "Paid time off" })).toExist()

				const pto = Locator.testId("page-p-pto")
				yield* play.fire(Locator.testId("page-edit").pipe(Locator.inside(pto)), "press", press)
				// a tap on the first line opens its field, in place
				const opening = (prefix: string, text: string) =>
					Locator.make(`${prefix}${text}`, (root) => Locator.elements(root).filter((n) => String(n.props?.["testID"] ?? "").startsWith(prefix) && String(n.props?.["accessibilityLabel"] ?? n.props?.["value"] ?? "").startsWith(text)))
				yield* play.fire(opening("text-", "Rest is part of the job").pipe(Locator.inside(pto)), "press", press)
				const field = Locator.make("the line's field", (root) => Locator.elements(root).filter((n) => String(n.props?.["testID"] ?? "").startsWith("block-") && String(n.props?.["value"] ?? "").startsWith("Rest is")))
				// @ names a teammate from the toolbar; then select "early" and tap Bold
				const line = "Rest is part of the job. Plan it early, ask @Ana"
				yield* play.fire(field, "input", { value: line })
				yield* play.fire(role("button", { name: /^Ana Ruiz/u }).pipe(Locator.inside(pto)), "press", press)
				yield* play.fire(field, "selectionChange", { selection: { start: 33, end: 38 } })
				yield* play.fire(role("button", { name: "Bold" }).pipe(Locator.inside(pto)), "press", press)
				// Done sits in the app's bar, in place of search and New page, and leaves the editor
				yield* play.expect(Locator.testId("search")).toBeAbsent()
				yield* play.fire(Locator.testId("bar-done"), "press", press)
				yield* play.expect(Locator.testId("bar-done")).toBeAbsent()
				yield* play.expect(Locator.testId("search")).toExist()
				yield* play.expect(Locator.testId("page-edit").pipe(Locator.inside(pto))).toExist()
				yield* play.expect(Locator.text("early")).toExist()
				yield* play.expect(Locator.text("@Ana Ruiz")).toExist()

				yield* play.fire(role("button", { name: "Star" }).pipe(Locator.inside(pto)), "press", press)
				yield* play.expect(role("button", { name: "Starred" }).pipe(Locator.inside(pto))).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(role("heading", { name: "Oakline wiki" })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("opens a row's page with its properties, starts it from a row template, and goes to its database", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/pages/task-3")
				const row = Locator.testId("page-task-3")
				const said = (name: string) => Locator.make(name, (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === name))
				yield* play.expect(role("heading", { name: "Front desk permissions" }).pipe(Locator.inside(row))).toExist()
				yield* play.expect(said("Status: In progress").pipe(Locator.inside(row))).toExist()
				yield* play.expect(said("Owner: Ana Ruiz").pipe(Locator.inside(row))).toExist()
				// an empty row page offers the database's row templates, not page templates
				yield* play.expect(Locator.testId("row-template-review").pipe(Locator.inside(row))).toExist()
				yield* play.fire(Locator.testId("row-template-bug").pipe(Locator.inside(row)), "press", press)
				yield* play.expect(Locator.text("What happens").pipe(Locator.inside(row))).toExist()
				yield* play.expect(Locator.testId("row-template-bug")).toBeAbsent()
				yield* play.fire(Locator.testId("page-database").pipe(Locator.inside(row)), "press", press)
				yield* play.expect(Locator.testId("database-screen-tasks")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("opens a row's page from a database on a page, and lists a teamspace's pages inside", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* (yield* Router.Router).navigate("/pages/p-product")
				yield* play.expect(Locator.text("Sharing journey").pipe(Locator.inside(Locator.testId("page-p-product")))).toExist()
				yield* (yield* Router.Router).navigate("/pages/p-roadmap")
				yield* play.fire(Locator.testId("row-road-1").pipe(Locator.inside(Locator.testId("page-p-roadmap"))), "press", press)
				yield* play.expect(Locator.testId("page-road-1")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("opens a new page ready to write in, search ready to type, and a teamspace under its name", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(Locator.testId("search"), "press", press)
				const field = Locator.make("focused search", (root) => Locator.elements(root).filter((n) => n.props?.["testID"] === "search-field" && n.props?.["autoFocus"] === true))
				yield* play.expect(field).toExist()
				yield* (yield* Router.Router).navigate("/teamspaces/t-product")
				yield* play.expect(role("heading", { name: "Product" })).toExist()
				yield* play.expect(role("heading", { name: "Teamspace" })).toBeAbsent()
				yield* play.fire(Locator.testId("new-page"), "press", press)
				yield* play.expect(Locator.testId("bar-done")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("shows a whiteboard page as its canvas, and turns an empty page into one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const said = (name: string) => Locator.make(name, (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === name))
				yield* (yield* Router.Router).navigate("/pages/p-journey")
				yield* play.expect(said("Sharing journey, whiteboard, 15 shapes")).toExist()
				yield* play.expect(Locator.testId("page-edit").pipe(Locator.inside(Locator.testId("page-p-journey")))).toBeAbsent()
				yield* play.fire(Locator.testId("new-page"), "press", press)
				yield* play.fire(Locator.testId("page-whiteboard"), "press", press)
				yield* play.expect(said("Untitled, whiteboard, 0 shapes")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("shares a page from a sheet, and asks before opening it to everyone", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/pages/p-spec")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(Locator.testId("page-share"), "press", press)
				yield* play.expect(Locator.text("People with access")).toExist()
				// narrowing needs no confirm
				yield* play.fire(Locator.testId("share-general-restricted"), "press", press)
				yield* play.expect(Locator.testId("share-roles-general")).toBeAbsent()
				yield* play.fire(Locator.testId("share-general-workspace"), "press", press)
				yield* play.expect(Locator.text("Share more widely")).toExist()
				yield* play.fire(Locator.testId("share-widen"), "press", press)
				// wider access offers its role
				yield* play.expect(Locator.testId("share-roles-general")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("shares a page as Markdown, its database as a table", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/pages/p-spec")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(role("button", { name: "More" }), "press", press)
				yield* play.fire(Locator.testId("page-export"), "press", press)
				const device = yield* TestDevice.TestDevice
				// the page's text is read, then the sheet opens
				const shared = yield* Effect.suspend(() => {
					const found = device.log().find((e) => e._tag === "Share")
					return found === undefined ? Effect.fail("not yet") : Effect.succeed(found)
				}).pipe(Effect.retry({ times: 50, schedule: Schedule.spaced("20 millis") }), Effect.orElseSucceed(() => undefined))
				expect(shared?._tag === "Share" && shared.subject).toBe("Shared calendars spec")
				expect(shared?._tag === "Share" ? shared.message : "").toMatch(/^# 📝 Shared calendars spec\n[\s\S]*### Launch tasks\n\n\| Task \| Status \| Owner/u)
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("switches a page's database to another view, opens it on its own screen, and filters it there", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/pages/p-spec")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const database = Locator.testId("database-s9")
				yield* play.expect(Locator.text("Conflict detection on drag").pipe(Locator.inside(database))).toExist()
				yield* play.fire(role("button", { name: "My tasks" }).pipe(Locator.inside(database)), "press", press)
				yield* play.expect(Locator.text("Pilot with two clinics").pipe(Locator.inside(database))).toExist()
				yield* play.expect(Locator.text("Conflict detection on drag").pipe(Locator.inside(database))).toBeAbsent()

				yield* play.fire(role("button", { name: "Open Launch tasks as a page" }), "press", press)
				const screen = Locator.testId("database-screen-tasks")
				yield* play.expect(role("heading", { name: "Launch tasks" })).toExist()
				yield* play.expect(Locator.text("Pilot with two clinics").pipe(Locator.inside(screen))).toExist()
				yield* play.fire(role("button", { name: "All tasks" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.expect(Locator.text("Conflict detection on drag").pipe(Locator.inside(screen))).toExist()
				// what All tasks adds up, as the browser's grid shows under its columns
				yield* play.expect(Locator.text("Status · Values 10").pipe(Locator.inside(screen))).toExist()
				yield* play.fire(role("button", { name: /^Back/u }), "press", press)
				yield* play.expect(Locator.text("Conflict detection on drag").pipe(Locator.inside(database))).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("builds an automation on the phone that tells someone", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/databases/tasks")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(Locator.testId("automations"), "press", press)
				yield* play.fire(Locator.testId("automation-new"), "press", press)
				yield* play.fire(role("button", { name: "no one" }), "press", press)
				yield* play.fire(role("radio", { name: "Ana Ruiz" }), "press", press)
				yield* play.fire(Locator.testId("automation-message"), "input", { value: "{title} needs you" })
				yield* play.fire(Locator.testId("automation-save"), "press", press)
				yield* play.expect(Locator.text("notify Ana Ruiz: “{title} needs you”", { exact: false })).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("names a linked view in the bar by its own name, once", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/databases/theo-tasks")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.expect(Locator.text("↗ Linked to Launch tasks")).toExist()
				expect(play.root.all(role("heading", { name: "Theo’s launch tasks" }))).toHaveLength(1)
				yield* play.expect(role("heading", { name: "Database" })).toBeAbsent()
				yield* play.expect(role("heading", { name: "Untitled" })).toBeAbsent()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("nests sub-items under their task, folds them, and lays the tasks out on a timeline", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/databases/tasks")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const screen = Locator.testId("database-screen-tasks")
				yield* play.fire(role("button", { name: "All tasks" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.expect(Locator.text("Detect double-booked rooms").pipe(Locator.inside(screen))).toExist()
				// the bar names the database, and the screen doesn't say it again
				yield* play.expect(role("heading", { name: "Database" })).toBeAbsent()
				yield* play.expect(role("heading", { name: "Launch tasks" }).pipe(Locator.inside(screen))).toBeAbsent()
				expect(play.root.all(role("heading", { name: "Launch tasks" }))).toHaveLength(1)
				// a row's title starts at its edge: only a parent has a fold, after its text
				const kids = (id: string) => (play.root.get(Locator.testId(`record-${id}`)) as { readonly children: ReadonlyArray<{ readonly props?: Record<string, unknown> }> }).children.map((c) => c.props?.["testID"])
				expect(kids("task-1")).not.toContain("fold-task-1")
				expect(kids("task-2").at(-1)).toBe("fold-task-2")
				yield* play.fire(Locator.testId("fold-task-2"), "press", press)
				yield* play.expect(Locator.text("Detect double-booked rooms").pipe(Locator.inside(screen))).toBeAbsent()
				yield* play.expect(Locator.text("Conflict detection on drag").pipe(Locator.inside(screen))).toExist()
				yield* play.fire(role("button", { name: "Timeline" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.expect(Locator.text("Shared calendar onboarding").pipe(Locator.inside(screen))).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("shows what an AI property wrote on each task, pauses it and runs it again", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/databases/tasks")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const screen = Locator.testId("database-screen-tasks")
				yield* play.fire(role("button", { name: "All tasks" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.expect(Locator.text("Status Done, owner Theo Lambert, start Dec 3").pipe(Locator.inside(screen))).toExist()
				yield* play.fire(Locator.testId("ai-properties"), "press", press)
				const fresh = role("switch", { name: "Summary · AI summary" })
				yield* play.expect(fresh).toExist()
				yield* play.fire(fresh, "change", { checked: false })
				yield* play.expect(Locator.text("Paused: changed rows say they’re out of date.")).toExist()
				yield* play.fire(Locator.testId("ai-run-summary"), "press", press)
				yield* play.expect(Locator.text("Status Done, owner Theo Lambert, start Dec 3").pipe(Locator.inside(screen))).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("opens a task as its own page, its body from the row template it started from", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/databases/tasks")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const screen = Locator.testId("database-screen-tasks")
				yield* play.fire(role("button", { name: "All tasks" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.fire(role("button", { name: "New task" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.fire(role("menuitem", { name: "Bug fix" }), "press", press)
				yield* play.fire(Locator.text("Fix").pipe(Locator.inside(screen)), "press", press)
				yield* play.expect(role("heading", { name: "What happens" })).toExist()
				yield* play.expect(Locator.text("Go to where it breaks")).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("sets up an AI property on a phone, edits it, and stops it", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/databases/tasks")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				yield* play.fire(Locator.testId("ai-properties"), "press", press)
				yield* play.fire(Locator.testId("ai-new"), "press", press)
				yield* play.fire(role("radio", { name: "AI translation" }), "press", press)
				yield* play.expect(Locator.text("Add the language to save it.")).toExist()
				yield* play.fire(Locator.testId("ai-prompt"), "input", { value: "French" })
				yield* play.fire(Locator.testId("ai-save"), "press", press)
				const made = role("switch", { name: "Translation · AI translation · French" })
				yield* play.expect(made).toExist()
				yield* play.fire(role("button", { name: "Edit Translation" }), "press", press)
				yield* play.fire(Locator.testId("ai-name"), "input", { value: "French title" })
				yield* play.fire(Locator.testId("ai-save"), "press", press)
				yield* play.expect(role("switch", { name: "French title · AI translation · French" })).toExist()
				yield* play.expect(Locator.text("Reads ")).toBeAbsent()
				yield* play.fire(role("button", { name: "Edit French title" }), "press", press)
				yield* play.fire(role("checkbox", { name: "Status" }), "press", press)
				yield* play.fire(Locator.testId("ai-save"), "press", press)
				yield* play.expect(Locator.text("Reads Title, Owner, Start, Due, Blocked by, and Parent task.")).toExist()
				yield* play.fire(role("button", { name: "Edit French title" }), "press", press)
				yield* play.expect(role("checkbox", { name: "Status", checked: false })).toExist()
				yield* play.expect(role("checkbox", { name: "Owner", checked: true })).toExist()
				yield* play.fire(Locator.testId("ai-stop"), "press", press)
				yield* play.expect(role("switch", { name: "French title · AI translation · French" })).toBeAbsent()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("adds a task from a row template, and has the AI write one from a request", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/databases/tasks")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const screen = Locator.testId("database-screen-tasks")
				yield* play.fire(role("button", { name: "All tasks" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.fire(role("button", { name: "New task" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.fire(role("menuitem", { name: "Design review" }), "press", press)
				yield* play.expect(Locator.text("Review").pipe(Locator.inside(screen))).toExist()
				yield* play.fire(role("button", { name: "New task" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.fire(role("menuitem", { name: /^Generate with AI/u }), "press", press)
				yield* play.fire(Locator.testId("row-request"), "input", { value: "Search is slow, for Theo" })
				yield* play.fire(role("radio", { name: "Bug fix" }), "press", press)
				yield* play.fire(Locator.testId("row-generate"), "press", press)
				yield* play.expect(Locator.text("Added “Fix: Search is slow”.")).toExist()
				yield* play.expect(Locator.text("Fix: Search is slow").pipe(Locator.inside(screen))).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("imports a CSV from the phone's files into a database", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/databases/tasks")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const screen = Locator.testId("database-screen-tasks")
				yield* play.fire(role("button", { name: "All tasks" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.fire(role("button", { name: "New task" }).pipe(Locator.inside(screen)), "press", press)
				yield* play.fire(role("menuitem", { name: /^Import CSV/u }), "press", press)
				yield* play.expect(role("switch", { name: "Update rows with the same name" })).toExist()
				yield* play.fire(Locator.testId("file-picker"), "press", press)
				yield* play.expect(Locator.text("Added 4 rows.")).toExist()
				yield* play.expect(Locator.text("Record the demo").pipe(Locator.inside(screen))).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))

	it("charts a database's records, and keeps a change of the chart on its view", () =>
		run(
			Effect.gen(function* () {
				yield* (yield* Router.Router).navigate("/databases/tasks")
				const play = yield* Play.make(DocWorkspaceNative, RouterStack.props(DocWorkspaceRoute))
				const screen = Locator.testId("database-screen-tasks")
				yield* play.fire(role("button", { name: "By owner" }).pipe(Locator.inside(screen)), "press", press)
				const chart = Locator.testId("record-chart")
				yield* play.expect(Locator.text("Count").pipe(Locator.inside(chart))).toExist()
				yield* play.fire(role("button", { name: "Chart settings" }), "press", press)
				yield* play.fire(role("button", { name: "Count values" }), "press", press)
				yield* play.expect(Locator.text("Count values of Status").pipe(Locator.inside(chart))).toExist()
			}),
			{ routes: DocWorkspaceRoute },
		))
})
