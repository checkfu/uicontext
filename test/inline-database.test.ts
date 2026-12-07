import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { InlineDatabase } from "../src/InlineDatabase.ts"
import { InlineDatabaseEvents, InlineDatabaseMessage, type InlineDatabaseProps, viewAfterKey } from "../src/InlineDatabase.core.ts"

// The inline database's rules, shared by the browser and the phone: renaming, moving between views
// with the keys, Open and New, and what `can` and `openable` turn off.

const views = [
	{ id: "all", label: "All tasks", layout: "table" as const },
	{ id: "mine", label: "My tasks", layout: "list" as const },
	{ id: "board", label: "Board", layout: "board" as const },
]

const props = (over: Partial<InlineDatabaseProps> = {}): InlineDatabaseProps => ({ block: "b1", title: "Launch tasks", views, view: "all", ...over })

describe("InlineDatabase", () => {
	it("renames on Enter, and asks for nothing when the name is blank or the same", () => {
		const s = Story.start(InlineDatabase, props())
		// the browser selects the name to type over, and gives focus back to the title after
		s.send(InlineDatabaseMessage.ClickedTitle()).resolve(HtmlCommand.Select, { found: true })
		expect(s.model).toEqual({ renaming: true, draft: "Launch tasks" })
		s.send(InlineDatabaseMessage.UpdatedTitleDraft({ value: "  Beta tasks " }))
		s.send(InlineDatabaseMessage.PressedTitleKey({ key: "Enter" }))
		s.emitted(InlineDatabaseEvents.RequestedTitle({ block: "b1", title: "Beta tasks" })).resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.renaming).toBe(false)
		s.send(InlineDatabaseMessage.ClickedTitle()).resolve(HtmlCommand.Select, { found: true })
		s.send(InlineDatabaseMessage.UpdatedTitleDraft({ value: "  " })).send(InlineDatabaseMessage.BlurredTitle())
		s.send(InlineDatabaseMessage.ClickedTitle()).resolve(HtmlCommand.Select, { found: true })
		s.send(InlineDatabaseMessage.PressedTitleKey({ key: "Escape" })).resolve(HtmlCommand.Focus, { found: true })
		expect(s.current.emitted).toEqual([])
	})

	it("can't be renamed or added to without `can`, and Open is off where it's already open", () => {
		const s = Story.start(InlineDatabase, props({ can: [], openable: false }))
		s.send(InlineDatabaseMessage.ClickedTitle()).send(InlineDatabaseMessage.ClickedCreate()).send(InlineDatabaseMessage.ClickedOpen())
		expect(s.model.renaming).toBe(false)
		expect(s.current.emitted).toEqual([])
	})

	it("shows another view, by a click or the arrow keys, and never the one shown", () => {
		const s = Story.start(InlineDatabase, props())
		s.send(InlineDatabaseMessage.ClickedView({ view: "all" })).send(InlineDatabaseMessage.PickedViewMenu({ view: "gone" }))
		expect(s.current.emitted).toEqual([])
		s.send(InlineDatabaseMessage.ClickedView({ view: "board" }))
		s.emitted(InlineDatabaseEvents.RequestedView({ block: "b1", view: "board" }))
		s.send(InlineDatabaseMessage.PressedViewKey({ view: "all", key: "ArrowLeft" }))
		s.emitted(InlineDatabaseEvents.RequestedView({ block: "b1", view: "board" })).resolve(HtmlCommand.Focus, { found: true })
		expect(viewAfterKey(views, "board", "ArrowRight")?.id).toBe("all")
		expect(viewAfterKey(views, "mine", "Home")?.id).toBe("all")
		expect(viewAfterKey(views, "board", "End")).toBeUndefined()
	})

	it("asks to open the collection and to add a record", () => {
		const s = Story.start(InlineDatabase, props())
		s.send(InlineDatabaseMessage.ClickedOpen())
		s.emitted(InlineDatabaseEvents.RequestedOpen({ block: "b1" }))
		s.send(InlineDatabaseMessage.ClickedCreate())
		s.emitted(InlineDatabaseEvents.RequestedCreate({ block: "b1" }))
	})
})
