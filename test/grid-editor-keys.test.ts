import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { Effect } from "effect"
import type { Scope } from "effect"
import { describe, expect, it } from "vitest"
import { DataGrid, type DataGridProps } from "../src/DataGrid.ts"
import type { Item, Property } from "../src/Property.ts"

// A cell's editor: Enter saves the cell itself, since a browser sends no form from a date field; and
// an open choice cell is its menu's trigger, so a press on it (the second of a double-click) must
// leave the menu open.

const crew: ReadonlyArray<Item> = [{ id: "r1", title: "Ana", values: { team: null, start: null } }]
const grid = (fields: ReadonlyArray<Property>): DataGridProps => ({ label: "Crew", records: crew, fields, title: { label: "Name" } })
const date: ReadonlyArray<Property> = [{ key: "start", label: "Start", kind: "date" }]
const team: ReadonlyArray<Property> = [{ key: "team", label: "Team", kind: "select", options: [{ value: "red", label: "Red" }] }]
const name = HtmlLocator.role("rowheader", { name: "Ana" })

describe("a cell's editor", () => {
	it("saves a date on Enter, which the browser would not send as a form", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(DataGrid, grid(date))
				const start = HtmlLocator.label("Start")
				yield* play.focus(name)
				yield* play.press("ArrowRight")
				yield* play.press("Enter")
				yield* play.expect(start).toHaveAttribute("type", "date")
				yield* play.type(start, "2026-12-20")
				// the key that ends an input method's composition, and Shift+Enter, are not saves
				yield* play.keydown(start, "Enter", { composing: true })
				yield* play.expectIgnored()
				yield* play.keydown(start, "Enter", { shift: true })
				yield* play.expectIgnored()
				yield* play.expect(start).toHaveValue("2026-12-20")
				expect(play.root.emitted).toEqual([])
				yield* play.keydown(start, "Enter")
				expect(play.root.emitted).toMatchObject([{ _tag: "RequestedEdit", item: "r1", key: "start", value: "2026-12-20", before: null }])
				yield* play.expect(start).toBeAbsent()
			}).pipe(Effect.provide(TestHost.layer()), Effect.scoped),
		))
})

describe("a choice cell with its menu open", () => {
	it("keeps the menu open on a press of the open cell, as the second of a double-click is", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(DataGrid, grid(team))
				const trigger = HtmlLocator.role("button", { name: /^Team:/u })
				const red = HtmlLocator.role("menuitem", { name: "Red" })
				yield* play.focus(name)
				yield* play.press("ArrowRight")
				yield* play.press("Enter")
				yield* play.expect(red).toExist()
				// the open cell is the menu's trigger: its press asks the menu to close
				yield* play.click(trigger)
				yield* play.expect(red).toExist()
				// a pick still shuts it
				yield* play.click(red)
				yield* play.expect(trigger).toBeAbsent()
				expect(play.root.emitted).toMatchObject([{ _tag: "RequestedEdit", item: "r1", key: "team", value: "red", before: null }])
			}).pipe(Effect.provide(TestHost.layer()), Effect.scoped),
		))
})
