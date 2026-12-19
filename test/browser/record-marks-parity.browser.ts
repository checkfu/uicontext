import { Layer } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { DataGrid } from "../../src/DataGrid.ts"
import { Item, type Property } from "../../src/Property.ts"
import { IssueTracker } from "../../src/templates/issue-tracker/App.ts"
import { IssueTrackerRoute } from "../../src/templates/issue-tracker/routes.ts"
import { SampleLatency } from "../../src/templates/shared/sample.ts"
import type { Style } from "../../src/Sx.ts"
import { sx } from "../../src/Sx.ts"
import * as themes from "../../src/themes.stylex.ts"
import { find, mount, until } from "./harness.ts"

// One record as four surfaces draw it: the list's row, the board's card, the inbox's row and the
// table's row. Each names it the same way (its key, its title and a field's words), so each sets
// them in the same size. Measured at a desk's width, where each surface shows all three: a phone's
// list leaves chips out.

const KEY = "WEB-43"
const TITLE = "Inline errors for expired cards"
/** the issue's project, as the list's chip, the board's chip and the table's cell say it */
const PROJECT = "Checkout redesign"
/** what the inbox's row says happened to the issue */
const HAPPENED = "Priya Das assigned the issue to you"

type Mark = "key" | "title" | "secondary"
type Marks = Readonly<Record<Mark, string>>
type Surface = "list" | "board" | "inbox" | "table"
const surfaces: ReadonlyArray<Surface> = ["list", "board", "inbox", "table"]

/** The language the surfaces are measured in: the tracker's own, or the dense one. */
type Language = "default" | "dense"
const languages: Readonly<Record<Language, ReadonlyArray<Style>>> = { default: [], dense: themes.dense }

let dispose = async () => {}
afterEach(() => dispose())

const text = (root: HTMLElement) => root.textContent ?? ""
/** Waits for `get` to find an element, and gives it back. */
const found = <E>(get: () => E | undefined, what: string) =>
	vi.waitFor(() => {
		const element = get()
		if (element === undefined) throw new Error(`Still waiting: ${what}`)
		return element
	}, { timeout: 8000 })

/** The computed font size of the words `words` on screen in `container`. */
const sizeOf = (container: Element, words: string) => {
	const drawn = [...container.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent?.trim() === words && e.checkVisibility())
	if (drawn === undefined) throw new Error(`Nothing on screen there says "${words}".`)
	return getComputedStyle(drawn).fontSize
}
const marksOf = (container: Element, secondary: string): Marks => ({ key: sizeOf(container, KEY), title: sizeOf(container, TITLE), secondary: sizeOf(container, secondary) })

const tracker = (route: IssueTrackerRoute | undefined, language: Language = "default") => {
	const mounted = mount(IssueTracker, route === undefined ? {} : { route }, { width: 1440, height: 900, layer: Layer.succeed(SampleLatency, 0) })
	// the language's variables cascade from the root the app is mounted in
	mounted.root.className = sx(...languages[language]).class ?? ""
	dispose = mounted.dispose
	return mounted.root
}
const display = (root: HTMLElement) => find<HTMLButtonElement>(root, 'button[aria-label^="Display"]')

