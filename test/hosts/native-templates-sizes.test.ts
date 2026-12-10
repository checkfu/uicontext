import * as Native from "@effect/ui-native/Native"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { TestDevice } from "@effect/ui-native/testing"
import { type Route, Router, RouterStack } from "effect/ui"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { AgentStudioNative } from "../../src/templates/agent-studio/native/App.ts"
import { StudioRoute } from "../../src/templates/agent-studio/routes.ts"
import { AiChatNative } from "../../src/templates/ai-chat/native/App.ts"
import { AiChatRoute } from "../../src/templates/ai-chat/routes.ts"
import { DesignToolNative } from "../../src/templates/design-tool/native/App.ts"
import { DesignRoute } from "../../src/templates/design-tool/routes.ts"
import { DashboardNative } from "../../src/templates/saas-dashboard/native/App.ts"
import { DashboardRoute } from "../../src/templates/saas-dashboard/routes.ts"
import { TablesNative } from "../../src/templates/tables/native/App.ts"
import { TablesRoute } from "../../src/templates/tables/routes.ts"
import { TeamAssistantNative } from "../../src/templates/team-assistant/native/App.ts"
import { TeamAssistantRoute } from "../../src/templates/team-assistant/routes.ts"
import { WorkNative } from "../../src/templates/work/native/App.ts"
import { WorkRoute } from "../../src/templates/work/routes.ts"
import { type Hinge, LayoutProvider, LayoutReport } from "../../src/native/Layout.ts"
import { themeFor } from "../../src/native/Theme.ts"
import { AnalyticsNative } from "../../src/templates/analytics/native/App.ts"
import { chartWidth } from "../../src/templates/analytics/native/parts.ts"
import { AnalyticsRoute } from "../../src/templates/analytics/routes.ts"
import { AutomationBuilderNative } from "../../src/templates/automation-builder/native/App.ts"
import { WorkflowRoute } from "../../src/templates/automation-builder/routes.ts"
import { BotConsoleNative } from "../../src/templates/bot-console/native/App.ts"
import { BotsRoute } from "../../src/templates/bot-console/routes.ts"
import { DocWorkspaceNative } from "../../src/templates/doc-workspace/native/App.ts"
import { DocWorkspaceRoute } from "../../src/templates/doc-workspace/routes.ts"
import { CrmNative } from "../../src/templates/crm/native/App.ts"
import { CrmRoute } from "../../src/templates/crm/routes.ts"
import { Crm } from "../../src/templates/crm/services/Crm.ts"
import { SchedulingNative } from "../../src/templates/scheduling/native/App.ts"
import { SchedulingRoute } from "../../src/templates/scheduling/routes.ts"
import { EmailNative } from "../../src/templates/email/native/App.ts"
import { MailRoute } from "../../src/templates/email/routes.ts"
import { HelpdeskNative } from "../../src/templates/helpdesk/native/App.ts"
import { HelpdeskRoute } from "../../src/templates/helpdesk/routes.ts"
import { IssueTrackerNative } from "../../src/templates/issue-tracker/native/App.ts"
import { IssueTrackerRoute } from "../../src/templates/issue-tracker/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { StorefrontNative } from "../../src/templates/storefront/native/App.ts"
import { StoreRoute } from "../../src/templates/storefront/routes.ts"
import { WhiteboardNative } from "../../src/templates/whiteboard/native/App.ts"
import { BoardRoute } from "../../src/templates/whiteboard/routes.ts"
import { TeamChatNative } from "../../src/templates/team-chat/native/App.ts"
import { TeamChatRoute } from "../../src/templates/team-chat/routes.ts"
import { role, styleOf } from "./native.ts"

// The templates at the sizes they meet: a phone upright and on its side, a tablet, and two screens
// across a hinge. Each mounts as its main.ts does, in a layout provider.

const sizes = {
	phone: { width: 390, height: 844 },
	phoneSideways: { width: 844, height: 390 },
	tablet: { width: 1180, height: 820 },
	spanned: { width: 1114, height: 705 },
	// a smaller foldable open across its hinge: a medium width, but two screens
	foldable: { width: 900, height: 705 },
} as const
const hinges: Partial<Record<keyof typeof sizes, Hinge>> = { spanned: { start: 540, width: 34 }, foldable: { start: 433, width: 34 } }
const tap = { x: 0, y: 0 }

