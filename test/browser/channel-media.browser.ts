import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import type { Actor } from "../../src/domain/Actor.ts"
import { Channel, type ChannelMessage } from "../../src/Channel.ts"
import { find, mount } from "./harness.ts"

// Pictures and videos of known size hold their space before they load, in their own shape, and a
// video plays in place from its poster.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }

// never answers, so nothing loads while the test measures
const pending = "https://media.invalid/never"

const message: ChannelMessage = {
	id: "m1",
	actor: ada,
	at: "2026-12-01T09:00:00Z",
	body: "From the shoot",
	attachments: [
		{ id: "tall", name: "tall.png", type: "image/png", href: `${pending}/tall.png`, width: 1200, height: 4800 },
		{ id: "wide", name: "wide.png", type: "image/png", href: `${pending}/wide.png`, width: 8000, height: 6000 },
		{ id: "clip", name: "clip.mp4", type: "video/mp4", href: `${pending}/clip.mp4`, preview: `${pending}/clip.jpg`, width: 1920, height: 1080 },
	],
}

const Host = Html.component({ name: "ChannelMediaHost", props: Schema.Struct({}), model: Schema.Struct({}), message: UiSchema.TaggedEnum({ None: {} }) }).make({
	init: () => ({}),
	update: { None: ($) => $.model },
	view: (h) =>
		Channel(h, {
			props: { label: "#shoot", agentId: "channel-media-test", messages: [message], me: ada.id, now: "2026-12-01T12:00:00Z", timeZone: "UTC", maxHeight: 900 },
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

it("keeps a picture's and a video's own shape before they load, and plays the video in place", async () => {
	const mounted = mount(Host, {}, { height: 1000 })
	dispose = mounted.dispose
	const tall = await find<HTMLImageElement>(mounted.root, 'img[src$="tall.png"]')
	const wide = await find<HTMLImageElement>(mounted.root, 'img[src$="wide.png"]')
	const video = await find<HTMLVideoElement>(mounted.root, "video")
	const box = (el: Element) => el.getBoundingClientRect()
	// 1:4, at most 260 tall (less its frame's hairlines); 4:3 as wide as its frame allows
	expect(box(tall).height).toBeGreaterThan(245)
	expect(box(tall).height).toBeLessThanOrEqual(260)
	expect(box(tall).height / box(tall).width).toBeCloseTo(4, 1)
	expect(box(wide).width / box(wide).height).toBeCloseTo(4 / 3, 1)
	expect(box(video).width / box(video).height).toBeCloseTo(16 / 9, 1)
	expect(video.controls).toBe(true)
	expect(video.poster).toContain("clip.jpg")
	expect(video.getAttribute("playsinline")).toBe("")
})
