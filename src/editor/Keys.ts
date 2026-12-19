import { BlockType } from "../Blocks.ts"

// Which keys the editor keeps and which it leaves to the page and the browser: a key held with Ctrl or
// Cmd goes on unless it is a Mod key the place uses itself (a table cell's, or the editor after a second
// Escape), and Mod+Alt+digit turns a block into a type. `EditorMount.ts` decides each key with these;
// `test/editor-page-keys.test.ts` covers the page's keys and the table's.

export const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/u.test(navigator.platform)

export type HeldKey = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">

/**
 * Whether a key is the page's and the browser's, not the place in the editor it was pressed in: a
 * function key (F5 reloads, F6 moves between regions), or a key held with Ctrl or Cmd (search,
 * reload, find, the frame's keys) other than the Mod keys that place uses itself (`own`).
 */
export const goesToPage = (event: HeldKey, mod: boolean, own: ReadonlySet<string>): boolean =>
	/^F\d{1,2}$/u.test(event.key) || ((event.ctrlKey || event.metaKey) && !(mod && own.has(event.key.toLowerCase())))

/** The Mod keys used after a second Escape (nothing chosen, no caret): Mod+A chooses every block. A plain key does nothing there. */
export const RESTING_KEYS: ReadonlySet<string> = new Set(["a"])

/** The Mod keys a table cell uses (`cellKey`): undo, redo (Mod+Shift+Z, and Mod+Y), and the cell's menu. */
export const CELL_KEYS: ReadonlySet<string> = new Set(["z", "y", "/"])

/**
 * Whether a table's event stops at the editor, so the page's own handlers leave a table to its
 * listener. A key the page should have goes on (`goesToPage`), and the text's own key handlers
 * pass over it instead; a plain key typed in a cell still stops. Focus moving in and out is everyone's.
 */
export const stopsAtTable = (type: string, key: HeldKey | null, mod: boolean): boolean =>
	type === "keydown" ? key === null || !goesToPage(key, mod, CELL_KEYS) : type !== "focusin" && type !== "focusout"

/** Mod+Alt+digit turns the block into a type (the keys document editors share). */
export const typeByDigit: ReadonlyMap<string, BlockType> = new Map([
	["Digit0", "paragraph"],
	["Digit1", "heading1"],
	["Digit2", "heading2"],
	["Digit3", "heading3"],
	["Digit4", "todo"],
	["Digit5", "bulleted"],
	["Digit6", "numbered"],
	["Digit7", "toggle"],
	["Digit8", "code"],
])
