import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type ShortcutCommand, ShortcutEditor, ShortcutValue } from "../../../../src/ShortcutEditor.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 36rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

export const commands: ReadonlyArray<ShortcutCommand> = [
	{ id: "search", label: "Search", group: "General", default: "mod+k" },
	{ id: "palette", label: "Command menu", group: "General", default: "mod+shift+p" },
	{ id: "settings", label: "Open settings", group: "General", default: "mod+," },
	{ id: "inbox", label: "Go to inbox", group: "Navigation", default: "alt+1" },
	{ id: "my-issues", label: "Go to my issues", group: "Navigation", default: "alt+2" },
	{ id: "back", label: "Back", group: "Navigation", default: "mod+[" },
	{ id: "new", label: "New issue", group: "Issues", default: "mod+alt+n" },
	{ id: "assign", label: "Assign to me", group: "Issues", default: "mod+shift+i" },
	{ id: "label", label: "Add a label", group: "Issues", default: null },
	{ id: "copy-link", label: "Copy link", group: "Issues", default: "mod+shift+c" },
]

const Message = UiSchema.TaggedEnum({ Saved: { value: ShortcutValue } })

export const KeyboardSettings = Html.component({
	name: "KeyboardSettings",
	model: Schema.Struct({ said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ said: "" }),
	update: {
		Saved: ($, { value }) => {
			const n = Object.keys(value).length
			return $.evolve({ said: n === 0 ? "Every shortcut is back to its default." : `Saved ${n === 1 ? "1 change" : `${n} changes`} from the defaults.` })
		},
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			ShortcutEditor(h, {
				key: "keys",
				props: { label: "Keyboard shortcuts", commands, value: { "copy-link": "mod+l" }, reserved: ["mod+w", "mod+t", "mod+n", "mod+q", "mod+r"] },
				onEmit: { RequestedChange: ({ value }) => Message.Saved({ value }) },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "Keyboard shortcuts", description: "Press a shortcut, then the new keys. Try ⌘K on Back to see a clash, ⌘W for one the browser keeps, or Backspace to remove one. Search by name or by keys." }
