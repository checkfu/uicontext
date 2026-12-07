import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it, vi } from "vitest"
import { userEvent } from "vitest/browser"
import { PhoneStage } from "../../www/src/Phone.ts"
import { find, mount, until } from "./harness.ts"

// The Native tab runs the piece's native view live over its drawing: the real native host, the kit's
// touch handling, a switch that switches and a radio that picks.

const drawing = `<!--phone--><div class="when-light"><p>Drawn</p></div><div class="when-dark"><p>Drawn</p></div>`

const host = (slug: string) =>
	Html.component({ name: "Host", model: Schema.Struct({}), message: Schema.Never }).make({
		init: () => ({}),
		update: ($) => $.model,
		view: (h) => PhoneStage(h, slug, "ltr"),
	})

let dispose = async () => {}
afterEach(async () => {
	await dispose()
	vi.unstubAllGlobals()
})

const surface = async (slug: string) => {
	vi.stubGlobal("fetch", async () => new Response(drawing))
	const mounted = mount(host(slug), {}, { width: 600, height: 800 })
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
