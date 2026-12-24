import { afterEach, expect, it } from "vitest"
import { commands, page, userEvent } from "vitest/browser"
import { DeployConfig } from "../../www/src/examples/code-input/demo.ts"
import { CodeInputWorstCase } from "../../www/src/examples/code-input/worst-case.ts"
import { find, frames, mount, until } from "./harness.ts"

// Code typed with real keys: the two layers stay together, Undo is the browser's, and Tab has a way out.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
	await page.viewport(1200, 800)
})
const open = (component: unknown, width = 700) => {
	const m = mount(component, {}, { width })
	mounted.push(m)
	return m.root
}

const copyOf = (area: HTMLTextAreaElement) => {
	const copy = area.nextElementSibling
	if (copy === null) throw new Error("The field has no colored copy.")
	return copy
}
const textOf = (row: Element) => row.lastElementChild?.textContent ?? ""
const shown = (area: HTMLTextAreaElement) => [...copyOf(area).children].map(textOf).join("\n")
const settled = (area: HTMLTextAreaElement) => until(() => shown(area) === area.value, "the copy shows the text")

/** Letters of the copy that aren't where the textarea has them, by asking the browser which letter is under each one's start. */
const drifted = (area: HTMLTextAreaElement, rows: ReadonlyArray<number>) => {
	const wrong: Array<string> = []
	let asked = 0
	const scroller = area.parentElement
	if (scroller === null) throw new Error("The field has no scroller.")
	let start = 0
	const starts = area.value.split("\n").map((line) => (start += line.length + 1) - line.length - 1)
	for (const row of rows) {
		const line = copyOf(area).children[row]?.lastElementChild
		if (!line) continue
		line.scrollIntoView({ block: "center", inline: "start" })
		const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
		let before = 0
		for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
			const text = node.textContent ?? ""
			for (let i = 0; i < text.length; i++) {
				// one letter of a joined face or a right-to-left word has no start of its own to point at
				if (!/[\x21-\x7e]/u.test(text[i] ?? "")) continue
				const range = document.createRange()
				range.setStart(node, i)
				range.setEnd(node, i + 1)
				const box = range.getBoundingClientRect()
				const view = scroller.getBoundingClientRect()
				if (box.left < view.left || box.right > view.right - 20) continue
				asked++
				const hit = document.caretPositionFromPoint(box.left + 1, box.top + box.height / 2)
				const expected = (starts[row] ?? 0) + before + i
				if (hit?.offsetNode !== area || hit.offset !== expected) wrong.push(`${row + 1}:${before + i} ${text[i]} is at ${hit?.offset}, not ${expected}`)
			}
			before += text.length
		}
	}
	return asked > 100 ? wrong : [`Only ${asked} letters could be asked about.`]
}
/** The textarea is exactly as big as its text, so it never scrolls inside its box. */
const fits = (area: HTMLTextAreaElement) => area.scrollWidth <= area.clientWidth && area.scrollHeight <= area.clientHeight && area.scrollTop === 0 && area.scrollLeft === 0

it("types, indents and undoes as the browser does, and marks the line that breaks", async () => {
	const root = open(DeployConfig)
	const area = await find<HTMLTextAreaElement>(root, "textarea")
	const before = area.value
	area.focus()
	area.setSelectionRange(before.indexOf("\n  \"region\"") - 1, before.indexOf("\n  \"region\"") - 1)
	await userEvent.keyboard("{Delete}")
	await until(() => root.querySelector("li")?.textContent?.startsWith("Line 3: ") === true, "the error is written out")
	expect(area.getAttribute("aria-invalid")).toBe("true")
	expect(area.getAttribute("aria-describedby")).toContain("deploy-config-problems")
	await userEvent.keyboard(",{Enter}\"x\": 1,")
	expect(area.value).toBe(before.replace("\n  \"region\"", "\n  \"x\": 1,\n  \"region\""))
	await settled(area)
	expect(area.hasAttribute("aria-invalid")).toBe(false)

	// two lines selected, in and out
	const typed = area.value
	area.setSelectionRange(typed.indexOf("region"), typed.indexOf("timeout"))
	await userEvent.keyboard("{Tab}")
	expect(area.value).toBe(typed.replace("  \"region\"", "    \"region\"").replace("  \"timeout\"", "    \"timeout\""))
	expect(area.value.slice(area.selectionStart, area.selectionEnd)).toBe("region\": \"fra1\",\n    \"")
	await userEvent.keyboard("{Shift>}{Tab}{/Shift}")
	expect(area.value).toBe(typed)
	expect(document.activeElement).toBe(area)

	// every edit is the browser's to undo
	for (let i = 0; i < 20 && area.value !== before; i++) await userEvent.keyboard("{ControlOrMeta>}z{/ControlOrMeta}")
	expect(area.value).toBe(before)
	await settled(area)
})

