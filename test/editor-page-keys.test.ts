import { describe, expect, it } from "vitest"
import { CELL_KEYS, goesToPage, RESTING_KEYS, stopsAtTable } from "../src/EditorMount.ts"

// Keys in two places the editor keeps to itself: a table cell, and the page after a second Escape
// (nothing chosen, no caret). A key typed there stays the editor's, so the page's single-key
// shortcuts never hear it; a key held with Ctrl or Cmd that the place doesn't use, and a function
// key, is the page's or the browser's (search, reload, find, F6) and goes on uncancelled.

const press = (key: string, held: { ctrl?: boolean; meta?: boolean; alt?: boolean; shift?: boolean } = {}) => ({
	key,
	ctrlKey: held.ctrl === true,
	metaKey: held.meta === true,
	altKey: held.alt === true,
	shiftKey: held.shift === true,
})

describe("a key after a second Escape in the editor", () => {
	it("goes on to the page and the browser when held with Cmd or Ctrl", () => {
		// on a Mac, Mod is Cmd
		for (const key of ["k", "r", "f", "p", "l", "\\", ".", "/"]) expect(goesToPage(press(key, { meta: true }), true, RESTING_KEYS), `Cmd+${key}`).toBe(true)
		// elsewhere, Mod is Ctrl
		for (const key of ["k", "r", "f", "\\", "."]) expect(goesToPage(press(key, { ctrl: true }), true, RESTING_KEYS), `Ctrl+${key}`).toBe(true)
	})

	it("goes on when it is a function key", () => {
		for (const key of ["F1", "F5", "F6", "F12"]) expect(goesToPage(press(key), false, RESTING_KEYS), key).toBe(true)
		expect(goesToPage(press("F6", { shift: true }), false, RESTING_KEYS)).toBe(true)
	})

	it("stays the editor's for Mod+A, which chooses every block", () => {
		expect(goesToPage(press("a", { meta: true }), true, RESTING_KEYS)).toBe(false)
		expect(goesToPage(press("A", { ctrl: true }), true, RESTING_KEYS)).toBe(false)
	})

	it("does nothing for a plain key: there is nowhere to write", () => {
		for (const key of ["a", "F", "Enter", "Backspace", " ", "/", "ArrowDown"]) expect(goesToPage(press(key), false, RESTING_KEYS), key).toBe(false)
		expect(goesToPage(press("A", { shift: true }), false, RESTING_KEYS)).toBe(false)
	})
})

describe("a key pressed in a table cell", () => {
	it("stops at the editor when it is typed: a plain letter, Enter, an arrow", () => {
		for (const key of ["c", "?", "/", "g", "Enter", "ArrowDown", "Tab", "Escape"]) expect(stopsAtTable("keydown", press(key), false), key).toBe(true)
		expect(stopsAtTable("keydown", press("C", { shift: true }), false)).toBe(true)
	})

	it("goes on to the page with Cmd or Ctrl, or as a function key", () => {
		expect(stopsAtTable("keydown", press("k", { meta: true }), true), "Cmd+K").toBe(false)
		expect(stopsAtTable("keydown", press("k", { ctrl: true }), true), "Ctrl+K").toBe(false)
		expect(stopsAtTable("keydown", press("\\", { meta: true }), true), "Cmd+\\").toBe(false)
		expect(stopsAtTable("keydown", press(".", { meta: true }), true), "Cmd+.").toBe(false)
		expect(stopsAtTable("keydown", press("F6"), false), "F6").toBe(false)
		expect(stopsAtTable("keydown", press("F6", { shift: true }), false), "Shift+F6").toBe(false)
	})

	it("stops when it is one the cell uses: undo, redo, its menu", () => {
		expect(stopsAtTable("keydown", press("z", { meta: true }), true), "Mod+Z").toBe(true)
		expect(stopsAtTable("keydown", press("Z", { meta: true, shift: true }), true), "Mod+Shift+Z").toBe(true)
		expect(stopsAtTable("keydown", press("y", { ctrl: true }), true), "Mod+Y").toBe(true)
		expect(stopsAtTable("keydown", press("/", { meta: true }), true), "Mod+/").toBe(true)
		// the cell's own Mod keys, nowhere else: search is Cmd+K after a second Escape too
		for (const key of CELL_KEYS) expect(goesToPage(press(key, { meta: true }), true, RESTING_KEYS), key).toBe(true)
	})

	it("keeps its other events from the page's own handlers, as before", () => {
		for (const type of ["beforeinput", "input", "keyup", "paste", "copy", "cut", "drop", "mousedown", "click"]) {
			expect(stopsAtTable(type, null, false), type).toBe(true)
		}
		expect(stopsAtTable("focusin", null, false)).toBe(false)
		expect(stopsAtTable("focusout", null, false)).toBe(false)
	})
})
