import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Layer, Schema } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { Value } from "../../../src/domain/Record.ts"
import { only } from "../../../src/Emit.ts"
import { pageKeys } from "../../../src/PageKeys.ts"
import { IssueTracker } from "../../../src/templates/issue-tracker/App.ts"
import { CreateDraftIssue, NewIssueDialogNoDeps } from "../../../src/templates/issue-tracker/components/NewIssueDialog.ts"
import { IssueRefused } from "../../../src/templates/issue-tracker/domain/Issue.ts"
import { IssuesPageNoDeps, ReorderIssue, SaveView, ShareView, UpdateIssue } from "../../../src/templates/issue-tracker/pages/IssuesPage.ts"
import { ListFavorites } from "../../../src/templates/issue-tracker/queries/Favorites.ts"
import { GetWorkspace } from "../../../src/templates/issue-tracker/queries/GetWorkspace.ts"
import { ListIssues } from "../../../src/templates/issue-tracker/queries/ListIssues.ts"
import { ListViews } from "../../../src/templates/issue-tracker/queries/ListViews.ts"
import { IssueTrackerRoute } from "../../../src/templates/issue-tracker/routes.ts"
import { Issues } from "../../../src/templates/issue-tracker/services/Issues.ts"
import { AddLabelTo, ArchiveIssues, ChangeFavorites, ChangeView, ConvertToProject, CopyIssue, DeleteIssues, DiscardIssueDrafts, FavoriteIssues, SaveIssueDraft } from "../../../src/templates/issue-tracker/writes.ts"
import { sampleNow } from "../../../src/templates/shared/clock.ts"
import { SampleLatency } from "../../../src/templates/shared/sample.ts"
import { find, frames, mount, until } from "../harness.ts"

// The pieces the issue tracker shares a page with, played as a person plays them on a desk (1440)
// and on a phone (390): the page's keys beside the list, the command menu, a field and a dialog;
// a row's menu with its submenus; a property's picker; and a form the app refuses.

// A desk's width and a phone's
const widths = [1440, 390] as const

let dispose = async () => {}
afterEach(() => dispose())

const start = (route: IssueTrackerRoute | undefined, width: number) => {
	const mounted = mount(IssueTracker, route === undefined ? {} : { route }, { width, height: 844, layer: Layer.succeed(SampleLatency, 0) })
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
/** Waits for `get` to find an element, and gives it back. */
const found = <E>(get: () => E | undefined, what: string) =>
	vi.waitFor(() => {
		const element = get()
		if (element === undefined) throw new Error(`Still waiting: ${what}`)
		return element
	}, { timeout: 8000 })
/** The row the keyboard is on, by its key ("r:WEB-43", "g:backlog"), or null with focus elsewhere. */
const focusedRow = () => document.activeElement?.closest('[role="row"]')?.getAttribute("data-key") ?? null
/** The menus on screen. */
const openMenus = () => [...document.querySelectorAll<HTMLElement>('[role="menu"]')].filter((menu) => menu.checkVisibility())
/** The dialogs on screen. */
const openDialogs = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].filter((dialog) => dialog.checkVisibility())
/** The first menu entry on screen whose words start with `label`. */
const menuItem = <E extends HTMLElement>(role: string, label: string) =>
	found(() => openMenus().flatMap((menu) => [...menu.querySelectorAll<E>(`[role="${role}"]`)]).find((item) => item.textContent?.startsWith(label) === true), `the ${label} item`)
