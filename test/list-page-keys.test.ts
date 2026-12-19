import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, TestGlobalEvents } from "effect/ui/html/testing"
import { Locator, Story, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { only } from "../src/Emit.ts"
import { Inbox, InboxMessage, type InboxProps } from "../src/Inbox.ts"
import { pageKeys } from "../src/PageKeys.ts"
import { type Item, type Property } from "../src/Property.ts"
import { RecordList, RecordListEvents, RecordListMessage, type RecordListProps } from "../src/RecordList.ts"

// The list's keys are the page's keys: arriving on a page leaves focus outside its main list, and j,
// k, x and Escape still reach it through the page keys (`pageKeys`), landing on rows. Once a j has
// brought the reader in, the list's own keys are where they were.

const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "done", label: "Done" }] },
	{ key: "priority", label: "Priority", kind: "select", options: [{ value: "high", label: "High" }, { value: "low", label: "Low" }] },
]
const record = (id: string, title: string, status: string): Item => ({ id, title, values: { status, priority: "low" } })
/** two in Todo and two in Done: two groups, each under its heading */
const records = [
	record("a", "Rotate the signing key", "todo"),
	record("b", "Retry the webhook", "todo"),
	record("c", "Trim the export", "done"),
	record("d", "Cache the avatars", "done"),
]
const props = (extra: Partial<RecordListProps> = {}): RecordListProps => ({
	label: "Issues",
	records,
	fields,
	view: { groupBy: "status" },
	shortcuts: [{ key: "s", field: "status" }, { key: "p", field: "priority" }],
	pageKeys: true,
	...extra,
})
const press = (key: string) => ({ key, shift: false, alt: false, mod: false })
const firstRow = { item: "a", key: "title" }

describe("the list's keys, with focus outside the list", () => {
	it("the first j lands on the first row under a heading, and j and k step over a heading from inside too", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.PressedPageKey({ key: "j" }))
		expect(s.model.focus).toEqual(firstRow)
		expect(s.model.scroll?.target).toEqual({ _tag: "Key", key: "r:a" })
		s.resolve(HtmlCommand.Focus, { found: true })
		// the last row of Todo, then j: the first row of Done, not its heading
		s.send(RecordListMessage.PressedKey(press("j"))).resolve(HtmlCommand.Focus, { found: true })
		s.send(RecordListMessage.PressedKey(press("j")))
		expect(s.model.focus).toEqual({ item: "c", key: "title" })
		s.resolve(HtmlCommand.Focus, { found: true })
		// and k back: the last row of Todo, not Done's heading
		s.send(RecordListMessage.PressedKey(press("k")))
		expect(s.model.focus).toEqual({ item: "b", key: "title" })
	})

	it("j from a heading goes to the row under it, on past a collapsed group's missing rows", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.ToggledGroup({ group: "todo" }))
		s.send(RecordListMessage.FocusedCell({ item: "g:todo", key: "title" }))
		s.send(RecordListMessage.PressedKey(press("j")))
		expect(s.model.focus).toEqual({ item: "c", key: "title" })
		s.resolve(HtmlCommand.Focus, { found: true })
		// nothing before it but headings: k stays put
		s.send(RecordListMessage.PressedKey(press("k")))
		expect(s.model.focus).toEqual({ item: "c", key: "title" })
	})

	it("x selects the list's current row, and Escape clears the selection from anywhere, the peek card first", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.PressedPageKey({ key: "x" }))
		s.emitted(RecordListEvents.Selected({ items: ["a"] }))
		expect(s.model.focus).toEqual(firstRow)
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(RecordListMessage.ClickedPeek({ item: "a" }))
		s.send(RecordListMessage.PressedPageKey({ key: "Escape" }))
		expect(s.model.peek).toBeNull()
		expect(s.model.selected).toEqual(["a"])
		s.send(RecordListMessage.PressedPageKey({ key: "Escape" }))
		s.emitted(RecordListEvents.Selected({ items: [] }))
	})

	it("the row under the pointer takes x and Enter while focus is on nothing else, until j moves focus or the mouse leaves", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.HoveredRow({ item: "d" }))
		s.send(RecordListMessage.PressedPageKey({ key: "Enter" }))
		s.emitted(RecordListEvents.RequestedOpen({ item: "d" }))
		expect(s.model.focus).toBeNull()
		s.send(RecordListMessage.PressedPageKey({ key: "x" }))
		s.emitted(RecordListEvents.Selected({ items: ["d"] }))
		// j moves keyboard focus from where it was: into the list at its current row
		s.send(RecordListMessage.PressedPageKey({ key: "j" }))
		expect(s.model.focus).toEqual(firstRow)
		// the mouse off the rows: none is under it, and Enter is the focused row's again
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(RecordListMessage.LeftList())
		expect(s.model.pointed).toBeNull()
		s.send(RecordListMessage.PressedKey(press("Enter")))
		s.emitted(RecordListEvents.RequestedOpen({ item: "a" }))
	})

	it("a field key on the row under the pointer opens its picker there, with the search focused", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.HoveredRow({ item: "d" }))
		s.send(RecordListMessage.PressedPageKey({ key: "p" }))
		expect(s.model.editing).toEqual({ item: "d", key: "priority" })
		// the search has focus in the key's own update, so the letters typed next find a choice
		s.expectExact(HtmlCommand.Focus)
		s.resolve(HtmlCommand.Focus, { found: true })
	})

	it("leaves Enter and the field keys to a focused control outside the list", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.HoveredRow({ item: "d" }))
		// an element outside the list took focus: x still selects the list's current row, not the pointed one
		s.send(RecordListMessage.MovedFocus({ to: "elsewhere" }))
		s.send(RecordListMessage.PressedPageKey({ key: "x" }))
		s.emitted(RecordListEvents.Selected({ items: ["a"] }))
		s.resolve(HtmlCommand.Focus, { found: true })
		// focus came into the list, or back to the page: the pointed row takes its keys again
		s.send(RecordListMessage.MovedFocus({ to: "list" }))
		s.send(RecordListMessage.PressedPageKey({ key: "Enter" }))
		s.emitted(RecordListEvents.RequestedOpen({ item: "d" }))
	})

	it("a key after a menu pick, with focus left on a heading, acts on the row under the pointer", () => {
		const s = Story.start(RecordList, props())
		s.send(RecordListMessage.HoveredRow({ item: "d" }))
		s.send(RecordListMessage.FocusedCell({ item: "g:todo", key: "title" }))
		s.send(RecordListMessage.PressedKey(press("p")))
		expect(s.model.editing).toEqual({ item: "d", key: "priority" })
		// a row focused by keys is what its keys act on, pointed or not
		const row = Story.start(RecordList, props())
		row.send(RecordListMessage.HoveredRow({ item: "d" })).send(RecordListMessage.FocusedCell(firstRow)).send(RecordListMessage.PressedKey(press("p")))
		expect(row.model.editing).toEqual({ item: "a", key: "priority" })
	})
})

