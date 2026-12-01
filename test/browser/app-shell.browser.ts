import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { AppShell } from "../../src/kit/AppShell.ts"
import { find, mount, until } from "./harness.ts"

// K-SHELL in a real browser: dragging the sidebar's edge with the mouse, and the narrow frame's drawer.

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ headerAction: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) => {
		const action = h.div.attr("style", "display:flex; justify-content:flex-end; padding:10px 8px").children(
			h.button
				.attrs({ type: "button", style: "width:28px; height:28px" })
				.on("click", HostMessage.Heard({ event: "created" }))
				.children("New item"),
		)
		return h.div.attrs({ style: "height: 100%" }).children(
			AppShell(h, {
				props: { label: "Workspace" },
				onEmit: (event) =>
					event._tag === "ResizedSidebar" ? HostMessage.Heard({ event: `sidebar:${event.width}` }) : undefined,
				slots: {
					sidebar: [
						!h.props.headerAction && action,
						h.a.attrs({ href: "#inbox" }).children("Inbox"),
					],
					sidebarHeader: h.props.headerAction && action,
					main: h.p.children("The page"),
				},
			}),
			h.output.children(model.heard.join(" ")),
		)
	},
})

let dispose = async () => {}
afterEach(() => dispose())

const EDGE = '[role="separator"][aria-label="Resize workspace"]'

describe("K-SHELL in the browser", () => {
	it.each([
		{ scheme: "light", headerAction: false },
		{ scheme: "dark", headerAction: false },
		{ scheme: "light", headerAction: true },
	] as const)("gives the action and visibility control separate targets in $scheme with headerAction=$headerAction", async ({ scheme, headerAction }) => {
		const mounted = mount(Host, { headerAction }, { width: 1000, height: 500 })
		dispose = mounted.dispose
		mounted.root.style.colorScheme = scheme
		const sidebar = await find(mounted.root, '[aria-label="Workspace"][popover]')
		const action = await find<HTMLButtonElement>(sidebar, 'button:not([aria-controls])')
		const hide = await find<HTMLButtonElement>(sidebar, 'button[aria-label="Hide workspace"]')
		const center = (button: HTMLButtonElement) => {
			const { x, y, width, height } = button.getBoundingClientRect()
			return document.elementFromPoint(x + width / 2, y + height / 2)?.closest("button")
		}
		expect(center(action)).toBe(action)
		expect(center(hide)).toBe(hide)
		if (headerAction) {
			expect(Math.abs(action.getBoundingClientRect().y - hide.getBoundingClientRect().y)).toBeLessThan(2)
		}
		await userEvent.click(action)
		await until(() => mounted.root.querySelector("output")?.textContent === "created", "the sidebar action runs")
		expect(hide.getAttribute("aria-expanded")).toBe("true")
		await userEvent.click(hide)
		await until(() => !sidebar.checkVisibility(), "the workspace collapses")
		const show = await find<HTMLButtonElement>(mounted.root, 'button[aria-label="Show workspace"]')
		await userEvent.click(show)
		await until(() => sidebar.checkVisibility(), "the rail opens the workspace again")
		expect(action.isConnected).toBe(true)
		expect(center(action)).toBe(action)
	})

	it("resizes the sidebar by dragging its edge, within its limits, and reports where it stopped", async () => {
		const mounted = mount(Host, {}, { width: 1000, height: 500 })
		dispose = mounted.dispose
		const edge = await find(mounted.root, EDGE)
		const sidebar = await find(mounted.root, '[aria-label="Workspace"][popover]')
		const width = sidebar.getBoundingClientRect().width
		expect(edge.getAttribute("aria-valuenow")).toBe("244")
		await commands.dragBy(EDGE, 100, 0)
		await until(
			() => (mounted.root.querySelector("output")?.textContent ?? "").startsWith("sidebar:"),
			"the drop is reported",
		)
		const reported = Number((mounted.root.querySelector("output")!.textContent ?? "").replace("sidebar:", ""))
		expect(reported).toBeGreaterThan(330)
		expect(reported).toBeLessThan(360)
		expect(edge.getAttribute("aria-valuenow")).toBe(String(reported))
		// the width is written on the frame through the CSSOM, and the sidebar follows it
		await until(() => Math.abs(sidebar.getBoundingClientRect().width - reported) < 2, "the sidebar takes the width")
		expect(sidebar.getBoundingClientRect().width).toBeGreaterThan(width + 80)
		// past the maximum, it stops at the maximum
		await commands.dragBy(EDGE, 500, 0)
		await until(() => edge.getAttribute("aria-valuenow") === "420", "the sidebar stops at its maximum")
	})

	it("turns the sidebar into a drawer on a narrow frame, which a link closes", async () => {
		const mounted = mount(Host, {}, { width: 500, height: 500 })
		dispose = mounted.dispose
		const sidebar = await find(mounted.root, '[aria-label="Workspace"][popover]')
		await until(() => !sidebar.checkVisibility(), "the sidebar is hidden on a narrow frame")
		const open = [...mounted.root.querySelectorAll<HTMLButtonElement>("button[aria-controls]")].find((b) =>
			b.checkVisibility(),
		)!
		// the shell measures its frame once it's in the page
		await until(() => open.getAttribute("aria-expanded") === "false", "the shell knows its frame is narrow")
		open.click()
		await until(() => sidebar.matches(":popover-open"), "the drawer opens")
		expect(open.getAttribute("aria-expanded")).toBe("true")
		sidebar.querySelector<HTMLAnchorElement>('a[href="#inbox"]')!.click()
		await until(() => !sidebar.matches(":popover-open"), "following a link closes the drawer")
	})
})
