import { ModePicker } from "../../../src/native/ModePicker.ts"
import { padded, press } from "../demo.ts"

export default padded((h, s) => ModePicker(h, {
	modes: [{ id: "work", label: "Work", description: "Does the task in your apps and hands back a file" }, { id: "ask", label: "Ask", description: "Answers from what it can read; changes nothing" }],
	value: s.get("mode", "work"),
	onChange: s.set("mode"),
}), press("Work"))