it("leaves with Escape then Tab, and says so", async () => {
	const root = open(DeployConfig)
	const area = await find<HTMLTextAreaElement>(root, "textarea")
	const after = document.createElement("button")
	root.append(after)
	area.focus()
	const said = () => root.querySelector("[translate=no] [role=status]")?.textContent
	await userEvent.keyboard("{Escape}")
	expect(said()).toBe("Tab now leaves the field.")
	// another key goes back to typing
	await userEvent.keyboard("a{Tab}")
	expect(said()).toBe("")
	expect(document.activeElement).toBe(area)
	const before = area.value
	await userEvent.keyboard("{Escape}{Tab}")
	expect(document.activeElement).toBe(after)
	expect(area.value).toBe(before)
	expect(said()).toBe("")
	await userEvent.keyboard("{Shift>}{Tab}{/Shift}{Escape}{Shift>}{Tab}{/Shift}")
	expect(document.activeElement).not.toBe(area)
})

it("keeps the copy under every letter: tabs, wide letters, long lines, wrapping, right-to-left pages and touch", async () => {
	for (const touch of [false, true]) {
		await commands.touchScreen(touch)
		try {
			const root = open(CodeInputWorstCase, touch ? 360 : 700)
			const [, mixed, wrapped] = await find(root, "textarea[aria-label='التفاف']").then(() => [...root.querySelectorAll("textarea")])
			if (mixed === undefined || wrapped === undefined) throw new Error("A field is missing.")
			for (const area of [mixed, wrapped]) {
				await settled(area)
				expect(fits(area)).toBe(true)
				expect(getComputedStyle(area).direction).toBe("ltr")
				expect(getComputedStyle(area).fontSize).toBe(touch ? "16px" : "12px")
				expect(drifted(area, [0, 1, 2, 3, 4, 5, 6, 7])).toEqual([])
				// a line break at the end has a line of its own, for the caret
				expect(copyOf(area).children).toHaveLength(area.value.split("\n").length)
			}
		} finally {
			await commands.touchScreen(false)
			await mounted.pop()?.dispose()
		}
	}
})

it("follows the caret, and draws only the line typed in, in a file of 2,000 lines", async () => {
	const root = open(CodeInputWorstCase)
	const area = await find<HTMLTextAreaElement>(root, "textarea[aria-label='File']")
	await settled(area)
	const scroller = area.parentElement
	if (scroller === null) throw new Error("The field has no scroller.")
	const last = copyOf(area).children.length
	area.focus()
	area.setSelectionRange(area.value.length, area.value.length)
	await userEvent.keyboard("{Enter}// the end")
	await settled(area)
	await until(() => scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 40, "the caret is in view")
	expect(fits(area)).toBe(true)
	// only the line typed in is drawn again
	const drawn = new Set<Element | undefined>()
	const watch = new MutationObserver((changes) => {
		for (const { target } of changes) drawn.add([...copyOf(area).children].find((row) => row.contains(target)))
	})
	watch.observe(copyOf(area), { subtree: true, childList: true, characterData: true, attributes: true })
	await userEvent.keyboard("!")
	await settled(area)
	await frames(1)
	watch.disconnect()
	expect([...drawn]).toEqual([copyOf(area).children[last]])
	expect(drifted(area, [0, 1, 2, 3, 4, 5, 1000, 1001, 1002, 1003, last])).toEqual([])
})