// --- the page -------------------------------------------------------------------------------------------

const StageMessage = UiSchema.TaggedEnum({
	/** the list asked for a row to be opened */
	Opened: { item: Schema.String },
	/** Enter pressed on the page's own button */
	PressedNewIssue: {},
	/** the page's search (⌘K), as a frame declares it */
	Searched: {},
})

/** The issue list beside a sidebar link, a button and a text field, as a page draws it. */
const Stage = Html.component({
	name: "Stage",
	props: Schema.Struct({}),
	model: Schema.Struct({ opened: Schema.Array(Schema.String), pressed: Schema.Number, searched: Schema.Number }),
	message: StageMessage,
}).make({
	init: () => ({ opened: [], pressed: 0, searched: 0 }),
	subscriptions: () => [pageKeys([{ key: "k", mod: true, whileTyping: true, message: StageMessage.Searched() }])],
	update: {
		Opened: ($, { item }) => $.evolve({ opened: (all) => [...all, item] }),
		PressedNewIssue: ($) => $.evolve({ pressed: (n) => n + 1 }),
		Searched: ($) => $.evolve({ searched: (n) => n + 1 }),
	},
	view: (h, model) =>
		h.div.children(
			h.nav.children(h.a.attrs({ href: "/issues" }).children("Issues")),
			// a control outside the list: Enter on it is its own
			h.button.attrs({ type: "button" }).on("keydown", ({ key }) => (key === "Enter" ? StageMessage.PressedNewIssue() : undefined)).children("New issue"),
			h.input.attrs({ type: "text", "aria-label": "Note" }),
			// what the page heard: rows opened, presses on its button, searches
			h.output.children(`${model.opened.join(",")}|${model.pressed}|${model.searched}`),
			RecordList(h, { props: props(), onEmit: only({ RequestedOpen: ({ item }) => StageMessage.Opened({ item }) }) }),
		),
})

const layer = Layer.merge(TestHost.layer(), TestGlobalEvents.layer)

const link = HtmlLocator.role("link", { name: "Issues" })
const newIssue = HtmlLocator.role("button", { name: "New issue" })
/** what the page heard: rows opened, presses on its button, searches */
const heard = Locator.tag("output")
/** a cell of the list by the words it starts with: a row's title, or a group's heading */
const cellWith = (words: string) =>
	Locator.make(`the cell that starts with "${words}"`, (root) =>
		Locator.elements(root).filter((node) => node.attrs?.["role"] === "gridcell" && (Locator.textOf(node) ?? "").startsWith(words)),
	)
/** a row of the list by a title in it */
const rowWith = (title: string) =>
	Locator.make(`the row with "${title}"`, (root) =>
		Locator.elements(root).filter((node) => node.attrs?.["role"] === "row" && (Locator.textOf(node) ?? "").includes(title)),
	)
