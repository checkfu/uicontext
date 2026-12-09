import { Call } from "../../../src/native/Call.ts"
import { padded } from "../demo.ts"

export default padded((h) => Call(h, {
	props: {
		layout: "stage", title: "#design-crit", noun: "huddle",
		participants: [
			{ id: "mira", name: "Mira Patel", speaking: true },
			{ id: "dana", name: "Dana Ruiz", muted: true },
			{ id: "ben", name: "Ben Okafor" },
			{ id: "maya", name: "Maya Chen" },
		],
		muted: false, video: false, sharing: false, startedAt: "2026-12-07T09:00:00Z", now: "2026-12-07T09:12:30Z", chat: 3,
	},
}))
