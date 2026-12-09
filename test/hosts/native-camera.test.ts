import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { askCamera } from "../../src/native/Camera.ts"
import { Call } from "../../src/native/Call.ts"
import { role, run } from "./native.ts"

// The reader's own camera in a call on a phone: an app built with the camera view shows it, live, in
// their tile while the camera is on, asks the system as it turns on, and turns it off saying why
// when the system says no or the camera won't start. Without the view, faces stay faces.

const press = { x: 0, y: 0 }
const host = globalThis as { __nativeComponentRegistry__hasComponent?: (name: string) => boolean; expo?: unknown }
const withCamera = (granted: boolean | null = true) => {
	host.__nativeComponentRegistry__hasComponent = (name) => name === "ViewManagerAdapter_ExpoCamera"
	if (granted !== null) host.expo = { modules: { ExpoCamera: { requestCameraPermissionsAsync: () => Promise.resolve({ granted, canAskAgain: false }) } } }
}
afterEach(() => {
	delete host.__nativeComponentRegistry__hasComponent
	delete host.expo
})

const people = [{ id: "maya", name: "Maya Chen" }, { id: "ben", name: "Ben Okafor" }]
const call = { layout: "stage" as const, title: "#design-crit", noun: "huddle", now: "2026-12-09T10:04:00Z", startedAt: "2026-12-09T10:00:00Z", participants: people, muted: false, sharing: false, me: "maya", live: true }
const cameras = (root: Locator.Node) => Locator.elements(root).filter((n) => n.tag === "cameraPreview")

describe("the reader's camera in a call on native", () => {
	it("shows the front camera, mirrored, in the reader's tile alone", () => {
		withCamera()
		return run(Effect.gen(function* () {
			const play = yield* Play.make(Call, { ...call, video: true })
			const [camera, ...more] = cameras(play.root.container)
			expect(more).toHaveLength(0)
			expect(camera?.props).toMatchObject({ facing: "front", mirror: true, active: true })
		}))
	})

	it("keeps faces while the camera is off, and in an app built without the camera view", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Call, { ...call, video: true })
			expect(cameras(play.root.container)).toHaveLength(0)
			withCamera()
			const off = yield* Play.make(Call, { ...call, video: false })
			expect(cameras(off.root.container)).toHaveLength(0)
		})))

	it("turns the camera off, saying why, when it won't start", () => {
		withCamera()
		return run(Effect.gen(function* () {
			const play = yield* Play.make(Call, { ...call, video: true })
			yield* play.fire(Locator.make("camera", (root) => Locator.elements(root).filter((n) => n.tag === "cameraPreview")), "failed", { message: "busy" })
			expect(play.root.emitted).toEqual([{ _tag: "MediaStopped", device: "camera", reason: "The camera didn’t start. Try again." }])
		}))
	})

	it("asks the system as the camera turns on, and turns it off when the answer is no", () => {
		withCamera(false)
		return run(Effect.gen(function* () {
			const play = yield* Play.make(Call, { ...call, video: false })
			yield* play.fire(role("button", { name: "Turn on camera" }), "press", press)
			yield* Effect.promise(() => new Promise((done) => setTimeout(done, 20)))
			expect(play.root.emitted).toEqual([
				{ _tag: "RequestedVideo", on: true },
				{ _tag: "MediaStopped", device: "camera", reason: "Camera access is off for this app. Turn it on in Settings, then try again." },
			])
		}))
	})

	it("answers what the system says, and 'missing' without the camera module", async () => {
		expect(await Effect.runPromise(askCamera)).toBe("missing")
		withCamera(true)
		expect(await Effect.runPromise(askCamera)).toBe("granted")
		withCamera(false)
		expect(await Effect.runPromise(askCamera)).toBe("blocked")
	})
})
