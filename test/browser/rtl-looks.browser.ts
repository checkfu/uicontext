import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { Diff } from "../../src/Diff.ts"
import { FileName } from "../../src/FileList.ts"
import { Switch } from "../../src/Switch.ts"
import { find, mount, until } from "./harness.ts"

// Pieces on a page that runs right to left: what moves sideways moves the other way, and what is
// always read left to right (a file's name) still is.

let dispose = async () => {}
afterEach(() => dispose())

const Message = UiSchema.TaggedEnum({ Toggled: {} })
const noop = new Proxy({}, { get: () => () => undefined })
const Pieces = Html.component({ name: "Pieces", model: Schema.Null, message: Message }).make({
	init: () => null,
	update: { Toggled: () => null },
	view: (h) => h.div.attrs({ dir: "rtl" }).children(
		Switch(h, { checked: true, ariaLabel: "On", onToggle: () => Message.Toggled() }),
		h.div.attrs({ id: "name", style: "inline-size: 160px" }).children(FileName(h, "Quarterly operating report november.csv")),
		Diff(h, { props: { id: "code", title: "code.ts", before: "f(a, {\n})", after: "f(b, {\n})", language: "ts" }, onEmit: noop as never }),
	),
})

it("an on switch's thumb stays inside its track", async () => {
	const mounted = mount(Pieces, {})
	dispose = mounted.dispose
	const track = (await find(mounted.root, "[role=switch]")).getBoundingClientRect()
	const thumb = await find(mounted.root, "[role=switch] > span")
	await until(() => {
		const at = thumb.getBoundingClientRect()
		return at.left >= track.left && at.right <= track.left + track.width / 2 + 2
	}, "the thumb at the track's far end, on the left")
})

it("a file name cut in the middle still reads from its first letter to its extension", async () => {
	const mounted = mount(Pieces, {})
	dispose = mounted.dispose
	const row = (await find(mounted.root, "#name")).getBoundingClientRect()
	const [head, tail] = [...mounted.root.querySelectorAll("#name [aria-hidden]")].map((e) => e.getBoundingClientRect())
	expect(tail!.left).toBeGreaterThanOrEqual(head!.right - 0.5)
	expect(tail!.right).toBeLessThanOrEqual(row.right + 0.5)
})

it("a diff's code reads left to right", async () => {
	const mounted = mount(Pieces, {})
	dispose = mounted.dispose
	await find(mounted.root, "#code td, table td")
	const cell = [...mounted.root.querySelectorAll("td")].find((td) => td.textContent === "})")!
	expect(getComputedStyle(cell).direction).toBe("ltr")
	const words = document.createRange()
	words.selectNodeContents(cell)
	expect(words.getBoundingClientRect().left - cell.getBoundingClientRect().left).toBeLessThan(24)
})
