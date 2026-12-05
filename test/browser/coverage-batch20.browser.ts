import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { VideoPlayer } from "../../src/VideoPlayer.ts"
import { PriceFilter } from "../../www/src/examples/histogram/price-filter.ts"
import { ImageCompare } from "../../src/ImageCompare.ts"
import { after, before } from "../../www/src/examples/image-compare/demo.ts"
import { find, mount, until } from "./harness.ts"

// Histogram, image compare and video player by real input, asserting what the page shows.

const mounted: Array<{ dispose: () => Promise<void> }> = []
afterEach(async () => {
	for (const m of mounted.splice(0)) await m.dispose()
})

const button = (root: ParentNode, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text)!

it("reads bins by key, picks a bar's span, and filters on letting go", async () => {
	const m = mount(PriceFilter, {}, { width: 700 })
	mounted.push(m)
	const plot = await find<HTMLElement>(m.root, "[aria-roledescription=histogram]")
	const summary = () => m.root.querySelector("figure p[aria-live]")?.textContent ?? ""
	const before = summary()
	expect(before).toMatch(/^\d+ of 140 lamps in range$/)
	plot.focus()
	await userEvent.keyboard("{Home}")
	await until(() => m.root.textContent?.includes("$0 to $20:") === true, "Home reads the first bin")
	await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}")
	await until(() => m.root.textContent?.includes("$60 to $80:") === true, "the arrows move a bin at a time")
	await userEvent.keyboard("{Enter}")
	await until(() => /^\d+ of 140 lamps in range$/.test(summary()) && summary() !== before, "Enter picks the bin")
	const items = () => [...m.root.querySelectorAll("ul[aria-label='Lamps in range'] li")].map((li) => Number(li.textContent?.match(/\$(\d+)$/)?.[1]))
	await until(() => items().length > 0 && items().every((p) => p >= 60 && p <= 80), "the list shows only that span")
	const count = () => Number(summary().split(" ")[0])
	const one = count()
	const bars = [...m.root.querySelectorAll<HTMLElement>("[data-bin]")]
	await userEvent.keyboard("{Shift>}")
	await userEvent.click(bars[8]!)
	await userEvent.keyboard("{/Shift}")
	await until(() => count() > one && items()[0]! >= 60, "Shift-press stretches the span to that bar")
	await userEvent.click(button(m.root, "Reset range"))
	await until(() => summary() === "140 of 140 lamps in range", "Reset takes the whole span")
	const thumbs = m.root.querySelectorAll<HTMLElement>("input[type=range]")
	expect(thumbs.length).toBe(2)
	plot.focus()
	await userEvent.tab()
	expect(document.activeElement).toBe(thumbs[0])
	await userEvent.keyboard("{PageUp}")
	await until(() => summary() !== "140 of 140 lamps in range", "the slider's keys narrow the span")
	await userEvent.click(button(m.root, "Show as table"))
	await until(() => m.root.querySelectorAll("table tbody tr").length === 20, "the table has a row a bin")
})

it("moves the line by pointer and by key, mirrored in right-to-left, and shows them side by side", async () => {
	const m = mount(ImageCompare, {
		label: "Kitchen",
		before: { src: before, alt: "Before the refit" },
		after: { src: after, alt: "After the refit" },
		width: 1600,
		height: 1000,
		start: 40,
		modes: true,
	}, { width: 800 })
	mounted.push(m)
	const handle = await find<HTMLElement>(m.root, "[role=slider]")
	const value = () => Number(handle.getAttribute("aria-valuenow"))
	expect(value()).toBe(40)
	const stage = handle.parentElement!
	const r = stage.getBoundingClientRect()
	await userEvent.click(stage, { position: { x: r.width * 0.75, y: r.height / 2 } })
	await until(() => Math.abs(value() - 75) <= 2, "a press moves the line there")
	expect(document.activeElement).toBe(handle)
	await userEvent.keyboard("{Shift>}{ArrowLeft}{/Shift}")
	await until(() => Math.abs(value() - 65) <= 2, "Shift with an arrow moves a tenth")
	await userEvent.keyboard("{End}")
	await until(() => value() === 100, "End shows all of Before")
	expect(getComputedStyle(stage.querySelectorAll("img")[1]!).clipPath).toMatch(/^inset\(0px 0%/)
	stage.closest("figure")!.setAttribute("dir", "rtl")
	await userEvent.keyboard("{Home}")
	await until(() => value() === 0, "Home goes to the start")
	await userEvent.click(stage, { position: { x: r.width * 0.25, y: r.height / 2 } })
	await until(() => Math.abs(value() - 75) <= 2, "in right-to-left, Before starts on the right")
	stage.closest("figure")!.removeAttribute("dir")
	await userEvent.click(m.root.querySelector<HTMLElement>("[role=radio]:not([aria-checked=true])")!)
	await until(() => m.root.querySelector("[role=slider]") === null && m.root.querySelectorAll("img").length === 2, "side by side drops the line")
})

it("plays, skips, jumps to a chapter, toggles captions and mutes", async () => {
	const src = new URL("./silent.webm", import.meta.url).href
	const m = mount(VideoPlayer, {
		label: "Tour",
		src,
		width: 16,
		height: 9,
		chapters: [{ start: 0, label: "Intro" }, { start: 20, label: "Setup" }],
		captions: [{ start: 20, end: 30, text: "Open Settings." }],
	}, { width: 700 })
	mounted.push(m)
	const video = await find<HTMLVideoElement>(m.root, "video")
	video.muted = true
	await until(() => video.readyState >= 1 && m.root.textContent?.includes("0:40") === true, "the length shows once it's known")
	const play = m.root.querySelector<HTMLButtonElement>("button[aria-label='Play']")!
	await userEvent.click(play)
	await until(() => !video.paused && m.root.querySelector("button[aria-label='Pause']") !== null, "Play plays and turns to Pause")
	await userEvent.keyboard("k")
	await until(() => video.paused, "K pauses")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Forward 10 seconds']")!)
	await until(() => video.currentTime >= 10, "forward skips 10 seconds")
	await userEvent.click(button(m.root, "0:20Setup"))
	await until(() => video.currentTime >= 20 && m.root.querySelector("li button[aria-current=true]")?.textContent?.includes("Setup") === true, "a chapter plays from its start and is marked")
	video.pause()
	await userEvent.keyboard("c")
	await until(() => m.root.textContent?.includes("Open Settings.") === true, "C shows the caption")
	expect(m.root.querySelector("button[aria-label='Captions']")?.getAttribute("aria-pressed")).toBe("true")
	await userEvent.click(m.root.querySelector<HTMLButtonElement>("button[aria-label='Unmute']")!)
	await until(() => !video.muted && m.root.querySelector("button[aria-label='Mute']") !== null, "Unmute turns the sound on")
})
