import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { ConversationIcon } from "../../src/ChannelSidebar.ts"
import { mount, until } from "./harness.ts"

// A group's two faces sit on the diagonal. The front one may cover the back one's edge, never the
// middle, where its initial is.

const Host = Html.component({ name: "ConversationIconHost", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	// a row lays the icon out as a flex item, as the sidebar and the DMs list do
	view: (h) => h.div.attrs({ style: "display: flex; padding: 16px" }).children(
		ConversationIcon(h, { id: "g", name: "Mira Patel, Dana Ruiz", kind: "group", people: [{ id: "mira", name: "Mira Patel" }, { id: "dana", name: "Dana Ruiz" }] }, true),
	),
})

let dispose = async () => {}
afterEach(() => dispose())

it("keeps the back face's initial in view in a group's large icon", async () => {
	const mounted = mount(Host, {}, { width: 200, height: 100 })
	dispose = mounted.dispose
	const faces = () => [...mounted.root.querySelectorAll<HTMLElement>("[aria-hidden=true] > span")]
	await until(() => faces().length === 2, "both faces draw")
	const [back, front] = faces() as [HTMLElement, HTMLElement]
	const b = back.getBoundingClientRect()
	const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
	expect(back.contains(hit)).toBe(true)
	expect(front.contains(hit)).toBe(false)
})
