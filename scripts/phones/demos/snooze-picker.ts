import { SnoozePicker } from "../../../src/native/SnoozePicker.ts"
import { padded } from "../demo.ts"

export default padded((h, s) =>
	SnoozePicker(h, {
		now: "2026-12-09T22:10",
		subject: "LAB-151 · Export drops the last row",
		text: s.get("text", ""),
		onText: s.set("text"),
		onChange: s.set("until"),
	}))
