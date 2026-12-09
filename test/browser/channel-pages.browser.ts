import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { Channel, type ChannelMessage } from "../../src/Channel.ts"
import { mount, until } from "./harness.ts"

// Scrolling back through a long history draws a few screens at a time, a screen ahead: small enough
// to draw without a hitch.

const messages: ReadonlyArray<ChannelMessage> = Array.from({ length: 3000 }, (_, i) => ({
	id: `m${i}`,
	actor: { id: i % 2 === 0 ? "ada" : "alan", name: i % 2 === 0 ? "Ada Lovelace" : "Alan Turing", kind: "person" as const },
	at: new Date(Date.UTC(2026, 10, 1) + i * 600_000).toISOString(),
	body: `Message ${i}, with a few words in it.`,
}))

const Host = Html.component({ name: "ChannelPagesHost", props: Schema.Struct({}), model: Schema.Struct({}), message: UiSchema.TaggedEnum({ None: {} }) }).make({
	init: () => ({}),
	update: { None: ($) => $.model },
	view: (h) =>
		Channel(h, {
			props: { label: "#firehose", agentId: "channel-pages-test", messages, me: "ada", now: "2026-12-01T12:00:00Z", timeZone: "UTC", maxHeight: 600 },
			onEmit: {
				RequestedEdit: () => undefined, FinishedEditRequest: () => undefined, RequestedReaction: () => undefined, RequestedOpenThread: () => undefined,
				RequestedDismiss: () => undefined, RequestedAction: () => undefined, RequestedSave: () => undefined,
				RequestedDelete: () => undefined, RequestedRetry: () => undefined, RequestedMarkUnread: () => undefined,
				RequestedPin: () => undefined, RequestedCopyLink: () => undefined, RequestedForward: () => undefined,
			},
		}),
})

let dispose = async () => {}
afterEach(() => dispose())

it("draws 40 more messages as the reader nears the top", async () => {
	const mounted = mount(Host, {}, { height: 700 })
	dispose = mounted.dispose
	const rows = () => mounted.root.querySelectorAll("li[data-anchor]")
	await until(() => rows().length === 100, "the newest page draws")
	const viewport = mounted.root.querySelector<HTMLElement>('[role="region"]')!
	await until(() => viewport.scrollTop > 0, "it opens at the newest")
	const reading = rows()[1] as HTMLElement
	viewport.dispatchEvent(new WheelEvent("wheel", { deltaY: -100 }))
	viewport.scrollTop = reading.offsetTop - 50
	await until(() => rows().length > 100, "a page draws above")
	// 40 more, not another 100: a page of 100 took 100-150 ms to draw, a hitch mid-scroll
	expect(rows().length).toBe(140)
})
