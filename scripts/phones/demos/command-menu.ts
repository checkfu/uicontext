import type { CommandItem } from "../../../src/CommandMenu.core.ts"
import { CommandMenu } from "../../../src/native/CommandMenu.ts"
import { padded, press } from "../demo.ts"

const commands: ReadonlyArray<CommandItem> = [
	{ id: "new", label: "New issue", group: "Issue", shortcut: ["C"] },
	{ id: "status", label: "Change status…", group: "Issue" },
	{ id: "assign", label: "Assign to…", group: "Issue" },
	{ id: "archive", label: "Archive", group: "Issue", disabled: "Only admins" },
	{ id: "go-inbox", label: "Go to inbox", group: "Navigation" },
	{ id: "go-settings", label: "Go to settings", group: "Navigation" },
]

export default padded((h) => CommandMenu(h, { props: { commands, trigger: "Search" } }), press("Search"))