type AnyRoot = (h: Native.H<never>, options: { readonly key: string; readonly props: { readonly stack: never } }) => unknown

/** The app under a layout provider, as its main.ts mounts it. */
const sized = (App: unknown, routes: Route.AnyUnion, hinge: Hinge | null) =>
	Native.component({
		name: "Sized",
		props: Schema.Struct({ stack: RouterStack.Stack(routes as never) }),
		model: Schema.Struct({}),
		message: Schema.Never,
	}).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => LayoutProvider(h, { props: { hinge }, view: () => (App as AnyRoot)(h, { key: "app", props: { stack: h.props.stack as never } }) as never }),
	})

const at = (size: keyof typeof sizes, App: unknown, routes: Route.AnyUnion, journey: (play: Play.Play<any, any, any, any>) => Effect.Effect<void, unknown, unknown>) =>
	Effect.gen(function* () {
		const device = yield* TestDevice.TestDevice
		device.resize(sizes[size])
		const play = yield* Play.make(sized(App, routes, hinges[size] ?? null), RouterStack.props(routes as never) as never)
		yield* journey(play as never)
	}).pipe(
		(effect) => effect as Effect.Effect<void, unknown, Scope.Scope | TestHost.TestHost | TestDevice.TestDevice>,
		Effect.scoped,
		Effect.provide(
			Layer.mergeAll(NativeRouter.layer({ routes }), Layer.succeed(SampleLatency, 0), LayoutReport.layer).pipe(
				Layer.provideMerge(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))),
			),
		),
		Effect.runPromise,
	)

const drawerButton = role("button", { name: "Show navigation" })
const sidebar = role("navigation")

describe("team chat at each size", () => {
	const channel = role("link", { name: "channel design-crit, unread, 1 mention" })
	const open = Locator.testId("conversation-design-crit")

	it("on a phone: tabs, and the channel over the list", () =>
		at("phone", TeamChatNative, TeamChatRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(role("button", { name: "DMs, 3 items" })).toExist()
				yield* play.expect(sidebar).toBeAbsent()
				yield* play.fire(channel, "press", tap)
				yield* play.expect(open).toExist()
				// the channel takes the bar's title; the list, with its large title, is under it
				yield* play.expect(role("heading", { name: "#design-crit" })).toExist()
				yield* play.expect(role("button", { name: "Back to Northwind Labs" })).toExist()
			})))

	it("on a phone on its side: the places in a sidebar, one pane", () =>
		at("phoneSideways", TeamChatNative, TeamChatRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.expect(role("button", { name: "DMs, 3 items" })).toBeAbsent()
				yield* play.expect(role("link", { name: "DMs, 3" })).toExist()
				yield* play.fire(channel, "press", tap)
				yield* play.expect(open).toExist()
			})))

	it("on a tablet: the channel opens beside the list, under its own title", () =>
		at("tablet", TeamChatNative, TeamChatRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.expect(Locator.text("No conversation open")).toExist()
				yield* play.fire(channel, "press", tap)
				yield* play.expect(open).toExist()
				yield* play.expect(role("heading", { name: "#design-crit" })).toExist()
				yield* play.expect(role("heading", { name: "Northwind Labs" })).toExist()
				yield* play.expect(drawerButton).toBeAbsent()
			})))

	it("across two screens: the list on one, the channel on the other", () =>
		at("spanned", TeamChatNative, TeamChatRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toBeAbsent()
				yield* play.expect(role("button", { name: "DMs, 3 items" })).toExist()
				yield* play.fire(channel, "press", tap)
				yield* play.expect(open).toExist()
				yield* play.expect(role("heading", { name: "Northwind Labs" })).toExist()
			})))
})

const [company, other] = await Effect.gen(function* () {
	const crm = yield* Crm
	const [first, second] = [...(yield* crm.companies)].sort((a, b) => a.name.localeCompare(b.name))
	return [first!, second!] as const
}).pipe(Effect.provide(Crm.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0)))), Effect.runPromise)

