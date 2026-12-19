import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { DataGrid } from "../src/DataGrid.ts"
import { only } from "../src/Emit.ts"
import { Item, Property } from "../src/Property.ts"

// The grid's <col>s are keyed as the cells are, by column: one added takes a new one of its own, and
// the columns already there keep theirs. Keyed by place, a column added handed its <col> another's
// width.

const Message = UiSchema.TaggedEnum({ Added: {} })

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ fields: Schema.Array(Property) }),
	message: Message,
}).make({
	init: () => ({ fields: [{ key: "stage", label: "Stage", kind: "text" }, { key: "owner", label: "Owner", kind: "text" }] }),
	update: { Added: ($) => $.evolve({ fields: (all) => [...all, { key: "notes", label: "Notes", kind: "text" }] }) },
	view: (h, model) =>
		DataGrid(h, {
			props: {
				label: "Projects",
				records: [{ id: "a", title: "First", values: {} }] satisfies ReadonlyArray<Item>,
				fields: model.fields,
				title: { label: "Project" },
				addColumn: "Add a field",
				view: { widths: { stage: 200 } },
			},
			onEmit: only({ RequestedAddColumn: () => Message.Added() }),
		}),
})

describe("a grid's columns, as one is added", () => {
	it("keep each its own <col>, and the new one comes in with its own", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(Host, {})
				const cols = () =>
					Locator.elements(play.root.get(HtmlLocator.role("grid"))).filter((node): node is TestHost.TestElement => node.tag === "col")
				const before = cols()
				const width = (col: { readonly attrs: Record<string, string> }) => col.attrs["style"]
				const add = HtmlLocator.role("button", { name: "Add a field" })
				yield* play.expect(add).toExist()
				yield* play.click(add)
				yield* play.expect(HtmlLocator.role("columnheader", { name: "Notes" })).toExist()
				const after = cols()
				expect(after).toHaveLength(before.length + 1)
				const addCol = before.at(-1)
				const fresh = after.at(-2)
				const last = after.at(-1)
				if (addCol === undefined || fresh === undefined || last === undefined) throw new Error("the grid has no cols")
				// the lead, the title and each column are the cols they were, each with the width it had
				before.slice(0, -1).forEach((col, n) => {
					const same = after[n]
					if (same === undefined) throw new Error(`col ${n} went missing`)
					expect(same).toBe(col)
					expect(width(same)).toBe(width(col))
				})
				// and so is the add column, last
				expect(last).toBe(addCol)
				expect(width(last)).toBe(width(addCol))
				// the new column's place is a new col of its own, not the add column's handed on
				expect(before).not.toContain(fresh)
				expect(width(fresh)).not.toBe(width(addCol))
			}).pipe(Effect.provide(TestHost.layer()), Effect.scoped),
		))
})
