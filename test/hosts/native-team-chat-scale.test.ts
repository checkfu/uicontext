import { type Route, Router } from "effect/ui"
import * as NativeRouter from "@effect/ui-native/NativeRouter"
import { TestDevice } from "@effect/ui-native/testing"
import * as RouterStack from "effect/ui/RouterStack"
import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, Layer, type Scope } from "effect"
import { describe, expect, it, vi } from "vitest"
import { GroupedSection } from "../../src/native/GroupedList.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import { TeamChatNative } from "../../src/templates/team-chat/native/App.ts"
import { TeamChatRoute } from "../../src/templates/team-chat/routes.ts"
import { ChatFixture } from "../../src/templates/team-chat/services/Chat.ts"

// the details sheet's sections, spied on to see when the screen builds "Add people"
vi.mock("../../src/native/GroupedList.ts", async (original) => {
	const actual = await original<typeof import("../../src/native/GroupedList.ts")>()
	return { ...actual, GroupedSection: vi.fn(actual.GroupedSection) }
})

const builtAddPeople = () => vi.mocked(GroupedSection).mock.calls.some(([, options]) => options.title === "Add people")

// The team chat on a phone with the huge sample: 500 channels and 300 DMs in the sidebar, and
// #firehose with 50,000 messages. A screen builds what it shows, not the whole workspace.

type Env = Scope.Scope | TestHost.TestHost | Router.Services | TestDevice.TestDevice

const huge = (routes: Route.AnyUnion) => <A, E>(effect: Effect.Effect<A, E, unknown>) =>
	(effect as Effect.Effect<A, E, Env>).pipe(
		Effect.scoped,
		Effect.provide(
			Layer.mergeAll(NativeRouter.layer({ routes }), Layer.succeed(SampleLatency, 0), Layer.succeed(ChatFixture, "huge")).pipe(
				Layer.provideMerge(Layer.mergeAll(TestHost.layer(), TestDevice.layer("ios"))),
			),
		),
		Effect.runPromise,
	)

/** Channel rows drawn: "channel team-12", "private channel team-1, unread". */
const channelRows = (play: { readonly root: { readonly container: Parameters<typeof Locator.elements>[0] } }) =>
	Locator.elements(play.root.container).filter((n) => n.props?.["role"] === "link" && /^(private )?channel /u.test(String(n.props?.["accessibilityLabel"] ?? ""))).length

describe("team chat on a phone at scale", () => {
	it("builds a screenful of the 800 conversations in the sidebar, not all of them", () =>
		huge(TeamChatRoute)(Effect.gen(function* () {
			const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
			yield* play.expect(Locator.text("firehose")).toExist()
			// drawn whole, the sidebar built 520 channel rows and 300 DMs
			expect(channelRows(play)).toBeLessThan(60)
		})))

	it("builds a channel's details, with its 300 people to add, only while they're open", () =>
		huge(TeamChatRoute)(Effect.gen(function* () {
			const play = yield* Play.make(TeamChatNative, RouterStack.props(TeamChatRoute))
			const firehose = Locator.make("firehose", (root) => Locator.elements(root).filter((n) => String(n.props?.["accessibilityLabel"] ?? "").startsWith("channel firehose")))
			yield* play.fire(firehose, "press", { x: 0, y: 0 })
			yield* play.expect(Locator.testId("channel-details")).toExist()
			for (const value of ["S", "Sh", "Shi"]) yield* play.fire(Locator.testId("composer-field"), "input", { value })
			// built closed, on every keystroke and every message the crowd posted
			expect(builtAddPeople()).toBe(false)
			yield* play.fire(Locator.testId("channel-details"), "press", { x: 0, y: 0 })
			yield* play.expect(Locator.text("Add people")).toExist()
			expect(builtAddPeople()).toBe(true)
		})))
})
