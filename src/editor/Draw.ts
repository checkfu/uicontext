import {
	Block,
	BlockType,
	type Heading,
	type Inline,
	folds,
	frameSrc,
	imageSrc,
	isMath,
	isTextBlock,
	mediaSrc,
	plainText,
	safeHref,
	tableRows,
} from "../Blocks.ts"
import {
	blockStyle,
	blockStyles,
	blockTag,
	classOf,
	codeLanguages,
	FRAME_ALLOW,
	FRAME_SANDBOX,
	headingAnchor,
	isPerson,
	isTime,
	layTex,
	markerStyle,
	markStyle,
	mentionStyle,
	PAGE_GLYPH,
	textColorStyle,
	textDirection,
	textStyle,
	tocLevels,
	type TexKit,
} from "../EditorBlocks.ts"
import type { EditorArgs } from "../EditorMount.ts"
import { parseTex } from "../Tex.ts"
import { iconPaths } from "../icons/paths.ts"
import { el } from "./Dom.ts"
import { uploadRow } from "./Files.ts"

// Drawing blocks into the contenteditable: each block type's element (`drawBlock`), the text container
// and the inline content inside it (text with marks, links, mentions and equations), and the key that
// says whether a drawn block still shows its block (`drawnKey`). `EditorMount.ts` draws the page with
// these; `Read.ts` reads what was drawn here back.

export const typePlaceholder: Partial<Record<BlockType, string>> = {
	heading1: "Heading 1",
	heading2: "Heading 2",
	heading3: "Heading 3",
	bulleted: "List",
	numbered: "List",
	todo: "To-do",
	toggle: "Toggle",
	quote: "Quote",
	callout: "Callout",
}

const domKit: TexKit<Node> = {
	node: (tag, styles, children, grid) => {
		const node = document.createElement(tag)
		node.className = classOf(...styles)
		if (grid !== undefined) node.style.gridTemplateColumns = grid
		node.append(...children)
		return node
	},
	text: (value) => document.createTextNode(value),
}

const fillInline = (container: HTMLElement, content: ReadonlyArray<Inline>) => {
	for (const inline of content) {
		if (inline.mention !== undefined && isMath(inline.mention)) {
			const m = inline.mention
			const tex = parseTex(m.label)
			const chip = el("span", classOf(blockStyles.mathInline, ...(tex === undefined ? [blockStyles.mathSource] : [])))
			chip.contentEditable = "false"
			chip.dataset.mention = m.kind
			chip.dataset.id = m.id
			chip.dataset.label = m.label
			chip.setAttribute("role", "math")
			chip.setAttribute("aria-label", m.label)
			if (tex === undefined) chip.textContent = m.label
			else chip.append(layTex(domKit, tex))
			container.append(chip)
			continue
		}
		if (inline.mention !== undefined) {
			const m = inline.mention
			const href = m.href === undefined ? undefined : safeHref(m.href)
			const look = classOf(...mentionStyle(m))
			const chip = href === undefined ? el("span", look) : el("a", look)
			if (href !== undefined) chip.setAttribute("href", href)
			chip.contentEditable = "false"
			chip.dataset.mention = m.kind
			chip.dataset.id = m.id
			chip.dataset.label = m.label
			if (m.icon !== undefined) chip.dataset.icon = m.icon
			if (isPerson(m) || isTime(m)) {
				const at = el("span", classOf(blockStyles.mentionAt))
				at.textContent = "@"
				chip.append(at, m.label)
				if (m.kind === "reminder") {
					const clock = el("span", classOf(blockStyles.mentionAfter))
					clock.setAttribute("aria-hidden", "true")
					clock.textContent = "⏰"
					chip.append(clock)
				}
			} else {
				if (m.icon !== undefined) {
					const icon = el("span", classOf(blockStyles.mentionIcon))
					icon.setAttribute("aria-hidden", "true")
					icon.textContent = m.icon
					chip.append(icon)
				} else chip.append(pageGlyph())
				const name = el("span", classOf(blockStyles.mentionObject))
				name.textContent = m.label
				chip.append(name)
			}
			container.append(chip)
			continue
		}
		const marks = inline.marks ?? []
		let node: Node = document.createTextNode(inline.text)
		if (marks.length > 0) {
			const tag = marks.includes("code") ? "code" : marks.includes("bold") ? "strong" : marks.includes("italic") ? "em" : "span"
			const run = el(tag, classOf(...marks.map((mark) => markStyle[mark])))
			run.dataset.marks = marks.join(" ")
			run.append(node)
			node = run
		}
		if (inline.color !== undefined || inline.highlight !== undefined) {
			const tone = el("span", classOf(...textColorStyle(inline)))
			if (inline.color !== undefined) tone.dataset.color = inline.color
			if (inline.highlight !== undefined) tone.dataset.highlight = inline.highlight
			tone.append(node)
			node = tone
		}
		const href = inline.href === undefined ? undefined : safeHref(inline.href)
		if (href !== undefined) {
			const link = el("a", classOf(blockStyles.link))
			link.setAttribute("href", href)
			link.setAttribute("rel", "noopener noreferrer")
			link.append(node)
			node = link
		}
		container.append(node)
	}
	// an empty line, or one ending in a line break, needs a placeholder break to show its last line
	const last = content.at(-1)
	if (last === undefined || (last.mention === undefined && last.text.endsWith("\n"))) {
		const br = el("br")
		br.dataset.trailing = ""
		container.append(br)
	}
}

