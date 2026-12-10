import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { PhoneStage } from "../../www/src/Phone.ts"
import { find, mount, until } from "./harness.ts"

// The Native tab runs the piece's native view live over its drawing: the real native host, the kit's
// touch handling, a switch that switches and a radio that picks.

const drawing = `<!--phone--><div class="when-light"><p>Drawn</p></div><div class="when-dark"><p>Drawn</p></div>`

const host = (slug: string, template = false) =>
	Html.component({ name: "Host", model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => PhoneStage(h, slug, template),
	})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	vi.unstubAllGlobals()
})

const surface = async (slug: string, template = false) => {
	vi.stubGlobal("fetch", async () => new Response(drawing))
	const mounted = mount(host(slug, template), {}, { width: 600, height: 800 })
	dispose = mounted.dispose
	// the first one waits for the page to load the native views
	return vi.waitFor(() => {
		const found = mounted.root.querySelector<HTMLElement>("[data-live] [data-native-surface]")
		if (found === null) throw new Error("No live phone yet.")
		return found
	}, { timeout: 60_000 })
}

it("toggles a switch", async () => {
	const screen = await surface("switch")
	const mentions = await find<HTMLElement>(screen, "[role=switch][aria-checked=false]")
	await userEvent.click(mentions)
	await until(() => mentions.getAttribute("aria-checked") === "true", "the switch on")
})

it("picks a radio with a tap, as a touch the kit recognizes", async () => {
	const screen = await surface("radio-group")
	const team = await find<HTMLElement>(screen, "[role=radio][aria-label^=Team]")
	expect(team.getAttribute("aria-checked")).toBe("false")
	await userEvent.click(team)
	await until(() => team.getAttribute("aria-checked") === "true", "Team picked")
	expect(screen.querySelector("[role=radio][aria-label^=Pro]")?.getAttribute("aria-checked")).toBe("false")
})

it("types into a text field the demo keeps", async () => {
	const screen = await surface("input")
	await until(() => screen.querySelectorAll("input").length === 2, "both fields")
	const email = screen.querySelectorAll("input")[1]!
	expect(screen.textContent).toContain("Enter an email address.")
	await userEvent.fill(email, "ada@acme.dev")
	await until(() => !screen.textContent?.includes("Enter an email address."), "the error gone")
	expect(email.value).toBe("ada@acme.dev")
})

it("opens Compose over the mail list's day headings", async () => {
	const screen = await surface("email", true)
	const compose = await find<HTMLElement>(screen, "[role=button][aria-label=Compose]")
	// the button floats over the list: a press on it is the button's, whatever heading is pinned beneath
	await until(() => screen.querySelectorAll("[data-scroll] [role=heading]").length > 1, "the list's day headings")
	// scroll a day's heading under the button
	const list = screen.querySelector<HTMLElement>("[data-scroll]")!
	// the phone settles its insets and layout as it starts, so aim again until a heading stays put
	// under the button, taking the last one the list can scroll that far
	const offset = (heading: HTMLElement) => {
		const box = compose.getBoundingClientRect()
		return heading.getBoundingClientRect().y - (box.y + box.height / 2 - 4)
	}
	const aim = () => {
		const max = list.scrollHeight - list.clientHeight
		const heading = [...list.querySelectorAll<HTMLElement>("[role=heading]")].findLast((h) => list.scrollTop + offset(h) <= max - 1)
		if (heading === undefined) return false
		const off = offset(heading)
		if (Math.abs(off) < 2) return true
		list.scrollTop += off
		return false
	}
	await until(aim, "a heading under the button")
	const box = compose.getBoundingClientRect()
	expect(compose.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))).toBe(true)
	await userEvent.click(compose)
	await until(() => screen.textContent?.includes("New message") === true, "the compose sheet")
}, 90_000)

it("goes back from a record to the list", async () => {
	const screen = await surface("tables", true)
	const row = await find<HTMLElement>(screen, "[data-testid^=record-]")
	// the row's name, clear of the owner cell, which opens its picker
	await userEvent.click(row, { position: { x: 16, y: 12 } })
	const back = await find<HTMLElement>(screen, "[role=button][aria-label^=Back]")
	await userEvent.click(back)
	await until(() => screen.querySelector("[role=button][aria-label^=Back]") === null && screen.querySelector("[data-testid^=record-]") !== null, "the records again")
}, 90_000)

it("pads a sheet that slides in by the screen's bottom inset only, so its contents show", async () => {
	const screen = await surface("sheet")
	const field = await find<HTMLElement>(screen, "[data-modal] input")
	// measured as it slides in, the gap below it was the slide's distance, and its scroll area had no height left
	await new Promise((settle) => setTimeout(settle, 800))
	const scroll = field.closest<HTMLElement>("[data-scroll]")!
	const area = scroll.parentElement!
	expect(Number.parseFloat(getComputedStyle(area).paddingBottom)).toBeLessThan(60)
	expect(scroll.getBoundingClientRect().height).toBeGreaterThan(40)
})
