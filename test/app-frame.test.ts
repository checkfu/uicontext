import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { AppFrame, PageBar } from "../src/AppFrame.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// AppFrame's sidebar options: a frame without a sidebar, for a page that draws its own navigation,
// and a link group pinned to the sidebar's foot.

const Message = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const Frame = Html.component({
	name: "Frame",
	props: Schema.Struct({ bare: Schema.Boolean, pinned: Schema.Boolean }),
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { Heard: ($) => $.model },
	view: (h) =>
		AppFrame(h, {
			app: { name: "Northwind", mark: "N", href: "/" },
			agentId: "frame",
			sections: [
				{ items: [{ id: "inbox", label: "Inbox", href: "/inbox" }] },
				{ label: "Help", items: [{ id: "settings", label: "Settings", href: "/settings" }], end: h.props.pinned },
			],
			current: "inbox",
			account: { name: "Ada Park", meta: "Owner" },
			create: { label: "New note", key: "n", pressed: Message.Heard({ event: "create" }) },
			...(h.props.bare ? { sidebar: false as const } : {}),
			rail: h.nav.attrs({ "aria-label": "Places" }).children(h.a.attrs({ href: "#home" }).children("Home")),
			main: h.p.children("the page"),
		}),
})

describe("AppFrame with sidebar: false", () => {
	it("draws the sidebar, its brand, links, account and button by default", async () => {
		const html = await ssr(Frame, { bare: false, pinned: false })
		expect(html).toContain('data-shell-region="sidebar"')
		expect(html).toMatch(/<nav[^>]*aria-label="Northwind"/u)
		expect(html).toContain("Ada Park")
		expect(html).toMatch(/aria-label="Hide [^"]*"/u)
	})

	it("draws the one create button at the top of the sidebar, with its key", async () => {
		const html = await ssr(Frame, { bare: false, pinned: false })
		expect(html).toMatch(/<button[^>]*aria-keyshortcuts="N"[^>]*>[\s\S]*?New note/u)
		expect(html.indexOf("New note")).toBeLessThan(html.indexOf(">Inbox<"))
	})

	it("lists each group's links, named by its label, with the current page marked", async () => {
		const html = await ssr(Frame, { bare: false, pinned: false })
		expect(html).toMatch(/<li[^>]*><a[^>]*href="\/inbox"[^>]*aria-current="page"|<li[^>]*><a[^>]*aria-current="page"[^>]*href="\/inbox"/u)
		expect(html.match(/aria-current="page"/gu)).toHaveLength(1)
		const label = /<span[^>]*id="([^"]+)"[^>]*>Help<\/span>/u.exec(html)?.[1]
		expect(label).toBeDefined()
		expect(html).toContain(`<ul aria-labelledby="${label}"`)
	})

	it("draws no brand, links, account or sidebar button, and keeps the rail and the page", async () => {
		const html = await ssr(Frame, { bare: true, pinned: false })
		expect(html).not.toContain('data-shell-region="sidebar"')
		expect(html).not.toMatch(/<nav[^>]*aria-label="Northwind"/u)
		expect(html).not.toContain("Inbox")
		expect(html).not.toContain("Ada Park")
		expect(html).not.toMatch(/aria-label="(Hide|Show) [^"]*"/u)
		expect(html).toMatch(/<nav[^>]*aria-label="Places"/u)
		expect(html).toContain("the page")
		// the host draws the main landmark, so the page is a named region
		expect(html).not.toMatch(/<main[\s>]/u)
		expect(html).toMatch(/<div[^>]*role="region"[^>]*aria-label="Page"|<div[^>]*aria-label="Page"[^>]*role="region"/u)
	})

	it("ignores a request to toggle a sidebar it doesn't draw", () =>
		run(
			Effect.gen(function* () {
				const { act, snapshot } = yield* withAgent(Frame, { bare: true, pinned: false }, { allow: ["AppShell.*"] })
				const before = (yield* snapshot("frame")).state
				yield* act([{ id: "frame", action: "RequestedToggleSidebar" }])
				expect((yield* snapshot("frame")).state).toEqual(before)
			}),
		))
})

describe("AppFrame's account row", () => {
	const WithMenu = Html.component({ name: "WithMenu", model: Schema.Struct({}), message: Message }).make({
		init: () => ({}),
		update: { Heard: ($) => $.model },
		view: (h) => AppFrame(h, {
			app: { name: "Northwind", mark: "N", href: "/" },
			agentId: "frame",
			sections: [{ items: [{ id: "inbox", label: "Inbox", href: "/inbox" }] }],
			current: "inbox",
			account: { name: "Ada Park", meta: "Owner", items: [{ id: "settings", label: "Settings", href: "/settings" }], signOut: Message.Heard({ event: "sign-out" }) },
			main: h.p.children("the page"),
		}),
	})

	it("is a button that opens the account menu when it has items or Sign out", async () => {
		const html = await ssr(WithMenu, {})
		expect(html).toMatch(/<button[^>]*aria-label="Ada Park, Owner, account menu"/u)
		expect(html).toContain("Owner")
	})

	it("becomes the workspace menu at the top of the sidebar with a workspace, in place of the brand", async () => {
		const InWorkspace = Html.component({ name: "InWorkspace", model: Schema.Struct({}), message: Message }).make({
			init: () => ({}),
			update: { Heard: ($) => $.model },
			view: (h) => AppFrame(h, {
				app: { name: "Northwind", mark: "N", href: "/" },
				agentId: "frame",
				sections: [{ items: [{ id: "inbox", label: "Inbox", href: "/inbox" }] }],
				current: "inbox",
				account: { name: "Ada Park", meta: "Owner", workspace: { id: "harbor", name: "Harbor Labs" }, workspaces: [{ id: "harbor", name: "Harbor Labs" }, { id: "quarry", name: "Quarry" }], signOut: Message.Heard({ event: "sign-out" }) },
				main: h.p.children("the page"),
			}),
		})
		const html = await ssr(InWorkspace, {})
		expect(html).toMatch(/<button[^>]*aria-label="Harbor Labs, account menu"/u)
		// one menu, before the links; no brand link and no row at the foot
		expect(html.match(/account menu/gu)?.length).toBe(1)
		expect(html.indexOf("Harbor Labs, account menu")).toBeLessThan(html.indexOf("Inbox"))
	})

	it("stays a plain row without them", async () => {

		const html = await ssr(Frame, { bare: false, pinned: false })
		expect(html).not.toContain("account menu")
	})
})

