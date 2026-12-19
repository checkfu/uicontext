import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, Story, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { LocaleProvider } from "../src/Locale.ts"
import { Nav, NavBrowserMessage as NavMessage, NavEvents, type NavSection } from "../src/Nav.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-NAV moves: a thing placed twice (links), putting items in order among siblings by drag, Alt+arrows
// and agents, and moving in and out of a parent.

const sections: ReadonlyArray<NavSection> = [
	{
		id: "favorites",
		title: "Favorites",
		reorderable: true,
		// the same page as "roadmap" in the tree below, placed again
		items: [
			{ id: "fav:roadmap", link: "roadmap", label: "Roadmap", href: "/p/roadmap", hasChildren: true, movable: true },
			{ id: "fav:notes", link: "notes", label: "Notes", href: "/p/notes", movable: true },
		],
	},
	{
		id: "pages",
		title: "Pages",
		reorderable: true,
		accepts: true,
		items: [
			{ id: "roadmap", label: "Roadmap", href: "/p/roadmap", movable: true, accepts: true },
			{ id: "q1", label: "Q1", href: "/p/q1", parent: "roadmap", movable: true, accepts: true },
			{ id: "q2", label: "Q2", href: "/p/q2", parent: "roadmap", movable: true, accepts: true },
			{ id: "notes", label: "Notes", href: "/p/notes", movable: true, accepts: true },
			{ id: "ideas", label: "Ideas", href: "/p/ideas", movable: true, accepts: true },
		],
	},
]

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ current: Schema.String, locale: Schema.optional(Schema.String) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) => {
		const page = h.div.children(
			Nav(h, {
				props: { label: "Workspace", sections, current: h.props.current, agentId: "nav", expanded: ["roadmap"] },
				onEmit: {
					RequestedOpen: ({ id, link }) => HostMessage.Heard({ event: `open:${id}=${link}` }),
					RequestedAction: () => undefined,
					RequestedAdd: () => undefined,
					RequestedMove: ({ id, into, before }) =>
						HostMessage.Heard({ event: `move:${id}>${into}${before === undefined ? "" : `^${before}`}` }),
					RequestedExpand: ({ id, link }) => HostMessage.Heard({ event: `expanded:${id}=${link}` }),
					RequestedCollapse: ({ id, link }) => HostMessage.Heard({ event: `collapsed:${id}=${link}` }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		)
		const locale = h.props.locale
		return locale === undefined ? page : LocaleProvider(h, { props: { locale }, view: () => page })
	},
})

/** the Nav alone, for the moves a pointer drop asks for */
const story = <A>(f: (s: Story.Steps<typeof Nav>) => A) =>
	Effect.runPromise(Effect.scoped(Effect.map(Story.make(Nav, { label: "Workspace", sections, current: "ideas", expanded: ["roadmap"] }), f)))

const key = (k: string, alt = false) => ({ key: k, shift: false, ctrl: false, meta: false, alt })
const rows = (root: TestHost.TestRoot<any, any, any, any>) => root.all(Locator.attr("role", "treeitem"))
const row = (root: TestHost.TestRoot<any, any, any, any>, href: string) =>
	rows(root).find((n) => n.attrs?.["href"] === href)!
/** the placement in the Pages section (the last row with that link) */
const pageRow = (root: TestHost.TestRoot<any, any, any, any>, href: string) =>
	rows(root).filter((n) => n.attrs?.["href"] === href).at(-1)!
const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))
const last = (root: TestHost.TestRoot<any, any, any, any>) => heard(root).split(" ").at(-1)

