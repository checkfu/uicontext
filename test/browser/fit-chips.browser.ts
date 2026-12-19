import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import type { Property } from "../../src/domain/Record.ts"
import { ValueView } from "../../src/Property.ts"
import { mount, until } from "./harness.ts"

// A grid of tagged rows fits every line of chips in one pass: show everything, read every width, then
// hide what doesn't fit. Measuring line by line lays the page out once per chip.

const tags: Property = {
	key: "tags",
	label: "Tags",
	kind: "multiSelect",
	options: ["Billing", "Onboarding", "Enterprise", "Escalated", "Refund", "Bug", "Mobile", "Integrations"].map((label) => ({ value: label.toLowerCase(), label })),
}
const value = (tags.options ?? []).map((option) => option.value)
const ROWS = 40

const Grid = Html.component({ name: "Grid", props: Schema.Struct({ width: Schema.Number }), model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ({ model }) => model,
	view: (h) =>
		h.div.children(Array.from({ length: ROWS }, (_, row) =>
			h.div.key(String(row)).attrs({ style: `width: ${row % 2 === 0 ? h.props.width : 2000}px` }).children(ValueView(h, { property: tags, value })))),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("FitChips", () => {
	it("fits every line with one layout, each chip whole", async () => {
		// a read of a size after a chip was shown or hidden makes the browser lay the page out again
		let dirty = false
		let layouts = 0
		const hidden = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "hidden")!
		const read = (proto: object, name: string) => {
			const descriptor = Object.getOwnPropertyDescriptor(proto, name)!
			const original = descriptor.get ?? descriptor.value
			const counted = function (this: Element, ...args: Array<unknown>) {
				if (dirty) layouts++
				dirty = false
				return original.apply(this, args)
			}
			Object.defineProperty(proto, name, descriptor.get === undefined ? { ...descriptor, value: counted } : { ...descriptor, get: counted })
			return () => Object.defineProperty(proto, name, descriptor)
		}
		Object.defineProperty(HTMLElement.prototype, "hidden", { ...hidden, set(this: HTMLElement, value: boolean) { dirty = true; hidden.set!.call(this, value) } })
		const restore = [read(Element.prototype, "scrollWidth"), read(Element.prototype, "clientWidth"), read(Element.prototype, "getBoundingClientRect")]
		try {
			const mounted = mount(Grid, { width: 220 })
			dispose = mounted.dispose
			await until(() => mounted.root.querySelectorAll("[data-chip-more]:not([hidden])").length === ROWS / 2, "the narrow lines fold")
			// a layout or two for the whole grid, not one per chip
			expect(layouts).toBeLessThan(4)
			for (const more of mounted.root.querySelectorAll<HTMLElement>("[data-chip-more]")) {
				const line = more.parentElement!
				const edge = line.getBoundingClientRect().right
				const shown = line.querySelectorAll<HTMLElement>(":scope > [data-chip]:not([hidden])")
				for (const chip of shown) expect(chip.getBoundingClientRect().right).toBeLessThanOrEqual(edge + 0.5)
				if (more.hidden) expect(shown.length).toBe(value.length)
				else {
					expect(more.textContent).toBe(`+${value.length - shown.length}`)
					expect(more.getAttribute("aria-label")).toContain(`and ${value.length - shown.length} more`)
					expect(more.getBoundingClientRect().right).toBeLessThanOrEqual(edge + 0.5)
				}
			}
		} finally {
			Object.defineProperty(HTMLElement.prototype, "hidden", hidden)
			for (const undo of restore) undo()
		}
	})

	it("keeps the first chip, narrowed to an ellipsis, when it and \"+N\" don't fit whole", async () => {
		const mounted = mount(Grid, { width: 72 })
		dispose = mounted.dispose
		await until(() => mounted.root.querySelectorAll("[data-chip-more]:not([hidden])").length >= ROWS / 2, "the narrow lines fold")
		const line = mounted.root.querySelector<HTMLElement>("[data-chip-more]:not([hidden])")!.parentElement!
		const edge = line.getBoundingClientRect().right
		const shown = line.querySelectorAll<HTMLElement>(":scope > [data-chip]:not([hidden])")
		expect(shown).toHaveLength(1)
		expect(shown[0]!.textContent).toBe("Billing")
		expect(shown[0]!.getBoundingClientRect().width).toBeGreaterThan(0)
		expect(shown[0]!.getBoundingClientRect().right).toBeLessThanOrEqual(edge + 0.5)
		expect(line.querySelector("[data-chip-more]")!.textContent).toBe(`+${value.length - 1}`)
	})

	it("folds every chip into \"+N\" alone where a list's row asks for the room (`wholeChips`)", async () => {
		const Whole = Html.component({ name: "Whole", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never }).make({
			init: () => ({}),
			update: ({ model }) => model,
			view: (h) => h.div.attrs({ role: "row", style: "width: 40px" }).children(ValueView(h, { property: tags, value, wholeChips: true })),
		})
		const mounted = mount(Whole, {})
		dispose = mounted.dispose
		// 40px holds neither a chip beside "+N" nor "+N" alone at its widest, so the line folds to "+N"
		await until(() => mounted.root.querySelectorAll("[data-chip]:not([hidden])").length === 0, "every chip folds")
		const line = mounted.root.querySelector<HTMLElement>("[data-chip-more]")
		expect(line?.hidden).toBe(false)
		expect(line?.textContent).toBe(`+${value.length}`)
		expect(line?.getAttribute("aria-label")).toBe(`and ${value.length} more: ${tags.options?.map((option) => option.label).join(", ")}`)
	})
})
