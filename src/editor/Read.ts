import { Schema } from "effect"
import { Block, BlockColor, type Inline, isTextBlock, markTags, type Mark, mentionRef, newBlockId, run, safeHref } from "../Blocks.ts"
import { el, isElement, isText } from "./Dom.ts"

// Reading blocks back from the DOM after the browser typed: a text container's inline content
// (`readInline`), the stray nodes moved back beside it first (`adopt`), and the whole page, in
// columns or out (`readAll`, `blockChildren`). `EditorMount.ts` reads what the person typed through
// these; `Draw.ts` is the other way round.

/** Reads a text container's inline content: text, marks, links and mentions. */
export const readInline = (container: HTMLElement): ReadonlyArray<Inline> => {
	const out: Array<Inline & { br?: true }> = []
	const walk = (node: Node, marks: ReadonlyArray<Mark>, href: string | undefined, tone: Pick<Inline, "color" | "highlight">) => {
		for (const child of Array.from(node.childNodes)) {
			if (isText(child)) {
				const text = child.data.replaceAll("\u200B", "")
				if (text !== "") out.push({ ...run(text, marks, href), ...tone })
			} else if (isElement(child)) {
				if (child.dataset.mention !== undefined) {
					const label = child.dataset.label ?? child.textContent ?? ""
					const link = child.getAttribute("href")
					out.push({
						text: label,
						mention: mentionRef(child.dataset.mention, child.dataset.id ?? "", label, link, child.dataset.icon),
					})
				} else if (child.tagName === "BR") {
					out.push({ text: "\n", br: true })
				} else if (child.contentEditable !== "false") {
					const own = child.dataset.marks
					const added: ReadonlyArray<Mark> =
						own !== undefined ? (own.split(" ").filter(Boolean) as ReadonlyArray<Mark>) : [markTags.get(child.tagName)].filter((m) => m !== undefined)
					const link = child.tagName === "A" ? (safeHref(child.getAttribute("href") ?? "") ?? href) : href
					const color = child.dataset.color
					const highlight = child.dataset.highlight
					walk(child, [...marks, ...added], link, {
						...tone,
						...(color !== undefined && Schema.is(BlockColor)(color) ? { color } : {}),
						...(highlight !== undefined && Schema.is(BlockColor)(highlight) ? { highlight } : {}),
					})
				}
			}
		}
	}
	walk(container, [], undefined, {})
	// the last break only holds the line open
	if (out.at(-1)?.br === true) out.pop()
	return out.map(({ br: _, ...inline }) => inline)
}

/** Moves anything the browser typed beside a block's text into it. */
export const adopt = (blockEl: HTMLElement) => {
	const container = blockEl.querySelector<HTMLElement>("[data-text]")
	if (container === null) return
	let after = false
	for (const child of Array.from(blockEl.childNodes)) {
		if (child === container) {
			after = true
			continue
		}
		if (isElement(child) && child.contentEditable === "false") continue
		if (after) container.append(child)
		else container.insertBefore(child, container.firstChild)
	}
}

export const readAll = (root: HTMLElement, byId: ReadonlyMap<string, Block>): ReadonlyArray<Block> => {
	const out: Array<Block> = []
	const used = new Set<string>()
	let loose: Array<Inline> = []
	let looseColumn: number | undefined
	const flushLoose = () => {
		if (loose.length > 0) {
			out.push({ id: newBlockId(), type: "paragraph", content: loose, ...(looseColumn === undefined ? {} : { column: looseColumn }) })
		}
		loose = []
	}
	// a row of columns holds its blocks one column after another
	const children = Array.from(root.childNodes).flatMap((child): ReadonlyArray<readonly [ChildNode, number | undefined]> =>
		isElement(child) && child.dataset.columns !== undefined
			? Array.from(child.childNodes).flatMap((column) => {
					const at = isElement(column) ? Number(column.dataset.column) : Number.NaN
					return Array.from(column.childNodes, (node) => [node, Number.isNaN(at) ? undefined : at] as const)
				})
			: [[child, undefined] as const],
	)
	for (const [child, column] of children) {
		if (column !== looseColumn) flushLoose()
		looseColumn = column
		if (isText(child)) {
			if (child.data !== "") loose.push({ text: child.data })
			continue
		}
		if (!isElement(child)) continue
		const id = child.dataset.block
		const known = id === undefined ? undefined : byId.get(id)
		if (known === undefined) {
			const span = el("span")
			span.append(...Array.from(child.childNodes).map((n) => n.cloneNode(true)))
			loose.push(...readInline(span))
			continue
		}
		flushLoose()
		const fresh = used.has(known.id) ? newBlockId() : known.id
		used.add(fresh)
		if (!isTextBlock(known)) {
			out.push({ ...known, id: fresh })
			continue
		}
		adopt(child)
		const container = child.querySelector<HTMLElement>("[data-text]")
		out.push({ ...known, id: fresh, content: container === null ? [] : readInline(container) })
	}
	flushLoose()
	return out
}

/** The block elements in document order, the ones inside columns included, and anything else there. */
export const blockChildren = (root: HTMLElement, rows: ReadonlyMap<string, HTMLElement>): ReadonlyArray<ChildNode> => {
	// plain loops: this runs on every key, over every block of a long page
	const out: Array<ChildNode> = []
	const rowElements = new Set<Node>(rows.values())
	for (let child = root.firstChild; child !== null; child = child.nextSibling) {
		if (!rowElements.has(child)) {
			out.push(child)
			continue
		}
		for (let column = child.firstChild; column !== null; column = column.nextSibling) {
			for (let node = column.firstChild; node !== null; node = node.nextSibling) out.push(node)
		}
	}
	return out
}