describe("K-NAV moves", () => {
	it("marks every placement of the current link, and opens each one's parents", async () => {
		const html = await ssr(Host, { current: "notes" })
		expect(html.match(/aria-current="page"/gu)).toHaveLength(2)
		const q1 = await ssr(Host, { current: "q1" })
		expect(q1).toMatch(/aria-current="page"[^>]*>.*Q1|href="\/p\/q1"[^>]*aria-current="page"/u)
		// movable rows say how to move them, and the hint is in the page
		expect(html).toContain("Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight")
		expect(html).toContain("Alt+Up or Alt+Down moves it among its siblings")
	})

	it("reports a placement's id and its link, so the app loads that link's children", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { current: "ideas" })
				yield* TestHost.settle
				Locator.fire(row(root, "/p/roadmap"), "keydown", key("ArrowRight"))
				yield* TestHost.settle
				expect(last(root)).toBe("expanded:fav:roadmap=roadmap")
				// the favorite opened; the tree's own placement keeps its own state
				expect(row(root, "/p/roadmap").attrs).toMatchObject({ "aria-expanded": "true" })
				Locator.fire(row(root, "/p/roadmap"), "keydown", key("ArrowLeft"))
				yield* TestHost.settle
				expect(last(root)).toBe("collapsed:fav:roadmap=roadmap")
			}),
		))

	it("in right-to-left text, Left opens an item and Right closes it", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { current: "ideas", locale: "ar" })
				yield* TestHost.settle
				Locator.fire(row(root, "/p/roadmap"), "keydown", key("ArrowLeft"))
				yield* TestHost.settle
				expect(last(root)).toBe("expanded:fav:roadmap=roadmap")
				Locator.fire(row(root, "/p/roadmap"), "keydown", key("ArrowRight"))
				yield* TestHost.settle
				expect(last(root)).toBe("collapsed:fav:roadmap=roadmap")
			}),
		))

	it("moves an item among its siblings with Alt+Up and Alt+Down, and in and out with Alt+Right and Alt+Left", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { current: "ideas" })
				yield* TestHost.settle
				// Notes is between Roadmap and Ideas at the top level
				Locator.fire(pageRow(root, "/p/notes"), "keydown", key("ArrowUp", true))
				yield* TestHost.settle
				expect(last(root)).toBe("move:notes>null^roadmap")
				Locator.fire(pageRow(root, "/p/notes"), "keydown", key("ArrowDown", true))
				yield* TestHost.settle
				// after Ideas, which is last
				expect(last(root)).toBe("move:notes>null^null")
				// into the item above (Roadmap), last among its children
				Locator.fire(pageRow(root, "/p/notes"), "keydown", key("ArrowRight", true))
				yield* TestHost.settle
				expect(last(root)).toBe("move:notes>roadmap^null")
				// Q2 out of Roadmap: just after it
				Locator.fire(pageRow(root, "/p/q2"), "keydown", key("ArrowLeft", true))
				yield* TestHost.settle
				expect(last(root)).toBe("move:q2>null^notes")
				// Q1 up: it's first already, so nothing is asked
				const before = heard(root)
				Locator.fire(pageRow(root, "/p/q1"), "keydown", key("ArrowUp", true))
				yield* TestHost.settle
				expect(heard(root)).toBe(before)
				// focus follows the item that moved
				expect(pageRow(root, "/p/q2").attrs).toMatchObject({ tabindex: "0" })
				// in Favorites, the same keys reorder favorites
				Locator.fire(row(root, "/p/notes"), "keydown", key("ArrowUp", true))
				yield* TestHost.settle
				expect(last(root)).toBe("move:fav:notes>null^fav:roadmap")
			}),
		))

	it("drops on a row's top edge before it, its bottom edge after it, and its middle inside it", () =>
		story((s) => {
			const drop = (id: string, y: number, dragged: string) => s.send(NavMessage.DroppedOnItem({ id, dragged, y, height: 28 }))
			const moved = (id: string, into: string | null, before: string | null | undefined) =>
				s.emitted(NavEvents.RequestedMove({ id, link: id, into, section: "pages", before }))
			drop("roadmap", 2, "ideas")
			moved("ideas", null, "roadmap")
			// after Roadmap is before Notes
			drop("roadmap", 26, "ideas")
			moved("ideas", null, "notes")
			drop("notes", 14, "ideas")
			moved("ideas", "notes", undefined)
			// Q1 below Q2: among Roadmap's children, last
			drop("q2", 26, "q1")
			moved("q1", "roadmap", null)
			// dropping Notes just above Ideas, where it already is, asks nothing
			drop("ideas", 2, "notes")
			drop("notes", 14, "notes")
			expect(s.current.emitted).toEqual([])
		}))

	it("shows where a drag would land, from the Model, and clears it when the drag leaves or ends", () =>
		story((s) => {
			s.send(NavMessage.DraggedOver({ id: "notes", y: 2, height: 28 }))
			expect(s.model.drop).toEqual({ id: "notes", place: "before" })
			s.send(NavMessage.DraggedOver({ id: "notes", y: 14, height: 28 }))
			expect(s.model.drop).toEqual({ id: "notes", place: "into" })
			s.send(NavMessage.LeftDrop({ id: "notes" }))
			expect(s.model.drop).toBeNull()
			s.send(NavMessage.DraggedOver({ id: "notes", y: 26, height: 28 }))
			s.send(NavMessage.EndedDrag())
			expect(s.model.drop).toBeNull()
		}))

	it("lets agents place an item among siblings, checking where it goes", () =>
		run(
			Effect.gen(function* () {
				const { act, root } = yield* withAgent(Host, { current: "ideas" }, { allow: ["Nav.*"] })
				const ok = yield* act([{ id: "nav", action: "MovedItem", input: { id: "ideas", into: null, before: "roadmap" } }])
				expect(ok.results[0].error).toBeUndefined()
				const wrong = yield* act([{ id: "nav", action: "MovedItem", input: { id: "ideas", into: null, before: "q1" } }])
				expect(wrong.results[0].error).toContain("q1 isn't in the top level")
				const into = yield* act([{ id: "nav", action: "MovedItem", input: { id: "ideas", into: "roadmap", before: "q2" } }])
				expect(into.results[0].error).toBeUndefined()
				yield* TestHost.settle
				expect(heard(root)).toBe("move:ideas>null^roadmap move:ideas>roadmap^q2")
			}),
		))
})
