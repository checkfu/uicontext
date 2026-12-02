import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { Sheet } from "../../src/Sheet.ts"
import { showToast, Toaster, ToastProvider } from "../../src/Toast.ts"
import { find, mount, until } from "./harness.ts"

// The overlays in a real browser: a sheet traps focus and gives it back, and a toast is announced
// politely, closes with its action or on its own, and waits while the pointer rests on it.

const SheetMessage = UiSchema.TaggedEnum({ RequestedOpen: {}, RequestedClose: {} })

const SheetHost = Html.component({
	name: "SheetHost",
	model: Schema.Struct({ open: Schema.Boolean }),
	message: SheetMessage,
}).make({
	init: () => ({ open: false }),
	update: {
		RequestedOpen: ($) => $.evolve({ open: true }),
		RequestedClose: ($) => $.evolve({ open: false }),
	},
	view: (h, model) =>
		h.div.children(
			Sheet(h, {
				open: model.open,
				title: "Filters",
				onRequestedOpen: SheetMessage.RequestedOpen(),
				onRequestedClose: SheetMessage.RequestedClose(),
				trigger: (sheet) => sheet.trigger(h.button).attr("id", "open-filters").children("Filters"),
				children: [h.input.attrs({ id: "assignee", "aria-label": "Assignee" })],
				footer: [h.button.attr("id", "apply").children("Apply")],
			}),
		),
})

const DemoMessage = UiSchema.TaggedEnum({ ClickedArchive: {}, ClickedSave: {} })

const Demo = Html.component({
	name: "Demo",
	props: Schema.Struct({ restored: Schema.Number }),
	model: Schema.Struct({}),
	message: DemoMessage,
}).make({
	init: () => ({}),
	update: {
		ClickedArchive: ($) =>
			$.send(ToastProvider, showToast({ id: "archived:1", title: "Issue archived", timeout: 0 })),
		ClickedSave: ($) =>
			$.send(ToastProvider, showToast({ id: "saved", title: "Changes saved", variant: "success", timeout: 2500 })),
	},
	view: (h) =>
		h.div.children(
			h.button.attr("id", "archive").on("click", DemoMessage.ClickedArchive()).children("Archive"),
			h.button.attr("id", "save").on("click", DemoMessage.ClickedSave()).children("Save"),
			h.output.children(String(h.props.restored)),
		),
})

const ToastMessage = UiSchema.TaggedEnum({ ClickedUndo: { id: Schema.String } })

const ToastHost = Html.component({
	name: "ToastHost",
	model: Schema.Struct({ restored: Schema.Number }),
	message: ToastMessage,
}).make({
	init: () => ({ restored: 0 }),
	update: { ClickedUndo: ($) => $.evolve({ restored: (n) => n + 1 }) },
	view: (h, model) =>
		Toaster(h, {
			action: (toast) => (toast.id.startsWith("archived:") ? { label: "Undo", message: ToastMessage.ClickedUndo({ id: toast.id }) } : undefined),
			children: [Demo(h, { props: { restored: model.restored } })],
		}),
})

let dispose = async () => {}
afterEach(() => dispose())

describe("Sheet in the browser", () => {
	it("opens from its trigger with focus inside, keeps Tab inside, and Escape gives focus back", async () => {
		const mounted = mount(SheetHost, {})
		dispose = mounted.dispose
		const trigger = await find<HTMLButtonElement>(mounted.root, "#open-filters")
		await userEvent.click(trigger)
		const dialog = await find<HTMLElement>(document, "dialog[aria-labelledby]")
		await until(() => dialog.contains(document.activeElement), "focus moves into the sheet")
		expect(dialog.getAttribute("aria-labelledby")).toBeTruthy()
		for (let i = 0; i < 6; i++) {
			await userEvent.keyboard("{Tab}")
			expect(dialog.contains(document.activeElement)).toBe(true)
		}
		await userEvent.keyboard("{Escape}")
		await until(() => document.querySelector("dialog") === null || !dialog.isConnected, "Escape closes it")
		await until(() => document.activeElement === trigger, "focus is back on the trigger")
	})
})

