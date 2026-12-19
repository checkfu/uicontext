import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { DataGrid } from "../../src/DataGrid.ts"
import { only } from "../../src/Emit.ts"
import { Item } from "../../src/Property.ts"
import { find, mount, until } from "./harness.ts"

// New row asks the app for a record, which arrives after a round trip. Keys typed on it meanwhile
// are held for the row: its first cell reports itself as it appears, and opens its editor with them.

const Message = UiSchema.TaggedEnum({ Asked: {}, Arrived: {} })

/** The app's round trip: the record New row asked for arrives a moment later. */
const Arrive = Command.make("GridTest.NewRowArrives", {}, () => Effect.as(Effect.sleep("600 millis"), Message.Arrived()))

const seed: ReadonlyArray<Item> = [{ id: "r1", title: "First", values: {} }]
const added: Item = { id: "r2", title: "New project", values: {} }

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ records: Schema.Array(Item), added: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ records: seed, added: null }),
	update: {
		Asked: ($) => $.run(Arrive.make({})),
		Arrived: ($) => $.evolve({ records: [...seed, added], added: added.id }),
	},
	view: (h, model) =>
		DataGrid(h, {
			props: {
				label: "Projects",
				records: model.records,
				fields: [],
				title: { label: "Project", editable: true },
				create: "Add a project",
				...(model.added === null ? {} : { focusRecord: model.added }),
			},
			onEmit: only({ RequestedCreate: () => Message.Asked() }),
		}),
})

it("holds the keys typed on New row until its row arrives, then opens its editor with them", async () => {
	const { root, dispose } = mount(Host, {})
	try {
		await userEvent.click(page.getByRole("button", { name: "Add a project" }))
		// typed before the row exists
		await userEvent.keyboard("Ne")
		const editor = await find<HTMLInputElement>(root, 'input[aria-label="Project"]')
		await until(() => editor.value === "Ne" && document.activeElement === editor, "the new row's editor holds the keys typed, and has focus")
		// the caret is at their end, so typing goes on
		await userEvent.keyboard("w")
		expect(editor.value).toBe("New")
	} finally {
		await dispose()
	}
})
