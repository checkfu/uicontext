import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Nav, type NavSection } from "../src/Nav.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-NAV: a navigation tree per section, keyboard as the APG navigation treeview, actions in a menu,
// moves as requests, and an agent contract whose destructive actions name their item.

const sections: ReadonlyArray<NavSection> = [
	{ id: "top", items: [{ id: "inbox", label: "Inbox", href: "/inbox", count: 3, countLabel: "unread" }] },
	{
		id: "teams",
		title: "Teams",
		add: "New team",
		accepts: true,
		items: [
			{
				id: "eng",
				label: "Engineering",
				href: "/eng",
				movable: true,
				accepts: true,
				actions: [
					{ id: "settings", label: "Settings" },
					{ id: "leave", label: "Leave team", consequential: true },
					{ id: "archive", label: "Archive", disabled: "Only admins can." },
				],
			},
			{ id: "eng-issues", label: "Issues", href: "/eng/issues", parent: "eng" },
			{ id: "eng-web", label: "Web", href: "/eng/web", parent: "eng", hasChildren: true, movable: true },
			{ id: "design", label: "Design", href: "/design", movable: true, accepts: true },
			{ id: "docs", label: "Docs", href: "/docs" },
		],
	},
]

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ current: Schema.String }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			Nav(h, {
				props: { label: "Workspace", sections, current: h.props.current, agentId: "nav" },
				onEmit: {
					RequestedOpen: ({ id }) => HostMessage.Heard({ event: `open:${id}` }),
					RequestedAction: ({ id, action }) => HostMessage.Heard({ event: `action:${id}:${action}` }),
					RequestedAdd: ({ section }) => HostMessage.Heard({ event: `add:${section}` }),
					RequestedMove: ({ id, into }) => HostMessage.Heard({ event: `move:${id}:${into}` }),
					RequestedExpand: ({ id }) => HostMessage.Heard({ event: `expanded:${id}` }),
					RequestedCollapse: ({ id }) => HostMessage.Heard({ event: `collapsed:${id}` }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

const key = (k: string, shift = false) => ({ key: k, shift, ctrl: false, meta: false, alt: false })
/** a row's text without its chevron */
const name = (node: Parameters<typeof Locator.textOf>[0]) => Locator.textOf(node).replace(/^›/u, "")
const row = (root: TestHost.TestRoot<any, any, any, any>, label: string) =>
	root.all(Locator.attr("role", "treeitem")).find((n) => name(n).startsWith(label))!
const tabStops = (root: TestHost.TestRoot<any, any, any, any>) =>
	root
		.all(Locator.attr("role", "treeitem"))
		.filter((n) => n.attrs?.tabindex === "0")
		.map((n) => name(n))
const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))

describe("K-NAV", () => {
	it("renders a tree per section with real links, the current page, its parents open, and one Tab stop each", async () => {
		const html = await ssr(Host, { current: "eng-issues" })
		expect(html.match(/role="tree"/gu)).toHaveLength(2)
		expect(html).toMatch(
			/<a [^>]*role="treeitem"[^>]*aria-current="page"[^>]*href="\/eng\/issues"|<a [^>]*href="\/eng\/issues"[^>]*aria-current="page"/u,
		)
		expect(html).toMatch(/aria-expanded="true"[^>]*>.*Engineering/u)
		expect(html.match(/tabindex="0"/gu)).toHaveLength(2)
		expect(html).toContain(", 3 unread")
		expect(html).toMatch(/<button [^>]*aria-expanded="true"[^>]*aria-controls="[^"]+"/u)
	})

	it("moves with the arrows, opens and closes with Right and Left, and jumps by letter", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { current: "eng-issues" })
				yield* TestHost.settle
				expect(tabStops(root)).toEqual(["Inbox3, 3 unread", "Issues"])
				Locator.fire(row(root, "Issues"), "keydown", key("ArrowDown"))
				yield* TestHost.settle
				expect(tabStops(root)[1]).toBe("Web")
				Locator.fire(row(root, "Web"), "keydown", key("ArrowRight"))
				yield* TestHost.settle
				expect(heard(root)).toContain("expanded:eng-web")
				expect(row(root, "Web").attrs).toMatchObject({ "aria-expanded": "true" })
				Locator.fire(row(root, "Web"), "keydown", key("ArrowLeft"))
				yield* TestHost.settle
				expect(heard(root)).toContain("collapsed:eng-web")
				Locator.fire(row(root, "Web"), "keydown", key("ArrowLeft"))
				yield* TestHost.settle
				expect(tabStops(root)[1]).toBe("Engineering")
				Locator.fire(row(root, "Engineering"), "keydown", key("d"))
				yield* TestHost.settle
				expect(tabStops(root)[1]).toBe("Design")
				Locator.fire(row(root, "Design"), "keydown", key("d"))
				yield* TestHost.settle
				expect(tabStops(root)[1]).toBe("Docs")
				Locator.fire(row(root, "Docs"), "keydown", key("Home"))
				yield* TestHost.settle
				expect(tabStops(root)[1]).toBe("Engineering")
			}),
		))

	it("closes a section from its title, and asks to add from its button", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { current: "inbox" })
				yield* TestHost.settle
				Locator.fire(root.get(Locator.text("Teams")).parent ?? root.get(Locator.text("Teams")), "click", {})
				yield* TestHost.settle
				expect(root.query(Locator.text("Engineering"))).toBeUndefined()
				Locator.fire(root.get(Locator.attr("aria-label", "New team")), "click", {})
				yield* TestHost.settle
				expect(heard(root)).toContain("add:teams")
			}),
		))

	it("opens an item's actions with Shift+F10, says why a disabled one can't run, and reports the one chosen", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { current: "inbox" })
				yield* TestHost.settle
				Locator.fire(row(root, "Engineering"), "keydown", key("F10", true))
				yield* TestHost.settle
				const items = root.all(Locator.attr("role", "menuitem"))
				const label = (n: (typeof items)[number]) =>
					n.attrs?.["aria-labelledby"] === undefined
						? Locator.textOf(n)
						: Locator.textOf(root.get(Locator.attr("id", n.attrs["aria-labelledby"])))
				expect(items.map(label)).toEqual(["Settings", "Leave team", "Archive"])
				expect(items[2]!.attrs).toMatchObject({ "aria-disabled": "true" })
				// the reason is visible text (not a hover-only title), and the item's description
				expect(items[2]!.attrs?.["title"]).toBeUndefined()
				expect(Locator.textOf(root.get(Locator.attr("id", items[2]!.attrs?.["aria-describedby"] ?? "")))).toBe(
					"Only admins can.",
				)
				const highlighted = () =>
					label(root.all(Locator.attr("role", "menuitem")).find((n) => n.attrs?.tabindex === "0")!)
				const press = (k: string) =>
					Locator.fire(
						root.all(Locator.attr("role", "menuitem")).find((n) => n.attrs?.tabindex === "0") ??
							root.get(Locator.attr("role", "menu")),
						"keydown",
						key(k),
					)
				// (the menu starts on its first action once its popup shows, which needs a browser: see
				// nav.browser.ts; here the first ArrowDown puts it there)
				press("ArrowDown")
				yield* TestHost.settle
				expect(highlighted()).toBe("Settings")
				press("ArrowDown")
				yield* TestHost.settle
				press("ArrowDown")
				yield* TestHost.settle
				// the disabled action can be reached, so its reason is read out
				expect(highlighted()).toBe("Archive")
				press("ArrowDown")
				yield* TestHost.settle
				// and wraps back to the first
				expect(highlighted()).toBe("Settings")
				// typeahead
				press("l")
				yield* TestHost.settle
				expect(highlighted()).toBe("Leave team")
				Locator.fire(root.get(Locator.text("Archive")), "click", {})
				yield* TestHost.settle
				expect(heard(root)).not.toContain("action:eng:archive")
				Locator.fire(root.get(Locator.text("Settings")), "click", {})
				yield* TestHost.settle
				expect(heard(root)).toContain("action:eng:settings")
				expect(root.all(Locator.attr("role", "menuitem"))).toEqual([])
			}),
		))

	it("gives agents the tree, opens items, and makes a destructive action name its item", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act, tool, root } = yield* withAgent(Host, { current: "eng-issues" }, { allow: ["Nav.*"] })
				const nav = yield* snapshot("nav")
				expect(nav.state.current).toBe("eng-issues")
				expect(nav.state.sections[1].items[0]).toEqual({
					id: "eng",
					label: "Engineering",
					level: 1,
					open: true,
					actions: ["settings", "leave"],
				})
				expect(nav.actions.find((a: any) => a.name === "ClickedItemAction")).toEqual({
					name: "ClickedItemAction",
					consequential: "sometimes",
					target: "per input",
				})
				const choices = yield* tool("page_query")({ id: "nav" })
				expect(choices.choices).toContainEqual({ value: "eng-web", label: "Teams › Engineering › Web" })
				yield* act([{ id: "nav", action: "ActivatedItem", input: { id: "design" } }])
				yield* act([{ id: "nav", action: "ClickedItemAction", input: { id: "eng", action: "settings" } }])
				const leave = yield* act([
					{
						id: "nav",
						action: "ClickedItemAction",
						input: { id: "eng", action: "leave" },
						target: { id: "eng", label: "Engineering" },
					},
				])
				expect(leave.results[0].error).toContain("needs a person to confirm")
				const archive = yield* act([
					{ id: "nav", action: "ClickedItemAction", input: { id: "eng", action: "archive" } },
				])
				expect(archive.results[0].error).toBe("Only admins can.")
				const loop = yield* act([{ id: "nav", action: "MovedItem", input: { id: "eng", into: "eng" } }])
				expect(loop.results[0].error).toContain("into itself")
				yield* act([{ id: "nav", action: "MovedItem", input: { id: "eng-web", into: "design" } }])
				// a move that leaves it where it is is refused, so the agent knows nothing happened
				const stays = yield* act([{ id: "nav", action: "MovedItem", input: { id: "design", into: null } }])
				expect(stays.results[0].error).toContain("already there")
				// "Teams" isn't reorderable: no place among siblings
				const placed = yield* act([
					{ id: "nav", action: "MovedItem", input: { id: "design", into: "eng", before: null } },
				])
				expect(placed.results[0].error).toContain("can't be put in order")
				yield* act([{ id: "nav", action: "MovedItem", input: { id: "design", into: "eng" } }])
				yield* TestHost.settle
				expect(heard(root)).toBe("open:design action:eng:settings move:eng-web:design move:design:eng")
			}),
		))
})
