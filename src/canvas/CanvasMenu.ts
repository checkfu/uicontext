import { Schema } from "effect"
import type { MenuEntry } from "../Menu.core.ts"
import { CanvasCommand, type Shape } from "./Scene.ts"

// What a right-click or a long press on the canvas offers, for any host: entries for the
// selection, or for the page when nothing is selected, and what a picked one asks for. Each item
// asks for what its shortcut does, so a menu adds no edit of its own.

export interface CanvasMenuOptions {
	/** the layers selected */
	readonly selection: ReadonlyArray<Shape>
	/** whether the page has layers to select */
	readonly empty: boolean
	/** copy, cut and paste, where the host keeps a clipboard: whether it holds anything */
	readonly clipboard?: { readonly full: boolean } | undefined
	/** "Create component", where the host has components */
	readonly components?: boolean | undefined
}

/** What a picked item asks for. */
export type CanvasMenuPick =
	| { readonly _tag: "Command"; readonly command: CanvasCommand }
	| { readonly _tag: "Copy" }
	| { readonly _tag: "Cut" }
	| { readonly _tag: "Paste" }
	| { readonly _tag: "SelectAll" }
	| { readonly _tag: "Component" }

const item = (value: string, label: string, shortcut?: string, disabled = false): MenuEntry =>
	({ _tag: "Item", value, label, ...(shortcut !== undefined && { shortcut }), ...(disabled && { disabled }) })
const line: MenuEntry = { _tag: "Separator" }

export const canvasMenuEntries = (options: CanvasMenuOptions): ReadonlyArray<MenuEntry> => {
	const sel = options.selection
	const clip = options.clipboard
	const paste = clip === undefined ? [] : [item("paste", "Paste", "mod+v", !clip.full)]
	if (sel.length === 0) return [...paste, item("select-all", "Select all", "mod+a", options.empty)]
	const hidden = sel.every((s) => s.hidden === true), locked = sel.every((s) => s.locked === true)
	return [
		...(clip === undefined ? [] : [item("copy", "Copy", "mod+c"), item("cut", "Cut", "mod+x"), ...paste]), item("duplicate", "Duplicate", "mod+d"),
		line,
		item("front", "Bring to front", "]"), item("forward", "Bring forward", "mod+]"), item("backward", "Send backward", "mod+["), item("back", "Send to back", "["),
		line,
		item("group", "Group", "mod+g"), item("ungroup", "Ungroup", "mod+shift+g", !sel.some((s) => s.kind === "group")), item("frame", "Frame selection", "mod+alt+g"),
		...(options.components === true ? [item("component", "Create component", undefined, sel.every((s) => s.kind === "component" || s.kind === "instance"))] : []),
		line,
		item("flip-x", "Flip horizontal", "shift+h"), item("flip-y", "Flip vertical", "shift+v"),
		item("hide", hidden ? "Show" : "Hide", "mod+shift+h"), item("lock", locked ? "Unlock" : "Lock", "mod+shift+l"),
		line,
		{ _tag: "Item", value: "delete", label: "Delete", shortcut: "backspace", tone: "danger" },
	]
}

export const canvasMenuPick = (value: string): CanvasMenuPick | undefined => {
	switch (value) {
		case "copy": return { _tag: "Copy" }
		case "cut": return { _tag: "Cut" }
		case "paste": return { _tag: "Paste" }
		case "select-all": return { _tag: "SelectAll" }
		case "component": return { _tag: "Component" }
		default: {
			const command = Schema.decodeUnknownOption(CanvasCommand)(value)
			return command._tag === "None" ? undefined : { _tag: "Command", command: command.value }
		}
	}
}

/** The menu's heading on a phone: the layer, how many, or the page. */
export const canvasMenuTitle = (selection: ReadonlyArray<Shape>, page: string) =>
	selection.length === 1 ? selection[0]!.name : selection.length > 1 ? `${selection.length} layers` : page
