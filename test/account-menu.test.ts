import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { AccountMenu, type AccountMenuProps } from "../src/AccountMenu.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-SHELL's account menu: a menu button over the kit's menu popup, keys as the APG menu button, the app's
// items and workspaces as requests, and sign-out kept from agents.

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const base: AccountMenuProps = {
	person: { id: "u1", name: "Ana Lima", kind: "person", email: "ana@example.com" },
	workspace: { id: "acme", name: "Acme" },
	workspaces: [
		{ id: "acme", name: "Acme" },
		{ id: "labs", name: "Labs", href: "/w/labs" },
	],
	items: [
		{ id: "settings", label: "Settings", href: "/settings", shortcut: "G S" },
		{ id: "theme", label: "Switch theme" },
	],
	agentId: "account",
}

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ plain: Schema.optional(Schema.Boolean), grouped: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			AccountMenu(h, {
				props: h.props.plain === true
					? { person: base.person }
					: h.props.grouped === true
						? { ...base, items: [{ ...base.items![0]!, group: "you" }, { ...base.items![1]!, group: "look" }] }
						: base,
				onEmit: {
					RequestedItem: ({ id }) => HostMessage.Heard({ event: `item:${id}` }),
					RequestedWorkspace: ({ id }) => HostMessage.Heard({ event: `workspace:${id}` }),
					RequestedSignOut: () => HostMessage.Heard({ event: "sign-out" }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

const key = (k: string) => ({ key: k, shift: false, ctrl: false, meta: false, alt: false })
const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))
const trigger = (root: TestHost.TestRoot<any, any, any, any>) => root.get(Locator.attr("aria-haspopup", "menu"))
const active = (root: TestHost.TestRoot<any, any, any, any>) =>
	Locator.textOf(
		root
			.all(Locator.attr("tabindex", "0"))
			.find((n) => n.attrs?.["role"] === "menuitem" || n.attrs?.["role"] === "menuitemradio")!,
	)

describe("K-SHELL account menu", () => {
	it("renders a menu button with the workspace, tied to a closed popover menu", async () => {
		const html = await ssr(Host, {})
		expect(html).toMatch(/<button [^>]*aria-haspopup="menu"/u)
		expect(html).toContain('aria-expanded="false"')
		expect(html).toContain('aria-label="Acme, account menu"')
		// the menu sits in a popover (the kit's positioner), named by the button that opens it
		expect(html).toMatch(/popover="manual"[^>]*>\s*<div [^>]*role="menu"/u)
		const triggerId = /<button id="([^"]+)"[^>]*aria-haspopup="menu"/u.exec(html)?.[1]
		expect(triggerId).toBeDefined()
		expect(html).toContain(`aria-labelledby="${triggerId}"`)
		// the person, without a workspace
		expect(await ssr(Host, { plain: true })).toContain('aria-label="Ana Lima, account menu"')
	})

	it("opens on ArrowDown at the first entry, moves with the arrows, and Escape closes it", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				Locator.fire(trigger(root), "keydown", key("ArrowDown"))
				yield* TestHost.settle
				expect(trigger(root).attrs).toMatchObject({ "aria-expanded": "true" })
				expect(root.text()).toContain("ana@example.com")
				// workspaces first, the current one checked
				expect(active(root)).toContain("Acme")
				expect(root.all(Locator.attr("role", "menuitemradio")).map((n) => n.attrs?.["aria-checked"])).toEqual([
					"true",
					"false",
				])
				const press = (k: string) => {
					const focused = root
						.all(Locator.attr("tabindex", "0"))
						.find((n) => n.attrs?.["role"] === "menuitem" || n.attrs?.["role"] === "menuitemradio")!
					Locator.fire(focused, "keydown", key(k))
				}
				press("ArrowDown")
				yield* TestHost.settle
				expect(active(root)).toContain("Labs")
				press("End")
				yield* TestHost.settle
				expect(active(root)).toBe("Sign out")
				press("ArrowDown")
				yield* TestHost.settle
				// wraps to the first
				expect(active(root)).toContain("Acme")
				press("Escape")
				yield* TestHost.settle
				expect(trigger(root).attrs).toMatchObject({ "aria-expanded": "false" })
			}),
		))

	it("draws a line between items of different groups", () =>
		run(
			Effect.gen(function* () {
				const lines = function* (grouped: boolean) {
					const root = yield* TestHost.mount(Host, { grouped })
					yield* TestHost.settle
					Locator.fire(trigger(root), "keydown", key("ArrowDown"))
					yield* TestHost.settle
					return root.all(Locator.attr("role", "separator")).length
				}
				const plain = yield* lines(false)
				expect(yield* lines(true)).toBe(plain + 1)
			}),
		))

	it("opens on ArrowUp at the last entry, and reports the item, workspace or sign-out chosen", () =>

		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				Locator.fire(trigger(root), "keydown", key("ArrowUp"))
				yield* TestHost.settle
				expect(active(root)).toBe("Sign out")
				Locator.fire(root.get(Locator.text("Switch theme")), "click", {})
				yield* TestHost.settle
				expect(trigger(root).attrs).toMatchObject({ "aria-expanded": "false" })
				Locator.fire(trigger(root), "keydown", key("ArrowDown"))
				yield* TestHost.settle
				// a linked item is a real link
				expect(root.all(Locator.tag("a")).map((a) => a.attrs?.["href"])).toEqual(["/settings"])
				Locator.fire(root.get(Locator.text("Labs")), "click", {})
				yield* TestHost.settle
				Locator.fire(trigger(root), "keydown", key("ArrowUp"))
				yield* TestHost.settle
				Locator.fire(root.get(Locator.text("Sign out")), "click", {})
				yield* TestHost.settle
				expect(heard(root)).toBe("item:theme workspace:labs sign-out")
			}),
		))

	it("lets agents choose items and switch workspaces, but not sign out", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act, root } = yield* withAgent(Host, {}, { allow: ["AccountMenu.*"] })
				const menu = yield* snapshot("account")
				expect(menu.state).toEqual({
					person: "Ana Lima",
					workspace: "Acme",
					items: ["settings", "theme"],
					workspaces: ["acme", "labs"],
				})
				expect(menu.actions.map((a: { name: string }) => a.name).toSorted()).toEqual(["ClickedItem", "ClickedWorkspace"])
				const missing = yield* act([{ id: "account", action: "ClickedItem", input: { id: "billing" } }])
				expect(missing.results[0].error).toContain("No item billing")
				const out = yield* act([{ id: "account", action: "ClickedSignOut", input: {} }])
				expect(out.results[0].error).toBeDefined()
				yield* act([{ id: "account", action: "ClickedItem", input: { id: "theme" } }])
				yield* TestHost.settle
				expect(heard(root)).toBe("item:theme")
			}),
		))
})