describe("AppFrame's pinned link group", () => {
	it("draws the groups in order, with only the pinned group's styles changed", async () => {
		const plain = await ssr(Frame, { bare: false, pinned: false })
		const pinned = await ssr(Frame, { bare: false, pinned: true })
		// the pinned group still follows the others and comes before the account
		for (const html of [plain, pinned]) {
			expect(html.indexOf("Inbox")).toBeLessThan(html.indexOf("Settings"))
			expect(html.indexOf("Settings")).toBeLessThan(html.indexOf("Ada Park"))
		}
		const classOf = (html: string, pattern: RegExp) => pattern.exec(html)?.[1]
		const nav = /<nav[^>]*aria-label="Northwind"[^>]*class="([^"]*)"|<nav[^>]*class="([^"]*)"[^>]*aria-label="Northwind"/u
		const navClass = (html: string) => { const m = nav.exec(html); return m?.[1] ?? m?.[2] }
		expect(navClass(pinned)).not.toBe(navClass(plain))
		const help = /<div[^>]*class="([^"]*)"[^>]*><span[^>]*>Help<\/span>/u
		expect(classOf(pinned, help)).not.toBe(classOf(plain, help))
	})
})

const RecordsFrame = Html.component({
	name: "RecordsFrame",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { Heard: ($) => $.model },
	view: (h) =>
		AppFrame(h, {
			app: { name: "Northwind", mark: "N", href: "/" },
			agentId: "frame",
			sections: [
				{ items: [{ id: "inbox", label: "Inbox", href: "/inbox" }] },
				{ end: true, items: [{ id: "spend", label: "Spend", href: "/spend", value: "$12.40" }, { id: "notes", label: "Notes", href: "/notes", count: 3 }] },
			],
			current: "spend",
			sidebarActions: h.button.attrs({ type: "button", "aria-label": "Organize" }),
			sidebar: h.ul.attrs({ "aria-label": "Records" }).children(h.li.children("First record")),
			main: h.p.children("the page"),
		}),
})

describe("AppFrame with a list of records in the sidebar", () => {
	it("draws the records in place of the links, and the end group under them", async () => {
		const html = await ssr(RecordsFrame, {})
		expect(html).not.toContain(">Inbox<")
		expect(html.indexOf("First record")).toBeLessThan(html.indexOf(">Spend<"))
		expect(html).toMatch(/aria-current="page"[^>]*>[\s\S]*?Spend/u)
	})

	it("shows a link's value where a count would go", async () => {
		const html = await ssr(RecordsFrame, {})
		expect(html).toMatch(/>Spend<\/span><span[^>]*>\$12\.40<\/span>/u)
		expect(html).toMatch(/aria-label="3 items"[^>]*>3</u)
	})

	it("puts the sidebar's own buttons in the brand's row", async () => {
		const html = await ssr(RecordsFrame, {})
		expect(html.indexOf(">Northwind<")).toBeLessThan(html.indexOf('aria-label="Organize"'))
		expect(html.indexOf('aria-label="Organize"')).toBeLessThan(html.indexOf("First record"))
	})
})

const Bar = Html.component({
	name: "Bar",
	props: Schema.Struct({ back: Schema.Boolean }),
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { Heard: ($) => $.model },
	view: (h) => PageBar(h, {
		trail: [{ label: "Notes", href: "/notes" }, { label: "Spend" }],
		sidebarId: "side",
		...(h.props.back ? { back: { href: "/notes", label: "All notes" } } : {}),
	}),
})

describe("PageBar's way back on a phone", () => {
	it("leads the row with a link back in place of the sidebar's button", async () => {
		const html = await ssr(Bar, { back: true })
		expect(html).toMatch(/<a[^>]*href="\/notes"[^>]*aria-label="All notes"/u)
		expect(html).not.toContain('popovertarget="side"')
		expect(html.indexOf('aria-label="All notes"')).toBeLessThan(html.indexOf(">Spend<"))
	})

	it("keeps the sidebar's button without one", async () => {
		const html = await ssr(Bar, { back: false })
		expect(html).toContain('popovertarget="side"')
		expect(html).not.toContain("All notes")
	})
})
