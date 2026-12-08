import { Component, Query, View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { afterEach, it } from "vitest"
import { mount, until } from "./harness.ts"

// A piece that shows nothing until its data arrives, then shows it, among siblings. A view must
// return an element or text: `null` or `false` leaves a child blank for good, so "nothing" is
// empty text.

class Items extends Query.Service<Items>()("test/late-root/Items", { success: Schema.Array(Schema.String), error: Schema.Never, staleTime: "30 seconds" }) {
	static readonly layer = this.toLayer(Effect.succeed(() => Effect.sleep("50 millis").pipe(Effect.as(["one", "two"]))))
}

const Late = Html.component({
	name: "Late",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: Schema.Never,
	queries: { items: { query: Items, args: () => ({}) } },
	restore: () => ({}),
}).make({
	init: () => ({}),
	update: {},
	view: (h) => {
		const items = AsyncResult.getOrElse(h.queries.items, () => [])
		return items.length === 0 ? View.text("") : h.section.attrs({ id: "late" }).children(items.join(","))
	},
}).pipe(Component.provide(Items.layer))

const Page = Html.component({ name: "Page", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, restore: () => ({}) }).make({
	init: () => ({}),
	update: {},
	view: (h) => h.div.children(h.p.children("before"), Late(h, { key: "late", props: {} }), h.p.children("after")),
})

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

it("a piece blank before its data shows it once loaded, in its place among siblings", async () => {
	const m = mount(Page, {})
	mounted.push(m)
	await until(() => m.root.querySelector("#late")?.textContent === "one,two", "the loaded section").catch((error: unknown) => {
		throw new Error(`${String(error)}; html: ${m.root.innerHTML}`)
	})
	const order = [...m.root.querySelectorAll("p, section")].map((e) => e.textContent).join(" | ")
	if (order !== "before | one,two | after") throw new Error(`out of place: ${order}`)
})
