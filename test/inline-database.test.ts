import { Html, HtmlCommand } from "effect/ui/html"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { ssr } from "./kit-harness.ts"
import { InlineDatabase } from "../src/InlineDatabase.ts"
import { createEntries, InlineDatabaseEvents, InlineDatabaseMessage, type InlineDatabaseProps, viewAfterKey } from "../src/InlineDatabase.core.ts"

// The inline database's rules, shared by the browser and the phone: renaming, moving between views
// with the keys, Open and New, and what `can` and `openable` turn off.

const views = [
	{ id: "all", label: "All tasks", layout: "table" as const },
	{ id: "mine", label: "My tasks", layout: "list" as const },
	{ id: "board", label: "Board", layout: "board" as const },
]

/** The frame in a page, with records in its slot and a New menu beside the views' menu. */
const Framed = Html.component({ name: "Framed", model: Schema.Struct({}), message: UiSchema.TaggedEnum({ Noop: {} }) }).make({
	init: () => ({}),
	update: { Noop: ($) => $.model },
	view: (h) => InlineDatabase(h, { key: "b1", props: props({ createOptions: [{ id: "generate", label: "Generate" }] }), slots: { view: h.p.children("Rows") } }),
})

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

	it("adds a record one of the New menu's ways, only the ones it offers, and not without `can`", async () => {
		const s = Story.start(InlineDatabase, props({ createOptions: [{ id: "template:bug", label: "Bug fix" }, { id: "generate", label: "Generate with AI…" }] }))
		s.send(InlineDatabaseMessage.PickedCreateOption({ option: "gone" }))
		expect(s.current.emitted).toEqual([])
		s.send(InlineDatabaseMessage.PickedCreateOption({ option: "generate" }))
		s.emitted(InlineDatabaseEvents.RequestedCreateFrom({ block: "b1", option: "generate" }))
		const locked = Story.start(InlineDatabase, props({ can: [], createOptions: [{ id: "generate", label: "Generate" }] }))
		// drawn beside the views' menu: each menu keeps its own place
		expect(await ssr(Framed, {})).toContain("More ways to add")
		locked.send(InlineDatabaseMessage.PickedCreateOption({ option: "generate" }))
		expect(locked.current.emitted).toEqual([])
	})

	it("picks the template New starts from, in the same menu: blank or one it offers", () => {
		const startFrom = { value: null, options: [{ value: "bug", label: "Bug fix" }] }
		const s = Story.start(InlineDatabase, props({ createOptions: [{ id: "generate", label: "Generate" }], startFrom }))
		s.send(InlineDatabaseMessage.PickedStartFrom({ value: "" })).send(InlineDatabaseMessage.PickedStartFrom({ value: "gone" }))
		expect(s.current.emitted).toEqual([])
		s.send(InlineDatabaseMessage.PickedStartFrom({ value: "bug" }))
		s.emitted(InlineDatabaseEvents.RequestedStartFrom({ block: "b1", template: "bug" }))
		const words = { startFrom: "New rows start from", blank: "Blank" }
		expect(createEntries({ startFrom: { value: "bug", options: startFrom.options } }, words).at(-1)).toMatchObject({ _tag: "Radio", label: "New rows start from", value: "bug", options: [{ value: "", label: "Blank" }, { value: "bug" }] })
		expect(createEntries({ startFrom: { value: null, options: [] } }, words)).toEqual([])
		// a line parts the templates from the other ways to add
		const options = [{ id: "t:bug", label: "Bug fix" }, { id: "t:idea", label: "Idea" }, { id: "generate", label: "Generate", group: "more" }, { id: "import", label: "Import", group: "more" }]
		expect(createEntries({ createOptions: options }, words).map((e) => e._tag === "Item" ? e.value : e._tag)).toEqual(["t:bug", "t:idea", "Separator", "generate", "import"])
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
