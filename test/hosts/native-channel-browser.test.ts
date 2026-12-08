import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { ChannelBrowserEvents, type ChannelBrowserProps } from "../../src/ChannelBrowser.core.ts"
import { ChannelBrowser } from "../../src/native/ChannelBrowser.ts"
import { role, run } from "./native.ts"

// The channel browser on a phone: the browser's core (../../src/ChannelBrowser.core.ts), by touch.

const press = { x: 0, y: 0 }

const props: ChannelBrowserProps = {
	id: "browse",
	can: ["join", "leave", "create"],
	channels: [
		{ id: "general", name: "general", members: 58, joined: true, stays: "Everyone is in #general." },
		{ id: "data", name: "data-science", topic: "Models", members: 19, joined: false },
	],
}

describe("channel browser on native", () => {
	it("searches, joins, opens a channel, and asks for a new one", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(ChannelBrowser, props)
				yield* play.fire(role("button", { name: "Join" }), "press", press)
				yield* play.expect(role("button", { name: "Join" })).toBeAbsent()
				yield* play.fire(Locator.testId("channel-general"), "press", press)
				yield* play.fire(Locator.testId("channel-browser-browse-search"), "input", { value: "launch" })
				yield* play.expect(Locator.text("No channels match “launch”.")).toExist()
				yield* play.fire(role("button", { name: "Create #launch" }), "press", press)
				expect(play.root.emitted).toEqual([
					ChannelBrowserEvents.RequestedJoin({ request: "browse:join:1", channel: "data" }),
					ChannelBrowserEvents.RequestedOpen({ channel: "general" }),
					ChannelBrowserEvents.RequestedCreate({ name: "launch" }),
				])
			}),
		))
})
