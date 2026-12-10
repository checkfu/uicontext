import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { emptyArt } from "../../src/EmptyArt.core.ts"
import { IllustratedEmpty } from "../../www/src/examples/empty-state/illustrated.ts"
import { only } from "../../src/Emit.ts"
import { RecordList } from "../../src/RecordList.ts"
import { find, mount } from "./harness.ts"

// The empty state's drawing: each of the kit's drawings draws all its shapes, in the theme's
// colors, and stays out of what a screen reader reads.

const Host = Html.component({ name: "EmptyArtHost", props: Schema.Struct({}), model: Schema.Struct({}), message: UiSchema.TaggedEnum({ Noop: {} }) }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) => IllustratedEmpty(h),
})

const EmptyList = Html.component({ name: "EmptyArtList", props: Schema.Struct({}), model: Schema.Struct({}), message: UiSchema.TaggedEnum({ Noop: {} }) }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) => RecordList(h, { props: { label: "Issues", records: [], fields: [], empty: { title: "No issues in this view", art: "views" } }, onEmit: only({}) }),
})

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

it("draws each drawing whole, hidden from screen readers, in the theme's tones", async () => {
	const mounted = mount(Host, {}, { width: 900, height: 900 })
	dispose = mounted.dispose
	await find(mounted.root, "svg[data-empty-art]")
	for (const name of Object.keys(emptyArt) as Array<keyof typeof emptyArt>) {
		const svg = mounted.root.querySelector<SVGSVGElement>(`svg[data-empty-art=${name}]`)!
		expect(svg.closest("[aria-hidden=true]")).not.toBeNull()
		const paths = [...svg.querySelectorAll("path")]
		expect(paths).toHaveLength(emptyArt[name].length)
		// every shape takes one of the theme's tones, so none falls back to the browser's black fill
		for (const path of paths) expect(path.getAttribute("class") ?? "").not.toBe("")
	}
})

it("draws a list's empty state with the drawing it names", async () => {
	const mounted = mount(EmptyList, {}, { width: 600, height: 400 })
	dispose = mounted.dispose
	await find(mounted.root, "svg[data-empty-art=views]")
	expect(mounted.root.textContent).toContain("No issues in this view")
})
