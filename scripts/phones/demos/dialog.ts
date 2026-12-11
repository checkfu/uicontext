import { Button } from "../../../src/native/Button.ts"
import { CreateDialog } from "../../../src/native/Dialog.ts"
import { screen } from "../demo.ts"

// a create dialog as a composer: the sheet waits for a title
export default screen(
	(h, s) => h.text.children(s.get("made", "Nothing filed yet.")),
	(h, s) => Button(h, { label: "New issue", onPress: s.to("open", true) }),
	(h, s) => CreateDialog(h, {
		open: s.get("open", true),
		onOpenChange: s.set("open"),
		label: "New issue",
		title: s.get("title", "Offline mode for the field app"),
		titlePlaceholder: "Issue title",
		onTitle: s.set("title"),
		description: s.get("text", ""),
		onDescription: s.set("text"),
		chips: [Button(h, { label: "Backlog", size: "sm" }), Button(h, { label: "Priority", size: "sm" })],
		submitLabel: "Create issue",
		onSubmit: s.put({ made: `Filed “${s.get("title", "")}”.`, open: false, title: "" }),
	}),
)
