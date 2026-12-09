import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Decision, Diff } from "../../src/Diff.ts"
import { find, mount, until } from "./harness.ts"

// Deciding a change disables the pressed button; focus goes on to the next change, not the page.

const before = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"].join("\n")
const after = ["a", "B", "c", "d", "e", "f", "g", "h", "i", "j", "K", "l"].join("\n")

const Message = UiSchema.TaggedEnum({ Decided: { hunk: Schema.String, decision: Decision } })
const Host = Html.component({
	name: "DiffDecisionHost",
	model: Schema.Struct({ decisions: Schema.Record(Schema.String, Decision) }),
	message: Message,
}).make({
	init: () => ({ decisions: {} }),
	update: { Decided: ($, { hunk, decision }) => $.evolve({ decisions: (d) => ({ ...d, [hunk]: decision }) }) },
	view: (h, model) =>
		Diff(h, {
			props: { id: "letters", title: "letters.txt", before, after, perHunk: true, context: 1, decisions: model.decisions },
			onEmit: {
				RequestedDecide: ({ hunk, decision }) => Message.Decided({ hunk, decision }),
				RequestedDecideAll: () => undefined,
				RequestedComment: () => undefined,
				RequestedOpenComment: () => undefined,
				RequestedFold: () => undefined,
				RequestedViewed: () => undefined,
				RequestedOpen: () => undefined,
			},
		}),
})

let dispose = async () => {}
afterEach(() => dispose())

it("moves focus to the next change after Accept, then to Reject on the last one", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const first = await find<HTMLButtonElement>(mounted.root, "button[aria-label^='Accept the change']")
	const accepts = [...mounted.root.querySelectorAll<HTMLButtonElement>("button[aria-label^='Accept the change']")]
	const last = accepts.at(-1)!.getAttribute("aria-label")!
	first.focus()
	await userEvent.keyboard("{Enter}")
	await until(() => document.activeElement?.getAttribute("aria-label") === last, "focus on the next change")
	await userEvent.keyboard("{Enter}")
	await until(() => document.activeElement?.getAttribute("aria-label") === last.replace("Accept", "Reject"), "nothing left: focus on this change's other choice")
})

const long = `const rows = await auditEvents({ from, to, limit: config.auditExportLimit, order: "newest" })`
const Commented = Html.component({ name: "DiffCommentHost", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: { Decided: ($) => $.model },
	view: (h) =>
		Diff(h, {
			props: { id: "export", title: "export.ts", before: "a\nb\nc", after: `a\n${long}\nc`, can: ["comment"] },
			onEmit: { RequestedDecide: () => undefined, RequestedDecideAll: () => undefined, RequestedComment: () => undefined, RequestedOpenComment: () => undefined, RequestedFold: () => undefined, RequestedViewed: () => undefined, RequestedOpen: () => undefined },
		}),
})

it("on a phone, keeps code lines whole and scrolls them sideways; a tap on a line shows its comment button", async () => {
	const mounted = mount(Commented, {}, { width: 360, height: 700 })
	dispose = mounted.dispose
	await find(mounted.root, "table")
	const cell = [...mounted.root.querySelectorAll<HTMLElement>("td")].find((td) => td.textContent?.startsWith("const rows"))!
	expect(getComputedStyle(cell).whiteSpace).toBe("pre")
	const body = cell.closest("table")!.parentElement!
	expect(body.scrollWidth).toBeGreaterThan(body.clientWidth)
	const buttons = () => [...mounted.root.querySelectorAll<HTMLButtonElement>("button[aria-label^='Comment on line']")]
	expect(buttons().every((b) => getComputedStyle(b).opacity === "0")).toBe(true)
	await userEvent.click(cell)
	await until(() => buttons().filter((b) => getComputedStyle(b).opacity === "1").length === 1, "the tapped line's button shows, and only it")
	expect(buttons().find((b) => getComputedStyle(b).opacity === "1")!.closest("tr")).toBe(cell.closest("tr"))
})