/** The list's row and the board's card for the record, with its project shown on each. */
const listAndBoard = async (language: Language = "default"): Promise<Record<"list" | "board", Marks>> => {
	const root = tracker(undefined, language)
	await until(() => text(root).includes(TITLE), "the issues load")
	// Display shows the project, which the first view leaves out
	await userEvent.click(await display(root))
	const project = await found(() => [...document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((b) => b.textContent?.trim() === "Project" && b.checkVisibility()), "Display's Project switch")
	await userEvent.click(project)
	await until(() => project.getAttribute("aria-pressed") === "true", "Project shows")
	await userEvent.keyboard("{Escape}")
	const list = await found(() => [...root.querySelectorAll<HTMLElement>('[role="row"][data-key="r:WEB-43"]')].find((r) => r.textContent?.includes(PROJECT) === true && r.checkVisibility()), "the list's row with its project")
	const shown = { list: marksOf(list, PROJECT) }
	await userEvent.click(await display(root))
	const tile = await found(() => [...document.querySelectorAll<HTMLElement>('[role="group"][aria-label="Layout"] button')].find((b) => b.textContent?.includes("Board")), "Display's Board tile")
	await userEvent.click(tile)
	await until(() => tile.getAttribute("aria-pressed") === "true", "the board is chosen")
	await userEvent.keyboard("{Escape}")
	const card = await found(() => [...root.querySelectorAll<HTMLElement>('[role="article"]')].find((c) => c.textContent?.includes(TITLE) === true && c.textContent?.includes(PROJECT) === true && c.checkVisibility()), "the board's card")
	return { ...shown, board: marksOf(card, PROJECT) }
}

const inbox = async (language: Language = "default"): Promise<Marks> => {
	const root = tracker(IssueTrackerRoute.Inbox(), language)
	await until(() => text(root).includes(HAPPENED), "the inbox loads")
	const row = await found(() => [...root.querySelectorAll<HTMLElement>("li")].find((li) => li.textContent?.includes(TITLE) === true && li.checkVisibility()), "the inbox's row")
	return marksOf(row, HAPPENED)
}

/** The record's fields, as the tracker names them */
const fields: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: [{ value: "backlog", label: "Backlog" }] },
	{ key: "project", label: "Project", kind: "select", options: [{ value: "checkout", label: PROJECT, glyph: { _tag: "Swatch", color: "#6366f1" } }] },
]
const record: Item = { id: KEY, prefix: KEY, title: TITLE, values: { status: "backlog", project: "checkout" } }

const table = async (language: Language = "default"): Promise<Marks> => {
	const mounted = mount(DataGrid, { label: "Issues", records: [record], fields, title: { label: "Title" } }, { width: 900, height: 500 })
	mounted.root.className = sx(...languages[language]).class ?? ""
	dispose = mounted.dispose
	const row = await found(() => mounted.root.querySelector<HTMLElement>("tbody tr") ?? undefined, "the table's row")
	return marksOf(row, PROJECT)
}

/** The marks on every surface in `language`, measured once: each surface is unmounted once read. */
const measurements: Partial<Record<Language, Promise<Readonly<Record<Surface, Marks>>>>> = {}
const measured = (language: Language = "default") => (measurements[language] ??= (async () => {
	const lists = await listAndBoard(language)
	await dispose()
	const inboxMarks = await inbox(language)
	await dispose()
	const tableMarks = await table(language)
	await dispose()
	return { ...lists, inbox: inboxMarks, table: tableMarks }
})())

/** Fails unless every surface named sets `mark` at one size, saying which sets it how. */
const oneSize = (marks: Readonly<Record<Surface, Marks>>, mark: Mark, drawn: ReadonlyArray<Surface> = surfaces) => {
	const each = drawn.map((surface) => `${surface} ${marks[surface][mark]}`)
	expect(new Set(drawn.map((surface) => marks[surface][mark])).size, `${mark}: ${each.join(", ")}`).toBe(1)
}

describe("one record's marks on every surface", () => {
	it("sets its key at one size", async () => oneSize(await measured(), "key"))

	it("sets its title at one size", async () => oneSize(await measured(), "title"))

	// the table says a field as a cell's text, at the table's own text size, not as a chip
	it("sets its secondary words at one size where it draws them as a chip", async () => oneSize(await measured(), "secondary", ["list", "board", "inbox"]))
})

// The dense language brings the page's text down to the UI's own (both 13px) and tight counts up to
// 12, so under it a record's marks meet on every surface.
describe("one record's marks in the dense theme", () => {
	it("sets its key at one size", async () => oneSize(await measured("dense"), "key"))

	it("sets its title at one size", async () => oneSize(await measured("dense"), "title"))

	it("sets its secondary words at one size", async () => oneSize(await measured("dense"), "secondary"))

	it("draws them all at 13px", async () => {
		const marks = await measured("dense")
		for (const surface of surfaces) expect(marks[surface], surface).toEqual({ key: "13px", title: "13px", secondary: "13px" })
	})
})
