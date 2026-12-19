import { Block, contentLength, isCollapsed, isTextBlock, Range } from "../Blocks.ts"
import { isElement, isText } from "./Dom.ts"

// A caret or selection as the editor keeps it: an offset in a block's text, and where that is in the
// DOM (`cellOf`, `unitsOf`, `offsetInContainer`, `domPointIn`, `onEdgeLine`), the block a node is in
// (`blockElementOf`), and where a caret goes when its block can no longer hold it (`caretBeside`).
// `EditorMount.ts` reads the browser's selection through these and puts one back.

/** The table cell a node is in, if any. */
export const cellOf = (node: Node | null): HTMLElement | null =>
	node === null ? null : ((isElement(node) ? node : node.parentElement)?.closest<HTMLElement>("[data-cell]") ?? null)

export type Unit = { readonly node: Node; readonly length: number }

/** The pieces of a container that offsets count: text, mentions (1) and line breaks (1). */
export const unitsOf = (container: HTMLElement): ReadonlyArray<Unit> => {
	const out: Array<Unit> = []
	const walk = (node: Node) => {
		for (const child of Array.from(node.childNodes)) {
			if (isText(child)) out.push({ node: child, length: child.data.length })
			else if (isElement(child)) {
				if (child.dataset.mention !== undefined) out.push({ node: child, length: 1 })
				else if (child.tagName === "BR") out.push({ node: child, length: child.dataset.trailing === undefined ? 1 : 0 })
				else if (child.contentEditable !== "false") walk(child)
			}
		}
	}
	walk(container)
	// a trailing break the browser left counts for nothing
	const last = out.at(-1)
	if (last !== undefined && isElement(last.node) && last.node.tagName === "BR") out[out.length - 1] = { node: last.node, length: 0 }
	return out
}

export const precedes = (a: Node, b: Node) => !b.contains(a) && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

const offsetBefore = (units: ReadonlyArray<Unit>, target: Node) =>
	units.reduce((sum, unit) => (unit.node !== target && precedes(unit.node, target) ? sum + unit.length : sum), 0)

export const offsetInContainer = (container: HTMLElement, node: Node, offset: number) => {
	const units = unitsOf(container)
	if (isText(node)) return offsetBefore(units, node) + Math.min(offset, node.data.length)
	if (node === container && offset >= node.childNodes.length) return units.reduce((s, u) => s + u.length, 0)
	const child = node.childNodes[offset]
	if (child !== undefined) return offsetBefore(units, child)
	const inside = units.filter((u) => node.contains(u.node)).reduce((s, u) => s + u.length, 0)
	return offsetBefore(units, node) + inside
}

export const domPointIn = (container: HTMLElement, offset: number): readonly [Node, number] => {
	let at = 0
	for (const unit of unitsOf(container)) {
		if (isText(unit.node)) {
			if (offset <= at + unit.length) return [unit.node, offset - at]
		} else if (offset === at) {
			const parent = unit.node.parentNode!
			return [parent, Array.prototype.indexOf.call(parent.childNodes, unit.node)]
		}
		at += unit.length
	}
	const last = container.lastChild
	if (last !== null && isElement(last) && last.tagName === "BR") return [container, container.childNodes.length - 1]
	return [container, container.childNodes.length]
}

/** Whether the caret is on the cell's first (or last) line. */
export const onEdgeLine = (cell: HTMLElement, up: boolean) => {
	const sel = document.getSelection()
	if (sel === null || sel.rangeCount === 0) return true
	const caret = sel.getRangeAt(0).getClientRects()[0]
	if (caret === undefined || caret.height === 0) return true
	const box = cell.getBoundingClientRect()
	return up ? caret.top - box.top < caret.height * 0.75 : box.bottom - caret.bottom < caret.height * 0.75
}

/** The root, or a column: the elements whose children are blocks. */
const holdsBlocks = (root: HTMLElement, node: Node | null) => node === root || (node !== null && isElement(node) && node.dataset.column !== undefined && node.parentElement?.parentNode === root)

export const blockElementOf = (root: HTMLElement, node: Node): HTMLElement | null => {
	let at: Node | null = node
	while (at !== null && at !== root && !holdsBlocks(root, at.parentNode)) at = at.parentNode
	return at !== null && at !== root && isElement(at) && at.dataset.block !== undefined ? at : null
}

/**
 * Where a caret kept across a replacement goes: where it was, unless its line became a block that
 * holds no text (an upload that turned the line into a file card), when it goes to the start of the
 * next line that does, or the end of the one before.
 */
export const caretBeside = (doc: ReadonlyArray<Block>, byId: ReadonlyMap<string, Block>, keep: Range): Range => {
	const block = byId.get(keep.anchor.block)
	if (!isCollapsed(keep) || block === undefined || isTextBlock(block)) return keep
	const at = doc.findIndex((b) => b.id === block.id)
	const after = doc.slice(at + 1).find(isTextBlock)
	if (after !== undefined) return { anchor: { block: after.id, offset: 0 }, focus: { block: after.id, offset: 0 } }
	const before = doc.slice(0, at).findLast(isTextBlock)
	if (before === undefined) return keep
	const offset = contentLength(before.content)
	return { anchor: { block: before.id, offset }, focus: { block: before.id, offset } }
}
