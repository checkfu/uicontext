import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { EmptyList } from "../../www/src/examples/record-list/empty.ts"
import { NoMatches } from "../../www/src/examples/record-list/own-empty.ts"
import { DataGrid } from "../../src/DataGrid.ts"
import { EmptyState } from "../../src/States.ts"
import { issueFields } from "../../www/src/examples/_shared/issues.ts"
import { mount, until } from "./harness.ts"

// A slot's content is opaque to the piece, so whether the caller filled `slots.empty` is read by CSS:
// these check what actually shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const shows = (root: HTMLElement, text: string) =>
	[...root.querySelectorAll<HTMLElement>("p, h2, h3")].some((el) => el.textContent?.includes(text) === true && el.checkVisibility())

it("shows the caller's empty state in place of the list's own, and the rows once there are some", async () => {
	const m = mount(NoMatches, {}, { width: 600 })
	mounted.push(m)
	await until(() => shows(m.root, "No issues match"), "the caller's empty state shows")
	expect(shows(m.root, "Nothing here")).toBe(false)
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Clear search")!)
	await until(() => m.root.textContent?.includes("Dark mode toggle") === true, "the rows show")
	expect(shows(m.root, "No issues match")).toBe(false)
})

it("keeps the list's own empty state when no slot is passed", async () => {
	const m = mount(EmptyList, {}, { width: 600 })
	mounted.push(m)
	await until(() => shows(m.root, "No issues yet"), "the list's empty state shows")
})

it("does the same for a table", async () => {
	const Page = (own: boolean) =>
		Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({
			init: () => ({}),
			update: ($) => $.model,
			view: (h) =>
				DataGrid(h, {
					props: { label: "Issues", records: [], fields: issueFields, title: { label: "Issue" }, empty: { title: "No rows here" } },
					...(own ? { slots: { empty: EmptyState(h, { title: "Import a spreadsheet" }) } } : {}),
				}),
		})
	const withSlot = mount(Page(true), {}, { width: 600 })
	mounted.push(withSlot)
	await until(() => shows(withSlot.root, "Import a spreadsheet"), "the caller's empty state shows")
	expect(shows(withSlot.root, "No rows here")).toBe(false)
	const without = mount(Page(false), {}, { width: 600 })
	mounted.push(without)
	await until(() => shows(without.root, "No rows here"), "the table's own empty state shows")
})
