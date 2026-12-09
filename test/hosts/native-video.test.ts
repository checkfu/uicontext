import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { Channel } from "../../src/native/Channel.ts"
import { Video } from "../../src/native/Video.ts"
import { role, run } from "./native.ts"

// A video in a message on a phone: its poster and a play mark, then, pressed, the platform's player
// in place with its own controls (play and pause, full screen). An app built without the video view
// opens it in the phone's viewer instead.

const press = { x: 0, y: 0 }
const registry = globalThis as { __nativeComponentRegistry__hasComponent?: (name: string) => boolean }
const withVideoView = () => {
	registry.__nativeComponentRegistry__hasComponent = (name) => name === "RCTVideo"
}
afterEach(() => {
	delete registry.__nativeComponentRegistry__hasComponent
})

const clip = { uri: "https://media.invalid/clip.mp4", poster: "https://media.invalid/clip.jpg", label: "Play clip.mp4" }
const players = (root: Locator.Node) => Locator.elements(root).filter((n) => n.tag === "videoPlayer")

describe("video on native", () => {
	it("shows the poster, then plays in place with the platform's controls", () => {
		withVideoView()
		return run(
			Effect.gen(function* () {
				const play = yield* Play.make(Video, clip)
				yield* play.expect(role("button", { name: "Play clip.mp4" })).toExist()
				expect(players(play.root.container)).toHaveLength(0)
				yield* play.fire(role("button", { name: "Play clip.mp4" }), "press", press)
				const [player] = players(play.root.container)
				expect(player?.props).toMatchObject({ src: { uri: clip.uri, isNetwork: true }, controls: true, paused: false })
				yield* play.expect(role("button", { name: "Play clip.mp4" })).toBeAbsent()
				expect(play.root.emitted).toHaveLength(0)
			}),
		)
	})

	it("says so when the player can't play it, and opens it in the phone's viewer next", () => {
		withVideoView()
		return run(
			Effect.gen(function* () {
				const play = yield* Play.make(Video, clip)
				yield* play.fire(role("button", { name: "Play clip.mp4" }), "press", press)
				// offline, or a file the player can't read: before, a black frame with a pause button stayed
				yield* play.fire(Locator.make("player", (root) => Locator.elements(root).filter((n) => n.tag === "videoPlayer")), "failed", {})
				expect(players(play.root.container)).toHaveLength(0)
				yield* play.expect(Locator.text("Couldn't play this video")).toExist()
				yield* play.fire(role("button", { name: "Play clip.mp4" }), "press", press)
				expect(play.root.emitted).toEqual([{ _tag: "RequestedOpen", uri: clip.uri }])
			}),
		)
	})

	it("asks to open the video in the phone's viewer when the app has no video view", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Video, clip)
				yield* play.fire(role("button", { name: "Play clip.mp4" }), "press", press)
				expect(play.root.emitted).toEqual([{ _tag: "RequestedOpen", uri: clip.uri }])
				expect(players(play.root.container)).toHaveLength(0)
			}),
		))

	it("plays a message's video in place, in its own shape", () => {
		withVideoView()
		return run(
			Effect.gen(function* () {
				const play = yield* Play.make(Channel, {
					label: "#shoot",
					me: "ada",
					messages: [{
						id: "m1", actor: { id: "alan", name: "Alan Turing", kind: "person" }, at: "2026-06-01T10:00:00.000Z", body: "The take",
						attachments: [{ id: "clip", name: "clip.mp4", type: "video/mp4", href: clip.uri, preview: clip.poster, width: 1920, height: 1080 }],
					}],
				})
				yield* play.fire(role("button", { name: "Play clip.mp4" }), "press", press)
				expect(players(play.root.container)[0]?.props).toMatchObject({ src: { uri: clip.uri }, controls: true })
			}),
		)
	})
})
