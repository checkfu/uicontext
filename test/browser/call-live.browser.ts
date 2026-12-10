import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it, vi } from "vitest"
import { Call, CallLayout } from "../../src/Call.ts"
import { find, mount, until } from "./harness.ts"

// A live call plays the reader's real camera in their tile and their real screen in the screen tile:
// the browser is asked once, a tile that moves keeps the stream, turning it off stops it, and a refusal
// or a share ended from the browser's bar turns the control off.

const Device = Schema.Literals(["camera", "screen"])

const Model = Schema.Struct({ video: Schema.Boolean, sharing: Schema.Boolean, layout: CallLayout, problem: Schema.NullOr(Schema.String), stopped: Schema.Number })
const Message = UiSchema.TaggedEnum({
	Video: { on: Schema.Boolean },
	Share: { on: Schema.Boolean },
	Layout: { layout: CallLayout },
	Stopped: { device: Device, reason: Schema.optional(Schema.String) },
	Dismiss: {},
})

const Host = Html.component({ name: "CallLiveHost", props: Schema.Struct({}), model: Model, message: Message }).make({
	init: () => ({ video: false, sharing: false, layout: "stage" as const, problem: null, stopped: 0 }),
	update: {
		Video: ($, { on }) => $.evolve({ video: on, problem: null }),
		Share: ($, { on }) => $.evolve({ sharing: on, problem: null }),
		Layout: ($, { layout }) => $.evolve({ layout }),
		Stopped: ($, { device, reason }) => $.evolve({ ...(device === "camera" ? { video: false } : { sharing: false }), problem: reason ?? null, stopped: (n) => n + 1 }),
		Dismiss: ($) => $.evolve({ problem: null }),
	},
	view: (h, model) =>
		h.div.children(
			h.div.attrs({ "data-stopped": String(model.stopped) }),
			Call(h, {
				props: {
					layout: model.layout, title: "#design-crit", me: "ada", live: true,
					participants: [{ id: "ada", name: "Ada Lovelace", video: model.video, sharing: model.sharing }, { id: "bo", name: "Bo Chen" }],
					muted: false, video: model.video, sharing: model.sharing, startedAt: "2026-12-01T09:00:00Z", now: "2026-12-01T09:05:00Z",
					...(model.problem === null ? {} : { problem: model.problem }), agentId: "call-live-test",
				},
				onEmit: {
					RequestedVideo: ({ on }) => Message.Video({ on }),
					RequestedShare: ({ on }) => Message.Share({ on }),
					RequestedLayout: ({ layout }) => Message.Layout({ layout }),
					RequestedDismissProblem: () => Message.Dismiss(),
					MediaStopped: ({ device, reason }) => Message.Stopped({ device, ...(reason === undefined ? {} : { reason }) }),
					RequestedMute: () => undefined, RequestedLeave: () => undefined, RequestedInvite: () => undefined, RequestedChat: () => undefined,
				},
			}),
		),
})

// a moving picture with no camera behind it
const fakeStream = () => {
	const canvas = document.createElement("canvas")
	canvas.width = 64
	canvas.height = 36
	canvas.getContext("2d")!.fillRect(0, 0, 64, 36)
	return canvas.captureStream(5)
}

const asks = { camera: 0, screen: 0 }
const streams: Array<MediaStream> = []
let refuse: string | null = null

const stub = () => {
	asks.camera = 0
	asks.screen = 0
	streams.length = 0
	refuse = null
	const answer = (device: "camera" | "screen") => async () => {
		asks[device] += 1
		if (refuse !== null) throw new DOMException("refused", refuse)
		const stream = fakeStream()
		streams.push(stream)
		return stream
	}
	vi.spyOn(navigator.mediaDevices, "getUserMedia").mockImplementation(answer("camera"))
	vi.spyOn(navigator.mediaDevices, "getDisplayMedia").mockImplementation(answer("screen"))
}

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	// a stream outlives its last tile for a moment, in case the tile is only moving
	await until(() => streams.every((s) => s.getTracks().every((t) => t.readyState === "ended")), "every stream stops")
	vi.restoreAllMocks()
})

const press = (root: HTMLElement, label: string) => find<HTMLButtonElement>(root, `button[aria-label="${label}"]`).then((b) => b.click())

it("plays the reader's camera and screen, keeps them when the call docks, and stops them when turned off", async () => {
	stub()
	const mounted = mount(Host, {}, { height: 700 })
	dispose = mounted.dispose
	const root = mounted.root
	await press(root, "Turn on camera")
	await press(root, "Share your screen")
	const tile = await find(root, 'li[aria-label="Ada Lovelace"] video')
	const screen = await find(root, 'li[aria-label="Ada Lovelace’s screen"] video')
	await until(() => (tile as HTMLVideoElement).srcObject !== null && (screen as HTMLVideoElement).srcObject !== null, "both play")
	expect(asks).toEqual({ camera: 1, screen: 1 })

	// docked into the bar: the face and a small screen keep playing, with no second ask
	await press(root, "Dock the call")
	const face = await find<HTMLVideoElement>(root, "section ul video")
	await until(() => face.srcObject !== null, "the face plays in the bar")
	expect(root.querySelector('[role="img"][aria-label="Your screen"] video')).not.toBeNull()
	expect(asks).toEqual({ camera: 1, screen: 1 })

	// off: the camera stops
	await press(root, "Turn off camera")
	await until(() => streams[0]!.getVideoTracks()[0]!.readyState === "ended", "the camera stops")
	expect(streams[1]!.getVideoTracks()[0]!.readyState).toBe("live")
})

it("turns sharing off when the reader stops it from the browser's bar, and says why a camera was refused", async () => {
	stub()
	const mounted = mount(Host, {}, { height: 700 })
	dispose = mounted.dispose
	const root = mounted.root
	await press(root, "Share your screen")
	await until(() => streams.length === 1, "the screen is shared")
	await find(root, 'li[aria-label="Ada Lovelace’s screen"] video')
	// as the browser does when its bar stops a share: the track ends, then says so
	const shared = streams[0]!.getVideoTracks()[0]!
	shared.stop()
	shared.dispatchEvent(new Event("ended"))
	await until(() => root.querySelector('[data-stopped="1"]') !== null, "sharing stops")
	expect(root.querySelector('button[aria-label="Share your screen"]')).not.toBeNull()
	expect(root.querySelector('[role="alert"]')).toBeNull()

	refuse = "NotAllowedError"
	await press(root, "Turn on camera")
	const alert = await find(root, '[role="alert"]')
	expect(alert.textContent).toContain("The browser blocked the camera")
	expect(root.querySelector('button[aria-label="Turn on camera"]')).not.toBeNull()
})
