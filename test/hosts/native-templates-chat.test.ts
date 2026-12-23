import { type Route, Router } from "effect/ui"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { TestDevice } from "@effect/ui-native/testing"
import * as RouterStack from "effect/ui/RouterStack"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { TestClock } from "effect/testing"
import { readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { describe, expect, it } from "vitest"
import { AiChatNative } from "../../src/templates/ai-chat/native/App.ts"
import { AiChatRoute } from "../../src/templates/ai-chat/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { TeamChatNative } from "../../src/templates/team-chat/native/App.ts"
import { TeamChatRoute } from "../../src/templates/team-chat/routes.ts"
import { role, styleOf } from "./native.ts"
import { contrastRatio } from "../../src/contrast.ts"

// The chat templates on a phone, end to end on TestHost: the real screens, queries, Commands and
// sample service, under the phone's router on a fake device. Each journey is what a person does first.

const tap = { x: 0, y: 0 }
const field = Locator.testId("composer-field")

type Env = Scope.Scope | TestHost.TestHost | Router.Services | TestDevice.TestDevice

// `latency` 0 answers at once; above it, the sample service waits on the clock, which a test moves.
// A screen whose content may need something the types can't see reads as needing `unknown`; this
// gives a journey all it needs.
const on = (routes: Route.AnyUnion, latency = 0, clocked = false, platform: "ios" | "android" = "ios") => <A, E>(effect: Effect.Effect<A, E, unknown>) =>
	(effect as Effect.Effect<A, E, Env>).pipe(
		Effect.scoped,
		Effect.provide(
			Layer.mergeAll(NativeRouter.layer({ routes }), Layer.succeed(SampleLatency, latency)).pipe(
				Layer.provideMerge(Layer.mergeAll(TestHost.layer(), TestDevice.layer(platform), ...(clocked ? [TestClock.layer()] : []))),
			),
		),
		Effect.runPromise,
	)
const run = on(TeamChatRoute)

// An app opened at a link starts its history there, as a cold start from a deep link does: a push
// before the app mounts would leave the router a screen deeper than the app's own stack.
const openAt = (path: string) => Effect.gen(function* () {
	yield* (yield* Router.Router).navigate(path, { replace: true })
})

const labeled = (label: string) => Locator.make(label, (root) => Locator.elements(root).filter((n) => n.props?.["accessibilityLabel"] === label))

describe("team chat on a phone", () => {
	it("runs slash commands from the composer: /shrug posts, /topic changes the channel, a slip says why", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: "channel design-crit, unread, 1 mention" }), "press", tap)
				const channel = Locator.testId("conversation-design-crit")
				const send = (text: string) => Effect.gen(function* () {
					yield* play.fire(field.pipe(Locator.inside(channel)), "input", { value: text })
					yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(channel)), "press", tap)
				})
				yield* send("/topic Crit moves to Thursday")
				yield* play.expect(Locator.text("Set the topic.")).toExist()
				yield* send("/rename random")
				yield* play.expect(Locator.text("#random already exists.")).toExist()
				yield* send("/shrug not sure")
				yield* play.expect(Locator.text("not sure ¯\\_(ツ)_/¯")).toExist()
			}),
		))

	it("asks to turn on pushes from the Home list only, never over a channel's header", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				const prompt = Locator.testId("push-prompt")
				yield* play.expect(prompt.pipe(Locator.inside(Locator.testId("conversations-all")))).toExist()
				yield* play.fire(role("link", { name: "channel design-crit, unread, 1 mention" }), "press", tap)
				yield* play.expect(role("heading", { name: "#design-crit" })).toExist()
				// the one prompt is still the list's, under the channel, not a layer over the screen
				expect(play.root.all(prompt)).toHaveLength(1)
				yield* play.expect(prompt.pipe(Locator.inside(Locator.testId("conversations-all")))).toExist()
				yield* play.expect(prompt.pipe(Locator.inside(Locator.testId("conversation-design-crit")))).toBeAbsent()
			}),
		))

	it("opens a channel from Home, sends a message, and opens a thread", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.expect(role("heading", { name: "Northwind Labs" })).toExist()
				yield* play.expect(role("button", { name: "DMs, 3 items" })).toExist()
				yield* play.fire(role("link", { name: "channel design-crit, unread, 1 mention" }), "press", tap)
				yield* play.expect(role("heading", { name: "#design-crit" })).toExist()

				const channel = Locator.testId("conversation-design-crit")
				// how far the others have read
				yield* play.expect(Locator.text("Seen by", { exact: false }).pipe(Locator.inside(channel))).toExist()
				yield* play.fire(field.pipe(Locator.inside(channel)), "input", { value: "Shipping the new pricing page today" })
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(channel)), "press", tap)
				yield* play.expect(Locator.text("Shipping the new pricing page today")).toExist()
				expect(play.root.get(field.pipe(Locator.inside(channel))).props?.value ?? "").toBe("")
				yield* play.expect(role("status").pipe(Locator.inside(channel))).toBeAbsent()

				// the list lays out on a screen tall enough for the whole channel
				yield* play.fire(Locator.tag("scroll").pipe(Locator.inside(channel)), "layout", { layout: { x: 0, y: 0, width: 390, height: 2000 } })
				yield* play.fire(Locator.testId("replies-design-crit-2"), "press", tap)
				yield* play.expect(role("heading", { name: "Thread" })).toExist()
				yield* play.expect(Locator.text("3 replies")).toExist()
				const thread = Locator.testId("thread-design-crit-2")
				yield* play.fire(field.pipe(Locator.inside(thread)), "input", { value: "Agreed" })
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(thread)), "press", tap)
				yield* play.expect(Locator.text("4 replies")).toExist()
				// replying follows it; Unfollow stops its replies reaching Activity
				yield* play.fire(Locator.testId("unfollow-thread"), "press", tap)
				yield* play.expect(Locator.testId("follow-thread")).toExist()
				yield* play.expect(Locator.text("You won't hear about new replies.")).toExist()

				yield* play.fire(role("button", { name: "Back to #design-crit" }), "press", tap)
				yield* play.expect(role("heading", { name: "#design-crit" })).toExist()
				expect((yield* Router.Router).location().index).toBe(1)
			}),
		))

	// on a held clock the save's pause never ends: leaving cuts it short
	it("marks a private channel on Home with the line lock, as # marks a public one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				const row = role("link", { name: /^private channel launch-q3/ })
				yield* play.expect(row).toExist()
				yield* play.expect(Locator.tag("svgIcon").pipe(Locator.inside(row))).toExist()
				yield* play.expect(Locator.text("🔒")).toHaveCount(0)
			}),
		))

	it("keeps a channel's draft when the reader leaves mid-word, and Home shows it", () =>
		on(TeamChatRoute, 0, true)(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				// a channel already read, so nothing else refreshes Home on the way back
				yield* play.fire(role("link", { name: "channel sales-deals" }), "press", tap)
				const channel = Locator.testId("conversation-sales-deals")
				yield* play.fire(field.pipe(Locator.inside(channel)), "input", { value: "Half a thou" })
				yield* play.fire(role("button", { name: "Back to Northwind Labs" }), "press", tap)
				yield* play.expect(role("link", { name: "channel sales-deals, draft" })).toExist()
				yield* play.fire(role("link", { name: "channel sales-deals, draft" }), "press", tap)
				yield* play.expect(channel).toExist()
				expect(play.root.get(field.pipe(Locator.inside(channel))).props?.value).toBe("Half a thou")
			}),
		))

	it("reacts to a message, and talks to an agent in bubbles", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: "channel design-crit, unread, 1 mention" }), "press", tap)
				const channel = Locator.testId("conversation-design-crit")
				yield* play.fire(Locator.tag("scroll").pipe(Locator.inside(channel)), "layout", { layout: { x: 0, y: 0, width: 390, height: 2000 } })
				const message = Locator.testId("message-design-crit-4")
				yield* play.fire(message, "longPress", tap)
				yield* play.fire(role("button", { name: "React with 🎉" }), "press", tap)
				yield* play.expect(role("group", { name: "Reactions" }).pipe(Locator.inside(message))).toExist()
				yield* play.expect(Locator.text("🎉").pipe(Locator.inside(message))).toExist()

				// a conversation has no tabs on a phone: Back leads to the list
				yield* play.fire(role("button", { name: /^Back/ }), "press", tap)
				expect((yield* Router.Router).location().index).toBe(0)
				yield* play.fire(role("link", { name: "Scout" }), "press", tap)
				yield* play.expect(role("heading", { name: "Scout" })).toExist()
				const agent = Locator.testId("conversation-agent-scout")
				yield* play.fire(field.pipe(Locator.inside(agent)), "input", { value: "Who owns the pricing page?" })
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(agent)), "press", tap)
				yield* play.expect(Locator.text("Who owns the pricing page?").pipe(Locator.inside(agent))).toExist()
				// the reader's own message is a bubble on the end side
				yield* play.expect(Locator.testId("message-agent-scout-1").pipe(Locator.inside(agent))).toExist()
			}),
		))

	it("forwards a message to another channel with a note", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: "channel design-crit, unread, 1 mention" }), "press", tap)
				const channel = Locator.testId("conversation-design-crit")
				yield* play.fire(Locator.tag("scroll").pipe(Locator.inside(channel)), "layout", { layout: { x: 0, y: 0, width: 390, height: 2000 } })
				yield* play.fire(Locator.testId("message-design-crit-4"), "longPress", tap)
				yield* play.fire(role("menuitem", { name: "Forward" }), "press", tap)
				yield* play.fire(role("radio", { name: "#general" }), "press", tap)
				yield* play.fire(Locator.testId("forward-note"), "input", { value: "Worth a look" })
				yield* play.fire(role("button", { name: "Forward" }), "press", tap)
				yield* play.expect(role("radio", { name: "#general" })).toBeAbsent()
				yield* play.fire(role("button", { name: /^Back/ }), "press", tap)
				yield* play.fire(role("link", { name: /^channel general\b/u }), "press", tap)
				const general = Locator.testId("conversation-general")
				yield* play.expect(Locator.text("Worth a look").pipe(Locator.inside(general))).toExist()
				yield* play.expect(Locator.text(" · #design-crit · ", { exact: false }).pipe(Locator.inside(general))).toExist()
			}),
		))

	it("browses channels, reads one before joining, joins it, and creates one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: "Browse channels" }), "press", tap)
				yield* play.fire(Locator.testId("channel-data-science"), "press", tap)
				const channel = Locator.testId("conversation-data-science")
				yield* play.expect(Locator.text("You're viewing #data-science. Join to post in it.").pipe(Locator.inside(channel))).toExist()
				yield* play.fire(Locator.testId("join-channel"), "press", tap)
				yield* play.expect(Locator.testId("join-channel")).toBeAbsent()
				yield* play.expect(field.pipe(Locator.inside(channel))).toExist()
				yield* play.fire(role("button", { name: /^Back/ }), "press", tap)
				yield* play.fire(role("button", { name: /^Back/ }), "press", tap)
				yield* play.expect(role("link", { name: /^channel data-science/u })).toExist()
				yield* play.fire(role("link", { name: "Browse channels" }), "press", tap)
				yield* play.fire(role("button", { name: "Create channel" }), "press", tap)
				yield* play.fire(Locator.testId("new-channel-name"), "input", { value: "Launch Q4" })
				yield* play.expect(Locator.text("It will be #launch-q4")).toExist()
				yield* play.fire(role("button", { name: "Create" }), "press", tap)
				yield* play.expect(Locator.testId("conversation-launch-q4")).toExist()
			}),
		))

	it("shows a channel's members, adds someone, and leaves it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: /^channel office-lisbon/u }), "press", tap)
				yield* play.fire(Locator.testId("channel-details"), "press", tap)
				yield* play.expect(Locator.text("Maya Chen (you)")).toExist()
				yield* play.fire(role("checkbox", { name: /Rosa/u }), "press", tap)
				yield* play.fire(Locator.testId("add-members"), "press", tap)
				yield* play.expect(Locator.text("12 members", { exact: false })).toExist()
				yield* play.fire(Locator.testId("leave-channel"), "press", tap)
				yield* play.expect(Locator.testId("join-channel")).toExist()
			}),
		))

	it("sets what a channel notifies and pushes from its details", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: /^channel design-crit/u }), "press", tap)
				yield* play.fire(Locator.testId("channel-details"), "press", tap)
				const pushNothing = role("radio", { name: "Nothing" }).pipe(Locator.inside(Locator.testId("push-level")))
				const pushSame = role("radio", { name: "Same as above" }).pipe(Locator.inside(Locator.testId("push-level")))
				yield* play.expect(pushSame).toExist()
				expect(styleOf(play.root.get(pushSame)).accessibilityState).toEqual({ checked: true })
				yield* play.fire(pushNothing, "press", tap)
				expect(styleOf(play.root.get(pushNothing)).accessibilityState).toEqual({ checked: true })
				const mentions = role("radio", { name: "Mentions only" }).pipe(Locator.inside(Locator.testId("notify-level")))
				yield* play.fire(mentions, "press", tap)
				expect(styleOf(play.root.get(mentions)).accessibilityState).toEqual({ checked: true })
			}),
		))

	it("opens a DM's details from its presence row and sets what it pushes", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("button", { name: /^DMs/u }), "press", tap)
				yield* play.fire(role("link", { name: /^Ben Okafor/u }), "press", tap)
				yield* play.fire(Locator.testId("dm-presence"), "press", tap)
				yield* play.expect(Locator.testId("dm-details")).toExist()
				const pushMentions = role("radio", { name: "Mentions only" }).pipe(Locator.inside(Locator.testId("push-level")))
				yield* play.fire(pushMentions, "press", tap)
				expect(styleOf(play.root.get(pushMentions)).accessibilityState).toEqual({ checked: true })
			}),
		))

	it("opens a group DM's details: who's in it, and what it pushes", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("button", { name: /^DMs/u }), "press", tap)
				yield* play.fire(role("link", { name: /^Mira Patel, Dana Ruiz/u }), "press", tap)
				yield* play.fire(Locator.testId("group-row"), "press", tap)
				yield* play.expect(Locator.testId("dm-details")).toExist()
				const members = Locator.textOf(Locator.testId("group-members").all(play.root.container)[0]!)
				expect(members).toMatch(/\(you\)/u)
				expect(members).toContain("Mira Patel")
				expect(members).toContain("Dana Ruiz")
				const pushNothing = role("radio", { name: "Nothing" }).pipe(Locator.inside(Locator.testId("push-level")))
				yield* play.fire(pushNothing, "press", tap)
				expect(styleOf(play.root.get(pushNothing)).accessibilityState).toEqual({ checked: true })
			}),
		))

	it("opens a channel's canvas, starts its list, adds an item and marks it done", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: /^channel design-crit/u }), "press", tap)
				yield* play.fire(Locator.testId("channel-tabs-canvas"), "press", tap)
				yield* play.expect(role("heading", { name: "How we crit" })).toExist()
				// who else has it open
				yield* play.expect(Locator.text("Mira Patel is editing")).toExist()
				yield* play.fire(Locator.testId("channel-tabs-list"), "press", tap)
				yield* play.fire(Locator.testId("create-list"), "press", tap)
				yield* play.expect(Locator.text("0 of 0 done")).toExist()
				yield* play.fire(Locator.testId("new-item"), "input", { value: "  Ship the pricing page " })
				yield* play.fire(Locator.testId("add-item"), "press", tap)
				yield* play.expect(Locator.text("0 of 1 done")).toExist()
				yield* play.fire(Locator.text("Ship the pricing page", { exact: true }), "press", tap)
				yield* play.fire(Locator.testId("item-status-done"), "press", tap)
				yield* play.fire(Locator.testId("item-save"), "press", tap)
				yield* play.expect(Locator.text("1 of 1 done")).toExist()
			}),
		))

	it("sends a message later from Send's menu, and opens what's waiting", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: /^channel design-crit/u }), "press", tap)
				const channel = Locator.testId("conversation-design-crit")
				yield* play.fire(field.pipe(Locator.inside(channel)), "input", { value: "Crit moves to 10" })
				yield* play.fire(role("button", { name: "Schedule message" }), "press", tap)
				yield* play.fire(role("menuitem", { name: /^Tomorrow at/u }), "press", tap)
				yield* play.expect(Locator.text("Scheduled for tomorrow at", { exact: false })).toExist()
				expect(play.root.get(field.pipe(Locator.inside(channel))).props?.value ?? "").toBe("")
				yield* play.fire(Locator.testId("open-scheduled"), "press", tap)
				yield* play.expect(role("heading", { name: "Scheduled" })).toExist()
				yield* play.expect(Locator.text("Crit moves to 10")).toExist()
			}),
		))

	it("gives a conversation the screen down to its composer, without the tabs, and brings them back on Home", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				const dmsTab = role("button", { name: "DMs, 3 items" })
				yield* play.expect(dmsTab).toExist()
				yield* play.fire(role("link", { name: "channel design-crit, unread, 1 mention" }), "press", tap)
				yield* play.expect(role("heading", { name: "#design-crit" })).toExist()
				yield* play.expect(dmsTab).toHaveCount(0)
				yield* play.fire(role("button", { name: /^Back/ }), "press", tap)
				yield* play.expect(dmsTab).toExist()
			}),
		))

	it("draws Home's mention counts legibly on Android's dark badge", () =>
		on(TeamChatRoute, 0, false, "android")(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				const row = role("link", { name: "channel design-crit, unread, 1 mention" })
				yield* play.expect(row).toExist()
				;(yield* TestDevice.TestDevice).setColorScheme("dark")
				// Android's dark badge: a light red
				const badge = Locator.make("dark badge", (root) => Locator.elements(root).filter((n) => n.props?.["backgroundColor"] === "#f2b8b5")).pipe(Locator.inside(row))
				yield* play.expect(badge).toExist()
				const count = play.root.get(Locator.text("1").pipe(Locator.inside(row)))
				const disc = play.root.get(badge)
				expect(contrastRatio(String(count.props?.color), String(disc.props?.backgroundColor))).toBeGreaterThanOrEqual(4.5)
			}),
		))

	it("insets the huddle strip from the screen's edges as Home's rows are", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.expect(Locator.testId("huddle-strip")).toExist()
				const row = play.root.get(role("link", { name: /^channel design-crit/ }))
				expect(styleOf(play.root.get(Locator.testId("huddle-strip"))).paddingHorizontal).toBe(styleOf(row).paddingHorizontal)
			}),
		))

	it("joins the huddle from the strip, invites someone, opens it full screen and its chat", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(Locator.testId("join-huddle"), "press", tap)
				yield* play.expect(Locator.testId("call-bar")).toExist()
				yield* play.expect(labeled("Theo Grant, ringing")).toExist()
				yield* play.fire(Locator.testId("call-invite"), "press", tap)
				yield* play.fire(Locator.testId("invite-ben"), "press", tap)
				yield* play.expect(labeled("Ben Okafor, ringing")).toExist()
				yield* play.fire(Locator.testId("call-layout"), "press", tap)
				yield* play.expect(Locator.testId("call-stage")).toExist()
				yield* play.fire(Locator.testId("call-chat"), "press", tap)
				yield* play.expect(Locator.text("Noting it: plan names stick on scroll, prices stay in the cells.")).toExist()
				yield* play.expect(Locator.testId("call-bar")).toExist()
			}),
		))

	it("keeps the mic off and the camera on as the call opens full screen", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(Locator.testId("join-huddle"), "press", tap)
				yield* play.fire(role("button", { name: "Mute" }), "press", tap)
				yield* play.expect(role("button", { name: "Unmute" })).toExist()
				// the sample turns the camera down once, saying what to do, then lets it on
				yield* play.fire(role("button", { name: "Turn on camera" }), "press", tap)
				yield* play.fire(role("button", { name: "Turn on camera" }), "press", tap)
				yield* play.expect(role("button", { name: "Turn off camera" })).toExist()
				yield* play.fire(Locator.testId("call-layout"), "press", tap)
				yield* play.expect(Locator.testId("call-stage")).toExist()
				yield* play.expect(role("button", { name: "Unmute" })).toExist()
				yield* play.expect(role("button", { name: "Turn off camera" })).toExist()
			}),
		))

	it("opens notification settings from You and turns on quiet hours", () =>
		run(
			Effect.gen(function* () {
				yield* openAt("/you")
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(Locator.testId("notification-settings"), "press", tap)
				yield* play.expect(Locator.text("pricing page")).toExist()
				yield* play.fire(role("switch", { name: "Pause notifications every night" }), "change", { checked: true })
				// 13:45 UTC is before dawn in Los Angeles
				yield* play.expect(Locator.text("Quiet hours are on now.")).toExist()
			}),
		))

	it("opens the workspace's settings from You, suspends someone, comes back and signs out", () =>
		run(
			Effect.gen(function* () {
				yield* openAt("/you")
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(Locator.testId("workspace-settings"), "press", tap)
				yield* play.expect(role("heading", { name: "Settings" })).toExist()
				yield* play.expect(Locator.testId("member-sam")).toExist()
				yield* play.fire(Locator.testId("suspend-sam"), "press", tap)
				yield* play.expect(Locator.testId("restore-sam")).toExist()
				yield* play.fire(role("button", { name: "Back to You" }), "press", tap)
				yield* play.expect(Locator.testId("sign-out")).toHaveCount(1)
				yield* play.fire(Locator.testId("sign-out"), "press", tap)
				yield* play.expect(Locator.testId("sign-in")).toExist()
				yield* play.expect(role("button", { name: "You" })).toBeAbsent()
			}),
		))

	it("opens a channel's files from its details, and narrows them by kind and by who shared", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: /^channel design-crit/u }), "press", tap)
				yield* play.fire(Locator.testId("channel-details"), "press", tap)
				yield* play.fire(Locator.testId("channel-files"), "press", tap)
				yield* play.expect(role("button", { name: "Images · 3" })).toExist()
				const copy = Locator.text("Pricing copy - final - v7 (Theo's edits).docx").pipe(Locator.inside(Locator.testId("files")))
				yield* play.expect(copy).toExist()
				yield* play.fire(role("button", { name: "Images · 3" }), "press", tap)
				yield* play.expect(copy).toBeAbsent()
				yield* play.fire(role("button", { name: "Theo Grant" }), "press", tap)
				yield* play.expect(Locator.text("No images from Theo Grant.")).toExist()
			}),
		))

	it("starts a group DM from DMs, and opens an existing DM instead of a second", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("button", { name: /^DMs/u }), "press", tap)
				yield* play.fire(role("link", { name: "New message" }), "press", tap)
				yield* play.fire(Locator.testId("new-message-search"), "input", { value: "ro" })
				yield* play.fire(role("checkbox", { name: /Rosa/u }), "press", tap)
				yield* play.fire(Locator.testId("new-message-search"), "input", { value: "sam" })
				yield* play.fire(role("checkbox", { name: /Sam Lee/u }), "press", tap)
				yield* play.expect(Locator.text("Starts a group of 3, with you.")).toExist()
				yield* play.fire(Locator.testId("new-message-open"), "press", tap)
				yield* play.expect(Locator.testId("conversation-group-rosa-sam")).toExist()
			}),
		))

	it("shows the other person away in a DM, back as they read it, typing, then their answer", () =>
		on(TeamChatRoute, 0, true)(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* TestClock.adjust("10 millis")
				yield* play.fire(role("button", { name: /^DMs/u }), "press", tap)
				yield* play.fire(role("link", { name: /Ben Okafor/u }), "press", tap)
				const dm = Locator.testId("conversation-dm-ben")
				const presence = () => Locator.textOf(Locator.testId("dm-presence-line").all(play.root.container)[0]!)
				expect(presence()).toMatch(/Away · .+ their time$/u)
				yield* play.fire(field.pipe(Locator.inside(dm)), "input", { value: "Quick call?" })
				yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(dm)), "press", tap)
				yield* TestClock.adjust("100 millis")
				expect(presence()).toContain("Active · ")
				yield* TestClock.adjust("700 millis")
				yield* play.expect(Locator.text("Ben Okafor is typing…").pipe(Locator.inside(dm))).toExist()
				yield* TestClock.adjust("2 seconds")
				yield* play.expect(Locator.text("Great, starting one now.").pipe(Locator.inside(dm))).toExist()
				yield* play.expect(Locator.text("Ben Okafor is typing…")).toBeAbsent()
			}),
		))

	it("catches up from Home: unreads, saved, scheduled and search", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				const back = role("button", { name: "Back to Northwind Labs" })
				yield* play.expect(role("link", { name: /^Unreads, \d+ conversations$/u })).toExist()

				yield* play.fire(role("link", { name: /^Unreads/ }), "press", tap)
				yield* play.expect(role("heading", { name: "Unreads" })).toExist()
				const crit = Locator.testId("unread-design-crit")
				yield* play.expect(crit).toExist()
				yield* play.fire(role("button", { name: "Mark read" }).pipe(Locator.inside(crit)), "press", tap)
				yield* play.expect(crit).toBeAbsent()
				yield* play.fire(back, "press", tap)

				yield* play.fire(role("link", { name: "Saved, 2 items" }), "press", tap)
				yield* play.expect(role("heading", { name: "Saved" })).toExist()
				yield* play.fire(Locator.testId("record-design-crit-5"), "longPress", tap)
				yield* play.fire(role("button", { name: "Actions" }), "press", tap)
				yield* play.fire(role("menuitem", { name: "Mark done" }), "press", tap)
				yield* play.expect(role("button", { name: "Done, 1" })).toExist()
				yield* play.fire(Locator.testId("record-launch-q3-1"), "press", tap)
				yield* play.expect(role("heading", { name: "#launch-q3" })).toExist()
				yield* play.fire(role("button", { name: "Back to Saved" }), "press", tap)
				yield* play.fire(back, "press", tap)

				yield* play.fire(role("link", { name: "Scheduled, 2 messages" }), "press", tap)
				yield* play.expect(role("heading", { name: "Scheduled" })).toExist()
				yield* play.fire(Locator.testId("record-scheduled-2"), "longPress", tap)
				yield* play.fire(role("button", { name: "Actions" }), "press", tap)
				yield* play.fire(role("menuitem", { name: "Cancel" }), "press", tap)
				yield* play.expect(Locator.testId("record-scheduled-2")).toBeAbsent()
				yield* play.expect(Locator.testId("record-scheduled-1")).toExist()
				yield* play.fire(back, "press", tap)

				yield* play.fire(role("link", { name: "Search" }), "press", tap)
				yield* play.expect(role("heading", { name: "Search" })).toExist()
				yield* play.fire(Locator.tag("input").pipe(Locator.inside(Locator.testId("search"))), "input", { value: "pricing" })
				yield* Effect.sleep("300 millis")
				yield* play.expect(Locator.text("pricing page", { exact: false })).toExist()
				expect((yield* Router.Router).location().index).toBe(1)
			}),
		))

	it("sums up a channel from the bar and opens a cited message; Catch up sums up the unreads", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: "channel design-crit, unread, 1 mention" }), "press", tap)
				yield* play.fire(role("button", { name: "Summarize" }), "press", tap)
				const recap = Locator.testId("recap")
				yield* play.expect(role("heading", { name: "Summary of #design-crit" }).pipe(Locator.inside(recap))).toExist()
				yield* play.expect(role("heading", { name: "Sources" }).pipe(Locator.inside(recap))).toExist()
				// a source opens its message, and the sheet goes
				const firstSource = Locator.make("the first source", (root) => Locator.all(root, role("link").pipe(Locator.inside(Locator.testId("recap")))).slice(-1))
				yield* play.fire(firstSource, "press", tap)
				yield* play.expect(recap).toBeAbsent()
				yield* play.expect(role("heading", { name: "#design-crit" })).toExist()
				expect((yield* Router.Router).location().url).toMatch(/design-crit.*m=/u)
				yield* play.fire(role("button", { name: "Back to #design-crit" }), "press", tap)
				yield* play.fire(role("button", { name: "Back to Northwind Labs" }), "press", tap)

				yield* play.fire(role("link", { name: /^Unreads/ }), "press", tap)
				yield* play.fire(role("button", { name: "Catch up" }), "press", tap)
				yield* play.expect(role("heading", { name: "What you missed" }).pipe(Locator.inside(recap))).toExist()
				yield* play.fire(role("button", { name: "Done" }), "press", tap)
				yield* play.expect(recap).toBeAbsent()
			}),
		))

	it("asks Scout about a channel from the bar, and confirms or declines what it offers", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: "channel design-crit, unread, 1 mention" }), "press", tap)
				yield* play.fire(role("button", { name: "Ask Scout" }), "press", tap)
				const ask = Locator.testId("ask-design-crit")
				yield* play.expect(Locator.text("Ask about #design-crit").pipe(Locator.inside(ask))).toExist()
				const say = (text: string) => Effect.gen(function* () {
					yield* play.fire(field.pipe(Locator.inside(ask)), "input", { value: text })
					yield* play.fire(role("button", { name: "Send" }).pipe(Locator.inside(ask)), "press", tap)
				})
				yield* say("Post: Crit moves to Thursday")
				yield* play.expect(role("heading", { name: /^To confirm/u }).pipe(Locator.inside(ask))).toExist()
				yield* play.fire(role("button", { name: "Confirm" }).pipe(Locator.inside(ask)), "press", tap)
				yield* play.expect(Locator.text("Done").pipe(Locator.inside(ask))).toExist()
				yield* say("Remind me about this")
				yield* play.fire(role("button", { name: "Decline" }).pipe(Locator.inside(ask)), "press", tap)
				yield* play.expect(Locator.text("Declined").pipe(Locator.inside(ask))).toExist()
				// the confirmed post is in the channel
				yield* play.fire(role("button", { name: "Back to #design-crit" }), "press", tap)
				yield* play.expect(Locator.text("Crit moves to Thursday").pipe(Locator.inside(Locator.testId("conversation-design-crit")))).toExist()
			}),
		))

	it("calls a person from a DM: busy in a huddle, and a ring the reader cancels", () =>
		run(
			Effect.gen(function* () {
				yield* openAt("/c/dm-mira")
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("button", { name: "Call" }), "press", tap)
				const ring = Locator.testId("call-ring")
				yield* play.expect(labeled("Mira Patel, In another call").pipe(Locator.inside(ring))).toExist()
				yield* play.fire(role("button", { name: "Close" }).pipe(Locator.inside(ring)), "press", tap)
				yield* play.expect(ring).toBeAbsent()
				yield* (yield* Router.Router).navigate("/c/dm-ben")
				yield* play.fire(role("button", { name: "Video call" }), "press", tap)
				yield* play.expect(labeled("Ben Okafor, Camera access is off for this app. Turn it on in your settings, then try again.")).toExist()
				yield* play.fire(role("button", { name: "Call without video" }).pipe(Locator.inside(ring)), "press", tap)
				yield* play.expect(labeled("Ben Okafor, Calling…")).toExist()
				yield* play.fire(role("button", { name: "Cancel" }).pipe(Locator.inside(ring)), "press", tap)
				yield* play.expect(ring).toBeAbsent()
				yield* play.expect(role("heading", { name: "Ben Okafor" })).toExist()
			}),
		))

	it("opens Threads from Home, marks one read, and opens one to reply", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("link", { name: "Threads, 2 threads" }), "press", tap)
				yield* play.expect(role("heading", { name: "Threads" })).toExist()
				const platform = Locator.testId("followed-eng-platform-2")
				yield* play.expect(Locator.text("2 new").pipe(Locator.inside(platform))).toExist()
				yield* play.expect(Locator.text("5 earlier replies").pipe(Locator.inside(platform))).toExist()
				yield* play.fire(role("button", { name: "Mark read" }).pipe(Locator.inside(platform)), "press", tap)
				yield* play.expect(Locator.text("2 new").pipe(Locator.inside(platform))).toBeAbsent()
				// Mark all read is the bar's, not a row of its own over the list; it leaves once nothing is new
				yield* play.expect(Locator.testId("bar-read-all")).toExist()
				yield* play.fire(Locator.testId("bar-read-all"), "press", tap)
				yield* play.expect(Locator.text("1 new", { exact: false })).toBeAbsent()
				yield* play.expect(Locator.testId("bar-read-all")).toBeAbsent()
				yield* play.fire(role("link", { name: "Thread in #design-crit, 3 replies" }), "press", tap)
				yield* play.expect(role("heading", { name: "Thread" })).toExist()
				yield* play.expect(Locator.testId("thread-design-crit-2")).toExist()
			}),
		))

	it("switches tabs: DMs lists only people, Activity and You load", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
				yield* play.fire(role("button", { name: "DMs, 3 items" }), "press", tap)
				yield* play.expect(role("heading", { name: "DMs" })).toExist()
				yield* play.expect(role("link", { name: /^channel / })).toHaveCount(0)
				yield* play.fire(role("button", { name: /^Activity/ }), "press", tap)
				yield* play.expect(role("heading", { name: "Activity" })).toExist()
				yield* play.fire(role("button", { name: "You" }), "press", tap)
				yield* play.expect(role("heading", { name: "Maya Chen" })).toExist()
				expect((yield* Router.Router).location().index).toBe(0)
			}),
		))
})

