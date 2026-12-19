import { UiSchema } from "effect/ui"
import { Html, HtmlKeyboard } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { AppShell, layoutScript, shellKeys, StatusBar, StatusItem } from "../src/AppShell.ts"
import { run, ssr } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// K-SHELL: the frame. Its landmarks and slots on the server, the sidebar's collapse and keyboard
// resize, the panel's close request, and its agent contract.

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ panel: Schema.Boolean, ownHeader: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			AppShell(h, {
				props: {
					label: "Workspace",
					panelOpen: h.props.panel,
					panelLabel: "Agent",
					agentId: "shell",
					panelHeader: h.props.ownHeader !== true,
				},
				onEmit: {
					RequestedToggleSidebar: ({ collapsed }) => HostMessage.Heard({ event: `collapsed:${collapsed}` }),
					RequestedResizeSidebar: ({ width }) => HostMessage.Heard({ event: `sidebar:${width}` }),
					RequestedResizePanel: ({ width }) => HostMessage.Heard({ event: `panel:${width}` }),
					RequestedClosePanel: () => HostMessage.Heard({ event: "close-panel" }),
				},
				slots: {
					sidebar: h.p.children("the nav"),
					main: h.p.children("the page"),
					panel: h.p.children("the agent"),
					banner: h.p.children("the banner"),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

const key = (k: string) => ({ key: k, shift: false, ctrl: false, meta: false, alt: false })
const heard = (root: TestHost.TestRoot<any, any, any, any>) => Locator.textOf(root.get(Locator.tag("output")))

describe("K-SHELL", () => {
	it("renders the sidebar, a main landmark with the banner first, the panel, and resizers on the server", async () => {
		const html = await ssr(Host, { panel: true })
		expect(html).toMatch(/aria-label="Workspace"[^>]*popover="auto"|popover="auto"[^>]*aria-label="Workspace"/u)
		expect(html).toMatch(/<main[^>]*>.*the banner.*the page.*<\/main>/su)
		expect(html).toMatch(/<aside [^>]*aria-label="Agent"/u)
		expect(html).toMatch(
			/role="separator"[^>]*aria-label="Resize workspace"[^>]*aria-valuenow="244"|aria-label="Resize workspace"[^>]*aria-valuenow="244"/u,
		)
		expect(html.indexOf("the nav")).toBeLessThan(html.indexOf("the page"))
		const closed = await ssr(Host, { panel: false })
		expect(closed).not.toContain("the agent")
	})

	it("puts the widths on the frame on the server", async () => {
		const html = await ssr(Host, { panel: true })
		expect(html).toMatch(/data-shell-frame="true"[^>]*style="[^"]*380px/u)
	})

	it("leaves out its own panel header for a panel that draws one", async () => {
		expect(await ssr(Host, { panel: true })).toContain('aria-label="Close agent"')
		const own = await ssr(Host, { panel: true, ownHeader: true })
		expect(own).toContain("the agent")
		expect(own).not.toContain('aria-label="Close agent"')
	})

	it("collapses and shows the sidebar from its buttons", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { panel: false })
				yield* TestHost.settle
				// the rail and the sidebar each have one; the sidebar's is the one people see while it shows
				Locator.fire(root.all(Locator.attr("aria-label", "Hide workspace")).at(-1)!, "click", {})
				yield* TestHost.settle
				expect(heard(root)).toBe("collapsed:true")
				// collapsed: no resizer, and the rail's button says what it will do
				expect(root.query(Locator.attr("role", "separator"))).toBeUndefined()
				const show = root.all(Locator.attr("aria-label", "Show workspace"))
				expect(show.length).toBeGreaterThan(0)
				expect(show[0]!.attrs).toMatchObject({ "aria-expanded": "false" })
				Locator.fire(show[0]!, "click", {})
				yield* TestHost.settle
				expect(heard(root)).toBe("collapsed:true collapsed:false")
			}),
		))

	it("resizes the sidebar from the keyboard, within its limits", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, { panel: true })
				yield* TestHost.settle
				const sidebar = () => root.get(Locator.attr("aria-label", "Resize workspace"))
				Locator.fire(sidebar(), "keydown", key("ArrowRight"))
				yield* TestHost.settle
				expect(sidebar().attrs).toMatchObject({ "aria-valuenow": "260" })
				Locator.fire(sidebar(), "keydown", key("End"))
				Locator.fire(sidebar(), "keydown", key("ArrowRight"))
				yield* TestHost.settle
				expect(sidebar().attrs).toMatchObject({ "aria-valuenow": "420" })
				Locator.fire(sidebar(), "keydown", key("Home"))
				yield* TestHost.settle
				expect(sidebar().attrs).toMatchObject({ "aria-valuenow": "200" })
				// the panel sits on the end side: ArrowLeft widens it
				Locator.fire(root.get(Locator.attr("aria-label", "Resize agent")), "keydown", key("ArrowLeft"))
				yield* TestHost.settle
				expect(heard(root)).toBe("sidebar:260 sidebar:420 sidebar:420 sidebar:200 panel:396")
				Locator.fire(root.get(Locator.attr("aria-label", "Close agent")), "click", {})
				yield* TestHost.settle
				expect(heard(root)).toContain("close-panel")
			}),
		))

	it("lets agents read the frame, toggle the sidebar and close the panel", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(Host, { panel: true }, { allow: ["AppShell.*"] })
				expect((yield* snapshot("shell")).state).toEqual({ sidebar: "shown", sidebarWidth: 244, panel: true, panelWidth: 380, help: false })
				const toggled = yield* act([{ id: "shell", action: "RequestedToggleSidebar" }])
				expect(toggled.results[0].after.sidebar).toBe("collapsed")
				const closed = yield* act([{ id: "shell", action: "ClickedClosePanel" }])
				expect(closed.results[0].error).toBeUndefined()
			}),
		))

	it("draws every region as a named landmark, in reading order, when the app fills them", async () => {
		const html = await ssr(Full, { panel: true })
		const order = ["rail", "sidebar", "tabs", "main", "panel", "status"].map((name) => html.indexOf(`data-shell-region="${name}"`))
		expect(order.every((at) => at !== -1)).toBe(true)
		expect([...order].sort((a, b) => a - b)).toEqual(order)
		expect(html).toMatch(/<nav[^>]*aria-label="Places"/u)
		expect(html).toMatch(/<section[^>]*aria-label="Open tabs"/u)
		expect(html).toMatch(/<main[^>]*aria-label="Overview"/u)
		expect(html).toMatch(/<aside[^>]*aria-label="Details"/u)
		expect(html).toMatch(/<section[^>]*aria-label="Status"[^>]*>.*Production.*Synced/su)
	})

	it("leaves out the regions the app doesn't fill", async () => {
		const html = await ssr(Host, { panel: false })
		for (const name of ["rail", "tabs", "panel", "status"]) expect(html).not.toContain(`data-shell-region="${name}"`)
		expect(html).toContain('data-shell-region="main"')
	})

	it("reads the frame's shortcuts from a key press", () => {
		const table = HtmlKeyboard.shortcuts(shellKeys(true))
		const press = (key: string, mods: Partial<{ ctrl: boolean; meta: boolean; alt: boolean; shift: boolean; editable: boolean }> = {}) => {
			const message = table({ key, code: "", ctrl: false, meta: false, alt: false, shift: false, composing: false, repeat: false, editable: false, selectionStart: null, selectionEnd: null, ...mods } as Html.KeyPayload)
			return message?._tag === "PressedShortcut" ? message.shortcut : undefined
		}
		expect(press("b", { meta: true })).toBe("sidebar")
		expect(press("B", { ctrl: true })).toBe("sidebar")
		expect(press("\\", { ctrl: true })).toBe("sidebar")
		expect(press(".", { meta: true })).toBe("panel")
		expect(press("/", { meta: true })).toBe("help")
		expect(press("?", { meta: true, shift: true })).toBe("help")
		expect(press("F6")).toBe("next-region")
		expect(press("F6", { shift: true })).toBe("previous-region")
		// plain keys, Alt combinations and Shift+⌘B belong to the page
		expect(press("b")).toBeUndefined()
		expect(press("b", { meta: true, alt: true })).toBeUndefined()
		expect(press("b", { meta: true, shift: true })).toBeUndefined()
		expect(press("F6", { ctrl: true })).toBeUndefined()
		// in a text field or an editor ⌘B is bold; ⌘\\ still works there
		expect(press("b", { meta: true, editable: true })).toBeUndefined()
		expect(press("\\", { meta: true, editable: true })).toBe("sidebar")
		// without a sidebar, ⌘B is the page's
		expect(HtmlKeyboard.shortcuts(shellKeys(false))({ key: "b", code: "", ctrl: false, meta: true, alt: false, shift: false, composing: false, repeat: false, editable: false, selectionStart: null, selectionEnd: null } as Html.KeyPayload)).toBeUndefined()
	})

	it("asks the app to toggle the panel on ⌘., and lists the shortcuts on ⌘/", () =>
		run(
			Effect.gen(function* () {
				const { act, snapshot, root } = yield* withAgent(Full, { panel: false }, { allow: ["AppShell.*"] })
				yield* act([{ id: "full", action: "RequestedTogglePanel" }])
				expect(heard(root)).toBe("toggle-panel")
				expect((yield* snapshot("full")).state.help).toBe(false)
				yield* act([{ id: "full", action: "RequestedOpenHelp" }])
				expect((yield* snapshot("full")).state.help).toBe(true)
				expect(root.query(Locator.text("Move to the next region"))).toBeDefined()
				// the app's own shortcuts follow the frame's
				expect(root.query(Locator.text("Open the command menu"))).toBeDefined()
			}),
		))

	it("writes a head script that applies the kept widths before the first paint", () => {
		const script = layoutScript("acme")
		expect(script).toContain('"uicontext:shell:acme"')
		expect(script).toMatch(/setProperty\("--[^"]+",k\.sidebar\+"px"\)/u)
		// a broken or missing entry is skipped, never thrown
		expect(script.startsWith("try{")).toBe(true)
	})
})

const Full = Html.component({
	name: "Full",
	props: Schema.Struct({ panel: Schema.Boolean }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			AppShell(h, {
				props: {
					label: "Workspace",
					agentId: "full",
					panelOpen: h.props.panel,
					panelLabel: "Details",
					mainLabel: "Overview",
					tabsLabel: "Open tabs",
					shortcuts: [{ keys: "mod+k", label: "Open the command menu" }],
				},
				onEmit: { RequestedTogglePanel: () => HostMessage.Heard({ event: "toggle-panel" }) },
				slots: {
					rail: h.nav.attrs({ "aria-label": "Places" }).children(h.a.attrs({ href: "#home" }).children("Home")),
					sidebar: h.p.children("the nav"),
					tabs: h.div.attrs({ role: "tablist", "aria-label": "Open tabs" }).children("tabs"),
					main: h.p.children("the page"),
					panel: h.p.children("the details"),
					status: StatusBar(h, { start: [StatusItem(h, { label: "Production", tone: "good" })], end: [StatusItem(h, { label: "Synced just now" })] }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})