const SVG = "http://www.w3.org/2000/svg"
/** The pencil on the small button that edits a button block's steps. */
const pencilGlyph = () => {
	const svg = document.createElementNS(SVG, "svg")
	svg.setAttribute("viewBox", "0 0 24 24")
	svg.setAttribute("width", "14")
	svg.setAttribute("height", "14")
	svg.setAttribute("aria-hidden", "true")
	svg.setAttribute("fill", "none")
	svg.setAttribute("stroke", "currentColor")
	svg.setAttribute("stroke-width", "2")
	svg.setAttribute("stroke-linecap", "round")
	svg.setAttribute("stroke-linejoin", "round")
	const path = document.createElementNS(SVG, "path")
	path.setAttribute("d", iconPaths.pencil)
	svg.append(path)
	return svg
}
const pageGlyph = () => {
	const svg = document.createElementNS(SVG, "svg")
	svg.setAttribute("viewBox", "0 0 16 16")
	svg.setAttribute("aria-hidden", "true")
	svg.setAttribute("fill", "none")
	svg.setAttribute("stroke", "currentColor")
	svg.setAttribute("stroke-width", "1.3")
	svg.setAttribute("stroke-linejoin", "round")
	svg.setAttribute("class", classOf(blockStyles.mentionGlyph))
	const path = document.createElementNS(SVG, "path")
	path.setAttribute("d", PAGE_GLYPH)
	svg.append(path)
	return svg
}

const textContainer = (block: Block) => {
	const container = el(block.type === "code" ? "code" : "span", classOf(...textStyle(block)))
	container.dataset.text = ""
	if (block.type === "code") container.spellcheck = false
	fillInline(container, block.content)
	return container
}

/** Sets the block's own reading direction from its text, or lets it follow the page. */
export const readsIn = (node: HTMLElement, block: Block) => {
	const dir = block.type === "code" ? "ltr" : isTextBlock(block) ? textDirection(plainText(block.content)) : undefined
	if (dir === undefined) node.removeAttribute("dir")
	else node.dir = dir
}

const marker = (block: Block) => {
	const span = el("span", classOf(...markerStyle(block)))
	span.contentEditable = "false"
	return span
}

const englishWords: EditorArgs["words"] = {
	contents: "Table of contents",
	contentsEmpty: "Add headings to the page and they're listed here.",
	database: "Database",
	button: "Button",
	editButton: "Edit button",
	addRow: "Add a row",
	addColumn: "Add a column",
	uploading: "Uploading",
	cancel: "Cancel",
	retry: "Retry",
	remove: "Remove",
}

