import { collectionKeymap, gridKeymap } from "../../src/RecordKeys.ts"

// Each component page's Keyboard table: the keys a component answers and what they do. The record
// views take theirs from the keymaps they show people (RecordKeys.ts), so the page and the in-app
// legend can't disagree; the rest are written from each component's key handlers, and
// test/keyboard.test.ts checks that every key named here is one its source handles.
//
// Keys are written as Kbd reads them: "mod+k", "shift+tab", "arrowleft"; "letters" and "digits"
// stand for typing. Left and Right follow the reading direction, so in right-to-left text they trade
// places.

export interface KeyRow {
	/** each a key or a combination; any of them does it */
	readonly keys: ReadonlyArray<string>
	readonly does: string
	/** the browser does it for the native element the component renders */
	readonly native?: true
}

const sample = [{ key: "s", field: "status", label: "Status" }]
const records = collectionKeymap(sample).filter((row) => !row.does.startsWith("Change Status"))
const shortcutRow: KeyRow = { keys: ["s", "p", "a"], does: "Open the picker for a field the app gives a shortcut, on the focused or selected records" }
const recordView = (own: ReadonlyArray<KeyRow>): ReadonlyArray<KeyRow> => [...own, ...records, shortcutRow]

const overlayClose: KeyRow = { keys: ["escape"], does: "Close it, and put focus back on what opened it" }