const row = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[role="row"][data-key="r:${id}"]`)
const loaded = (root: HTMLElement) => until(() => text(root).includes("Inline errors for expired cards"), "the issues load")

describe("keys from the page body, with the list on it", () => {
	it.each(widths)("j lands on the first row under its heading, and Mod+K from that row reaches the command menu (%i)", async (width) => {
		const root = start(undefined, width)
		await loaded(root)
		// nothing has focus: the page itself
		expect(focusedRow()).toBeNull()
		await userEvent.keyboard("j")
		await until(() => focusedRow() === "r:WEB-43", "j lands on the first issue")
		// the group's heading is the list's first row, and focus isn't on it: j stepped over it
		expect(root.querySelector('[role="row"][data-key="g:backlog"]')).not.toBeNull()
		await userEvent.keyboard("{Control>}k{/Control}")
		const search = await find<HTMLInputElement>(document.body, 'input[role="combobox"]')
		await until(() => document.activeElement === search, "the command menu's search has focus")
		await userEvent.keyboard("cjxk")
		expect(search.value).toBe("cjxk")
		expect(document.querySelector("#new-issue-title")).toBeNull()
		await userEvent.keyboard("{Escape}")
		await until(() => document.querySelector('input[role="combobox"]') === null, "the menu closes")
		// the list left Mod+K to the page, and the letters typed in the menu to its search
		await until(() => focusedRow() === "r:WEB-43", "focus is back on the row it was on")
		expect(root.querySelector('[role="row"][aria-selected="true"]')).toBeNull()
	})

	it.each(widths)("runs none of the list's keys for letters typed into its picker's search (%i)", async (width) => {
		const root = start(undefined, width)
		await loaded(root)
		await userEvent.keyboard("j")
		await until(() => focusedRow() === "r:WEB-43", "j lands on the first issue")
		await userEvent.keyboard("s")
		const search = await found(() => [...document.querySelectorAll<HTMLInputElement>("[data-menu-popup] input")].find((input) => input.checkVisibility()), "the status picker's search")
		await until(() => document.activeElement === search, "s opens the picker with its search focused")
		// j and k move, x selects
		await userEvent.keyboard("jxk")
		expect(search.value).toBe("jxk")
		await userEvent.keyboard("{Escape}")
		await until(() => openMenus().length === 0, "the picker closes")
		await until(() => focusedRow() === "r:WEB-43", "focus is back on the issue it opened on")
		expect(root.querySelector('[role="row"][aria-selected="true"]')).toBeNull()
	})

	it("clears a selection with Escape from the page, away from the list", async () => {
		const root = start(undefined, 1440)
		await loaded(root)
		await userEvent.keyboard("jx")
		await until(() => row(root, "WEB-43")?.getAttribute("aria-selected") === "true", "x selects the first issue")
		const clear = () => [...root.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Clear selection")
		expect(clear()).toBeDefined()
		// a click on the page's header, where no control is
		await userEvent.click(await find(root, "main header"))
		await until(() => document.activeElement === document.body, "focus rests on the page itself")
		expect(row(root, "WEB-43")?.getAttribute("aria-selected")).toBe("true")
		await userEvent.keyboard("{Escape}")
		await until(() => root.querySelector('[role="row"][aria-selected="true"]') === null, "Escape clears the selection")
		expect(clear()).toBeUndefined()
	})

	it.each(widths)("runs no page key for letters typed into a field (%i)", async (width) => {
		const root = start(IssueTrackerRoute.Search(), width)
		const field = await find<HTMLInputElement>(root, 'input[type="search"]')
		await until(() => document.activeElement === field, "the search field has focus")
		// c is New issue, ? the shortcut sheet, g then i the inbox
		await userEvent.type(field, "cgi?")
		await until(() => field.value === "cgi?", "the field holds what was typed")
		await frames(5)
		expect(openDialogs()).toEqual([])
		// from the page itself, the same letter is New issue
		await userEvent.click(await find(root, "main header"))
		await until(() => document.activeElement === document.body, "focus rests on the page itself")
		await userEvent.keyboard("c")
		await found(() => document.querySelector<HTMLInputElement>('input[placeholder="Issue title"]') ?? undefined, "New issue opens")
	})
})

describe("a menu opened and closed", () => {
	it.each(widths)("a row's menu closes for good when an entry of its submenu is picked (%i)", async (width) => {
		const root = start(undefined, width)
		await loaded(root)
		expect(row(root, "WEB-43")?.textContent).toContain("Priority: Urgent")
		await userEvent.pointer({ keys: "[MouseRight]", target: await find(root, '[role="row"][data-key="r:WEB-43"]') })
		const status = await menuItem("menuitem", "Status")
		await userEvent.keyboard("{ArrowDown}")
		await until(() => document.activeElement === status, "the arrow keys reach the menu's first entry")
		// down to Priority, into its submenu and down to Medium: a change that leaves the row in its group
		await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowRight}{ArrowDown}{ArrowDown}{ArrowDown}")
		const medium = await menuItem("menuitemradio", "Medium")
		await until(() => document.activeElement === medium, "Medium is focused in the Priority submenu")
		await userEvent.keyboard("{Enter}")
		await until(() => openMenus().length === 0, "the menu closes on the pick")
		// for good: the submenu's own close, heard after the pick, doesn't open the menu again
		await frames(30)
		expect(openMenus()).toEqual([])
		await until(() => row(root, "WEB-43")?.textContent?.includes("Priority: Medium") === true, "the pick sets the priority")
	})

	it.each(widths)("a property's picker, opened from its button, gives the button focus back on Escape (%i)", async (width) => {
		const root = start(IssueTrackerRoute.Issue({ params: { id: "WEB-40" } }), width)
		await until(() => text(root).includes("Every retry after the first"), "the issue loads")
		const button = await found(() => [...root.querySelectorAll<HTMLButtonElement>('button[aria-label^="Status"]')].find((b) => b.checkVisibility()), "the Status button")
		const before = button.getAttribute("aria-label")
		await userEvent.click(button)
		const search = await found(() => [...document.querySelectorAll<HTMLInputElement>("[data-menu-popup] input")].find((input) => input.checkVisibility()), "the picker's search")
		await until(() => document.activeElement === search, "the picker's search has focus")
		await userEvent.keyboard("{Escape}")
		await until(() => openMenus().length === 0, "the picker closes")
		await until(() => document.activeElement === button, "focus is back on the button that opened it")
		expect(button.getAttribute("aria-label")).toBe(before)
	})
})

const REFUSED = "New issues are paused while the workspace moves. Try again in a few minutes."

/** A second backend over the sample one, as an app with its own brings it: it refuses every new issue, with its reason. */
const refusing = Layer.effect(Issues, Effect.gen(function* () {
	const sample = yield* Issues
	return Issues.of({ ...sample, create: () => Effect.fail(new IssueRefused({ reason: REFUSED })) })
})).pipe(Layer.provide(Issues.sample))

const Asked = UiSchema.TaggedEnum({ RequestedCreate: { values: Schema.Record(Schema.String, Value) }, RequestedClose: {} })

/** The issues page with the new-issue dialog, as the tracker's root opens it: on New issue, and on c. */
const Tracker = Html.component({
	name: "PlayedTracker",
	props: Schema.Struct({}),
	model: Schema.Struct({ creating: Schema.NullOr(Schema.Record(Schema.String, Value)) }),
	message: Asked,
}).make({
	init: () => ({ creating: null }),
	subscriptions: () => [pageKeys([{ key: "c", message: Asked.RequestedCreate({ values: {} }) }])],
	update: {
		RequestedCreate: ($, { values }) => $.evolve({ creating: values }),
		RequestedClose: ($) => $.evolve({ creating: null }),
	},
	view: (h, model) => h.div.children(
		IssuesPageNoDeps(h, { key: "issues", props: { scope: { _tag: "All" }, view: null, now: sampleNow, fresh: null }, onEmit: only({ RequestedCreate: ({ values }) => Asked.RequestedCreate({ values }) }) }),
		model.creating !== null && NewIssueDialogNoDeps(h, { key: "new", props: { initialValues: model.creating, draft: null }, onEmit: only({ RequestedClose: () => Asked.RequestedClose() }) }),
	),
}).pipe(Component.provide(Layer.mergeAll(
	ListIssues.layer, ListViews.layer, GetWorkspace.layer, ListFavorites.layer, ChangeFavorites.layer, UpdateIssue.layer, ReorderIssue.layer, SaveView.layer, ShareView.layer, ChangeView.layer, FavoriteIssues.layer, ArchiveIssues.layer, DeleteIssues.layer, AddLabelTo.layer, CopyIssue.layer, ConvertToProject.layer,
	CreateDraftIssue.layer, SaveIssueDraft.layer, DiscardIssueDrafts.layer,
).pipe(Layer.provide(refusing))))

describe("a form sent and refused", () => {
	it.each(widths)("the New issue dialog refused by the app keeps the words and says why (%i)", async (width) => {
		const mounted = mount(Tracker, {}, { width, height: 844, layer: Layer.succeed(SampleLatency, 0) })
		dispose = mounted.dispose
		const root = mounted.root
		await loaded(root)
		await userEvent.keyboard("c")
		const title = await find<HTMLInputElement>(document.body, "#new-issue-title")
		await until(() => document.activeElement === title, "the title has focus")
		await userEvent.keyboard("Ship the template docs")
		const body = await found(() => document.querySelector<HTMLElement>('[contenteditable="true"][data-editor="new-issue-description"]') ?? undefined, "the description's editor")
		await userEvent.click(body)
		await userEvent.keyboard("With the phone screens.")
		await until(() => body.textContent === "With the phone screens.", "the description holds what was typed")
		const create = await found(() => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.startsWith("Create issue") === true && b.checkVisibility()), "Create issue")
		await userEvent.click(create)
		const said = document.querySelector("#new-issue-title-error")
		await until(() => said?.textContent === REFUSED, "the refusal says why")
		expect(said?.getAttribute("role")).toBe("status")
		// open still, on the words that were written
		expect(title.value).toBe("Ship the template docs")
		expect(body.textContent).toBe("With the phone screens.")
		expect(title.getAttribute("aria-invalid")).toBe("true")
		expect(title.getAttribute("aria-describedby")).toBe("new-issue-title-error")
	})
})
