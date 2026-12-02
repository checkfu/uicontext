import type { Html } from "@effect/ui/html"
import { MenuPreview } from "../../../../src/Menu.ts"

// The issue menu as it looks open, drawn at rest under its button.

export const IssueActionsStill = <M>(h: Html.H<M>) =>
	MenuPreview(h, {
		highlighted: "duplicate",
		entries: [
			{ _tag: "Item", value: "rename", label: "Rename", shortcut: "r" },
			{ _tag: "Item", value: "duplicate", label: "Duplicate", shortcut: "mod+d" },
			{ _tag: "Item", value: "copy-link", label: "Copy link", shortcut: "mod+shift+c" },
			{ _tag: "Submenu", value: "move", label: "Move to", entries: [] },
			{ _tag: "Separator" },
			{ _tag: "Checkbox", value: "pinned", label: "Pinned", checked: true },
			{ _tag: "Checkbox", value: "subscribed", label: "Subscribed", checked: false },
			{ _tag: "Item", value: "archive", label: "Archive", disabled: true },
			{ _tag: "Separator" },
			{ _tag: "Item", value: "delete", label: "Delete", tone: "danger", shortcut: "mod+backspace" },
		],
	})
