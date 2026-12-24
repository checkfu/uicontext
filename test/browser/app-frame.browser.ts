import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { AppShell, applyKeptLayout, StatusBar, StatusItem } from "../../src/AppShell.ts"
import { moveTab, type StripTab, TabStrip } from "../../src/TabStrip.ts"
import { WorkspaceRail } from "../../src/WorkspaceRail.ts"
import { find, mount, until } from "./harness.ts"

// The full app frame in a real browser: all six regions, F6 between them, the frame's shortcuts,
// sizes kept across a reload, a tab dragged to a new place, and the phone's layout (the rail along
// the bottom, the side panel a sheet).

const Message = UiSchema.TaggedEnum({
	Heard: { event: Schema.String },
	ToggledPanel: {},
	ClosedPanel: {},
	MovedTab: { id: Schema.String, index: Schema.Number },
})

const start: ReadonlyArray<StripTab> = [
	{ id: "overview", label: "Overview", closable: false },
	{ id: "customers", label: "Customers" },
	{ id: "billing", label: "Billing" },
]

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ storageKey: Schema.optional(Schema.String) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String), panel: Schema.Boolean, tabs: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, closable: Schema.optional(Schema.Boolean) })) }),
	message: Message,
}).make({
	init: () => ({ heard: [], panel: true, tabs: start }),
	update: {
		Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }),
		ToggledPanel: ($) => $.evolve({ panel: !$.model.panel, heard: (h) => [...h, "toggle-panel"] }),
		ClosedPanel: ($) => $.evolve({ panel: false, heard: (h) => [...h, "close-panel"] }),
		MovedTab: ($, { id, index }) => $.evolve({ tabs: (tabs) => moveTab(tabs, id, index), heard: (h) => [...h, `move:${id}:${index}`] }),
	},
	view: (h, model) =>
		h.div.attrs({ style: "height: 100%" }).children(
			AppShell(h, {
				props: {
					label: "Workspace",
					agentId: "frame-test",
					panelOpen: model.panel,
					panelLabel: "Details",
					mainLabel: "Overview",
					...(h.props.storageKey === undefined ? {} : { storageKey: h.props.storageKey }),
				},
				onEmit: {
					RequestedTogglePanel: () => Message.ToggledPanel(),
					RequestedClosePanel: () => Message.ClosedPanel(),
					RequestedToggleSidebar: ({ collapsed }) => Message.Heard({ event: `collapsed:${collapsed}` }),
				},
				slots: {
					rail: WorkspaceRail(h, {
						label: "Places",
						places: [
							{ id: "home", label: "Home", href: "#home", icon: "home" },
							{ id: "search", label: "Search", href: "#search", icon: "search" },
						],
						current: "home",
						footer: h.button.attrs({ type: "button", "aria-label": "Account" }).children("AO"),
					}),
					sidebar: h.a.attrs({ href: "#acme", "aria-current": "true" }).children("Acme"),
					tabs: TabStrip(h, {
						props: { label: "Open tabs", tabs: model.tabs, current: "overview" },
						onEmit: { RequestedSelect: () => undefined, RequestedClose: () => undefined, RequestedMove: ({ id, index }) => Message.MovedTab({ id, index }), RequestedNew: () => undefined },
					}),
					main: h.button.attrs({ type: "button" }).children("Page action"),
					panel: h.button.attrs({ type: "button" }).children("Panel action"),
					status: StatusBar(h, { start: [h.button.attrs({ type: "button" }).children("Production")], end: [StatusItem(h, { label: "Synced" })] }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())
beforeEach(() => {
	localStorage.clear()
	document.documentElement.removeAttribute("style")
})

const heard = (root: HTMLElement) => root.querySelector("output")?.textContent ?? ""
const regionOf = () => document.activeElement?.closest("[data-shell-region]")?.getAttribute("data-shell-region")

describe("the app frame in the browser", () => {
	it("moves focus through the regions with F6, and back with Shift+F6", async () => {
		const mounted = mount(Host, {}, { width: 1200, height: 600 })
		dispose = mounted.dispose
		await find(mounted.root, '[data-shell-region="status"]')
		const seen: Array<string | null | undefined> = []
		for (let i = 0; i < 6; i++) {
			await userEvent.keyboard("{F6}")
			seen.push(regionOf())
		}
		expect(seen).toEqual(["rail", "sidebar", "tabs", "main", "panel", "status"])
		// each region's current thing takes focus: the open place, the selected row, the shown tab
		await userEvent.keyboard("{F6}")
		expect(document.activeElement?.getAttribute("aria-current")).toBe("page")
		await userEvent.keyboard("{Shift>}{F6}{/Shift}")
		expect(regionOf()).toBe("status")
		// pressed in quick succession, each moves one region
		await userEvent.keyboard("{Shift>}{F6}{F6}{F6}{/Shift}")
		expect(document.activeElement?.getAttribute("role")).toBe("tab")
		expect(document.activeElement?.getAttribute("aria-selected")).toBe("true")
	})

	it("toggles the sidebar on Ctrl+B, asks for the panel on Ctrl+., and lists the shortcuts on Ctrl+/", async () => {
		const mounted = mount(Host, {}, { width: 1200, height: 600 })
		dispose = mounted.dispose
		const sidebar = await find(mounted.root, 'aside[aria-label="Workspace"]')
		await userEvent.keyboard("{Control>}b{/Control}")
		await until(() => !sidebar.checkVisibility(), "the sidebar collapses")
		// the rail keeps the button that brings it back
		const show = await find<HTMLButtonElement>(mounted.root, '[data-shell-region="rail"] button[aria-label="Show workspace"]')
		expect(show.checkVisibility()).toBe(true)
		await userEvent.keyboard("{Control>}b{/Control}")
		await until(() => sidebar.checkVisibility(), "the sidebar comes back")
		await userEvent.keyboard("{Control>}.{/Control}")
		await until(() => heard(mounted.root).endsWith("toggle-panel"), "the app hears the panel toggle")
		await until(() => mounted.root.querySelector('[data-shell-region="panel"]') === null, "the panel closes")
		await userEvent.keyboard("{Control>}/{/Control}")
		const dialog = await find(document, '[role="dialog"][aria-labelledby]')
		expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)?.textContent).toBe("Keyboard shortcuts")
		await until(() => dialog.checkVisibility(), "the shortcuts show")
		expect(dialog.textContent).toContain("Move to the next region")
		await userEvent.keyboard("{Escape}")
		await until(() => !dialog.checkVisibility(), "Escape closes them")
	})

	it("keeps the sidebar's width and state for the next visit, under its storage key", async () => {
		const first = mount(Host, { storageKey: "frame-test" }, { width: 1200, height: 600 })
		dispose = first.dispose
		const edge = await find<HTMLElement>(first.root, '[role="separator"][aria-label="Resize workspace"]')
		// dragged from its edge, with a rail before it: the width is measured from the sidebar's start
		await commands.dragBy('[role="separator"][aria-label="Resize workspace"]', 60, 0)
		await until(() => Number(edge.getAttribute("aria-valuenow")) > 290, "the drag widens the sidebar")
		const width = Number(edge.getAttribute("aria-valuenow"))
		expect(width).toBeLessThan(320)
		await userEvent.keyboard("{Control>}b{/Control}")
		await until(() => heard(first.root).includes("collapsed:true"), "the sidebar collapses")
		await first.dispose()

		// put back before the app mounts, the frame's first render is already collapsed
		applyKeptLayout("frame-test")
		const second = mount(Host, { storageKey: "frame-test" }, { width: 1200, height: 600 })
		dispose = second.dispose
		const sidebar = await find(second.root, 'aside[aria-label="Workspace"]')
		expect(sidebar.checkVisibility()).toBe(false)
		expect(second.root.querySelector<HTMLElement>('[data-shell-region="rail"] button[aria-controls]')!.checkVisibility()).toBe(true)
		await userEvent.keyboard("{Control>}b{/Control}")
		await until(() => sidebar.checkVisibility(), "and opens")
		await until(() => Math.abs(sidebar.getBoundingClientRect().width - width) < 2, "at the kept width")
	})

	it("reorders tabs by dragging one past its neighbour", async () => {
		const mounted = mount(Host, {}, { width: 1200, height: 600 })
		dispose = mounted.dispose
		const first = await find<HTMLElement>(mounted.root, '[data-tab-id="overview"]')
		await commands.dragBy('[data-tab-id="overview"] [role="tab"]', first.getBoundingClientRect().width + 40, 0)
		await until(() => heard(mounted.root).includes("move:overview:1"), "the tab moves one place")
		const order = [...mounted.root.querySelectorAll("[data-tab-id]")].map((tab) => tab.getAttribute("data-tab-id"))
		expect(order).toEqual(["customers", "overview", "billing"])
	})

	it("leaves a tab alone when it was let go outside the strip", async () => {
		const mounted = mount(Host, {}, { width: 1200, height: 600 })
		dispose = mounted.dispose
		const tab = await find<HTMLElement>(mounted.root, '[data-tab-id="overview"] [role="tab"]')
		const box = tab.getBoundingClientRect()
		const send = (type: string, dx: number, buttons: number) =>
			tab.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", button: type === "pointermove" ? -1 : 0, buttons, clientX: box.left + 10 + dx, clientY: box.top + 5 }))
		// pressed, moved off the strip without a drag and let go there; then the pointer comes back over it
		send("pointerdown", 0, 1)
		send("pointermove", box.width + 60, 0)
		send("pointerup", box.width + 60, 0)
		await new Promise((resolve) => setTimeout(resolve, 100))
		expect(heard(mounted.root)).not.toContain("move:overview:1")
	})

	it("puts the rail along the bottom, hides the status bar and opens the panel as a sheet on a phone", async () => {
		const mounted = mount(Host, {}, { width: 390, height: 700 })
		dispose = mounted.dispose
		const rail = await find(mounted.root, '[data-shell-region="rail"]')
		const main = await find(mounted.root, '[data-shell-region="main"]')
		const panel = await find(mounted.root, '[data-shell-region="panel"]')
		const frame = mounted.root.querySelector("[data-shell-frame]")!.getBoundingClientRect()
		await until(() => rail.getBoundingClientRect().top >= main.getBoundingClientRect().bottom - 1, "the rail sits under the page")
		expect(Math.abs(rail.getBoundingClientRect().bottom - frame.bottom)).toBeLessThan(2)
		expect(rail.getBoundingClientRect().width).toBeGreaterThan(380)
		expect(mounted.root.querySelector<HTMLElement>('[data-shell-region="status"]')!.checkVisibility()).toBe(false)
		// the sheet rises from the frame's bottom edge, full width, over a dimmed page
		await until(() => Math.abs(panel.getBoundingClientRect().bottom - frame.bottom) < 2, "the sheet sits on the bottom edge")
		expect(panel.getBoundingClientRect().width).toBeGreaterThan(380)
		// it took focus, so Escape is heard
		await until(() => panel.contains(document.activeElement), "the sheet takes focus")
		await userEvent.keyboard("{Escape}")
		await until(() => heard(mounted.root).endsWith("close-panel"), "Escape asks to close it")
	})
})

// An app mounted in a host's frame: its shell draws no sidebar, so it leaves the main landmark and
// the frame's shortcuts to the host, and answers them only while focus is inside it.
const Embedded = Html.component({
	name: "Embedded",
	props: Schema.Struct({}),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ heard: [] }),
	update: {
		Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }),
		ToggledPanel: ($) => $.evolve({ heard: (h) => [...h, "host-panel"] }),
		ClosedPanel: ($) => $.model,
		MovedTab: ($) => $.model,
	},
	view: (h, model) =>
		h.div.attrs({ style: "height: 100%" }).children(
			AppShell(h, {
				props: { label: "Host", agentId: "host-shell", panelOpen: false, mainLabel: "Host page" },
				onEmit: { RequestedTogglePanel: () => Message.ToggledPanel() },
				slots: {
					sidebar: h.a.attrs({ href: "#host", "aria-current": "true" }).children("Host link"),
					main: AppShell(h, {
						props: { label: "Inner", agentId: "inner-shell", panelOpen: false },
						onEmit: { RequestedTogglePanel: () => Message.Heard({ event: "inner-panel" }) },
						slots: { main: h.button.attrs({ type: "button" }).children("Inner action") },
					}),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

describe("an app frame inside a host's frame", () => {
	it("leaves the main landmark and the shortcuts to the host, and answers them when focus is inside", async () => {
		const mounted = mount(Embedded, {}, { width: 1200, height: 600 })
		dispose = mounted.dispose
		const inner = await find<HTMLButtonElement>(mounted.root, "button:not([aria-label])")
		expect(mounted.root.querySelectorAll("main").length).toBe(1)
		expect(mounted.root.querySelector('div[role="region"][aria-label="Page"]')?.contains(inner)).toBe(true)

		// focus in the host: the host answers Ctrl+. and Ctrl+/, and F6 moves through the host's regions
		mounted.root.querySelector<HTMLElement>('a[href="#host"]')!.focus()
		await userEvent.keyboard("{Control>}.{/Control}")
		await until(() => heard(mounted.root) === "host-panel", "the host hears the panel toggle")
		await userEvent.keyboard("{Control>}/{/Control}")
		await until(() => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].filter((d) => d.checkVisibility()).length === 1, "one list of shortcuts shows")
		await userEvent.keyboard("{Escape}")
		mounted.root.querySelector<HTMLElement>('a[href="#host"]')!.focus()
		await userEvent.keyboard("{F6}")
		expect(document.querySelector("main")?.contains(document.activeElement)).toBe(true)

		// focus inside the mounted app: it answers, and the host doesn't (its F6 would go to its sidebar)
		inner.focus()
		await userEvent.keyboard("{Control>}.{/Control}")
		await until(() => heard(mounted.root) === "host-panel inner-panel", "the mounted app hears the panel toggle")
		await userEvent.keyboard("{F6}")
		expect(document.activeElement?.closest("[data-shell-frame]")?.id).toBe("shell-frame-inner-shell")
	})
})

