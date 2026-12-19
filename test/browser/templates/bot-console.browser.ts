import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { BotsTemplate } from "../../../src/templates/bot-console/App.ts"
import { BotsRoute } from "../../../src/templates/bot-console/routes.ts"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { find, mount, until } from "../harness.ts"

// Bots as a whole app on its in-memory Router, driven by clicks and keys: make a bot from a sentence,
// run it now and follow up on its report, pause a bot, mention bots in a group, and the not-found
// pages.

let dispose = async () => {}
afterEach(() => dispose())

const start = (route?: BotsRoute, width = 1280, outage = false) => {
	const layer = Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(SampleOutage, outage))
	const mounted = mount(BotsTemplate, route === undefined ? {} : { route }, { width, height: 820, layer })
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
const button = (root: HTMLElement, label: string | RegExp) => {
	const match = (b: HTMLButtonElement) => (typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent ?? ""))
	return until(() => [...root.querySelectorAll("button")].some(match), `a ${label} button`).then(() => [...root.querySelectorAll("button")].find(match)!)
}
const bot = (id: string) => BotsRoute.Bot({ params: { bot: id } })

describe("bots template", () => {
	it("says so when the bots can't load, and keeps the sidebar", async () => {
		const root = start(undefined, 1280, true)
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("load your bots") === true, "the failure shows")
		expect(text(root)).toContain("All bots")
		const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
		expect(retry).toBeDefined()
		await userEvent.click(retry!)
		await until(() => root.querySelector('[role="alert"]') !== null, "it fails again, and says so again")
	})

	it("opens on Today: what needs you, reports to read, and what runs next", async () => {
		const root = start()
		await until(() => text(root).includes("Needs input"), "Today shows")
		expect(text(root)).toContain("Order 10 bags of Ethiopia Guji")
		expect(text(root)).toContain("Ready for review")
		expect(text(root)).toContain("Up next")
	})

	it("makes a bot from a sentence, then runs it and follows up on its report", async () => {
		const root = start(BotsRoute.New())
		await userEvent.click(await find<HTMLTextAreaElement>(root, "textarea"))
		await userEvent.keyboard("Every weekday at 8, read new reviews of our cafés and post a summary in #cafes, called Critic")
		await userEvent.click(await button(root, /Draft the bot/))
		expect((await find<HTMLInputElement>(root, "#bot-name")).value).toBe("Critic")
		expect((await find<HTMLInputElement>(root, "#bot-where")).value).toBe("#cafes")
		await until(() => text(root).includes("Every weekday at 8:00 AM"), "the schedule is read")
		await userEvent.click(await button(root, "Create Critic"))
		await until(() => text(root).includes("Hi, I'm Critic"), "the bot says hello")
		await userEvent.click(await button(root, /Run now/))
		await until(() => text(root).includes("Open report"), "the run reports back")
		await userEvent.click(await button(root, "Follow up"))
		await until(() => text(root).includes("Following up on"), "the composer quotes the report")
		await userEvent.click(await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message Critic"]'))
		await userEvent.keyboard("Which café got the worst reviews?{Enter}")
		await until(() => text(root).includes("Re: "), "the message shows the report it answers")
	})

	it("pauses a bot: it says so, and the composer waits for Resume", async () => {
		const root = start(bot("otto"))
		await userEvent.click(await button(root, /^Pause/))
		await until(() => text(root).includes("Otto is paused."), "the bot is paused")
		expect((await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message Otto"]')).disabled).toBe(true)
		await userEvent.click(await button(root, "Resume Otto"))
		await until(() => !text(root).includes("Otto is paused."), "the bot is back")
	})

	it("hands work from the primary bot to the one whose job it is", async () => {
		const root = start(bot("juno"))
		await userEvent.click(await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message Juno"]'))
		await userEvent.keyboard("Look into what other roasters charge for a holiday blend{Enter}")
		await until(() => text(root).includes("Wren's done"), "Juno passes on Wren's answer")
	})

	it("brings a mentioned bot into a group", async () => {
		const root = start(BotsRoute.Group({ params: { group: "holiday-blend" } }))
		await userEvent.click(await find<HTMLTextAreaElement>(root, "textarea"))
		await userEvent.keyboard("Any complaints about the last blend? @Ma")
		await userEvent.keyboard("{Enter}")
		await userEvent.keyboard("{Enter}")
		await until(() => text(root).includes("Added") && text(root).includes("Support triage"), "Mae joins and answers")
	})

	it("answers the one waiting card with ⌘↵ from the composer; with several, keys work on the focused card", async () => {
		const root = start(bot("pip"))
		const field = await find<HTMLTextAreaElement>(root, 'textarea[aria-label="Message Pip"]')
		// a waiting card names the one key that answers it: ⌘↵ (Escape answers nothing on a card)
		const waiting = () => [...root.querySelectorAll<HTMLElement>('section[aria-keyshortcuts$="Enter"]')]
		// the keycap keeps its room until the card has focus, so it is shown when it can be seen, not when it has width
		const capsShown = (card: HTMLElement) =>
			[...card.querySelectorAll("button > span[aria-hidden]")].filter((k) => k.getBoundingClientRect().width > 0 && getComputedStyle(k).visibility !== "hidden").length
		await userEvent.click(field)
		await userEvent.keyboard("Make the caption shorter{Enter}")
		await until(() => waiting().length === 2, "a second card waits")
		// two waiting: ⌘↵ in the field picks neither, and only a focused card shows its key
		await userEvent.keyboard("{Meta>}{Enter}{/Meta}")
		expect(waiting().length).toBe(2)
		expect(waiting().map(capsShown)).toEqual([0, 0])
		waiting()[0]!.focus()
		await until(() => capsShown(waiting()[0]!) === 1, "the focused card shows ⌘↵")
		await userEvent.keyboard("{Meta>}{Enter}{/Meta}")
		await until(() => waiting().length === 1, "the focused card is answered")
		// one waiting: its key shows, and ⌘↵ in the field answers it
		await until(() => capsShown(waiting()[0]!) === 1, "the lone card shows its key")
		await userEvent.click(field)
		await userEvent.keyboard("{Meta>}{Enter}{/Meta}")
		await until(() => waiting().length === 0, "⌘↵ from the composer answers it")
	})

	it("shows the answer travelling on the card's button", async () => {
		const mounted = mount(BotsTemplate, { route: bot("otto") }, { width: 1280, height: 820, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 300), Layer.succeed(SampleOutage, false)) })
		dispose = mounted.dispose
		const approve = await button(mounted.root, /^Approve order/u)
		// record every state the button passes through, so the check doesn't race the answer
		let busy = false
		const watch = new MutationObserver(() => { busy ||= mounted.root.querySelector('button[aria-busy="true"]')?.textContent?.startsWith("Approve order…") === true })
		watch.observe(mounted.root, { subtree: true, childList: true, attributes: true, characterData: true })
		await userEvent.click(approve)
		await until(() => ![...mounted.root.querySelectorAll("button")].some((b) => b.textContent?.startsWith("Approve order") === true), "the card is answered")
		watch.disconnect()
		expect(busy).toBe(true)
	})

	it("titles a bot's memory and skills once, in the panel's head", async () => {
		const shown = (root: HTMLElement, name: string) =>
			[...root.querySelectorAll("h1, h2, h3")].filter((el) => el.textContent === name && el.getBoundingClientRect().width > 1).length
		for (const [route, name, ready] of [[BotsRoute.Memory({ params: { bot: "juno" } }), "Memory", "Search memory"], [BotsRoute.Skills({ params: { bot: "juno" } }), "Skills", "Hand off"]] as const) {
			const root = start(route)
			await until(() => root.querySelector(`input[aria-label="${ready}"]`) !== null || text(root).includes(ready), `${name} shows`)
			expect(shown(root, name)).toBe(1)
			// a screen reader still finds the list by its name
			expect(root.querySelector(`section[aria-labelledby] h3`)?.textContent).toBe(name)
			await dispose()
		}
	})

	it("shows not-found pages for an unknown bot and path", async () => {
		const root = start(bot("nobody"))
		await until(() => text(root).includes("This bot doesn't exist"), "the bot is missing")
		await dispose()
		const parsed = BotsRoute.parse("/nowhere/at/all")
		if (parsed._tag === "None") throw new Error("The catch-all route parses every path.")
		const other = start(parsed.value)
		await until(() => text(other).includes("Page not found"), "the not-found page shows")
	})

	it("names the bot once in its profile sheet on a phone", async () => {
		const root = start(bot("otto"), 390)
		await userEvent.click(await find(root, 'button[aria-label="Otto\'s profile"]'))
		const sheet = await find(document.body, '[role="dialog"]')
		await until(() => sheet.textContent?.includes("What it does") === true, "the profile opens")
		const shown = [...sheet.querySelectorAll("h1, h2, h3")].filter((e) => e.textContent?.trim() === "Otto" && e.getBoundingClientRect().height > 1)
		expect(shown).toHaveLength(1)
		// still named by its heading, which a screen reader reads
		expect(document.getElementById(sheet.getAttribute("aria-labelledby") ?? "")?.textContent).toBe("Otto")
	})
})
