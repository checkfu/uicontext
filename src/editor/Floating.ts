import { Positioning } from "effect/ui/kit"

// Where the editor's floating parts go. The selection toolbar takes the side of the selection that
// covers no words (`toolbarSide`); `EditorMount.ts` places it, the slash menu and an aside by
// `position`, and measures the page for the gutter and the comment bubbles with the rest.
// `test/editor-toolbar-side.test.ts` covers `toolbarSide`.

/** The gap between the selection's lines and the toolbar, in pixels. */
export const TOOLBAR_GAP = 8

/** A line's top and bottom on the screen. */
export interface Span {
	readonly top: number
	readonly bottom: number
}

/**
 * Which side of a selection the selection toolbar goes, so it covers no words a person is about to
 * read or press. Above, only when the selection starts on the editor's first line and the editor's
 * own margin above that line holds the toolbar and its gap: nothing is there to cover. Otherwise
 * below the selection's last line, never over its own lines (an undo that brings back the line above
 * must be seen, and a double-click there must reach its word). Off the bottom of the screen, it goes
 * above after all, if it fits there on the screen.
 */
export const toolbarSide = (place: {
	/** the selection's lines, first to last */
	readonly lines: ReadonlyArray<Span>
	/** the top of the editor's first line of text */
	readonly textTop: number
	/** the top of the editor itself: its margin above the text is between this and `textTop` */
	readonly editorTop: number
	readonly height: number
	/** the bottom of the screen */
	readonly screenBottom: number
}): "above" | "below" => {
	const first = place.lines[0]
	const last = place.lines.at(-1)
	if (first === undefined || last === undefined) return "below"
	const onFirstLine = first.top - place.textTop < (first.bottom - first.top) / 2
	const above = first.top - TOOLBAR_GAP - place.height
	if (onFirstLine && above >= Math.max(place.editorTop, 0)) return "above"
	if (last.bottom + TOOLBAR_GAP + place.height <= place.screenBottom) return "below"
	return above >= 0 ? "above" : "below"
}

// a part above or below the text it's for, kept 8px inside the window; `stretch` spans the editor
export const position = (root: HTMLElement, node: HTMLElement, rect: DOMRect, side: "above" | "below", stretch: boolean) => {
	const box = root.getBoundingClientRect()
	const anchor = stretch ? { x: box.left, y: rect.top, width: box.width, height: rect.height } : { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
	const viewport = { x: 0, y: 0, width: innerWidth, height: innerHeight }
	const at = Positioning.place({
		anchor,
		popup: { width: stretch ? box.width : node.offsetWidth, height: node.offsetHeight },
		arrow: null,
		boundary: viewport,
		anchorClip: viewport,
		rtl: false,
		options: Positioning.resolveOptions(
			{ align: "start", sideOffset: side === "above" ? 8 : 6, collisionPadding: 8, collisionAvoidance: { side: "flip", align: "shift", fallbackAxisSide: "none" } },
			{ side: side === "above" ? "top" : "bottom" },
		),
	})
	node.style.setProperty("position", "fixed")
	node.style.setProperty("inset", "auto")
	node.style.setProperty("margin", "0")
	node.style.setProperty("top", `${Math.round(at.y)}px`)
	node.style.setProperty("left", `${Math.round(at.x)}px`)
	if (stretch) node.style.setProperty("width", `${Math.round(box.width)}px`)
}

export const openPart = (id: string) => {
	const node = document.getElementById(id)
	return node !== null && node.matches(":popover-open") ? node : null
}

/**
 * The middle of a block's first line, measured from the page itself: the first character's box
 * wherever the block has text, so type, font, line height and padding all agree; an empty line's
 * text box and its line height otherwise; the top of anything else (a divider, a picture).
 */
export const firstLineMiddle = (block: HTMLElement, box: DOMRect) => {
	// a code block's first line is its language label
	const label = block.querySelector<HTMLElement>('[data-action="language"]')
	if (label !== null) {
		const r = label.getBoundingClientRect()
		if (r.height > 0) return r.top + r.height / 2
	}
	const text = block.querySelector<HTMLElement>("[data-text]")
	if (text === null) return box.top + Math.min(box.height, 28) / 2
	const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT, { acceptNode: (n) => ((n.nodeValue ?? "").trim() === "" ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT) })
	const first = walker.nextNode()
	if (first !== null) {
		const range = document.createRange()
		const at = (first.nodeValue ?? "").search(/\S/u)
		range.setStart(first, at)
		range.setEnd(first, at + 1)
		const rect = [...range.getClientRects()].find((r) => r.height > 0)
		if (rect !== undefined) return rect.top + rect.height / 2
	}
	const style = getComputedStyle(text)
	const size = parseFloat(style.fontSize)
	const resolved = parseFloat(style.lineHeight)
	const line = Number.isFinite(resolved) ? resolved : size * 1.2
	return text.getBoundingClientRect().top + parseFloat(style.paddingTop || "0") + parseFloat(style.borderTopWidth || "0") + line / 2
}

/** The left edge `el` can show at: the page's, or that of the nearest box around it that clips. */
export const clipLeft = (el: HTMLElement) => {
	for (let at = el.parentElement; at !== null && at !== document.body; at = at.parentElement) {
		if (getComputedStyle(at).overflowX !== "visible") return Math.max(0, at.getBoundingClientRect().left)
	}
	return 0
}
export const clipRight = (el: HTMLElement) => {
	for (let at = el.parentElement; at !== null && at !== document.body; at = at.parentElement) {
		if (getComputedStyle(at).overflowX !== "visible") return Math.min(window.innerWidth, at.getBoundingClientRect().right)
	}
	return window.innerWidth
}
