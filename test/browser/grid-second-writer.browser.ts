import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Queue, Schema, Stream } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { DataGrid } from "../../src/DataGrid.ts"
import { accepted, Outcome, refused } from "../../src/domain/Outcome.ts"
import { readValue, sameValue } from "../../src/domain/RecordQuery.ts"
import { Item, type Property, Value } from "../../src/Property.ts"
import { Toaster } from "../../src/Toast.ts"
import { find, frames, mount, until } from "./harness.ts"

// A second writer in the table. An edit is a request that says what its cell showed as the change
// began (`before`), so with the editor open someone else's write can land first. The app refuses a
// request whose `before` the record no longer holds, and the cell settles on the first writer's
// words, not on the ones typed over them.

const fields: ReadonlyArray<Property> = [{ key: "summary", label: "Summary", kind: "text" }]
const FIRST = "The first writer's words"
const THEIRS = "Saved by someone else"
const MINE = "Typed while someone else saved"
const refusedBecause = "Someone changed this cell just now. It shows theirs: write yours again to replace it."
const start: ReadonlyArray<Item> = [
	{ id: "WEB-43", prefix: "WEB-43", title: "Inline errors for expired cards", values: { summary: FIRST } },
	{ id: "MOB-11", prefix: "MOB-11", title: "Remember scroll position in lists", values: { summary: null } },
]

const Message = UiSchema.TaggedEnum({
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value, before: Schema.optional(Value) },
	/** someone else's write reached the records */
	ChangedElsewhere: { item: Schema.String, key: Schema.String, value: Schema.String },
})

/** The event a test dispatches on the window when someone else's write lands. */
const ELSEWHERE = "uicontext-test:changed-elsewhere"

/** Someone else's write while an editor is open: heard from the window, so focus stays in the editor. */
const Elsewhere = Mount.makeStream("SecondWriter.Elsewhere", {}, (_node: HTMLElement) =>
	Stream.callback<typeof Message.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const hear = (event: Event) => {
					const { item, key, value } = (event as CustomEvent<{ readonly item: string; readonly key: string; readonly value: string }>).detail
					Queue.offerUnsafe(queue, Message.ChangedElsewhere({ item, key, value }))
				}
				window.addEventListener(ELSEWHERE, hear)
				return hear
			}),
			(hear: EventListener) => Effect.sync(() => window.removeEventListener(ELSEWHERE, hear)),
		)))

const Host = Html.component({
	name: "SecondWriter",
	model: Schema.Struct({ records: Schema.Array(Item), outcomes: Schema.Array(Outcome), heard: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ records: start, outcomes: [], heard: [] }),
	update: {
		ChangedElsewhere: ($, { item, key, value }) => $.evolve({
			records: (all) => all.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r)),
		}),
		// the app's rule, as a backend that many people write to has it: a change is from what its cell showed
		RequestedEdit: ($, { request, item, key, value, before }) => {
			const record = $.model.records.find((r) => r.id === item)
			const heard = (all: ReadonlyArray<string>) => [...all, `${key}=${String(value)} from ${before === undefined ? "nothing" : String(before)}`]
			if (record === undefined) return $.evolve({ heard, outcomes: (o) => [...o, refused(request, "This record no longer exists.")] })
			if (before !== undefined && !sameValue(before, readValue(record, key))) return $.evolve({ heard, outcomes: (o) => [...o, refused(request, refusedBecause)] })
			return $.evolve({
				heard,
				records: (all) => all.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r)),
				outcomes: (o) => [...o, accepted(request)],
			})
		},
	},
	view: (h, model) =>
		Toaster(h, { children: [
			h.div.onMount(Elsewhere()).children(
				DataGrid(h, {
					props: { label: "Issues", title: { label: "Title", editable: true }, records: model.records, fields, outcomes: model.outcomes },
					onEmit: {
						RequestedEdit: (e) => Message.RequestedEdit(e),
						RequestedOpen: () => undefined,
						RequestedAction: () => undefined,
						RequestedCreate: () => undefined,
						RequestedView: () => undefined,
						RequestedReorder: () => undefined,
						RequestedCellAction: () => undefined,
						RequestedAddColumn: () => undefined,
						RequestedColumnAction: () => undefined,
						Selected: () => undefined,
					},
				}),
			),
			// what the app was asked, and what its record holds now
			h.output.attrs({ "data-asked": "" }).children(model.heard.join(" | ")),
			h.output.attrs({ "data-held": "" }).children(String(model.records[0]?.values["summary"] ?? "")),
		] }),
})

