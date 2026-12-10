import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { moved, sideOf, TransferList, type TransferItem } from "../src/TransferList.ts"
import { run } from "./kit-harness.ts"

const items: ReadonlyArray<TransferItem> = [
	{ id: "a", label: "View issues", description: "See issues" },
	{ id: "b", label: "Edit issues" },
	{ id: "c", label: "Billing", description: "Invoices and the plan" },
	{ id: "d", label: "Audit log" },
]

describe("transfer list", () => {
	it("splits the items into sides, the chosen in their own order", () => {
		expect(sideOf(items, ["c", "a"], "available").map((i) => i.id)).toEqual(["b", "d"])
		expect(sideOf(items, ["c", "a"], "chosen").map((i) => i.id)).toEqual(["c", "a"])
		expect(sideOf(items, ["gone"], "chosen")).toEqual([])
	})

	it("searches labels and descriptions, ignoring case", () => {
		expect(sideOf(items, [], "available", "ISSUES").map((i) => i.id)).toEqual(["a", "b"])
		expect(sideOf(items, [], "available", " plan ").map((i) => i.id)).toEqual(["c"])
	})

	it("adds moved items to the end in the order given, and removes them back", () => {
		expect(moved(["a"], ["d", "b", "a"], "available")).toEqual(["a", "d", "b"])
		expect(moved(["a", "d", "b"], ["d"], "chosen")).toEqual(["a", "b"])
	})

	it("jumps to the item that starts with a typed letter, and cycles on the same letter", () =>
		run(
			Effect.gen(function* () {
				const roles = [{ id: "v", label: "View issues" }, { id: "e", label: "Edit issues" }, { id: "x", label: "Export", disabled: true }, { id: "m", label: "Merge issues" }, { id: "el", label: "Edit labels" }]
				const Host = Html.component({ name: "Host", model: Schema.Struct({}), message: Schema.Never }).make({
					init: () => ({}),
					update: ($) => $.model,
					view: (h) => h.div.children(TransferList(h, { props: { items: roles, chosen: [], titles: ["Available", "Granted"] } })),
				})
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				const option = (label: string) => root.all(Locator.attr("role", "option")).find((n) => Locator.textOf(n).includes(label))!
				const stop = () => Locator.textOf(root.all(Locator.attr("role", "option")).find((n) => n.attrs?.tabindex === "0")!)
				const press = (label: string, key: string) => Locator.fire(option(label), "keydown", { key, shift: false, ctrl: false, meta: false, alt: false })
				press("View issues", "e")
				yield* TestHost.settle
				expect(stop()).toContain("Edit issues")
				// the same letter again: the next one, past the disabled item
				press("Edit issues", "e")
				yield* TestHost.settle
				expect(stop()).toContain("Edit labels")
				press("Edit labels", "m")
				yield* TestHost.settle
				// a new letter extends what was typed ("em" matches nothing), so focus stays
				expect(stop()).toContain("Edit labels")
			}),
		))
})

