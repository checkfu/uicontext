import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { closeTab, moveTab, StripTab, TabStrip } from "../src/TabStrip.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-TAB-STRIP: document tabs. The list helpers, the requests a click, a middle click and the keys
// make, a tab that can't close, and the agent contract.

const tabs: ReadonlyArray<StripTab> = [
	{ id: "overview", label: "Overview", closable: false },
	{ id: "customers", label: "Customers" },
	{ id: "billing", label: "Billing", dirty: true },
]

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ current: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			TabStrip(h, {
				props: { label: "Open tabs", tabs, current: h.props.current, addLabel: "New tab", agentId: "tabs" },
				onEmit: {
					RequestedSelect: ({ id }) => HostMessage.Heard({ event: `select:${id}` }),
					RequestedClose: ({ id }) => HostMessage.Heard({ event: `close:${id}` }),
					RequestedMove: ({ id, index }) => HostMessage.Heard({ event: `move:${id}:${index}` }),
					RequestedNew: () => HostMessage.Heard({ event: "new" }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))
const key = (k: string, mods: Partial<{ alt: boolean; shift: boolean }> = {}) => ({ key: k, shift: false, ctrl: false, meta: false, alt: false, ...mods })
const tab = (root: TestHost.TestRoot<any, any, any, any>, label: string) =>
	root.all(Locator.attr("role", "tab")).find((node) => Locator.textOf(node).startsWith(label))!

describe("K-TAB-STRIP", () => {
	it("closes a tab and picks the neighbour after it, or before it at the end", () => {
		expect(closeTab(tabs, "customers", "customers")).toEqual({ tabs: [tabs[0], tabs[2]], current: "billing" })
		expect(closeTab(tabs, "billing", "billing").current).toBe("customers")
		// closing a tab that isn't shown keeps the shown one
		expect(closeTab(tabs, "billing", "overview").current).toBe("overview")
		expect(closeTab([tabs[1]!], "customers", "customers")).toEqual({ tabs: [], current: null })
		expect(closeTab(tabs, "missing", "overview").tabs).toBe(tabs)
	})

	it("moves a tab to an index in the new order, clamped", () => {
		expect(moveTab(tabs, "billing", 0).map((t) => t.id)).toEqual(["billing", "overview", "customers"])
		expect(moveTab(tabs, "overview", 9).map((t) => t.id)).toEqual(["customers", "billing", "overview"])
		expect(moveTab(tabs, "missing", 0)).toBe(tabs)
	})

	it("renders a named tab list with the shown tab selected and the only Tab stop", async () => {
		const html = await ssr(Host, { current: "customers" })
		expect(html).toMatch(/role="tablist"[^>]*aria-label="Open tabs"|aria-label="Open tabs"[^>]*role="tablist"/u)
		expect(html.match(/role="tab"/gu)?.length).toBe(3)
		expect(html.match(/tabindex="0"/gu)?.length).toBe(1)
		expect(html).toMatch(/tabindex="0"[^>]*aria-selected="true"/u)
		// Overview can't close; the others have a × each
		expect(html).not.toContain('aria-label="Close Overview"')
		expect(html).toContain('aria-label="Close Customers"')
		expect(html).toContain("(edited)")
	})

	it("asks to show, close, move and add tabs from the mouse and the keys", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { current: "overview" })
				yield* TestHost.settle
				Locator.fire(tab(root, "Customers"), "click", {})
				// a click on the shown tab asks nothing
				Locator.fire(tab(root, "Overview"), "click", {})
				Locator.fire(root.get(Locator.attr("aria-label", "Close Billing")), "click", {})
				Locator.fire(tab(root, "Customers"), "mouseup", { button: 1 })
				// Overview can't close, from the keys or the middle button
				Locator.fire(tab(root, "Overview"), "keydown", key("Delete"))
				Locator.fire(tab(root, "Overview"), "mouseup", { button: 1 })
				Locator.fire(tab(root, "Billing"), "keydown", key("Backspace"))
				Locator.fire(tab(root, "Customers"), "keydown", key("Enter"))
				Locator.fire(tab(root, "Customers"), "keydown", key("ArrowRight", { alt: true, shift: true }))
				Locator.fire(tab(root, "Overview"), "keydown", key("ArrowLeft", { alt: true, shift: true }))
				Locator.fire(root.get(Locator.attr("aria-label", "New tab")), "click", {})
				yield* TestHost.settle
				expect(heard(root)).toBe("select:customers close:billing close:customers close:billing select:customers move:customers:2 new")
			}),
		))

	it("lets agents read the tabs and show, close or move one", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act, root } = yield* withAgent(Host, { current: "overview" }, { allow: ["TabStrip.*"] })
				expect((yield* snapshot("tabs")).state).toEqual({ tabs: tabs.map(({ id, label }) => ({ id, label })), current: "overview" })
				yield* act([
					{ id: "tabs", action: "RequestedSelect", input: { id: "billing" } },
					{ id: "tabs", action: "RequestedClose", input: { id: "overview" } },
					{ id: "tabs", action: "RequestedMove", input: { id: "billing", index: 0 } },
				])
				expect(heard(root)).toBe("select:billing move:billing:0")
			}),
		))
})