let dispose = async () => {}
afterEach(() => dispose())

const summaryCell = (root: HTMLElement) => root.querySelector<HTMLElement>('tbody tr:nth-child(1) [aria-colindex="3"]')
const summaryEditor = (root: HTMLElement) => root.querySelector<HTMLInputElement>('tbody input[aria-label="Summary"]')
const asked = (root: HTMLElement) => root.querySelector('[data-asked]')?.textContent ?? ""
const held = (root: HTMLElement) => root.querySelector('[data-held]')?.textContent ?? ""

/** Opens the first row's summary editor, as Enter does on its cell. */
const openSummary = async (root: HTMLElement) => {
	const cell = await find<HTMLElement>(root, 'tbody tr:nth-child(1) [aria-colindex="3"]')
	cell.focus()
	await until(() => document.activeElement === cell && summaryEditor(root) === null, "the summary cell has focus")
	await userEvent.keyboard("{Enter}")
	return find<HTMLInputElement>(root, 'tbody input[aria-label="Summary"]')
}

describe("a second writer in the table", () => {
	it("is refused when someone changed the cell first: the cell keeps the first writer's words, then takes a new attempt", async () => {
		const mounted = mount(Host, {}, { width: 900 })
		dispose = mounted.dispose
		const root = mounted.root
		const editor = await openSummary(root)
		await until(() => document.activeElement === editor, "Enter opens the editor")
		expect(editor.value).toBe(FIRST)
		await userEvent.clear(editor)
		await userEvent.keyboard(MINE)
		expect(editor.value).toBe(MINE)
		// someone else saves the same cell while this editor is open
		window.dispatchEvent(new CustomEvent(ELSEWHERE, { detail: { item: "WEB-43", key: "summary", value: THEIRS } }))
		await until(() => held(root) === THEIRS, "the app holds their words")
		await frames(3)
		// the editor is still open on what was typed
		expect(summaryEditor(root)).toBe(editor)
		expect(editor.value).toBe(MINE)
		await userEvent.keyboard("{Enter}")
		// asked as a change from what the cell showed as its editor opened
		await until(() => asked(root) === `summary=${MINE} from ${FIRST}`, "the edit is asked")
		await until(() => summaryCell(root)?.getAttribute("aria-invalid") === "true", "the cell is marked refused")
		await until(() => summaryCell(root)?.textContent === THEIRS, "the cell shows the first writer's words")
		expect(summaryEditor(root)).toBeNull()
		await until(() => (document.body.textContent ?? "").includes(refusedBecause), "a toast says why")
		// the typed words are nowhere in the table: only in what the app was asked
		expect(root.querySelector("table")?.textContent).not.toContain(MINE)
		// written again from what the cell shows now: taken
		const again = await openSummary(root)
		await until(() => document.activeElement === again, "the editor opens again")
		expect(again.value).toBe(THEIRS)
		await userEvent.clear(again)
		await userEvent.keyboard(MINE)
		await userEvent.keyboard("{Enter}")
		await until(() => asked(root).endsWith(` | summary=${MINE} from ${THEIRS}`), "the new attempt is asked from their words")
		await until(() => summaryCell(root)?.textContent === MINE && summaryCell(root)?.getAttribute("aria-invalid") !== "true", "the cell shows the new words, unmarked")
		expect(held(root)).toBe(MINE)
	})
})
