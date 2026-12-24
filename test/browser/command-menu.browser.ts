import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { CommandMenu, isApplePlatform } from "../../src/CommandMenu.ts"
import { find, mount, until } from "./harness.ts"

// K-CMD in a real browser: the trigger shows the platform's own shortcut, Ctrl K or ⌘K opens the
// menu with focus in its input, and closing it gives focus back.

const HostMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const commands = [
	{ id: "open-inbox", label: "Go to inbox", group: "Navigation" },
	{ id: "change-status", label: "Change status…", group: "Issue" },
	{ id: "status-done", label: "Done", parent: "change-status" },
	{ id: "status-todo", label: "Todo", parent: "change-status" },
	{ id: "assign", label: "Assign to…", group: "Issue" },
	{ id: "assign:omar", label: "Omar Haddad", parent: "assign", keywords: ["Platform"] },
]

const Host = Html.component({
	name: "Host",
	model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
	message: HostMessage,
}).make({
	init: () => ({ heard: [] }),
	update: { Heard: ($, { event }) => $.evolve({ heard: (h) => [...h, event] }) },
	view: (h, model) =>
		h.div.children(
			h.button.attrs({ type: "button", id: "elsewhere" }).children("Elsewhere"),
			CommandMenu(h, {
				props: { commands, trigger: "Search" },
				onEmit: {
					RequestedCommand: ({ id }) => HostMessage.Heard({ event: `run:${id}` }),
					RequestedSearch: () => undefined,
					RequestedOpen: () => HostMessage.Heard({ event: "opened" }),
					RequestedClose: () => HostMessage.Heard({ event: "closed" }),
				},
			}),
			h.output.children(model.heard.join(" ")),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const visible = (root: ParentNode, selector: string) =>
	[...root.querySelectorAll<HTMLElement>(selector)].flatMap((e) => (e.checkVisibility() ? [e.textContent] : []))

const heard = (root: ParentNode) => root.querySelector("output")?.textContent ?? ""

describe("K-CMD in the browser", () => {
	it("leaves composition Enter to the input method", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const dialog = await find<HTMLElement>(mounted.root, "[data-dialog-portal]")
		await userEvent.click(await find(mounted.root, 'button[aria-haspopup="dialog"]'))
		await until(() => dialog.matches(":popover-open"), "the trigger opens the menu")
		const input = await find<HTMLInputElement>(dialog, 'input[role="combobox"]')
		const composing = new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true })
		input.dispatchEvent(composing)
		expect(composing.defaultPrevented).toBe(false)
		expect(dialog.matches(":popover-open")).toBe(true)
		await userEvent.keyboard("{Enter}")
		await until(() => !dialog.matches(":popover-open"), "regular Enter runs the active command")
		expect(heard(mounted.root)).toContain("run:open-inbox")
	})

	it("shows the platform's own shortcut on its trigger", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const trigger = await find(mounted.root, 'button[aria-haspopup="dialog"]')
		expect(trigger.getAttribute("aria-keyshortcuts")).toBe("Control+K Meta+K")
		const apple = isApplePlatform()
		await until(() => (trigger.dataset["apple"] !== undefined) === apple, "the mount reads the platform")
		await expect.poll(() => visible(trigger, "kbd"), { timeout: 5000 }).toEqual([apple ? "⌘K" : "Ctrl K"])
	})

	it("takes its name from its words, which stay named when only the glass shows", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const trigger = await find<HTMLElement>(mounted.root, 'button[aria-haspopup="dialog"]')
		expect(trigger.hasAttribute("aria-label")).toBe(false)
		const words = [...trigger.querySelectorAll("span")].find((s) => s.textContent === "Search")!
		// the app sets the container; here it is the trigger's own wrapper
		Object.assign(trigger.parentElement!.parentElement!.style, { containerType: "inline-size", width: "3rem" })
		await until(() => words.getBoundingClientRect().width <= 1, "only the glass shows")
		expect(getComputedStyle(words).display).not.toBe("none")
	})

	it("opens on Ctrl K and on ⌘K with focus in the input, and gives focus back on Escape", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const dialog = await find<HTMLElement>(mounted.root, "[data-dialog-portal]")
		const elsewhere = await find(mounted.root, "#elsewhere")
		for (const chord of ["{Control>}k{/Control}", "{Meta>}k{/Meta}"]) {
			elsewhere.focus()
			await userEvent.keyboard(chord)
			await until(() => dialog.matches(":popover-open"), `${chord} opens the menu`)
			const input = await find<HTMLInputElement>(dialog, 'input[role="combobox"]')
			await until(() => document.activeElement === input, "focus is in the input")
			const active = document.getElementById(input.getAttribute("aria-activedescendant") ?? "")
			expect(active?.textContent).toContain("Go to inbox")
			await userEvent.keyboard("{Escape}")
			await until(() => !dialog.matches(":popover-open"), "Escape closes the menu")
			await until(() => document.activeElement === elsewhere, "focus goes back where it was")
		}
		expect(heard(mounted.root)).toBe("opened closed opened closed")
	})

	it("opens from its trigger, keeps focus in the input through a page, and Escape steps back first", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const dialog = await find<HTMLElement>(mounted.root, "[data-dialog-portal]")
		const trigger = await find(mounted.root, 'button[aria-haspopup="dialog"]')
		await userEvent.click(trigger)
		await until(() => dialog.matches(":popover-open"), "the trigger opens the menu")
		const input = await find<HTMLInputElement>(dialog, 'input[role="combobox"]')
		await until(() => document.activeElement === input, "focus is in the input")
		// down to "Change status…", Enter opens its page
		await userEvent.keyboard("{ArrowDown}{Enter}")
		await until(() => visible(dialog, '[role="option"]').some((t) => t?.includes("Todo") === true), "the page opens")
		expect(document.activeElement).toBe(input)
		await userEvent.keyboard("ab{Backspace}")
		await until(() => input.value === "a", "Backspace deletes query text")
		await userEvent.keyboard("{Backspace}")
		await until(() => input.value === "", "deleting the last character leaves the page open")
		await userEvent.keyboard("{Backspace}")
		await until(() => visible(dialog, '[role="option"]').some((t) => t?.includes("Go to inbox") === true), "empty Backspace goes back a level")
		await userEvent.keyboard("{ArrowDown}{Enter}")
		await until(() => visible(dialog, '[role="option"]').some((t) => t?.includes("Todo") === true), "the page opens again")
		// Escape goes back a level, and the dialog stays open
		await userEvent.keyboard("{Escape}")
		await until(() => visible(dialog, '[role="option"]').some((t) => t?.includes("Go to inbox") === true), "back a level")
		expect(dialog.matches(":popover-open")).toBe(true)
		expect(document.activeElement).toBe(input)
		// typing reaches into the pages; Enter runs and closes, and focus returns to the trigger
		await userEvent.keyboard("done")
		await until(() => input.value === "done", "the query is typed")
		await userEvent.keyboard("{Enter}")
		await until(() => !dialog.matches(":popover-open"), "running a command closes the menu")
		expect(heard(mounted.root)).toBe("opened run:status-done closed")
		await until(() => document.activeElement === trigger, "focus goes back to the trigger")
	})

	it("finds commands on inner pages from the top, and letters inside words, marking them", async () => {
		const mounted = mount(Host, {})
		dispose = mounted.dispose
		const dialog = await find<HTMLElement>(mounted.root, "[data-dialog-portal]")
		await userEvent.click(await find(mounted.root, 'button[aria-haspopup="dialog"]'))
		const input = await find<HTMLInputElement>(dialog, 'input[role="combobox"]')
		await until(() => document.activeElement === input, "focus is in the input")
		const shown = () => visible(dialog, '[role="option"]')
		const marks = () => [...dialog.querySelectorAll("[role=option] mark")].map((m) => m.textContent).join(",")
		await userEvent.keyboard("om")
		await until(() => shown()[0] === "Assign to › Omar Haddad", "a person on Assign to's page, with its path")
		await userEvent.clear(input)
		await userEvent.keyboard("platform")
		await until(() => shown()[0] === "Assign to › Omar Haddad", "a keyword on an inner page")
		await userEvent.clear(input)
		await userEvent.keyboard("asgn")
		await until(() => shown()[0]?.startsWith("Assign to") === true, "letters in order inside a word")
		expect(marks()).toContain("As")
		expect(marks()).toContain("gn")
		await userEvent.clear(input)
		await userEvent.keyboard("chst")
		await until(() => shown()[0]?.startsWith("Change status…") === true, "a match at word starts comes first")
		await userEvent.keyboard("{Enter}")
		await until(() => shown().includes("Done"), "Enter opens its page")
	})
})

const LongTrigger = Html.component({ name: "LongTrigger", model: Schema.Null, message: Schema.Never }).make({
	init: () => null,
	update: ($) => $.model,
	view: (h) => h.div.children(CommandMenu(h, { props: { commands, trigger: "Search documentation and everything else…" } })),
})

it("keeps a long trigger on one line where there's less room than its words", async () => {
	const mounted = mount(LongTrigger, {}, { width: 208 })
	try {
		const words = [...(await find(mounted.root, "button")).querySelectorAll("span")].find((e) => e.textContent?.startsWith("Search documentation"))
		if (words === undefined) throw new Error("The trigger shows its words.")
		const { lineHeight, fontSize } = getComputedStyle(words)
		expect(words.getBoundingClientRect().height).toBeLessThan(1.6 * (Number.parseFloat(lineHeight) || Number.parseFloat(fontSize)))
		expect(words.scrollWidth).toBeGreaterThan(words.clientWidth)
	} finally {
		await mounted.dispose()
	}
})
