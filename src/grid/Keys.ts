import type { Html } from "effect/ui/html"
import { someoneElses } from "../RecordKeys.ts"
import type { DataGridModel } from "../DataGrid.ts"
import { DataGridMessage } from "./Message.ts"

// Which presses the Data Grid takes as its own, for the table's and its header cells' keydown: the
// arrows, Home and End, Enter, F2, Space, Escape, Delete, a printable character, and, with Mod held,
// the letters it names. The rest are the page's or the browser's.

export const HANDLED = new Set([
	"ArrowDown",
	"ArrowUp",
	// reading-order arrows: the grid's update turns Left and Right with inlineKey before it moves the focus
	"ArrowLeft",
	"ArrowRight",
	"PageDown",
	"PageUp",
	"Home",
	"End",
	"Enter",
	"F2",
	" ",
	"Escape",
	"Delete",
	"Backspace",
])

/**
 * The letters the grid answers with Mod held: select all, copy, cut, fill down, undo and redo. Mod+V
 * is not among them: the browser's own, which then fires the paste event the grid reads.
 */
export const MOD_LETTERS = ["a", "c", "x", "d", "z", "y"]

/** Whether the grid has steps of its own to take back or bring again, or words Escape dropped. */
const hasSteps = ({ history, future, dropped }: Pick<DataGridModel, "history" | "future" | "dropped">) => history.length > 0 || future.length > 0 || dropped !== null

/** The message a press the grid takes becomes, or undefined when it's someone else's. */
export const gridKey = (model: Pick<DataGridModel, "history" | "future" | "dropped">) => ({ key, shift, alt, ctrl, meta, editable }: Html.KeyPayload) =>
	// with no steps of its own, Mod+Z and Mod+Y are the page's undo
	!((ctrl || meta) && /^[zy]$/iu.test(key) && !hasSteps(model)) &&
	// a letter held with Mod that the grid doesn't name is the page's or the browser's, as Mod+K and Mod+F
	!editable && !someoneElses({ key, ctrl, meta }, MOD_LETTERS) && (HANDLED.has(key) || (key.length === 1 && !alt))
		? DataGridMessage.PressedKey({ key, shift, alt, mod: ctrl || meta })
		: undefined
