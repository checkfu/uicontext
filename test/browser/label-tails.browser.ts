import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { Badge } from "../../src/Badge.ts"
import { Button, ButtonLabel } from "../../src/Button.ts"
import { Chip } from "../../src/Chip.ts"
import { SegmentedControl } from "../../src/SegmentedControl.ts"
import { ToggleGroup } from "../../src/ToggleGroup.ts"
import { find, mount } from "./harness.ts"

// A one-line label ends in "…" by hiding what overflows it, which also cut the tails off g and y
// where the line is only as tall as its letters.

let dispose = async () => {}
afterEach(() => dispose())

const Labels = Html.component({ name: "Labels", model: Schema.Null, message: Schema.Struct({ value: Schema.String }) }).make({
	init: () => null,
	update: ($) => $.model,
	view: (h) => h.div.attrs({ id: "labels" }).children(
		Button(h).children("Change gypsy"),
		Button(h).children(ButtonLabel(h, false, "Copy gypsy", "Copying gypsy…")),
		Badge(h, {}).children("Badge gypsy"),
		Chip(h, { label: "Chip gypsy" }),
		SegmentedControl(h, { label: "View", value: "a", options: [{ value: "a", label: "Segment gypsy" }, { value: "b", label: "Other gypsy" }], onChange: (value) => ({ value }) }),
		ToggleGroup(h, { label: "Kind", value: ["a"], items: [{ value: "a", label: "Toggle gypsy" }, { value: "b", label: "Another gypsy" }], onChange: (value) => ({ value: value.join() }) }),
	),
})

it("shows the tails of a label's letters whole", async () => {
	const mounted = mount(Labels, {}, { width: 900 })
	dispose = mounted.dispose
	const root = await find(mounted.root, "#labels")
	const labels = [...root.querySelectorAll<HTMLElement>("*")].filter((e) => getComputedStyle(e).textOverflow === "ellipsis" && [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.includes("gypsy")))
	expect(labels.length).toBeGreaterThanOrEqual(8)
	const cut = labels.filter((e) => {
		const text = document.createRange()
		text.selectNodeContents(e)
		const letters = text.getBoundingClientRect()
		const box = e.getBoundingClientRect()
		return letters.bottom > box.bottom + 0.5 || letters.top < box.top - 0.5
	})
	expect(cut.map((e) => e.textContent)).toEqual([])
})
