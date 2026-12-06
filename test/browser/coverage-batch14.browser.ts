import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { TextAnnotator } from "../../src/TextAnnotator.ts"
import { WhyItSaidNo } from "../../www/src/examples/retrieval-results/demo.ts"
import { CafeRota } from "../../www/src/examples/shift-planner/demo.ts"
import { SupportEmail } from "../../www/src/examples/text-annotator/demo.ts"
import { find, mount, until } from "./harness.ts"

// Shift planner, text annotator and retrieval results by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const cell = (root: HTMLElement, row: number, day: number) => root.querySelectorAll("tbody tr")[row]!.querySelectorAll<HTMLElement>("td")[day]!

it("adds, moves and removes shifts from the keyboard", async () => {
	const m = mount(CafeRota, {}, { width: 1200 })
	mounted.push(m)
	await find(m.root, "table[role=grid]")
	const ada = () => m.root.querySelector("tbody tr:first-child th")!.textContent ?? ""
	expect(ada()).toContain("40h")
	const sat = cell(m.root, 0, 5)
	expect(sat.getAttribute("aria-label")).toContain("no shift")
	sat.focus()
	await userEvent.keyboard("{Enter}")
	const start = await find<HTMLInputElement>(m.root, "input[type=time]")
	await until(() => document.activeElement === start && ada().includes("48h") && ada().includes("over 40"), "Enter adds the usual shift and opens it")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Done")!)
	await until(() => document.activeElement === sat, "Done returns to the cell")
	await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}")
	await until(() => cell(m.root, 0, 6).querySelector("button") !== null && sat.querySelector("button") === null, "Alt and an arrow moves the shift")
	await userEvent.keyboard("{Delete}")
	await until(() => cell(m.root, 0, 6).querySelector("button") === null && ada().includes("40h"), "Delete removes it")
})

it("labels words picked by keyboard, and changes a label by clicking it", async () => {
	const m = mount(SupportEmail, {}, { width: 1100 })
	mounted.push(m)
	const text = await find<HTMLElement>(m.root, "[aria-roledescription='text to label']")
	expect(m.root.textContent).toContain("3 labels")
	text.focus()
	// "Hi team, I'm Ada Okafor from Harbor Street Bakery. On 3 March" — "3" is the 11th word
	await userEvent.keyboard("{ArrowRight>10/}{Shift>}{ArrowRight}{/Shift}")
	await until(() => m.root.querySelector("[role=status]")?.textContent?.includes("Selected “3 March”") === true, "Shift and an arrow selects")
	await userEvent.keyboard("4")
	await until(() => m.root.textContent?.includes("4 labels") === true && [...m.root.querySelectorAll("mark")].some((mk) => mk.textContent?.startsWith("3 March") === true), "a number labels it, without the trailing comma")
	await userEvent.click(m.root.querySelector<HTMLElement>("mark")!)
	await until(() => m.root.querySelector("[role=status]")?.textContent?.includes("is Person") === true, "clicking a label picks it")
	await userEvent.click([...m.root.querySelectorAll<HTMLButtonElement>("[role=toolbar] button")].find((b) => b.textContent?.startsWith("Reference") === true)!)
	await until(() => m.root.textContent?.includes("Reference1") === true, "a label button changes it")
	await userEvent.click([...m.root.querySelectorAll("button")].find((b) => b.textContent === "Remove label")!)
	await until(() => m.root.textContent?.includes("3 labels") === true, "Remove label takes it off")
})

it("filters by source and excludes a passage", async () => {
	const m = mount(WhyItSaidNo, {}, { width: 900 })
	mounted.push(m)
	await find(m.root, "ol")
	expect(m.root.textContent).toContain("Below the 0.70 cutoff")
	expect(m.root.querySelectorAll("mark").length).toBeGreaterThan(5)
	await userEvent.click([...m.root.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((b) => b.textContent?.startsWith("Refund policy.pdf") === true)!)
	await until(() => m.root.querySelectorAll("ol > li[aria-labelledby]").length === 2, "one source's passages")
	const showAll = [...m.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Show all")!
	await userEvent.click(showAll)
	await until(() => showAll.getAttribute("aria-expanded") === "true", "a long passage opens")
	await userEvent.click([...m.root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Exclude")!)
	await until(() => m.root.textContent?.includes("1 excluded") === true && m.root.textContent.includes("Include"), "Exclude takes it out")
})

const Asked = UiSchema.TaggedEnum({ Asked: {} })

// a host that hears the request and keeps the spans it had
const Kept = Html.component({ name: "Kept", model: Schema.Struct({ asked: Schema.Number }), message: Asked }).make({
	init: () => ({ asked: 0 }),
	update: { Asked: ($) => $.evolve({ asked: $.model.asked + 1 }) },
	view: (h, model) =>
		h.div.children(h.output.children(`asked ${model.asked}`), TextAnnotator(h, {
			props: { label: "Note", text: "Call Ada today.", labels: [{ id: "p", name: "Person" }], value: [] },
			onEmit: { RequestedChange: () => Asked.Asked() },
		})),
})

it("shows the app's spans when the app keeps them", async () => {
	const m = mount(Kept, {}, { width: 900 })
	mounted.push(m)
	const text = await find<HTMLElement>(m.root, "[aria-roledescription='text to label']")
	text.focus()
	await userEvent.keyboard("{ArrowRight}1")
	await until(() => m.root.querySelector("output")?.textContent === "asked 1", "the piece asks")
	expect(m.root.querySelectorAll("mark").length).toBe(0)
	expect(m.root.textContent).toContain("0 labels")
})
