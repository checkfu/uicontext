import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { DataGrid } from "../../src/DataGrid.ts"
import { Edit } from "../../src/domain/RecordQuery.ts"
import { only } from "../../src/Emit.ts"
import { Item } from "../../src/Property.ts"
import { find, mount } from "./harness.ts"

// A choice cell's menu, as the kit's menu and the grid's own opening mount behave in a browser: one
// opened by a key lights its first choice, so Enter, Enter picks it; and a press on the open cell,
// the second of a double-click, leaves it open.

const team = [{ key: "team", label: "Team", kind: "select" as const, options: [{ value: "red", label: "Red" }, { value: "blue", label: "Blue" }] }]
const crew: ReadonlyArray<Item> = [{ id: "r1", title: "Ana", values: { team: null } }]
const red = () => page.getByRole("menuitem", { name: "Red" })

const Message = UiSchema.TaggedEnum({ RequestedEditTeam: Edit.fields })

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ edits: Schema.Array(Edit) }),
	message: Message,
}).make({
	init: () => ({ edits: [] }),
	update: { RequestedEditTeam: ($, edit) => $.evolve({ edits: (all) => [...all, edit] }) },
	view: (h, model) =>
		h.div.children(
			DataGrid(h, {
				props: { label: "Crew", records: crew, fields: team, title: { label: "Name" } },
				onEmit: only({ RequestedEdit: (event) => Message.RequestedEditTeam(event) }),
			}),
			h.output.children(model.edits.map((edit) => `${edit.item}.${edit.key}=${String(edit.value)} (was ${String(edit.before)})`).join("|")),
		),
})

it("lights the first choice of a menu opened by Enter, and Enter picks it", async () => {
	const { root, dispose } = mount(Host, {})
	try {
		const name = await find(root, 'tbody td[role="rowheader"]')
		name.focus()
		await userEvent.keyboard("{ArrowRight}{Enter}")
		await expect.element(red()).toHaveAttribute("data-highlighted")
		await userEvent.keyboard("{Enter}")
		await expect.element(red()).not.toBeInTheDocument()
		await expect.element(page.getByRole("status")).toHaveTextContent("r1.team=red (was null)")
	} finally {
		await dispose()
	}
})

it("lights no choice of a menu opened by the pointer, and a double-click leaves that menu open", async () => {
	const { root, dispose } = mount(Host, {})
	try {
		const cell = await find(root, 'tbody td[aria-colindex="3"]')
		// the first click takes the focus; of the double-click, the first press opens the menu and the
		// second lands on the open cell, which is the menu's trigger
		await userEvent.click(cell)
		await userEvent.dblClick(cell)
		await expect.element(red()).toBeVisible()
		expect(root.querySelector("[data-menu-item][data-highlighted]")).toBeNull()
		expect(root.querySelector("output")?.textContent).toBe("")
	} finally {
		await dispose()
	}
})