describe("crm at each size", () => {
	const row = Locator.testId(`record-${company.id}`)

	it("on a phone: the company pushes over the list, with the way back", () =>
		at("phone", CrmNative, CrmRoute, (play) =>
			Effect.gen(function* () {
				yield* play.fire(role("button", { name: /^Companies/u }), "press", tap)
				yield* play.fire(row, "press", tap)
				yield* play.expect(role("heading", { name: "Company" })).toExist()
				yield* play.expect(role("heading", { name: "Companies" })).toBeAbsent()
				yield* play.expect(role("button", { name: "Back" })).toExist()
			})))

	it("on a tablet: the company opens beside the list", () =>
		at("tablet", CrmNative, CrmRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.fire(role("link", { name: "Companies" }), "press", tap)
				yield* play.expect(Locator.text("Nothing open")).toExist()
				yield* play.fire(row, "press", tap)
				yield* play.expect(role("heading", { name: "Company" })).toExist()
				yield* play.expect(role("heading", { name: "Companies" })).toExist()
				yield* play.expect(role("button", { name: "Back" })).toBeAbsent()
			})))

	it("on a tablet, a second company takes the first one's place", () =>
		at("tablet", CrmNative, CrmRoute, (play) =>
			Effect.gen(function* () {
				const router = yield* Router.Router
				yield* play.fire(role("link", { name: "Companies" }), "press", tap)
				yield* play.fire(row, "press", tap)
				yield* play.expect(role("heading", { name: "Company" })).toExist()
				const opened = router.location().index
				yield* play.fire(Locator.testId(`record-${other.id}`), "press", tap)
				yield* play.expect(role("heading", { name: "Company" })).toExist()
				expect(router.location().url).toContain(other.id)
				expect(router.location().index).toBe(opened)
			})))

	it("across a foldable's two screens, a second company takes the first one's place too", () =>
		at("foldable", CrmNative, CrmRoute, (play) =>
			Effect.gen(function* () {
				const router = yield* Router.Router
				yield* play.fire(role("link", { name: "Companies" }), "press", tap)
				yield* play.fire(row, "press", tap)
				yield* play.expect(role("heading", { name: "Company" })).toExist()
				const opened = router.location().index
				yield* play.fire(Locator.testId(`record-${other.id}`), "press", tap)
				expect(router.location().url).toContain(other.id)
				expect(router.location().index).toBe(opened)
			})))

	it("on a tablet, the pipeline keeps the width: a deal goes over it", () =>
		at("tablet", CrmNative, CrmRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(role("heading", { name: "Pipeline" })).toExist()
				yield* play.expect(Locator.text("Nothing open")).toBeAbsent()
			})))
})

describe("storefront at each size", () => {
	const firstOrder = Locator.make("first order", (root) => Locator.elements(root).filter((node) => String(node.props?.testID ?? "").startsWith("order-row-")).slice(0, 1))

	it("on a tablet: an order opens beside the account, and addresses take the page", () =>
		at("tablet", StorefrontNative, StoreRoute, (play) =>
			Effect.gen(function* () {
				yield* play.fire(role("link", { name: "Account" }), "press", tap)
				yield* play.expect(Locator.text("No order open")).toExist()
				yield* play.fire(firstOrder, "press", tap)
				yield* play.expect(role("heading", { name: /^Order /u })).toExist()
				yield* play.expect(role("heading", { name: "Account" })).toExist()
				yield* play.fire(Locator.testId("account-addresses"), "press", tap)
				yield* play.expect(role("heading", { name: "Addresses" })).toExist()
				yield* play.expect(Locator.text("No order open")).toBeAbsent()
			})))

	it("on a phone: the order pushes over the account", () =>
		at("phone", StorefrontNative, StoreRoute, (play) =>
			Effect.gen(function* () {
				yield* play.fire(role("button", { name: /^Account/u }), "press", tap)
				yield* play.fire(firstOrder, "press", tap)
				yield* play.expect(role("heading", { name: /^Order /u })).toExist()
				yield* play.expect(role("heading", { name: "Account" })).toBeAbsent()
			})))
})

describe("whiteboard at each size", () => {
	const firstBoard = Locator.make("first board", (root) => Locator.elements(root).filter((node) => /^file-(?!search$|new$)/u.test(String(node.props?.testID ?? ""))).slice(0, 1))
	const sidePanel = Locator.make("side panel", (root) => Locator.elements(root).filter((node) => styleOf(node)["width"] === 400 && styleOf(node)["height"] === "100%"))

	it("on a tablet: the boards in a sidebar, and comments from the side, leaving the board in view", () =>
		at("tablet", WhiteboardNative, BoardRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.fire(firstBoard, "press", tap)
				yield* play.fire(role("button", { name: /^Comments/u }), "press", tap)
				yield* play.expect(sidePanel).toExist()
			})))

	it("on a phone: comments come up from the bottom", () =>
		at("phone", WhiteboardNative, BoardRoute, (play) =>
			Effect.gen(function* () {
				yield* play.fire(firstBoard, "press", tap)
				yield* play.fire(role("button", { name: /^Comments/u }), "press", tap)
				yield* play.expect(role("heading", { name: /^Comments/u })).toExist()
				yield* play.expect(sidePanel).toBeAbsent()
			})))
})

