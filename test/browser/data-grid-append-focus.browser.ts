import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { Dialog } from "../../src/Dialog.ts"
import { DataGrid } from "../../src/DataGrid.ts"
import { find, mount, until } from "./harness.ts"

const Message = UiSchema.TaggedEnum({ Opened: {}, Saved: {}, Published: {} })
const Host = Html.component({
	name: "TableAppendControl",
	props: Schema.Struct({ publication: Schema.Literals(["before close", "with close", "after close"]) }),
	model: Schema.Struct({ open: Schema.Boolean, added: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ open: false, added: false }),
	update: {
		Opened: ($) => $.evolve({ open: true }),
		Saved: ($) => $.evolve({ open: false, added: $.model.added || $.props.publication === "with close" }),
		Published: ($) => $.evolve({ added: true }),
	},
	view: (h, model) =>
		h.div.children(
			Dialog(h, {
				open: model.open,
				title: "Add a property",
				hideTitle: true,
				onOpenChange: () => Message.Saved(),
				children: [
					h.form
						.on("submit", Message.Saved())
						.children(
							h.input.attrs({ "aria-label": "Property name", autofocus: "" }),
							h.button.attrs({ type: "submit" }).children("Save property"),
						),
				],
			}),
			DataGrid(h, {
				key: "table",
				props: {
					label: "Projects",
					title: { label: "Name", editable: true },
					records: [{ id: "project", title: "First project", values: { stage: "draft", priority: "high" } }],
					fields: model.added
						? [
								{ key: "stage", label: "Stage", kind: "text" },
								{ key: "priority", label: "Priority", kind: "text" },
							]
						: [{ key: "stage", label: "Stage", kind: "text" }],
					addColumn: "Add a property",
				},
				onEmit: {
					RequestedAddColumn: () => Message.Opened(),
					RequestedEdit: () => undefined,
					RequestedOpen: () => undefined,
					RequestedAction: () => undefined,
					RequestedCreate: () => undefined,
					RequestedView: () => undefined,
					RequestedReorder: () => undefined,
					RequestedCellAction: () => undefined,
					RequestedColumnAction: () => undefined,
					Selected: () => undefined,
				},
			}),
			h.button
				.attrs({ type: "button", id: "publish" })
				.on("click", Message.Published())
				.children("Publish query result"),
		),
})

it.each(["before close", "with close", "after close"])(
	"keeps Add visible when a column arrives %s",
	async (publication) => {
		const { root, dispose } = mount(Host, { publication }, { width: 480 })
		try {
			const grid = await find(root, 'table[role="grid"]')
			const viewport = grid.parentElement!
			const header = await find(grid, "thead")
			const opener = await find<HTMLButtonElement>(header, 'button[aria-label="Add a property"]')
			const name = await find(grid, 'tbody td[role="rowheader"]')
			const publish = await find<HTMLButtonElement>(root, "#publish")
			const visible = () => {
				const start = viewport.getBoundingClientRect().left + viewport.clientLeft
				const button = opener.getBoundingClientRect()
				return button.left >= start - 1 && button.right <= start + viewport.clientWidth + 1
			}
			await until(() => viewport.scrollWidth > viewport.clientWidth, "the starting columns overflow")
			viewport.scrollLeft = viewport.scrollWidth - viewport.clientWidth
			opener.focus()
			expect(viewport.scrollLeft).toBeGreaterThan(0)
			expect(visible()).toBe(true)
			await userEvent.keyboard("{Enter}")
			const dialog = page.getByRole("dialog", { name: "Add a property" })
			await expect.element(dialog.getByRole("textbox", { name: "Property name" })).toHaveFocus()
			if (publication === "before close") {
				publish.click()
				await until(() => header.textContent?.includes("Priority") === true, "the column arrives before closing")
			}
			await dialog.getByRole("button", { name: "Save property" }).click()
			if (publication === "after close") {
				await until(() => document.activeElement === opener, "closing the dialog restores the original opener")
				publish.click()
			}
			await expect.element(page.getByRole("columnheader", { name: "Priority" })).toBeVisible()
			await until(() => document.activeElement === opener, "focus is still on the original opener")
			expect(root.querySelector('table[role="grid"]')).toBe(grid)
			expect(grid.querySelector("thead")).toBe(header)
			expect(grid.querySelector('tbody td[role="rowheader"]')).toBe(name)
			expect(header.querySelector('button[aria-label="Add a property"]')).toBe(opener)
			await expect.poll(visible, { timeout: 3000 }).toBe(true)
			await userEvent.keyboard("{Enter}")
			await expect.element(dialog.getByRole("textbox", { name: "Property name" })).toHaveFocus()
		} finally {
			await dispose()
		}
	},
)

it("keeps horizontal scroll when a column arrives and focus stays in the grid", async () => {
	const { root, dispose } = mount(Host, { publication: "after close" }, { width: 480 })
	try {
		const grid = await find(root, 'table[role="grid"]')
		const viewport = grid.parentElement!
		const cell = await find(grid, 'tbody td[role="rowheader"]')
		const publish = await find<HTMLButtonElement>(root, "#publish")
		await until(() => viewport.scrollWidth > viewport.clientWidth, "the starting columns overflow")
		cell.focus()
		viewport.scrollLeft = 40
		expect(viewport.scrollLeft).toBe(40)
		publish.click()
		await expect.element(page.getByRole("columnheader", { name: "Priority" })).toBeVisible()
		await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
		expect(document.activeElement).toBe(cell)
		expect(viewport.scrollLeft).toBe(40)
	} finally {
		await dispose()
	}
})