const handwritten: Readonly<Record<string, ReadonlyArray<KeyRow>>> = {
	menu: [
		{ keys: ["enter", "space", "arrowdown"], does: "On the button, open the menu on its first item" },
		{ keys: ["arrowup"], does: "On the button, open the menu on its last item" },
		{ keys: ["arrowdown", "arrowup"], does: "Move between items" },
		{ keys: ["home", "end"], does: "Go to the first or the last item" },
		{ keys: ["enter", "space"], does: "Pick the item, or check it" },
		{ keys: ["arrowright"], does: "Open a submenu" },
		{ keys: ["arrowleft"], does: "Close a submenu" },
		{ keys: ["letters"], does: "Jump to the next item that starts with what’s typed" },
		{ keys: ["escape"], does: "Close the menu and return focus to its button" },
		{ keys: ["tab"], does: "Close the menu and move on" },
	],
	dialog: [
		{ keys: ["tab", "shift+tab"], does: "Move between its controls; focus stays inside", native: true },
		{ keys: ["escape"], does: "Ask to close it; the app decides" },
	],
	sheet: [
		{ keys: ["tab", "shift+tab"], does: "Move between its controls; focus stays inside", native: true },
		overlayClose,
	],
	popover: [
		{ keys: ["enter", "space"], does: "On its button, open or close it", native: true },
		{ keys: ["tab"], does: "Move through what it holds", native: true },
		overlayClose,
	],
	combobox: [
		{ keys: ["enter", "space", "arrowdown"], does: "Open the list" },
		{ keys: ["letters"], does: "Filter the options" },
		{ keys: ["arrowdown", "arrowup"], does: "Move the highlight" },
		{ keys: ["enter"], does: "Pick the highlighted option" },
		{ keys: ["escape"], does: "Close without picking" },
	],
	"time-zone-picker": [
		{ keys: ["letters"], does: "Filter by city, country or offset" },
		{ keys: ["arrowdown", "arrowup"], does: "Move the highlight" },
		{ keys: ["enter"], does: "Pick the highlighted zone" },
		{ keys: ["escape"], does: "Close the list" },
	],
	"tag-input": [
		{ keys: ["letters"], does: "Filter the suggestions" },
		{ keys: ["arrowdown", "arrowup"], does: "Move through the suggestions" },
		{ keys: ["enter"], does: "Add the highlighted suggestion, or what’s typed" },
		{ keys: ["backspace"], does: "In an empty field, go to the last tag; on a tag, remove it" },
		{ keys: ["arrowleft", "arrowright"], does: "Move between tags and back to the field" },
		{ keys: ["escape"], does: "Close the suggestions" },
	],
	"multi-select": [
		{ keys: ["letters"], does: "Filter the options" },
		{ keys: ["arrowdown", "arrowup"], does: "Open the list, then move through it" },
		{ keys: ["enter"], does: "Pick the highlighted option, or unpick it" },
		{ keys: ["backspace"], does: "In an empty field, remove the last pick" },
		{ keys: ["arrowleft", "arrowright"], does: "Move between picks and back to the field" },
		{ keys: ["escape"], does: "Close the list" },
	],
	"context-menu": [
		{ keys: ["shift+f10"], does: "On a focused area, open its menu" },
		{ keys: ["arrowdown", "arrowup"], does: "Move between items" },
		{ keys: ["enter", "space"], does: "Pick the item, or check it" },
		{ keys: ["arrowright", "arrowleft"], does: "Open or close a submenu" },
		{ keys: ["letters"], does: "Jump to the next item that starts with what’s typed" },
		{ keys: ["escape", "tab"], does: "Close the menu and put focus back" },
	],
	menubar: [
		{ keys: ["arrowright", "arrowleft"], does: "Move along the bar; in an open menu, open the next or the previous one" },
		{ keys: ["home", "end"], does: "Go to the first or the last menu" },
		{ keys: ["enter", "space", "arrowdown"], does: "Open the menu" },
		{ keys: ["arrowdown", "arrowup"], does: "Move between items" },
		{ keys: ["letters"], does: "Jump to the next item that starts with what’s typed" },
		{ keys: ["escape"], does: "Close the menu and put focus back on its name" },
	],
	"toggle-group": [
		{ keys: ["arrowright", "arrowleft"], does: "Move to the next or the previous button" },
		{ keys: ["home", "end"], does: "Go to the first or the last button" },
		{ keys: ["space", "enter"], does: "Press or release the button", native: true },
	],
	"tree-view": [
		{ keys: ["arrowdown", "arrowup"], does: "Move between rows" },
		{ keys: ["arrowright"], does: "Open a folder, or move into it" },
		{ keys: ["arrowleft"], does: "Close it, or move to its folder" },
		{ keys: ["home", "end"], does: "Go to the first or the last row" },
		{ keys: ["enter", "space"], does: "Select the row" },
		{ keys: ["*"], does: "Open every folder beside this one" },
		{ keys: ["letters"], does: "Jump to the next row that starts with what’s typed" },
	],
	"command-menu": [
		{ keys: ["mod+k"], does: "Open the menu from anywhere on the page" },
		{ keys: ["letters"], does: "Search commands" },
		{ keys: ["arrowdown", "arrowup"], does: "Move the highlight" },
		{ keys: ["enter"], does: "Run the highlighted command, or open its next step" },
		{ keys: ["backspace"], does: "In an empty search, go back a step" },
		{ keys: ["escape"], does: "Close the menu" },
	],
	tabs: [
		{ keys: ["arrowleft", "arrowright"], does: "Move between tabs" },
		{ keys: ["home", "end"], does: "Go to the first or the last tab" },
		{ keys: ["enter", "space"], does: "Show the focused tab’s panel" },
		{ keys: ["tab"], does: "Move into the panel" },
	],
	"segmented-control": [
		{ keys: ["arrowleft", "arrowright"], does: "Pick the previous or the next option" },
	],
	"radio-group": [
		{ keys: ["arrowdown", "arrowup", "arrowleft", "arrowright"], does: "Pick the next or the previous option" },
		{ keys: ["space"], does: "Pick the focused option" },
	],
	accordion: [
		{ keys: ["tab", "shift+tab"], does: "Move between section headings", native: true },
		{ keys: ["enter", "space"], does: "Open or close the focused section" },
	],
	rating: [
		{ keys: ["arrowright", "arrowleft"], does: "Give one star more or less", native: true },
		{ keys: ["tab"], does: "Reach the stars once, on the score given", native: true },
	],
	slider: [
		{ keys: ["arrowright", "arrowup"], does: "Increase by a step" },
		{ keys: ["arrowleft", "arrowdown"], does: "Decrease by a step" },
		{ keys: ["shift+arrowup", "pageup"], does: "Increase by a large step" },
		{ keys: ["shift+arrowdown", "pagedown"], does: "Decrease by a large step" },
		{ keys: ["home", "end"], does: "Go to the minimum or the maximum" },
	],
	"number-input": [
		{ keys: ["arrowup", "arrowdown"], does: "Step the value up or down" },
		{ keys: ["shift+arrowup", "shift+arrowdown"], does: "Step by ten" },
		{ keys: ["alt+arrowup", "alt+arrowdown"], does: "Step by a tenth" },
	],
	"one-time-code": [
		{ keys: ["digits"], does: "Fill the box; focus moves to the next" },
		{ keys: ["backspace"], does: "Clear the box, or the one before from an empty box" },
		{ keys: ["arrowleft", "arrowright"], does: "Move between boxes" },
		{ keys: ["mod+backspace"], does: "Clear the whole code" },
		{ keys: ["mod+v"], does: "Paste the whole code at once", native: true },
	],
	carousel: [
		{ keys: ["arrowleft", "arrowright"], does: "Go to the previous or the next slide" },
		{ keys: ["home", "end"], does: "Go to the first or the last slide" },
	],
	"resizable-panels": [
		{ keys: ["arrowleft", "arrowright"], does: "Move the handle by a small step" },
		{ keys: ["shift+arrowleft", "shift+arrowright"], does: "Move the handle by a large step" },
		{ keys: ["home", "end"], does: "Shrink or grow the panel to its limit" },
		{ keys: ["enter"], does: "Fold the panel, or unfold it" },
	],
	toast: [
		{ keys: ["f6"], does: "Move focus to the toasts, and back to the page" },
		{ keys: ["tab"], does: "Reach a toast’s action and close button" },
		{ keys: ["escape"], does: "Close the focused toast" },
	],
	"date-field": [
		{ keys: ["arrowleft", "arrowright"], does: "Move between the month, day and year" },
		{ keys: ["arrowup", "arrowdown"], does: "Step the part up or down" },
		{ keys: ["digits"], does: "Type the part" },
		{ keys: ["backspace"], does: "Clear the part" },
		{ keys: ["escape"], does: "Undo what was typed since the last saved value" },
	],
	"date-picker": [
		{ keys: ["alt+arrowdown"], does: "In the field, open the calendar" },
		{ keys: ["arrowleft", "arrowright"], does: "Move a day" },
		{ keys: ["arrowup", "arrowdown"], does: "Move a week" },
		{ keys: ["pageup", "pagedown"], does: "Move a month" },
		{ keys: ["shift+pageup", "shift+pagedown"], does: "Move a year" },
		{ keys: ["home", "end"], does: "Go to the start or the end of the week" },
		{ keys: ["enter"], does: "Pick the focused day" },
		overlayClose,
	],
	"date-range-picker": [
		{ keys: ["arrowleft", "arrowright"], does: "Move a day" },
		{ keys: ["arrowup", "arrowdown"], does: "Move a week" },
		{ keys: ["pageup", "pagedown"], does: "Move a month" },
		{ keys: ["enter"], does: "Pick the start, then the end" },
		overlayClose,
	],
	"action-toolbar": [
		{ keys: ["tab"], does: "Reach the toolbar once, on the button used last" },
		{ keys: ["arrowright", "arrowleft"], does: "Move to the next or previous button" },
		{ keys: ["home", "end"], does: "Move to the first or last button" },
		{ keys: ["enter", "space"], does: "Press the button" },
	],
	"navigation-menu": [
		{ keys: ["arrowright", "arrowleft"], does: "Move along the bar" },
		{ keys: ["arrowdown", "enter"], does: "Open a link's panel" },
		{ keys: ["tab"], does: "Walk into the open panel, then on past it" },
		{ keys: ["escape"], does: "Close the panel and go back to its link" },
	],
	"page-tree": [
		{ keys: ["arrowdown", "arrowup"], does: "Move between pages" },
		{ keys: ["arrowright"], does: "Open a page’s children, or move into them" },
		{ keys: ["arrowleft"], does: "Close them, or move to the parent" },
		{ keys: ["home", "end"], does: "Go to the first or the last page" },
		{ keys: ["letters"], does: "Jump to a title" },
		{ keys: ["enter"], does: "Open the page" },
		{ keys: ["f2"], does: "Rename it; Enter keeps the name and Escape cancels" },
		{ keys: ["shift+f10"], does: "Open the page’s menu" },
		{ keys: ["alt+arrowup", "alt+arrowdown"], does: "Move the page among its siblings" },
	],
	"sortable-list": [
		{ keys: ["space", "enter"], does: "On a grip, pick the row up, then drop it" },
		{ keys: ["arrowup", "arrowdown"], does: "Move the picked-up row" },
		{ keys: ["home", "end"], does: "Move it to the top or the bottom" },
		{ keys: ["escape"], does: "Put it back where it was" },
	],
	"inline-edit": [
		{ keys: ["enter", "space"], does: "On the text, start editing with it selected" },
		{ keys: ["enter"], does: "Save" },
		{ keys: ["escape"], does: "Put the old text back" },
		{ keys: ["tab"], does: "Save and move on" },
	],
	autocomplete: [
		{ keys: ["letters"], does: "Type; the suggestions follow" },
		{ keys: ["arrowdown", "arrowup"], does: "Open the suggestions, and move through them" },
		{ keys: ["enter"], does: "Fill in the highlighted suggestion" },
		{ keys: ["escape"], does: "Close the suggestions; again, clear the text" },
	],
	"search-list": [
		{ keys: ["letters"], does: "Type; the list follows" },
		{ keys: ["arrowdown", "arrowup"], does: "Move through the list" },
		{ keys: ["home", "end"], does: "Go to the first or the last item" },
		{ keys: ["enter"], does: "Pick the highlighted item" },
	],
	sidebar: [
		{ keys: ["arrowdown", "arrowup"], does: "Move between links" },
		{ keys: ["arrowright"], does: "Open a section, or move into it" },
		{ keys: ["arrowleft"], does: "Close it, or move to the parent" },
		{ keys: ["home", "end"], does: "Go to the first or the last link" },
		{ keys: ["enter"], does: "Follow the link" },
	],
	"layer-tree": [
		{ keys: ["arrowdown", "arrowup"], does: "Move between layers and select them" },
		{ keys: ["arrowright"], does: "Open a group, or move into it" },
		{ keys: ["arrowleft"], does: "Close it, or move to the parent" },
		{ keys: ["home", "end"], does: "Go to the first or the last layer" },
		{ keys: ["f2", "enter"], does: "Rename the layer" },
	],
	"record-list": recordView([
		{ keys: ["arrowleft", "arrowright"], does: "Move between a row’s cells; on a group, close or open it" },
		{ keys: ["home", "end"], does: "Go to the row’s first or last cell" },
		{ keys: ["pageup", "pagedown"], does: "Move ten rows" },
		{ keys: ["alt+arrowup", "alt+arrowdown"], does: "Move the row in a list you can reorder" },
	]),
	board: recordView([
		{ keys: ["arrowleft", "arrowright"], does: "Move to the nearest card in the next column" },
		{ keys: ["mod+arrowleft", "mod+arrowright"], does: "Move the card to the next column" },
		{ keys: ["alt+arrowup", "alt+arrowdown"], does: "Move the card within its column" },
		{ keys: ["home", "end"], does: "Go to the first or the last card in the column" },
	]),
	"data-grid": [
		{ keys: ["arrowup", "arrowdown", "arrowleft", "arrowright"], does: "Move between cells, the header row included" },
		{ keys: ["alt+arrowleft", "alt+arrowright"], does: "On a header, narrow or widen the column" },
		...gridKeymap,
		...records,
		shortcutRow,
	],
	calendar: [
		{ keys: ["arrowleft", "arrowright"], does: "Move a day" },
		{ keys: ["arrowup", "arrowdown"], does: "Move a week" },
		{ keys: ["home", "end"], does: "Go to the start or the end of the week" },
		{ keys: ["alt+arrowleft", "alt+arrowright", "alt+arrowup", "alt+arrowdown"], does: "On a record, move it a day or a week" },
	],
	timeline: [
		{ keys: ["arrowup", "arrowdown"], does: "Move between rows" },
		{ keys: ["arrowleft", "arrowright"], does: "Move the bar a day; time runs left to right in every language" },
		{ keys: ["shift+arrowleft", "shift+arrowright"], does: "Move the bar a week" },
		{ keys: ["alt+arrowleft", "alt+arrowright"], does: "Change the end date" },
		{ keys: ["enter"], does: "Open the record" },
		{ keys: ["escape"], does: "Cancel a drag" },
	],
	editor: [
		{ keys: ["/"], does: "Open the block menu to insert or turn a block" },
		{ keys: ["@"], does: "Mention a person, a page or a date" },
		{ keys: ["mod+b", "mod+i", "mod+u"], does: "Bold, italic or underline the selection" },
		{ keys: ["mod+k"], does: "Link the selection" },
		{ keys: ["mod+z", "mod+shift+z"], does: "Undo or redo" },
		{ keys: ["escape"], does: "Select the blocks the caret is in" },
		{ keys: ["arrowup", "arrowdown"], does: "With blocks selected, move the selection" },
		{ keys: ["shift+arrowup", "shift+arrowdown"], does: "With blocks selected, extend it" },
		{ keys: ["alt+shift+arrowup", "alt+shift+arrowdown"], does: "Move the selected blocks" },
		{ keys: ["mod+d"], does: "Duplicate the selected blocks" },
		{ keys: ["backspace"], does: "Delete the selected blocks" },
		{ keys: ["enter"], does: "Go back to editing the text" },
		{ keys: ["mod+/"], does: "Open the menu for the block" },
	],
	composer: [
		{ keys: ["enter"], does: "Send" },
		{ keys: ["shift+enter"], does: "Start a new line" },
		{ keys: ["@"], does: "Mention someone; the arrows and Enter pick" },
		{ keys: ["escape"], does: "In an empty field, stop the agent’s reply" },
	],
	comments: [
		{ keys: ["mod+enter"], does: "Post the comment" },
		{ keys: ["escape"], does: "Cancel an edit" },
	],
	canvas: [
		{ keys: ["v", "h", "f", "r", "o", "l", "t", "s", "p", "e", "c"], does: "Pick a tool: select, hand, frame, rectangle, ellipse, line, text, sticky, pen, eraser, comment" },
		{ keys: ["space"], does: "Hold and drag to pan" },
		{ keys: ["mod+=", "mod+-"], does: "Zoom in or out" },
		{ keys: ["shift+0", "shift+1", "shift+2"], does: "Zoom to 100%, to fit everything, or to fit the selection" },
		{ keys: ["arrowleft", "arrowright", "arrowup", "arrowdown"], does: "Nudge the selection a pixel; with Shift, ten" },
		{ keys: ["enter", "shift+enter"], does: "Select the children, or the parent" },
		{ keys: ["mod+a"], does: "Select everything" },
		{ keys: ["backspace", "delete"], does: "Delete the selection" },
		{ keys: ["mod+d"], does: "Duplicate the selection" },
		{ keys: ["mod+g", "mod+shift+g"], does: "Group or ungroup" },
		{ keys: ["mod+]", "mod+["], does: "Bring forward or send backward" },
		{ keys: ["mod+z", "mod+shift+z"], does: "Undo or redo" },
		{ keys: ["escape"], does: "Cancel a drag or a tool, leave a group, then clear the selection" },
	],
}

/** Pages that show the same component under another name. */
const same: Readonly<Record<string, string>> = { table: "data-grid", "date-time-picker": "date-picker" }

/** The Keyboard table for a component page, or undefined when it takes no keys of its own. */
export const keyboardOf = (slug: string): ReadonlyArray<KeyRow> | undefined => {
	const key = Object.hasOwn(same, slug) ? same[slug]! : slug
	return Object.hasOwn(handwritten, key) ? handwritten[key] : undefined
}

/** Every slug with a table of its own, for the accuracy test. */
export const keyboardSlugs = Object.keys(handwritten)
