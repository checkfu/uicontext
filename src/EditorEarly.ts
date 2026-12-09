// A server-rendered page shows each editor's blocks before its code runs. A press and the keys
// typed there in that time are kept: `catchEarlyInput` (inlined in the page's head, before any
// module) puts a caret where the person pressed, holds what they type, and the editor, once live,
// puts the caret in the same place and writes what was held (`EarlyInput`).

/** Where the editors' first copies keep what was typed in them. */
export const EARLY_INPUT = "__editorEarlyInput"

/** A place in a block's text, counted as the editor counts it. */
export interface EarlyPoint {
	readonly block: string
	readonly offset: number
}

/** One thing typed in an editor's first copy, at the caret it was typed at. */
export type EarlyEdit =
	| { readonly kind: "text"; readonly text: string; readonly at: EarlyPoint | null }
	| { readonly kind: "enter"; readonly at: EarlyPoint | null }
	| { readonly kind: "back"; readonly at: EarlyPoint | null }

/** What an editor's first copy held: the editor (`data-editor-static`), the last caret, the edits. */
export interface EarlyInput {
	readonly editor: string
	at: EarlyPoint | null
	readonly edits: Array<EarlyEdit>
	taken: boolean
}

/**
 * Catches presses and typing in editors' first copies (`[data-editor-static]`) until each is live.
 * Self-contained, so it can run as an inline script: `(${catchEarlyInput})()`.
 */
export function catchEarlyInput() {
	const KEY = "__editorEarlyInput"
	const w = globalThis as unknown as Record<string, EarlyInput | undefined>
	const copyOf = (node: Node | null): HTMLElement | null => {
		const el = node === null ? null : node.nodeType === 1 ? (node as Element) : node.parentElement
		return el?.closest<HTMLElement>("[data-editor-static]") ?? null
	}
	// the caret as a block and the count of the text before it; hidden glyphs aren't text
	const point = (): EarlyPoint | null => {
		const sel = document.getSelection()
		if (sel === null || sel.rangeCount === 0 || copyOf(sel.focusNode) === null) return null
		const node = sel.focusNode!
		const blockEl = (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest<HTMLElement>("[data-block]")
		const block = blockEl?.dataset.block
		if (blockEl == null || block === undefined) return null
		const range = document.createRange()
		range.selectNodeContents(blockEl)
		range.setEnd(node, sel.focusOffset)
		let offset = 0
		const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT)
		for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
			if (!range.intersectsNode(text) || text.parentElement?.closest("[aria-hidden=true]") != null) continue
			const value = text.nodeValue ?? ""
			offset += text === node ? sel.focusOffset : value.length
		}
		return { block, offset }
	}
	const stateFor = (copy: HTMLElement) => {
		const editor = copy.dataset.editorStatic ?? ""
		const held = w[KEY]
		if (held !== undefined && held.editor === editor && !held.taken) return held
		const fresh: EarlyInput = { editor, at: null, edits: [], taken: false }
		w[KEY] = fresh
		return fresh
	}
	const stop = () => {
		document.removeEventListener("pointerdown", press, true)
		document.removeEventListener("beforeinput", type, true)
		document.removeEventListener("selectionchange", moved)
	}
	function press(event: Event) {
		if (w[KEY]?.taken === true) return stop()
		const copy = copyOf(event.target as Node)
		if (copy === null) return
		stateFor(copy)
		// a caret shows where the press lands; what's typed is held, not written into this copy
		copy.contentEditable = "true"
		copy.spellcheck = false
		copy.style.outline = "none"
	}
	function moved() {
		const held = w[KEY]
		if (held === undefined || held.taken) return
		const at = point()
		if (at !== null) held.at = at
	}
	function type(event: Event) {
		const held = w[KEY]
		const copy = copyOf(event.target as Node)
		if (held === undefined || held.taken || copy === null) return
		event.preventDefault()
		const input = event as InputEvent
		const at = point() ?? held.at
		const kind = input.inputType
		if (kind === "insertText" || kind === "insertReplacementText" || kind === "insertFromPaste" || kind === "insertFromDrop") {
			const text = input.data ?? input.dataTransfer?.getData("text/plain") ?? ""
			if (text !== "") held.edits.push({ kind: "text", text, at })
		} else if (kind === "insertParagraph" || kind === "insertLineBreak") held.edits.push({ kind: "enter", at })
		else if (kind === "deleteContentBackward") held.edits.push({ kind: "back", at })
	}
	document.addEventListener("pointerdown", press, true)
	document.addEventListener("beforeinput", type, true)
	document.addEventListener("selectionchange", moved)
}

/** The inline script for a page's head. */
export const earlyInputScript = `(${catchEarlyInput.toString()})()`

