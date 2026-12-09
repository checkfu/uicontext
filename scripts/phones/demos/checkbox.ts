import { Checkbox } from "../../../src/native/Checkbox.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => Checkbox(h, { label: "Remember me", checked: s.get("remember", true), onToggle: s.set("remember") }),
	(h, s) => Checkbox(h, { label: "Send a copy to my email", checked: s.get("copy", false), onToggle: s.set("copy") }),
)
