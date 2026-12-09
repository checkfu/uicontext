import { Button } from "../../../src/native/Button.ts"
import { Sheet } from "../../../src/native/Sheet.ts"
import { Switch } from "../../../src/native/Switch.ts"
import { TextField } from "../../../src/native/TextField.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => Button(h, { label: "Filters", onPress: s.to("open", true) }),
	(h, s) => Sheet(h, {
		open: s.get("open", true),
		title: "Filters",
		description: "Narrow the list to what matters now.",
		onOpenChange: s.set("open"),
		children: [TextField(h, { label: "Search", value: s.get("search", ""), placeholder: "Title or ID", onChange: s.set("search") }), Switch(h, { checked: s.get("mine", true), label: "Only mine", onToggle: s.set("mine") })],
		footer: [Button(h, { label: "Reset", onPress: s.to("mine", true) }), Button(h, { label: "Apply", tone: "accent", onPress: s.to("open", false) })],
	}),
)
