import { Button } from "../../../src/native/Button.ts"
import { Dialog } from "../../../src/native/Dialog.ts"
import { TextField } from "../../../src/native/TextField.ts"
import { screen } from "../demo.ts"

export default screen(
	(h, s) => h.text.children(s.get("name", "Website")),
	(h, s) => Button(h, { label: "Rename", onPress: s.to("open", true) }),
	(h, s) => Dialog(h, {
		open: s.get("open", true),
		title: "Rename project",
		description: "Everyone sees the new name.",
		onOpenChange: s.set("open"),
		children: [TextField(h, { label: "Name", value: s.get("draft", "Website"), onChange: s.set("draft") })],
		footer: [Button(h, { label: "Cancel", onPress: s.to("open", false) }), Button(h, { label: "Save", tone: "accent", onPress: s.put({ name: s.get("draft", "Website"), open: false }) })],
	}),
)
