import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { Input, InputGroup } from "../../src/FormControls.ts"
import { find, mount } from "./harness.ts"

const Host = Html.component({
	name: "InputGroupSmall",
	props: Schema.Struct({ size: Schema.Literals(["sm", "md"]) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => InputGroup(h, { start: "https://", end: ".com" }, Input(h, { size: h.props.size }).attrs({ "aria-label": "Site" })),
})

let dispose = async () => {}
afterEach(() => dispose())

it.each(["sm", "md"] as const)("a %s input fills the group's frame", async (size) => {
	const mounted = mount(Host, { size })
	dispose = mounted.dispose
	const input = await find<HTMLInputElement>(mounted.root, "input")
	const frame = input.closest("[data-control-frame]")!
	const inner = frame.getBoundingClientRect()
	const field = input.getBoundingClientRect()
	// the field takes the frame's whole height: its negative margins lay it over the frame's border
	expect(field.height).toBeCloseTo(inner.height, 0)
})
