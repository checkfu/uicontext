import { describe, expect, it } from "vitest"
import { ringActions, ringLine, ringTone } from "../src/CallRing.core.ts"

describe("call ring", () => {
	it("says where a call stands, from either side", () => {
		expect(ringLine({ direction: "outgoing", video: false, status: "ringing" })).toBe("Calling…")
		expect(ringLine({ direction: "outgoing", video: true, status: "ringing" })).toBe("Video calling…")
		expect(ringLine({ direction: "incoming", video: true, status: "ringing" })).toBe("Incoming video call")
		expect(ringLine({ direction: "outgoing", video: false, status: "missed" })).toBe("No answer")
		expect(ringLine({ direction: "incoming", video: false, status: "missed" })).toBe("Missed call")
		expect(ringLine({ direction: "outgoing", video: false, status: "busy" })).toBe("In another call")
		expect(ringLine({ direction: "outgoing", video: false, status: "failed", reason: "Your microphone is blocked." })).toBe("Your microphone is blocked.")
		expect(ringLine({ direction: "outgoing", video: false, status: "failed" })).toBe("Couldn’t connect")
		expect(ringLine({ direction: "incoming", video: true, status: "ringing" }, (key) => `[${key}]`)).toBe("[callRing.incomingVideoCall]")
	})

	it("offers the buttons that fit: cancel a ring, answer one, or call again after", () => {
		expect(ringActions({ direction: "outgoing", video: false, status: "ringing" })).toEqual(["cancel"])
		expect(ringActions({ direction: "incoming", video: false, status: "ringing" })).toEqual(["decline", "accept"])
		expect(ringActions({ direction: "incoming", video: true, status: "ringing" })).toEqual(["decline", "accept", "accept-video"])
		expect(ringActions({ direction: "outgoing", video: false, status: "declined" })).toEqual(["dismiss", "message", "call-again"])
		expect(ringActions({ direction: "incoming", video: false, status: "missed" })).toEqual(["dismiss", "call-again"])
		// a video call that couldn't start can go ahead as a voice call
		expect(ringActions({ direction: "outgoing", video: true, status: "failed" })).toEqual(["dismiss", "call-again", "call-audio"])
	})
	it("gives a failed video call one green button: going ahead without video", () => {
		const failed = ringActions({ direction: "outgoing", video: true, status: "failed" })
		expect(failed.map((a) => ringTone(a, failed))).toEqual(["plain", "plain", "success"])
		const declined = ringActions({ direction: "outgoing", video: false, status: "declined" })
		expect(declined.map((a) => ringTone(a, declined))).toEqual(["plain", "plain", "success"])
		const incoming = ringActions({ direction: "incoming", video: true, status: "ringing" })
		expect(incoming.map((a) => ringTone(a, incoming))).toEqual(["danger", "success", "success"])
	})
})
