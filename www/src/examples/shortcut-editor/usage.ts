import type { Html } from "effect/ui/html"
import { isMac } from "../../../../src/Kbd.ts"
import { type ShortcutCommand, ShortcutEditor, type ShortcutValue } from "../../../../src/ShortcutEditor.ts"

export const Shortcuts = <M>(h: Html.H<M>, commands: ReadonlyArray<ShortcutCommand>, value: ShortcutValue, saved: (value: ShortcutValue) => M) =>
	ShortcutEditor(h, {
		props: { label: "Keyboard shortcuts", commands, value, mac: isMac() },
		onEmit: { RequestedChange: ({ value }) => saved(value) },
	})
