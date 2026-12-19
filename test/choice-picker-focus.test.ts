import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Menu } from "effect/ui/kit"
import { TestHost } from "effect/ui/testing"
import { Effect, type Scope, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { ChoicePicker } from "../src/ChoicePicker.ts"
import type { Property } from "../src/domain/Record.ts"
import { only } from "../src/Emit.ts"
import { NONE, pickerItems } from "../src/PropertyPickers.core.ts"

// A picker's search field takes a ref: the update that opens the menu focuses it through that ref
// (`HtmlCommand.focus`), in the commit of its own update. A host that runs no mounts never has the
// Menu move focus itself, so the search has focus only where the ref was given. Focus going back to
// the button that opened the menu is the Menu's own mount's work, which only a browser runs:
// test/browser/choice-picker-focus.browser.ts.

const status: Property = { key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] }
const assignee: Property = { key: "assignee", label: "Assignee", kind: "person", empty: "No assignee", options: [{ value: "ada", label: "Ada" }] }
const labels: Property = { key: "labels", label: "Labels", kind: "multiSelect", options: [{ value: "bug", label: "Bug" }] }
const fields: ReadonlyArray<Property> = [status, assignee, labels]

const Search = Html.ref("PickerFocus.search", "input")

const Message = UiSchema.TaggedEnum({
	OpenedField: { key: Schema.String },
	FocusedSearch: { found: Schema.Boolean },
})

/** Three buttons and one menu, as a page draws a picker it opens by a key. */
const Picker = Html.component({
	name: "PickerFocusHost",
	model: Schema.Struct({ open: Schema.NullOr(Schema.String), found: Schema.NullOr(Schema.Boolean) }),
	message: Message,
}).make({
	init: () => ({ open: null, found: null }),
	update: {
		// the opener's update: open the field and, in that same commit, focus the search through its ref
		OpenedField: ($, { key }) => $.evolve({ open: key, found: null }).run(HtmlCommand.focus(Search, ({ found }) => Message.FocusedSearch({ found }))),
		FocusedSearch: ($, { found }) => $.evolve({ found }),
	},
	view: (h, model) => {
		const triggerId = h.id("picker")
		const field = model.open === null ? undefined : fields.find((f) => f.key === model.open)
		const items = field === undefined ? [] : pickerItems(field, null)
		return Menu(h, {
			props: { open: field !== undefined, triggerId: field === undefined ? null : triggerId, items, query: "", autoHighlight: "always" },
			onEmit: only({ RequestedClose: () => undefined, RequestedQuery: () => undefined, Picked: () => undefined }),
			view: (menu) =>
				h.div.children(
					...fields.map((property) => {
						// only the open field's button is the trigger; the id on it is the one the Menu reads
						const element = h.button.key(property.key).attrs({ type: "button", id: model.open === property.key ? triggerId : undefined })
						return (model.open === property.key ? menu.trigger({ element }) : element.on("click", Message.OpenedField({ key: property.key }))).children(property.label)
					}),
					menu.positioner(h.div).children(
						menu.popup(h.div).children(
							...ChoicePicker(h, menu, {
								label: field?.label ?? "Properties",
								placeholder: field === undefined ? "" : `Change ${field.label.toLowerCase()}…`,
								ref: Search,
								items,
								none: NONE,
								empty: "No matches",
							}),
						),
					),
				),
		})
	},
})

const scoped = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

describe("a picker's search ref", () => {
	it("lets the update that opens the menu focus the search, for each field in turn", () =>
		scoped(
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(Picker, {})
				// the third field's button opens its menu
				yield* play.click(HtmlLocator.role("button", { name: "Labels" }))
				// the ref found its element, and that element is the search, named for the field
				expect(play.root.model()?.found).toBe(true)
				yield* play.expect(HtmlLocator.role("searchbox", { name: "Change labels…" })).toBeFocused()
				yield* play.expect(HtmlLocator.role("button", { name: "Labels" })).toBeFocused(false)
				// another field: the same search, named anew, is focused through the ref again
				yield* play.click(HtmlLocator.role("button", { name: "Status" }))
				expect(play.root.model()?.found).toBe(true)
				yield* play.expect(HtmlLocator.role("searchbox", { name: "Change status…" })).toBeFocused()
			}).pipe(Effect.provide(TestHost.layer())),
		))
})