describe("bot console at each size", () => {
	it("on a tablet: a card that needs you opens beside Today, which stays in view", () =>
		at("tablet", BotConsoleNative, BotsRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.expect(Locator.text("No bot open")).toExist()
				yield* play.fire(Locator.testId("waiting-mae-refund"), "press", tap)
				yield* play.expect(Locator.testId("approval-mae-refund")).toExist()
				yield* play.expect(role("heading", { name: "Mae" })).toExist()
				yield* play.expect(role("heading", { name: "Today" })).toExist()
				yield* play.expect(role("button", { name: /^Back/u })).toBeAbsent()
			})))
})

describe("docs at each size", () => {
	const firstMention = Locator.make("first mention", (root) => Locator.elements(root).filter((node) => String(node.props?.testID ?? "").startsWith("inbox-")).slice(0, 1))
	const page = Locator.make("a page", (root) => Locator.elements(root).filter((node) => String(node.props?.testID ?? "").startsWith("page-p-")).slice(0, 1))

	it("on a tablet: a page opened from the inbox sits beside it", () =>
		at("tablet", DocWorkspaceNative, DocWorkspaceRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.fire(role("link", { name: /^Inbox/u }), "press", tap)
				yield* play.expect(Locator.text("Nothing open")).toExist()
				yield* play.fire(firstMention, "press", tap)
				yield* play.expect(page).toExist()
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
				yield* play.expect(Locator.text("Nothing open")).toBeAbsent()
			})))
})

describe("scheduling at each size", () => {
	it("on a tablet: a booking page opens beside the list of them", () =>
		at("tablet", SchedulingNative, SchedulingRoute, (play) =>
			Effect.gen(function* () {
				yield* play.fire(role("link", { name: "Booking pages" }), "press", tap)
				yield* play.expect(Locator.text("Nothing open")).toExist()
				yield* play.fire(Locator.testId("type-intro"), "press", tap)
				yield* play.expect(Locator.testId("book-submit")).toExist()
				yield* play.expect(role("heading", { name: "Book a time" })).toExist()
				yield* play.expect(Locator.testId("type-intro")).toExist()
			})))
})

describe("analytics at each size", () => {
	const theme = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
	const chartAt = (width: number) =>
		Locator.make(`chart ${width} wide`, (root) => Locator.elements(root).filter((node) => node.props?.["width"] === width || styleOf(node)["width"] === width)).pipe(
			Locator.inside(Locator.testId("overview-chart")),
		)

	it("on a phone the chart fills the screen; on a tablet the page beside the sidebar", async () => {
		await at("phone", AnalyticsNative, AnalyticsRoute, (play) => play.expect(chartAt(chartWidth(theme, sizes.phone.width))).toExist())
		await at("tablet", AnalyticsNative, AnalyticsRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.expect(chartAt(chartWidth(theme, sizes.tablet.width - theme.density.sidebar))).toExist()
			}))
	})
})

describe("automations at each size", () => {
	it("on a tablet: a workflow opens beside the list", () =>
		at("tablet", AutomationBuilderNative, WorkflowRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(Locator.text("Nothing open")).toExist()
				yield* play.fire(Locator.testId("workflow-row-pipeline-digest"), "press", tap)
				yield* play.expect(role("heading", { name: "Weekly pipeline digest" })).toExist()
				yield* play.expect(role("heading", { name: "Workflows" })).toExist()
				yield* play.expect(Locator.testId("step-weekly")).toExist()
			})))
})

