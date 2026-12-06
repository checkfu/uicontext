import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { PromptReview } from "../../www/src/examples/eval-compare/demo.ts"
import { NewQuote } from "../../www/src/examples/line-items/quote.ts"
import { StudioInvoice } from "../../www/src/examples/line-items/demo.ts"
import { TranscriptPlayer } from "../../src/TranscriptPlayer.ts"
import { standup } from "../../www/src/examples/_shared/standup.ts"
import { find, mount, until } from "./harness.ts"

// Line items, transcript player and eval compare by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

const total = (root: HTMLElement) => root.querySelector("dd [role=status]")?.textContent ?? ""

it("types a quote line by line, Enter starting the next", async () => {
	const m = mount(NewQuote, {}, { width: 900 })
	mounted.push(m)
	const first = await find<HTMLInputElement>(m.root, "input[aria-label='Description, line 1']")
	await userEvent.click(first)
	await userEvent.keyboard("Sourdough, 20 loaves{Tab}20{Tab}$6.50{Enter}")
	const second = await find<HTMLInputElement>(m.root, "input[aria-label='Description, line 2']")
	await until(() => document.activeElement === second, "Enter on the last line starts a new one")
	await userEvent.keyboard("Delivery{Tab}{Tab}15")
	await until(() => total(m.root) === "$145.00", "the total follows")
	expect(m.root.textContent).toContain("Ready to send: $145.00")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Move line 2, Delivery up']")!)
	await until(() => (m.root.querySelector<HTMLInputElement>("input[aria-label='Description, line 1']")?.value ?? "") === "Delivery", "lines move")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Remove line 1, Delivery']")!)
	await until(() => total(m.root) === "$130.00", "a removed line leaves the total")
})

it("sums tax by rate and moves a line to another rate", async () => {
	const m = mount(StudioInvoice, {}, { width: 1000 })
	mounted.push(m)
	await find(m.root, "dd [role=status]")
	expect(total(m.root)).toBe("€8,507.20")
	await userEvent.selectOptions(m.root.querySelector<HTMLSelectElement>("select[aria-label='Tax, line 3, Printed brand book']")!, "0.19")
	await until(() => total(m.root) === "€8,562.40", "the book moves to 19%")
	expect(m.root.textContent).not.toContain("Tax 7%")
})

it("plays from a line's time and lights the spoken line", async () => {
	// the site serves the recording at /media; the test server, from the project's root
	const m = mount(page((h) => TranscriptPlayer(h, { props: { label: "Standup", src: "/www/public/media/standup.mp3", segments: standup } })), {}, { width: 900 })
	mounted.push(m)
	const audio = await find<HTMLAudioElement>(m.root, "audio")
	audio.muted = true
	await until(() => audio.readyState >= 1, "the recording's length is known")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Play from 0:14, Wei Chen']")!)
	await until(() => m.root.querySelector("[aria-current=true]")?.getAttribute("data-start") === "14.04", "the line from 0:14 is lit")
	expect(audio.currentTime).toBeGreaterThanOrEqual(14)
	// whether the browser let the line's press start it depends on its autoplay rules; the button flips it either way
	const label = () => m.root.querySelector("button[data-play]")?.getAttribute("aria-label")
	await until(() => label() === (audio.paused ? "Play" : "Pause"), "the button says what it will do")
	const wasPaused = audio.paused
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[data-play]")!)
	await until(() => audio.paused !== wasPaused && label() === (audio.paused ? "Play" : "Pause"), "the button plays or pauses")
	audio.pause()
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[data-skip]")!)
	await until(() => audio.currentTime < 10 && audio.currentTime > 3, "back 10 seconds")
	await userEvent.type(m.root.querySelector<HTMLInputElement>("input[type=search]")!, "export")
	await until(() => m.root.textContent?.includes("3 matches") === true && m.root.querySelectorAll("mark").length === 3, "matches are marked and counted")
})

it("judges cases by keyboard and narrows to the ones left", async () => {
	const m = mount(PromptReview, {}, { width: 1100 })
	mounted.push(m)
	await find(m.root, "fieldset")
	expect(m.root.textContent).toContain("2 of 6 cases judged")
	await userEvent.click([...m.root.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((b) => b.textContent?.startsWith("Not judged") === true)!)
	await until(() => m.root.querySelectorAll("fieldset").length === 4, "four cases are left")
	const radio = m.root.querySelector<HTMLInputElement>("fieldset input[value=v7]")!
	radio.focus()
	await userEvent.keyboard("{ArrowRight}")
	await until(() => m.root.querySelectorAll("fieldset").length === 3 && m.root.textContent?.includes("3 of 6 cases judged") === true, "an arrow picks, and the judged case leaves the list")
})
