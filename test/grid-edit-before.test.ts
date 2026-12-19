import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, Layer } from "effect"
import { describe, expect, it } from "vitest"
import { Base } from "../src/templates/tables/services/Base.ts"
import { SampleLatency } from "../src/templates/shared/sample.ts"
import { DataGrid, DataGridEvents, DataGridMessage, type DataGridProps } from "../src/DataGrid.ts"
import { Item, type Property } from "../src/Property.ts"

// An edit is a request, and each request says what the cell showed when the change began (`before`),
// so a backend can refuse a write that no longer matches: with the editor open, the records may
// already hold someone else's newer words.

const { ClickedUndo, FocusedCell, PastedText, PressedKey, SubmittedDraft, UpdatedDraft } = DataGridMessage
const fields: ReadonlyArray<Property> = [{ key: "summary", label: "Summary", kind: "text" }]
const mine = (summary: string | null): ReadonlyArray<Item> => [{ id: "p1", title: "One", values: { summary } }]
const grid = (records: ReadonlyArray<Item>, outcomes: DataGridProps["outcomes"] = undefined): DataGridProps => ({
	label: "Projects",
	records,
	fields,
	title: { label: "Project" },
	...(outcomes === undefined ? {} : { outcomes }),
})

describe("a grid's edit request", () => {
	it("carries what the cell showed as its editor opened, whoever changed it since", () => {
		const s = Story.start(DataGrid, grid(mine(null)))
		s.send(FocusedCell({ item: "p1", key: "summary" })).send(PressedKey({ key: "F2", shift: false, alt: false, mod: false }))
		s.resolve(HtmlCommand.Focus, { found: true })
		// someone else's write lands while the editor is open
		s.props(grid(mine("Theirs")))
		s.send(UpdatedDraft({ text: "Mine" })).send(SubmittedDraft())
		const { request, before } = s.model.pending[0]!
		expect(before).toBeNull()
		s.emitted(DataGridEvents.RequestedEdit({ request, item: "p1", key: "summary", value: "Mine", before: null }))
	})

	it("carries, for a change with no editor, what the cell shows as it's made", () => {
		const s = Story.start(DataGrid, grid(mine("Theirs")))
		s.send(FocusedCell({ item: "p1", key: "summary" })).send(PastedText({ text: "Pasted" }))
		const { request } = s.model.pending[0]!
		s.emitted(DataGridEvents.RequestedEdit({ request, item: "p1", key: "summary", value: "Pasted", before: "Theirs" }))
		// the app took it, so the cell shows Pasted: Undo asks from there
		s.props(grid(mine("Pasted"), [{ _tag: "Accepted", request }]))
		s.send(ClickedUndo())
		const undo = s.model.pending.at(-1)!
		s.emitted(DataGridEvents.RequestedEdit({ request: undo.request, item: "p1", key: "summary", value: "Theirs", before: "Pasted" }))
	})
})

describe("the tables template's Base", () => {
	it("refuses a write whose `before` the record no longer holds", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const base = yield* Base
				const seen = (yield* base.record("Companies", "c0")).record.values["headcount"] ?? null
				// taken while the record holds what its cell showed
				yield* base.update("Companies", { id: "c0", key: "headcount", value: 48, before: seen })
				// refused once someone else's write landed first
				const refused = yield* Effect.flip(base.update("Companies", { id: "c0", key: "headcount", value: 49, before: seen }))
				expect(refused).toMatchObject({ _tag: "RecordRefused", reason: "Someone changed this field just now. It shows theirs: write yours again to replace it." })
				expect((yield* base.record("Companies", "c0")).record.values["headcount"]).toBe(48)
				yield* base.update("Companies", { id: "c0", key: "headcount", value: 50, before: 48 })
				expect((yield* base.record("Companies", "c0")).record.values["headcount"]).toBe(50)
			}).pipe(Effect.provide(Base.sample.pipe(Layer.provide(Layer.succeed(SampleLatency, 0))))),
		))
})
