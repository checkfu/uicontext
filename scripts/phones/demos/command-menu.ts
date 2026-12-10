import type { CommandItem } from "../../../src/CommandMenu.core.ts"
import { CommandMenu } from "../../../src/native/CommandMenu.ts"
import { padded, press } from "../demo.ts"

// the open issue's commands lead the sheet, though the list puts them last
const focus = "PAY-31 Refund charges twice"
const commands: ReadonlyArray<CommandItem> = [
	{ id: "new", label: "New issue", group: "Issues", shortcut: ["C"] },
	{ id: "go-inbox", label: "Go to inbox", group: "Navigation" },
	{ id: "go-settings", label: "Go to settings", group: "Navigation" },
	{ id: "status", label: "Change status…", group: focus },
	{ id: "assign", label: "Assign to…", group: focus },
	{ id: "archive", label: "Archive", group: focus, disabled: "Only admins" },
]

export default padded((h) => CommandMenu(h, { props: { commands, focusGroup: focus, trigger: "Search" } }), press("Search"))
