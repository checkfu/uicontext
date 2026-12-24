import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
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
