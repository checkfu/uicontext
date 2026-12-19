import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { DataGrid, DataGridEvents, DataGridMessage, RowMounted, type DataGridProps } from "../src/DataGrid.ts"
import { Item, Property } from "../src/Property.ts"

// New row asks the app for a record, which arrives after a round trip. Keys typed on it meanwhile
// went nowhere: now they are held for the row, whose first cell opens its editor with them, or
// saves them as its name when Enter was pressed among them.

const { ClickedCreate, HeldCreateKey, LeftCreate, MountedRow } = DataGridMessage
const fields: ReadonlyArray<Property> = [{ key: "stage", label: "Stage", kind: "text" }]
const seed: ReadonlyArray<Item> = [{ id: "p1", title: "First", values: {} }]
const added: Item = { id: "p2", title: "New project", values: {} }
const grid = (extra: Partial<DataGridProps> = {}): DataGridProps => ({
	label: "Projects",
	records: seed,
	fields,
	title: { label: "Project", editable: true },
	create: "Add a project",
	...extra,
})
const focused = { found: true }
type GridStory = Story.Steps<typeof DataGrid>

/** Presses New row, as a click does, and settles the focus it asks for. */
const press = (s: GridStory) => {
	s.send(ClickedCreate({}))
	s.emitted(DataGridEvents.RequestedCreate({}))
	s.resolve(HtmlCommand.Focus, focused)
}
/** The app's record arrives, named in `focusRecord`, and its row is in the document. */
const arrive = (s: GridStory) => {
	s.props(grid({ records: [...seed, added], focusRecord: added.id }))
	s.send(MountedRow({ item: added.id }))
}

describe("keys typed on New row before its row exists", () => {
	it("are held, and the row's first cell opens its editor with them when it arrives", () => {
		const s = Story.start(DataGrid, grid())
		press(s)
		expect(s.model.held).toEqual({ text: "", entered: false })
		for (const key of ["N", "e", "w", "Backspace"]) s.send(HeldCreateKey({ key }))
		expect(s.model.held).toEqual({ text: "Ne", entered: false })
		arrive(s)
		expect(s.model.editing).toEqual({ item: "p2", key: "title", seen: "New project", byKey: true })
		expect(s.model.draft).toBe("Ne")
		expect(s.model.held).toBeNull()
		s.resolve(HtmlCommand.Focus, focused)
		expect(s.model.focus).toEqual({ item: "p2", key: "title" })
	})

	it("with Enter among them, are saved as the row's name as the row arrives", () => {
		const s = Story.start(DataGrid, grid())
		press(s)
		// typed after Enter, x is not held
		for (const key of ["N", "e", "Enter", "x"]) s.send(HeldCreateKey({ key }))
		expect(s.model.held).toEqual({ text: "Ne", entered: true })
		arrive(s)
		const { request, before } = s.model.pending[0]!
		expect(before).toBe("New project")
		s.emitted(DataGridEvents.RequestedEdit({ request, item: "p2", key: "title", value: "Ne", before }))
		expect(s.model.editing).toBeNull()
		expect(s.model.held).toBeNull()
		s.resolve(HtmlCommand.Focus, focused)
		expect(s.model.focus).toEqual({ item: "p2", key: "title" })
	})

	it("are forgotten when focus leaves New row or Escape is pressed; a group's + holds nothing", () => {
		const s = Story.start(DataGrid, grid())
		s.send(ClickedCreate({ group: "doing" }))
		s.emitted(DataGridEvents.RequestedCreate({ group: "doing" }))
		s.send(HeldCreateKey({ key: "N" }))
		expect(s.model.held).toBeNull()
		press(s)
		s.send(HeldCreateKey({ key: "N" })).send(LeftCreate())
		expect(s.model.held).toBeNull()
		s.send(HeldCreateKey({ key: "e" }))
		expect(s.model.held).toBeNull()
		press(s)
		s.send(HeldCreateKey({ key: "N" })).send(HeldCreateKey({ key: "Escape" }))
		expect(s.model.held).toBeNull()
		// a row that arrives with nothing held only takes focus
		arrive(s)
		expect(s.model.editing).toBeNull()
		expect(s.model.focus).toEqual({ item: "p2", key: "title" })
	})
})

const Message = UiSchema.TaggedEnum({ Arrived: {} })

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ records: Schema.Array(Item), added: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ records: seed, added: null }),
	// the app's round trip: the record New row asked for arrives later
	update: { Arrived: ($) => $.evolve({ records: [...seed, added], added: added.id }) },
	view: (h, model) =>
		DataGrid(h, {
			props: { ...grid({ records: model.records }), ...(model.added === null ? {} : { focusRecord: model.added }) },
			onEmit: () => undefined,
		}),
})

const create = HtmlLocator.role("button", { name: "Add a project" })
const editor = HtmlLocator.role("textbox", { name: "Project" })

describe("New row", () => {
	it("takes focus on a click and holds the keys typed on it for the row it asked for", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(Host, {})
				yield* play.click(create)
				yield* play.expect(create).toBeFocused()
				yield* play.keydown(create, "N")
				yield* play.keydown(create, "e")
				// the app's round trip ends
				play.root.send(Message.Arrived())
				yield* play.expect(HtmlLocator.role("rowheader", { name: "New project" })).toExist()
				// the row's first cell reports itself in the document
				yield* play.mounted(RowMounted({ item: added.id }), added.id)
				yield* play.expect(editor).toHaveValue("Ne")
				yield* play.expect(editor).toBeFocused()
			}).pipe(Effect.provide(TestHost.layer()), Effect.scoped),
		))

	it("forgets the keys when focus leaves it", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(Host, {})
				yield* play.click(create)
				yield* play.blur(create)
				yield* play.keydown(create, "N")
				yield* play.expectIgnored()
			}).pipe(Effect.provide(TestHost.layer()), Effect.scoped),
		))
})
