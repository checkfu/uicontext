import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { FileName } from "../../src/FileList.ts"
import { Switch } from "../../src/Switch.ts"
import { find, mount, until } from "./harness.ts"

// Pieces on a page that runs right to left: what moves sideways moves the other way, and what is
// always read left to right (a file's name) still is.

let dispose = async () => {}
afterEach(() => dispose())

const Message = UiSchema.TaggedEnum({ Toggled: {} })
const Pieces = Html.component({ name: "Pieces", model: Schema.Null, message: Message }).make({
	init: () => null,
	update: { Toggled: () => null },
	view: (h) => h.div.attrs({ dir: "rtl" }).children(
		Switch(h, { checked: true, ariaLabel: "On", onToggle: () => Message.Toggled() }),
		h.div.attrs({ id: "name", style: "inline-size: 160px" }).children(FileName(h, "Quarterly operating report november.csv")),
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
