import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ShortcutEditor } from "../../../../src/ShortcutEditor.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 34rem)" } })

// an editor's bindings as they read on Windows and Linux, with two that already clash
export const EditorBindings = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		ShortcutEditor(h, {
			key: "editor",
			props: {
				id: "editor",
				label: "Editor key bindings",
				mac: false,
				commands: [
					{ id: "bold", label: "Bold", default: "mod+b" },
					{ id: "italic", label: "Italic", default: "mod+i" },
					{ id: "code", label: "Inline code", default: "mod+e" },
					{ id: "link", label: "Insert link", default: "mod+k" },
					{ id: "find", label: "Find in document", default: "mod+f" },
					{ id: "heading", label: "Heading", default: "mod+alt+1" },
					{ id: "outline", label: "Show outline", default: "f6" },
				],
				value: { find: "mod+e" },
			},
			onEmit: { RequestedChange: () => undefined },
		}),
	)

export const example = { title: "On Windows, with a clash", description: "mac: false shows Ctrl and Alt. A value saved earlier gave Find the same keys as Inline code: both rows say so until one changes.", order: 1 }
