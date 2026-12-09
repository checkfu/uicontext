import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { ChannelMessage } from "../../src/Channel.core.ts"
import { Channel } from "../../src/native/Channel.ts"
import { run, styleOf } from "./native.ts"

// A long history on a phone: the list draws a screenful, only what it draws is built, and scrolling
// to the top asks once for the page above.

const messages = (n: number): ReadonlyArray<ChannelMessage> =>
	Array.from({ length: n }, (_, i) => ({
		id: `m${i}`,
		actor: { id: i % 3 === 0 ? "ada" : "alan", name: i % 3 === 0 ? "Ada Lovelace" : "Alan Turing", kind: "person" as const },
		at: new Date(Date.UTC(2026, 5, 1) + i * 240_000).toISOString(),
		body: i % 7 === 0 ? "Here's the plan:\n\n1. Dual-write\n2. Backfill\n3. Switch reads" : `Message ${i}, with a few words in it.`,
		...(i % 11 === 0 ? { reactions: [{ emoji: "👍", count: 2, mine: false }] } : {}),
	}))

describe("channel on native at scale", () => {
	it("opens 20,000 messages at the newest, building only the rows it draws", () =>
		run(
			Effect.gen(function* () {
				const started = performance.now()
				const play = yield* Play.make(Channel, { label: "#firehose", messages: messages(20_000), me: "ada" })
				yield* play.expect(Locator.text("Message 19998, with a few words in it.")).toExist()
				// built whole, all 20,000 rows took over five seconds here
				expect(performance.now() - started).toBeLessThan(2_000)
				expect(Locator.elements(play.root.container).filter((n) => typeof n.props?.testID === "string" && n.props.testID.startsWith("message-")).length).toBeLessThan(60)
			}),
		))

	it("asks once for earlier messages at the top, and again for the page after", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Channel, { label: "#firehose", messages: messages(120).slice(60), me: "ada", earlier: true })
				const list = Locator.make("list", (root) => Locator.elements(root).filter((n) => n.tag === "scroll"))
				const at = (y: number) => play.fire(list, "scroll", { x: 0, y, width: 390, height: 600, contentWidth: 390, contentHeight: 4000 })
				const asked = () => play.root.emitted.filter((e) => e._tag === "RequestedEarlier").length
				yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 600 } })
				yield* play.fire(list, "contentSizeChange", { width: 390, height: 4000 })
				yield* at(3400)
				expect(asked()).toBe(0)
				yield* play.fire(list, "scrollBeginDrag", {})
				yield* at(0)
				yield* at(40)
				yield* at(0)
				expect(asked()).toBe(1)
				// the page arrives above: at the top of it, the list asks for the next
				play.root.setProps({ label: "#firehose", messages: messages(120), me: "ada", earlier: true })
				yield* play.expect(list).toExist()
				yield* at(800)
				yield* at(0)
				expect(asked()).toBe(2)
			}),
		))

	it("holds a picture's own shape before it loads, and shows a video's poster to play", () =>
		run(
			Effect.gen(function* () {
				const media: ChannelMessage = {
					id: "p1",
					actor: { id: "ada", name: "Ada Lovelace", kind: "person" },
					at: "2026-06-01T09:00:00Z",
					body: "From the shoot",
					attachments: [
						{ id: "tall", name: "tall.png", type: "image/png", href: "https://media.invalid/tall.png", width: 1200, height: 4800 },
						{ id: "clip", name: "clip.mp4", type: "video/mp4", href: "https://media.invalid/clip.mp4", preview: "https://media.invalid/clip.jpg", width: 1920, height: 1080 },
						{ id: "notes", name: "notes.pdf", type: "application/pdf", href: "https://media.invalid/notes.pdf" },
					],
				}
				const play = yield* Play.make(Channel, { label: "#shoot", messages: [media], me: "ada" })
				yield* play.expect(Locator.testId("media-tall")).toExist()
				expect(styleOf(play.root.get(Locator.testId("media-tall")))).toMatchObject({ aspectRatio: 0.25, width: 65 })
				expect(styleOf(play.root.get(Locator.testId("media-clip")))).toMatchObject({ aspectRatio: 1920 / 1080, width: 280 })
				yield* play.expect(Locator.text("📎 notes.pdf")).toExist()
			}),
		))

	it("asks once for later messages at the end of a window, and doesn't follow it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Channel, { label: "#firehose", messages: messages(120).slice(0, 60), me: "ada", later: true, focus: "m30" })
				const list = Locator.make("list", (root) => Locator.elements(root).filter((n) => n.tag === "scroll"))
				const at = (y: number) => play.fire(list, "scroll", { x: 0, y, width: 390, height: 600, contentWidth: 390, contentHeight: 4000 })
				const asked = () => play.root.emitted.filter((e) => e._tag === "RequestedLater").length
				yield* play.fire(list, "layout", { layout: { x: 0, y: 0, width: 390, height: 600 } })
				yield* play.fire(list, "contentSizeChange", { width: 390, height: 4000 })
				yield* at(1000)
				expect(asked()).toBe(0)
				yield* at(3400)
				yield* at(3390)
				yield* at(3400)
				expect(asked()).toBe(1)
				play.root.setProps({ label: "#firehose", messages: messages(120), me: "ada", later: true, focus: "m30" })
				yield* play.expect(list).toExist()
				yield* at(3000)
				yield* at(3400)
				expect(asked()).toBe(2)
			}),
		))
})