/** The page's play, in a scope of its own, with its list drawn. */
const openPage = () =>
	Effect.gen(function* () {
		const page = yield* HtmlPlay.make(Stage, {})
		yield* page.expect(Locator.text("Retry the webhook")).toExist()
		return page
	})

describe("the list's keys, on the page", () => {
	it("j, j and k from the sidebar's link land on rows, stepping over a group's heading", () =>
		Effect.gen(function* () {
			const page = yield* openPage()
			yield* page.focus(link)
			// the first j brings the reader into the list at its first row, past the status heading
			yield* page.press("j")
			yield* TestHost.settle
			yield* page.expect(cellWith("Rotate the signing key")).toBeFocused()
			yield* page.press("j")
			yield* TestHost.settle
			yield* page.expect(cellWith("Retry the webhook")).toBeFocused()
			// the last row of Todo, then j: the first row of Done, not its heading
			yield* page.press("j")
			yield* TestHost.settle
			yield* page.expect(cellWith("Trim the export")).toBeFocused()
			yield* page.press("k")
			yield* TestHost.settle
			yield* page.expect(cellWith("Retry the webhook")).toBeFocused()
		}).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise))

	it("leaves ⌘K and Ctrl+K to the page with a row focused, and keeps plain k and Mod+A", () =>
		Effect.gen(function* () {
			const page = yield* openPage()
			yield* page.focus(link)
			yield* page.press("j")
			yield* page.press("j")
			yield* page.press("j")
			yield* TestHost.settle
			yield* page.expect(cellWith("Trim the export")).toBeFocused()
			// the page's search, heard with ⌘ and with Ctrl: neither moved the row
			yield* page.press("k", { meta: true })
			yield* page.press("k", { ctrl: true })
			yield* TestHost.settle
			yield* page.expect(heard).toHaveText("|0|2")
			yield* page.expect(cellWith("Trim the export")).toBeFocused()
			// k by itself is the list's own (previous), as Mod+A is (select all)
			yield* page.press("k")
			yield* TestHost.settle
			yield* page.expect(cellWith("Retry the webhook")).toBeFocused()
			yield* page.press("a", { meta: true })
			yield* TestHost.settle
			yield* page.expect(rowWith("Cache the avatars")).toHaveAttribute("aria-selected", "true")
			yield* page.expect(heard).toHaveText("|0|2")
		}).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise))

	it("the row under the pointer takes x, then Escape clears it from anywhere, and Enter opens the row", () =>
		Effect.gen(function* () {
			const page = yield* openPage()
			yield* page.fire(rowWith("Trim the export"), "pointerenter", { pointerType: "mouse" })
			yield* page.press("x")
			yield* TestHost.settle
			yield* page.expect(rowWith("Trim the export")).toHaveAttribute("aria-selected", "true")
			yield* page.expect(rowWith("Retry the webhook")).toHaveAttribute("aria-selected", "false")
			yield* page.press("Escape")
			yield* TestHost.settle
			yield* page.expect(rowWith("Trim the export")).toHaveAttribute("aria-selected", "false")
			yield* page.press("Enter")
			yield* TestHost.settle
			yield* page.expect(heard).toHaveText("c|0|0")
		}).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise))

	it("leaves Enter to a focused button outside the list", () =>
		Effect.gen(function* () {
			const page = yield* openPage()
			yield* page.focus(newIssue)
			// as the browser does: an element's focus passes the window first
			yield* TestGlobalEvents.fire("window", "focus")
			yield* page.fire(rowWith("Trim the export"), "pointerenter", { pointerType: "mouse" })
			yield* page.press("Enter")
			yield* TestHost.settle
			yield* page.expect(heard).toHaveText("|1|0")
		}).pipe(Effect.scoped, Effect.provide(layer), Effect.runPromise))
})

// --- the inbox ------------------------------------------------------------------------------------------

describe("the inbox's keys, with focus outside the list", () => {
	const items = [
		{ id: "n1", title: "Task 1", summary: "Change 1", href: "/t/1", at: "2026-11-29T10:00:00Z", read: false },
		{ id: "n2", title: "Task 2", summary: "Change 2", href: "/t/2", at: "2026-11-29T10:00:00Z", read: false },
	]
	const inbox = (extra: Partial<InboxProps> = {}): InboxProps => ({ label: "Inbox", items, now: "2026-11-29T12:00:00Z", pageKeys: true, ...extra })

	it("j, k and the arrows bring focus to the row the list is on, as Tab would", () => {
		const s = Story.start(Inbox, inbox())
		s.send(InboxMessage.PressedPageKey({ key: "k" }))
		expect(s.model.focus).toBe("n1")
		s.resolve(HtmlCommand.Focus, { found: true })
		s.send(InboxMessage.FocusedItem({ item: "n2" }))
		s.send(InboxMessage.PressedPageKey({ key: "ArrowDown" }))
		expect(s.model.focus).toBe("n2")
	})
})
