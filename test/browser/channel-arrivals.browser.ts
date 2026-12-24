import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import type { Actor } from "../../src/domain/Actor.ts"
import { Channel, ChannelMessage } from "../../src/Channel.ts"
import { find, mount, until } from "./harness.ts"

// A message that arrives while the reader is at the bottom rises into place; the ones drawn when the
// channel opened don't move.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const ben: Actor = { id: "ben", name: "Ben Okafor", kind: "person" }

const Message = UiSchema.TaggedEnum({ Posted: {} })

const Host = Html.component({
	name: "ChannelArrivalsHost",
	props: Schema.Struct({}),
	model: Schema.Struct({ messages: Schema.Array(ChannelMessage) }),
	message: Message,
}).make({
	init: () => ({
		messages: [
			{ id: "c1", actor: ada, at: "2026-12-01T09:00:00Z", body: "Can someone look at the checkout errors?" },
			{ id: "c2", actor: ben, at: "2026-12-01T09:05:00Z", body: "On it." },
		],
	}),
	update: {
		Posted: ($) => $.evolve({ messages: (all) => [...all, { id: "c3", actor: ben, at: "2026-12-01T09:30:00Z", body: "Found it: the retry runs twice." }] }),
	},
	view: (h, model) =>
		h.div.children(
			Channel(h, {
				props: { label: "#payments", agentId: "channel-arrivals-test", messages: model.messages, me: ada.id, now: "2026-12-01T12:00:00Z", timeZone: "UTC", maxHeight: 400 },
				onEmit: {
					RequestedEdit: () => undefined, FinishedEditRequest: () => undefined, RequestedReaction: () => undefined, RequestedOpenThread: () => undefined,
					RequestedDismiss: () => undefined, RequestedAction: () => undefined, RequestedSave: () => undefined,
					RequestedDelete: () => undefined, RequestedRetry: () => undefined, RequestedMarkUnread: () => undefined,
					RequestedPin: () => undefined, RequestedCopyLink: () => undefined, RequestedForward: () => undefined,
				},
			}),
			h.button.attrs({ type: "button", "data-post": "" }).on("click", Message.Posted()).children("Post"),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

it("lets a new message rise into place and leaves the others still", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const root = mounted.root
	await until(() => root.querySelectorAll("[data-anchor]").length === 2, "two messages")
	// a row under the pointer also fades its background, which is no movement
	const moving = () => [...root.querySelectorAll<HTMLElement>("[data-anchor]")].filter((row) => row.getAnimations().some((a) => !(a instanceof CSSTransition))).map((row) => row.textContent ?? "")
	expect(moving()).toEqual([])
	;(await find(root, "[data-post]")).click()
	await until(() => root.querySelectorAll("[data-anchor]").length === 3, "the new message")
	const animated = moving()
	expect(animated).toHaveLength(1)
	expect(animated[0]).toContain("retry runs twice")
})