describe("Toast in the browser", () => {
	it("is announced politely, and its action closes it and reaches the app", async () => {
		const mounted = mount(ToastHost, {})
		dispose = mounted.dispose
		const region = await find<HTMLElement>(document, '[role="region"][aria-label="Notifications"]')
		expect(region.getAttribute("aria-live")).toBe("polite")
		;(await find<HTMLButtonElement>(mounted.root, "#archive")).click()
		await until(() => region.textContent?.includes("Issue archived") === true, "the toast shows in the region")
		const undo = [...region.querySelectorAll("button")].find((b) => b.textContent === "Undo")!
		await userEvent.click(undo)
		await until(() => mounted.root.querySelector("output")?.textContent === "1", "the app hears Undo")
		await until(() => !region.textContent?.includes("Issue archived"), "the toast closes")
	})

	it("goes when swiped or flicked sideways, and springs back from a short, slow drag", async () => {
		const mounted = mount(ToastHost, {})
		dispose = mounted.dispose
		const region = await find<HTMLElement>(document, '[role="region"][aria-label="Notifications"]')
		;(await find<HTMLButtonElement>(mounted.root, "#archive")).click()
		await until(() => region.textContent?.includes("Issue archived") === true, "the toast shows")
		// moved 24px and held before letting go: too slow for a flick
		await commands.dragBy('[role="region"] [role="dialog"]', 24, 0, 400)
		const toast = region.querySelector<HTMLElement>('[role="dialog"]')!
		await until(() => getComputedStyle(toast).transform === "none" || getComputedStyle(toast).transform.endsWith(", 0, 0)"), "a short drag springs back")
		expect(region.textContent).toContain("Issue archived")
		// a quick 48px, short of a swipe: a flick dismisses it (fast enough even on a slow machine)
		await commands.dragBy('[role="region"] [role="dialog"]', 48, 0)
		await until(() => !region.textContent?.includes("Issue archived"), "a flick dismisses it")
		;(await find<HTMLButtonElement>(mounted.root, "#archive")).click()
		await until(() => region.textContent?.includes("Issue archived") === true, "the toast shows again")
		await commands.dragBy('[role="region"] [role="dialog"]', 140, 0)
		await until(() => !region.textContent?.includes("Issue archived"), "a long swipe dismisses it")
		// a dismissal isn't an Undo
		expect(mounted.root.querySelector("output")?.textContent).toBe("0")
	})

	it("takes focus on F6 and gives it back on a second F6", async () => {
		const mounted = mount(ToastHost, {})
		dispose = mounted.dispose
		const region = await find<HTMLElement>(document, '[role="region"][aria-label="Notifications"]')
		const archive = await find<HTMLButtonElement>(mounted.root, "#archive")
		await userEvent.click(archive)
		await until(() => region.textContent?.includes("Issue archived") === true, "the toast shows")
		await userEvent.keyboard("{F6}")
		await until(() => region.contains(document.activeElement), "F6 moves focus to the stack")
		await userEvent.keyboard("{F6}")
		await until(() => document.activeElement === archive, "F6 again gives it back")
	})

	it("closes after its timeout, but not while the pointer rests on the stack", async () => {
		const mounted = mount(ToastHost, {})
		dispose = mounted.dispose
		const region = await find<HTMLElement>(document, '[role="region"][aria-label="Notifications"]')
		await userEvent.click(await find<HTMLButtonElement>(mounted.root, "#save"))
		await until(() => region.textContent?.includes("Changes saved") === true, "the toast shows")
		await until(() => !region.textContent?.includes("Changes saved"), "it closes on its own")
		await userEvent.click(await find<HTMLButtonElement>(mounted.root, "#save"))
		await until(() => region.querySelector('[role="dialog"]') !== null, "it shows again")
		await userEvent.hover(region.querySelector<HTMLElement>('[role="dialog"]')!)
		await until(() => region.hasAttribute("data-expanded"), "hovering pauses the stack")
		// longer than the toast's 2.5s timeout, so it stays only because the hover paused it
		await new Promise((resolve) => setTimeout(resolve, 3000))
		expect(region.textContent).toContain("Changes saved")
		await userEvent.unhover(region.querySelector<HTMLElement>('[role="dialog"]')!)
		await userEvent.hover(mounted.root.querySelector<HTMLElement>("#archive")!)
		await until(() => !region.textContent?.includes("Changes saved"), "it closes once the pointer leaves")
	})
})
