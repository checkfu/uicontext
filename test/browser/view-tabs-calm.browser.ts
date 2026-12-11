import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { type Property, viewOf } from "../../src/domain/Record.ts"
import { ViewToolbar } from "../../src/Filter.ts"
import { only } from "../../src/Emit.ts"
import { find, mount, until } from "./harness.ts"

// A view bar's saved views: at most four pills in a 44px row, outlined, the shown one filled, and the
// rest in a menu beside them.

const fields: ReadonlyArray<Property> = [{ key: "value", label: "Value", kind: "number" }]
const views = ["All", "Mine", "Open", "Closed", "Late", "Shared"].map((label) => ({ id: label.toLowerCase(), label, view: viewOf({ layout: "table" }) }))

const Message = UiSchema.TaggedEnum({ Picked: { view: Schema.String } })
const Host = Html.component({ name: "TabsHost", props: Schema.Struct({ active: Schema.String }), model: Schema.Struct({ picked: Schema.String }), message: Message }).make({
	init: () => ({ picked: "" }),
	update: { Picked: ($, { view }) => $.evolve({ picked: view }) },
	view: (h, model) =>
		h.div.children(
			ViewToolbar(h, {
				props: { label: "Deals", fields, view: viewOf({ layout: "table" }), views, active: h.props.active, layouts: ["table"] },
				onEmit: only({ RequestedSelectView: ({ view }) => Message.Picked({ view }) }),
			}),
			h.output.children(model.picked),
		),
})

let dispose = () => {}
afterEach(() => dispose())

const tabsOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>("nav button[aria-current], nav button:not([aria-haspopup])")]

it("shows four views as outlined pills, the shown one filled, in a 44px row", async () => {
	const mounted = mount(Host, { active: "mine" }, { width: 900, height: 300 })
	dispose = mounted.dispose
	const shown = await find(mounted.root, "nav button[aria-current=true]")
	await until(() => getComputedStyle(shown).height === "28px", "the pills are 28px tall")
	expect(tabsOf(mounted.root).map((b) => b.textContent)).toEqual(["All", "Mine", "Open", "Closed"])
	const other = tabsOf(mounted.root).find((b) => b.textContent === "All")!
	expect(getComputedStyle(other).borderTopWidth).toBe("1px")
	// the shown pill's edge takes its fill's colour; the others keep the line
	await until(() => getComputedStyle(shown).borderTopColor !== getComputedStyle(other).borderTopColor, "the shown pill is filled")
	expect(getComputedStyle(other).fontSize).toBe("13px")
	expect(getComputedStyle(other).borderTopLeftRadius).not.toBe("0px")
	expect(mounted.root.querySelector("nav")!.parentElement!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
	// the rest are a menu beside them
	await userEvent.click(await find(mounted.root, "nav button[aria-haspopup]"))
	const late = await find(document, "[data-menu-item=late]")
	await userEvent.click(late)
	await until(() => mounted.root.querySelector("output")?.textContent === "late", "picking one shows it")
})

it("keeps the shown view among the four when it's past them", async () => {
	const mounted = mount(Host, { active: "shared" }, { width: 900, height: 300 })
	dispose = mounted.dispose
	await find(mounted.root, "nav button[aria-current=true]")
	expect(tabsOf(mounted.root).map((b) => b.textContent)).toEqual(["All", "Mine", "Open", "Shared"])
	expect((await find(mounted.root, "nav button[aria-haspopup]")).textContent).toContain("2 more")
})

it("keeps the filter and display row behind a button until it's asked for", async () => {
	const mounted = mount(Host, { active: "all" }, { width: 900, height: 300 })
	dispose = mounted.dispose
	const toggle = await find(mounted.root, "button[aria-label='Filter and display']")
	expect(toggle.getAttribute("aria-expanded")).toBe("false")
	expect(mounted.root.querySelector("[role=group] > div:nth-child(2)")).toBeNull()
	await userEvent.click(toggle)
	await until(() => toggle.getAttribute("aria-expanded") === "true", "the row comes out")
	const row = document.getElementById(toggle.getAttribute("aria-controls")!)
	expect(row?.textContent).toContain("Filter")
})