describe("AI chat on a phone", () => {
	const run = on(AiChatRoute, 1, true)
	const tick = (ms: number) => TestClock.adjust(`${ms} millis`)

	it("sends a suggested prompt from an empty chat", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AiChatNative, RouterStack.props(AiChatRoute))
				yield* tick(10)
				yield* play.fire(role("button", { name: "Make a landing page" }), "press", tap)
				yield* play.expect(Locator.text("Make a landing page for a coffee subscription called Morning Ritual")).toExist()
				yield* play.expect(role("heading", { name: "How can I help today?" })).toBeAbsent()
			}),
		))

	it("asks in a new chat and watches the answer stream in", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AiChatNative, RouterStack.props(AiChatRoute))
				yield* tick(10)
				yield* play.expect(role("heading", { name: "New chat" })).toExist()
				yield* play.expect(role("heading", { name: "How can I help today?" })).toExist()

				yield* play.fire(field, "input", { value: "Convert 350°F to Celsius" })
				yield* play.fire(role("button", { name: "Send" }), "press", tap)
				yield* play.expect(Locator.text("Convert 350°F to Celsius")).toExist()
				yield* play.expect(role("button", { name: "Stop" })).toExist()

				// thinking first, then the words arrive a few at a time
				yield* tick(100)
				yield* play.expect(Locator.text("Thinking…")).toExist()
				yield* tick(175)
				yield* play.expect(Locator.text("177 °C.")).toExist()
				yield* play.expect(Locator.text("180 °C", { exact: false })).toBeAbsent()
				yield* play.expect(role("button", { name: "Stop" })).toExist()
				yield* tick(2000)
				yield* play.expect(Locator.text("Most ovens round it to 180 °C.", { exact: false })).toExist()
				yield* play.expect(role("button", { name: "Send" })).toExist()

				// the drawer lists it with the rest
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* tick(100)
				yield* play.expect(role("link", { name: "Convert 350°F to Celsius" })).toExist()
			}),
		))

	it("picks another model and effort for a new chat, and makes the model the default", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AiChatNative, RouterStack.props(AiChatRoute))
				yield* tick(10)
				yield* play.fire(role("button", { name: "Quill 4" }), "press", tap)
				yield* play.fire(role("radio", { name: "Quill 4 Deep" }), "press", tap)
				yield* play.expect(role("button", { name: "Quill 4 Deep" })).toExist()
				yield* play.fire(role("button", { name: "Effort: Medium" }), "press", tap)
				yield* play.fire(role("radio", { name: "High" }), "press", tap)
				yield* play.expect(role("button", { name: "Effort: High" })).toExist()
				// a model that doesn't reason has no effort to pick
				yield* play.fire(role("button", { name: "Quill 4 Deep" }), "press", tap)
				yield* play.fire(role("radio", { name: "Quill 4 Mini" }), "press", tap)
				yield* play.expect(role("button", { name: /^Effort:/u })).toBeAbsent()
				yield* play.fire(role("button", { name: "Quill 4 Mini" }), "press", tap)
				yield* play.fire(role("menuitem", { name: "Use Quill 4 Mini for new chats" }), "press", tap)
				yield* tick(100)
				yield* play.fire(role("button", { name: "Quill 4 Mini" }), "press", tap)
				yield* play.expect(role("menuitem", { name: "Use Quill 4 Mini for new chats" })).toBeAbsent()
			}),
		))

	it("opens a chat from the drawer, and stops an answer midway", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AiChatNative, RouterStack.props(AiChatRoute))
				yield* tick(10)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* play.fire(role("link", { name: "Postgres or SQLite for the admin tool" }), "press", tap)
				yield* tick(10)
				yield* play.expect(role("heading", { name: "Postgres or SQLite for the admin tool" })).toExist()
				expect((yield* Router.Router).location().index).toBe(0)

				yield* play.fire(field, "input", { value: "Convert 350°F to Celsius" })
				yield* play.fire(role("button", { name: "Send" }), "press", tap)
				yield* tick(300)
				yield* play.fire(role("button", { name: "Stop" }), "press", tap)
				yield* tick(2000)
				yield* play.expect(Locator.text("Stopped")).toExist()
				yield* play.expect(role("button", { name: "Send" })).toExist()
			}),
		))

	it("asks again for another answer, and steps between the two", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AiChatNative, RouterStack.props(AiChatRoute))
				yield* tick(10)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* play.fire(role("link", { name: "Postgres or SQLite for the admin tool" }), "press", tap)
				yield* tick(10)
				// the newest answer keeps its actions under it; Try again asks which model
				yield* play.fire(role("button", { name: "Try again" }), "press", tap)
				yield* play.fire(role("menuitem", { name: "Try again" }), "press", tap)
				yield* tick(4000)
				yield* play.expect(Locator.text("2 / 2")).toExist()
				yield* play.fire(role("button", { name: "Previous version" }), "press", tap)
				yield* tick(10)
				yield* play.expect(Locator.text("1 / 2")).toExist()
			}),
		))

	it("rates an answer, and takes the rating back", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AiChatNative, RouterStack.props(AiChatRoute))
				yield* tick(10)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* play.fire(role("link", { name: "Postgres or SQLite for the admin tool" }), "press", tap)
				yield* tick(10)
				const good = Locator.make("good", (root) => Locator.elements(root).filter((n) => String(n.props?.["testID"] ?? "").endsWith("-good")))
				yield* play.fire(good, "press", tap)
				yield* tick(10)
				const rated = Locator.make("rated", (root) => Locator.elements(root).filter((n) => String(n.props?.["testID"] ?? "").endsWith("-good") && (n.props?.["accessibilityState"] as { selected?: boolean } | undefined)?.selected === true))
				yield* play.expect(rated).toExist()
				yield* play.fire(good, "press", tap)
				yield* tick(10)
				yield* play.expect(rated).toBeAbsent()
			}),
		))

	it("renames, pins and deletes the open chat from its menu, and brings it back with Undo", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(AiChatNative, RouterStack.props(AiChatRoute))
				yield* tick(10)
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* play.fire(role("link", { name: "Postgres or SQLite for the admin tool" }), "press", tap)
				yield* tick(10)

				yield* play.fire(role("button", { name: "Chat options" }), "press", tap)
				yield* play.fire(role("menuitem", { name: "Rename" }), "press", tap)
				yield* play.fire(Locator.testId("chat-title"), "input", { value: "Database pick" })
				yield* play.fire(role("button", { name: "Save" }), "press", tap)
				yield* tick(100)
				yield* play.expect(role("heading", { name: "Database pick" })).toExist()

				yield* play.fire(role("button", { name: "Chat options" }), "press", tap)
				yield* play.fire(role("menuitem", { name: "Pin" }), "press", tap)
				yield* tick(100)
				yield* play.fire(role("button", { name: "Chat options" }), "press", tap)
				yield* play.expect(role("menuitem", { name: "Unpin" })).toExist()

				yield* play.fire(role("menuitem", { name: "Delete" }), "press", tap)
				yield* play.fire(role("button", { name: "Delete chat" }), "press", tap)
				yield* tick(100)
				yield* play.expect(role("heading", { name: "New chat" })).toExist()
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* tick(10)
				yield* play.expect(role("link", { name: "Database pick" })).toBeAbsent()

				// the toast's Undo brings it back
				yield* play.fire(role("button", { name: "Undo" }), "press", tap)
				yield* tick(100)
				yield* play.expect(role("link", { name: "Database pick" })).toExist()
			}),
		))
})

// What a phone install brings: nothing from the browser host, through any import.
const HOSTS = [/^effect\/ui\/html/u, /^effect\/ui\/kit/u, /^@stylexjs\//u, /^react-native$/u]
const reach = (entry: string) => {
	const seen = new Set<string>()
	const problems: Array<string> = []
	const visit = (file: string) => {
		if (seen.has(file)) return
		seen.add(file)
		if (file.endsWith(".stylex.ts")) problems.push(relative(root, file))
		const source = readFileSync(file, "utf8").replace(/^import type .*$/gmu, "")
		for (const [, specifier] of source.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/gu)) {
			if (specifier!.startsWith(".")) visit(join(dirname(file), specifier!))
			else if (HOSTS.some((host) => host.test(specifier!))) problems.push(`${relative(root, file)} imports ${specifier}`)
		}
	}
	visit(join(root, entry))
	return problems
}
const root = join(import.meta.dirname, "../..")

describe("chat templates' phone entries", () => {
	it.each(["src/templates/team-chat/native/main.ts", "src/templates/ai-chat/native/main.ts"])("%s reaches no browser host", (entry) => {
		expect(reach(entry)).toEqual([])
	})
})
