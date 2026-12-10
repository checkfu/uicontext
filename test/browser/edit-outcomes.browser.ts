import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it, vi } from "vitest"
import { page, userEvent } from "vitest/browser"
import { Detail } from "../../src/Detail.ts"
import { Edit, Outcome, type Item, type Property } from "../../src/Property.ts"
import { DataGrid } from "../../src/DataGrid.ts"
import { find, mount, until } from "./harness.ts"

const Message = UiSchema.TaggedEnum({
	Edited: { source: Schema.Literals(["grid", "panel"]), edit: Edit },
	RefusedGrid: {},
	AcceptedPanel: {},
})
const item: Item = { id: "record", title: "Shared record", values: { value: "Original value" } }
const property: Property = { key: "value", label: "Value", kind: "text" }
const refusal = "The grid edit was refused."

const Host = Html.component({
	name: "SharedEditOutcomes",
	model: Schema.Struct({
		grid: Schema.NullOr(Edit),
		panel: Schema.NullOr(Edit),
		outcomes: Schema.Array(Outcome),
	}),
	message: Message,
}).make({
	init: () => ({ grid: null, panel: null, outcomes: [] }),
	update: {
		Edited: ($, { source, edit }) => source === "grid" ? $.evolve({ grid: edit }) : $.evolve({ panel: edit }),
		RefusedGrid: ($) => {
			const request = $.model.grid?.request
			return request === undefined ? $.model : $.evolve({ outcomes: [{ _tag: "Refused" as const, request, reason: refusal }] })
		},
		AcceptedPanel: ($) => {
			const request = $.model.panel?.request
			return request === undefined ? $.model : $.evolve({ outcomes: (all) => [...all, { _tag: "Accepted" as const, request }] })
		},
	},
	view: (h, model) => {
		const panelItem = model.panel !== null && model.outcomes.some((outcome) =>
			outcome.request === model.panel?.request && outcome._tag === "Accepted")
			? { ...item, values: { value: model.panel.value } }
			: item
		return h.div.children(
			h.div.attrs({ id: "grid" }).children(
				DataGrid(h, {
					props: { label: "Records", records: [item], fields: [property], outcomes: model.outcomes, selectable: false },
					onEmit: {
						RequestedEdit: (edit) => Message.Edited({ source: "grid", edit }),
						RequestedOpen: () => undefined,
						RequestedAction: () => undefined,
						RequestedCreate: () => undefined,
						RequestedView: () => undefined,
						RequestedReorder: () => undefined,
						RequestedCellAction: () => undefined,
						RequestedAddColumn: () => undefined,
						RequestedColumnAction: () => undefined,
						Selected: () => undefined,
					},
				}),
			),
			h.div.attrs({ id: "panel" }).children(
				Detail(h, {
					props: { record: panelItem, fields: [property], outcomes: model.outcomes },
					onEmit: {
						RequestedNewChoice: () => undefined,
						RequestedOpen: () => undefined,
						RequestedEdit: (edit) => Message.Edited({ source: "panel", edit }),
						RequestedAction: () => undefined,
					},
				}),
			),
			h.button.attrs({ type: "button", id: "refuse" }).on("click", Message.RefusedGrid()).children("Refuse grid"),
			h.button.attrs({ type: "button", id: "accept" }).on("click", Message.AcceptedPanel()).children("Accept panel"),
			h.output.attrs({ id: "grid-request" }).children(model.grid?.request ?? ""),
			h.output.attrs({ id: "panel-request" }).children(model.panel?.request ?? ""),
		)
	},
})

it("settles only the matching edit when a grid and detail panel mount in the same millisecond", async () => {
	const time = Date.now()
	const clock = vi.spyOn(Date, "now").mockReturnValue(time)
	const { root, dispose } = mount(Host, {})
	try {
		const grid = await find(root, "#grid")
		const value = await find(grid, 'tbody td[role="gridcell"][aria-colindex="3"]')
		value.focus()
		await until(() => value.tabIndex === 0, "the editable grid cell holds the tab stop")
		await userEvent.keyboard("{Enter}")
		await userEvent.fill(await find<HTMLInputElement>(grid, "tbody input"), "Grid draft")
		await userEvent.keyboard("{Enter}")
		await until(() => grid.textContent?.includes("Grid draft") === true, "the grid displays its pending edit")

		const panel = await find(root, "#panel")
		await page.getByRole("button", { name: "Value: Original value" }).click()
		await userEvent.fill(await find<HTMLInputElement>(panel, 'input[aria-label="Value"]'), "Panel draft")
		await userEvent.keyboard("{Enter}")
		const panelValue = page.getByRole("button", { name: "Value: Panel draft" })
		await expect.element(panelValue).toHaveAttribute("aria-busy", "true")
		const gridRequest = (await find(root, "#grid-request")).textContent
		const panelRequest = (await find(root, "#panel-request")).textContent
		expect(gridRequest).toBeTruthy()
		expect(panelRequest).toBeTruthy()

		await userEvent.click(await find(root, "#refuse"))
		await until(() => grid.textContent?.includes(refusal) === true, "the grid receives its refusal")
		expect(panel.textContent).not.toContain(refusal)
		expect(panel.textContent).toContain("Panel draft")
		expect(gridRequest).not.toBe(panelRequest)

		await userEvent.click(await find(root, "#accept"))
		await expect.element(panelValue).toBeVisible()
		await expect.element(panelValue).not.toHaveAttribute("aria-busy", "true")
		expect(grid.textContent).toContain(refusal)
	} finally {
		clock.mockRestore()
		await dispose()
	}
})