describe("issue tracker at each size", () => {
	const firstIssue = Locator.make("first issue", (root) => Locator.elements(root).filter((node) => String(node.props?.testID ?? "").startsWith("issue-row-")).slice(0, 1))
	const dialog = Locator.make("dialog", (root) => Locator.elements(root).filter((node) => styleOf(node)["maxWidth"] === 560))

	it("on a tablet: an issue opens beside the list, and New issue is a dialog", () =>
		at("tablet", IssueTrackerNative, IssueTrackerRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(Locator.text("No issue open")).toExist()
				yield* play.fire(firstIssue, "press", tap)
				yield* play.expect(Locator.testId("detail-status")).toExist()
				yield* play.expect(role("heading", { name: "Issues" })).toExist()
				yield* play.expect(firstIssue).toExist()
				yield* play.fire(Locator.testId("new-issue"), "press", tap)
				yield* play.expect(dialog).toExist()
			})))

	it("across two screens: the list on one, the issue on the other", () =>
		at("spanned", IssueTrackerNative, IssueTrackerRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(drawerButton).toExist()
				yield* play.fire(firstIssue, "press", tap)
				yield* play.expect(Locator.testId("detail-status")).toExist()
				yield* play.expect(role("heading", { name: "Issues" })).toExist()
			})))

	it("on a phone: New issue comes up from the bottom", () =>
		at("phone", IssueTrackerNative, IssueTrackerRoute, (play) =>
			Effect.gen(function* () {
				yield* play.fire(Locator.testId("new-issue"), "press", tap)
				yield* play.expect(role("heading", { name: "New issue" })).toExist()
				yield* play.expect(dialog).toBeAbsent()
			})))
})

describe("email at each size", () => {
	const firstRow = Locator.make("first conversation", (root) => Locator.elements(root).filter((node) => String(node.props?.testID ?? "").startsWith("mail-row-")).slice(0, 1))

	it("on a tablet: a conversation opens beside the inbox, with no way back to need", () =>
		at("tablet", EmailNative, MailRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.expect(Locator.text("No conversation open")).toExist()
				yield* play.fire(firstRow, "press", tap)
				yield* play.expect(role("button", { name: "Archive" })).toExist()
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
				yield* play.expect(role("button", { name: /^Back/u })).toBeAbsent()
			})))

	it("on a phone on its side: the mailboxes beside one pane", () =>
		at("phoneSideways", EmailNative, MailRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(sidebar).toExist()
				yield* play.fire(firstRow, "press", tap)
				yield* play.expect(role("button", { name: "Archive" })).toExist()
				// the conversation takes the bar; the list, with its large title, is under it
				yield* play.expect(role("button", { name: "Back to Inbox" })).toExist()
			})))
})

describe("helpdesk at each size", () => {
	const firstTicket = Locator.make("first ticket", (root) => Locator.elements(root).filter((node) => String(node.props?.testID ?? "").startsWith("ticket-row-")).slice(0, 1))

	it("on a tablet: a ticket opens beside the queue", () =>
		at("tablet", HelpdeskNative, HelpdeskRoute, (play) =>
			Effect.gen(function* () {
				yield* play.expect(Locator.text("No ticket open")).toExist()
				yield* play.fire(firstTicket, "press", tap)
				yield* play.expect(Locator.testId("detail-status")).toExist()
				yield* play.expect(role("heading", { name: "Tickets" })).toExist()
				yield* play.expect(firstTicket).toExist()
			})))

	it("on a tablet: reports and settings take the whole width", () =>
		at("tablet", HelpdeskNative, HelpdeskRoute, (play) =>
			Effect.gen(function* () {
				const router = yield* Router.Router
				for (const href of ["/reports", "/settings"]) {
					yield* router.navigate(href)
					yield* TestHost.settle
					yield* play.expect(Locator.text("No ticket open")).toBeAbsent()
				}
			})))
})

describe("every template on a tablet", () => {
	const apps: ReadonlyArray<readonly [string, unknown, Route.AnyUnion]> = [
		["agent studio", AgentStudioNative, StudioRoute],
		["ai chat", AiChatNative, AiChatRoute],
		["design tool", DesignToolNative, DesignRoute],
		["dashboard", DashboardNative, DashboardRoute],
		["tables", TablesNative, TablesRoute],
		["team assistant", TeamAssistantNative, TeamAssistantRoute],
		["work", WorkNative, WorkRoute],
	]
	for (const [name, App, routes] of apps) {
		it(`${name}: the links beside the page, and no drawer button`, () =>
			at("tablet", App, routes, (play) =>
				Effect.gen(function* () {
					yield* play.expect(sidebar).toExist()
					yield* play.expect(drawerButton).toBeAbsent()
				})))
	}
})