export const drawBlock = (
	block: Block,
	first: boolean,
	number: number | undefined,
	hidden: boolean,
	headings: ReadonlyArray<Heading> = [],
	words: EditorArgs["words"] = englishWords,
): HTMLElement => {
	const node = el(isTextBlock(block) ? (blockTag(block) as keyof HTMLElementTagNameMap) : "div", classOf(...blockStyle(block, first, hidden)))
	node.dataset.block = block.id
	node.dataset.type = block.type
	readsIn(node, block)
	if (number !== undefined) node.dataset.number = String(number)
	switch (block.type) {
		case "divider": {
			node.contentEditable = "false"
			node.append(el("hr", classOf(blockStyles.rule)))
			return node
		}
		case "toc": {
			// each heading is a link that moves the caret to it; the list is drawn again when a heading changes
			node.contentEditable = "false"
			const nav = el("nav", classOf(blockStyles.toc))
			nav.setAttribute("aria-label", words.contents)
			if (headings.length === 0) {
				const empty = el("span", classOf(blockStyles.tocEmpty))
				empty.textContent = words.contentsEmpty
				nav.append(empty)
			}
			for (const heading of headings) {
				const link = el("a", classOf(blockStyles.tocLink, tocLevels[heading.level]))
				link.setAttribute("href", `#${headingAnchor(heading.id)}`)
				link.dataset.action = "toc"
				link.dataset.target = heading.id
				link.textContent = heading.text
				nav.append(link)
			}
			node.append(nav)
			return node
		}
		case "button": {
			// a real button with its label, and a small one beside it that opens its steps
			node.contentEditable = "false"
			const face = el("button", classOf(blockStyles.buttonFace))
			face.type = "button"
			face.dataset.action = "press-button"
			face.textContent = plainText(block.content) || words.button
			const edit = el("button", classOf(blockStyles.buttonEdit))
			edit.type = "button"
			edit.dataset.action = "edit-button"
			edit.setAttribute("aria-label", words.editButton)
			edit.title = words.editButton
			edit.append(pencilGlyph())
			node.append(face, edit)
			return node
		}
		case "table": {
			// each cell is a small editable line of its own; + below and beside add a row and a column
			node.contentEditable = "false"
			const frame = el("div", classOf(blockStyles.tableFrame))
			frame.dataset.table = ""
			const scroll = el("div", classOf(blockStyles.tableScroll))
			const table = el("table", classOf(blockStyles.table))
			const body = el("tbody")
			tableRows(block).forEach((cells, row) => {
				const tr = el("tr")
				cells.forEach((content, column) => {
					const head = row === 0 && block.table?.header === true
					const td = el(head ? "th" : "td", classOf(blockStyles.cell, head && blockStyles.headCell))
					if (head) td.setAttribute("scope", "col")
					const text = el("div", classOf(blockStyles.cellText))
					text.contentEditable = "true"
					text.dataset.cell = ""
					text.dataset.row = String(row)
					text.dataset.column = String(column)
					fillInline(text, content)
					td.append(text)
					tr.append(td)
				})
				body.append(tr)
			})
			table.append(body)
			scroll.append(table)
			const add = (action: "add-row" | "add-column", label: string) => {
				const button = el("button", classOf(blockStyles.tableAdd, action === "add-row" ? blockStyles.tableAddRow : blockStyles.tableAddColumn))
				button.type = "button"
				button.tabIndex = -1
				button.dataset.action = action
				button.setAttribute("aria-label", label)
				button.title = label
				button.textContent = "+"
				return button
			}
			frame.append(scroll, add("add-column", words.addColumn), add("add-row", words.addRow))
			node.append(frame)
			return node
		}
		case "database": {
			// the app's view is placed over this space; its height follows the view's
			node.contentEditable = "false"
			node.dataset.database = block.id
			node.setAttribute("aria-label", block.embed?.title ?? words.database)
			return node
		}
		case "embed": {
			node.contentEditable = "false"
			const e = block.embed
			if (e === undefined) return node
			if (e.media === "math") {
				// an equation: typeset from the TeX in `detail`; what the subset can't read shows as written
				const source = e.detail ?? ""
				const tex = parseTex(source)
				node.setAttribute("role", "math")
				node.setAttribute("aria-label", source)
				const box = el(tex === undefined ? "code" : "div", classOf(blockStyles.math, ...(tex === undefined ? [blockStyles.mathSource] : [])))
				if (tex === undefined) box.textContent = source
				else {
					box.setAttribute("aria-hidden", "true")
					box.append(layTex(domKit, tex, true))
				}
				node.append(box)
				return node
			}
			// a video, a recording, a PDF or a web page plays or opens in the page, above its card; a file still uploading only shows its card
			const media = e.media === undefined || e.href === undefined || e.uploading === true ? undefined : e.media === "frame" ? frameSrc(e.href) : mediaSrc(e.href)
			if (e.media !== undefined && media !== undefined) {
				if (e.media === "frame") {
					const page = el("iframe", classOf(blockStyles.media, blockStyles.mediaFrame))
					page.src = media
					page.title = e.title
					page.loading = "lazy"
					page.setAttribute("sandbox", FRAME_SANDBOX)
					page.setAttribute("allow", FRAME_ALLOW)
					page.referrerPolicy = "strict-origin-when-cross-origin"
					page.allowFullscreen = true
					node.append(page)
				} else if (e.media === "pdf") {
					// the app serves the file as a PDF (and nothing else at that address), so the browser's viewer opens it
					const doc = el("iframe", classOf(blockStyles.media, blockStyles.mediaPdf))
					doc.src = media
					doc.title = e.title
					doc.loading = "lazy"
					node.append(doc)
				} else {
					const player = el(e.media, classOf(blockStyles.media))
					player.src = media
					player.controls = true
					player.preload = "metadata"
					player.setAttribute("aria-label", e.title)
					node.append(player)
				}
			}
			const href = e.href === undefined || e.uploading === true ? undefined : safeHref(e.href)
			const card = el(href === undefined ? "span" : "a", classOf(blockStyles.embed))
			if (href !== undefined) card.setAttribute("href", href)
			card.dataset.embed = ""
			const kind = el("span", classOf(blockStyles.embedKind))
			kind.textContent = e.kind
			const title = el("span", classOf(blockStyles.embedTitle))
			title.textContent = e.title
			card.append(kind, title)
			if (e.detail !== undefined) {
				const detail = el("span", classOf(blockStyles.embedDetail))
				detail.textContent = e.detail
				card.append(detail)
			}
			node.append(card)
			if (e.uploading === true) node.append(uploadRow(words))
			return node
		}
		case "todo": {
			// a label, so a press anywhere on the marker checks the box
			const box = el("label", classOf(...markerStyle(block), blockStyles.checkMarker))
			box.contentEditable = "false"
			const input = el("input", classOf(blockStyles.check))
			input.type = "checkbox"
			input.checked = block.checked === true
			input.dataset.action = "check"
			input.setAttribute("aria-label", block.checked === true ? "Done" : "Not done")
			box.append(input)
			node.append(box)
			break
		}
		case "heading1":
		case "heading2":
		case "heading3":
		case "toggle": {
			// a heading that folds gets a toggle's button; other headings have no marker
			if (!folds(block)) break
			const box = marker(block)
			const button = el("button", classOf(blockStyles.toggleButton, block.collapsed !== true && blockStyles.toggleOpen))
			button.type = "button"
			button.dataset.action = "toggle"
			button.setAttribute("aria-expanded", block.collapsed === true ? "false" : "true")
			button.setAttribute("aria-label", block.collapsed === true ? "Show what's inside" : "Hide what's inside")
			button.textContent = "▶"
			box.append(button)
			node.append(box)
			break
		}
		case "image": {
			const frame = el("span", classOf(blockStyles.pictureFrame))
			frame.contentEditable = "false"
			const src = block.image === undefined ? undefined : imageSrc(block.image.src)
			if (block.image === undefined || src === undefined) {
				// no picture yet: choose a file, or paste or drop one here
				const pick = el("span", classOf(blockStyles.picturePick))
				const button = el("label", classOf(blockStyles.pickButton))
				const input = el("input", classOf(blockStyles.pickInput))
				input.type = "file"
				input.accept = "image/*"
				input.dataset.action = "image-file"
				button.append(input, "Choose an image")
				const hint = el("span")
				hint.textContent = "or paste or drop one"
				pick.append(button, hint)
				frame.append(pick)
			} else {
				const img = el("img", classOf(blockStyles.picture, block.image.uploading === true && blockStyles.uploading))
				img.src = src
				img.alt = block.image.alt ?? plainText(block.content)
				img.draggable = false
				if (block.image.width !== undefined && block.image.height !== undefined) {
					img.width = block.image.width
					img.height = block.image.height
				}
				frame.append(img)
				if (block.image.uploading === true) {
					const label = el("span", classOf(blockStyles.uploadingLabel))
					label.setAttribute("role", "status")
					label.textContent = "Uploading…"
					frame.append(label)
				}
			}
			node.append(frame)
			break
		}
		case "callout": {
			const icon = el("span", classOf(blockStyles.calloutIcon))
			icon.contentEditable = "false"
			icon.setAttribute("aria-hidden", "true")
			icon.textContent = "💡"
			node.append(icon)
			break
		}
		case "code": {
			// the language, chosen from a list in the block's corner
			const label = el("span", classOf(blockStyles.codeLabel))
			label.contentEditable = "false"
			const select = el("select", classOf(blockStyles.codeLanguage))
			select.dataset.action = "language"
			select.setAttribute("aria-label", "Code language")
			const known = codeLanguages.some(([value]) => value === block.language)
			const options: ReadonlyArray<readonly [string, string]> =
				block.language === undefined || known ? codeLanguages : [...codeLanguages, [block.language, block.language]]
			for (const [value, name] of options) {
				const option = el("option")
				option.value = value
				option.textContent = name
				option.selected = value === (block.language ?? "")
				select.append(option)
			}
			label.append(select)
			node.append(label)
			break
		}
		default:
			break
	}
	node.append(textContainer(block))
	return node
}

/** What a block's element was drawn from: a block is drawn again only when this changes. */
export const drawnKey = (
	block: Block,
	index: number,
	numbers: ReadonlyMap<string, number>,
	hidden: ReadonlySet<string>,
	headings: ReadonlyArray<Heading>,
) => JSON.stringify([block, numbers.get(block.id) ?? 0, hidden.has(block.id), index === 0, block.type === "toc" ? headings : 0])
