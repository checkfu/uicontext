import { afterEach, expect, it } from "vitest"
import { flagships } from "../../www/src/landing/apps.ts"
import { Landing } from "../../www/src/Landing.ts"
import { templateRoot } from "../../www/src/templateRoots.ts"
import { find, mount, until } from "./harness.ts"

// The home page's hero is an app to use, not a picture of one: it answers the first click, and the
// tabs and keys move between apps. test/landing.test.ts checks the server renders every app in full.

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

const hero = (slug: string) => `[data-app-island="hero:${slug}"]`

it("the hero's app answers at once, and the tabs and keys move between apps", { timeout: 60_000 }, async () => {
	// the page starts loading the first app's code with its own module, before it hydrates
	await templateRoot(flagships[0]!.slug).preload()
	const mounted = mount(Landing, {}, { width: 1440, height: 2400 })
	dispose = mounted.dispose
	const first = await find(mounted.root, hero(flagships[0]!.slug))
	expect(first.hasAttribute("inert")).toBe(false)
	expect(first.querySelector("[data-app-wait]")).toBeNull()

	// create an issue
	const newIssue = () => Array.from(first.querySelectorAll("button")).find((b) => /new issue/i.test(b.textContent ?? ""))
	await until(() => newIssue() !== undefined, "the New issue button")
	newIssue()!.click()
	await find(document, '[role="dialog"] input, dialog[open] input')

	// arrows move between tabs, Enter goes into the app, Escape comes back
	document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
	// the page loads every flagship's code once it's idle; here, the next one's
	const second = flagships[1]!.slug
	await templateRoot(second).preload()
	const tab = await find<HTMLButtonElement>(mounted.root, `#app-tab-${flagships[0]!.slug}`)
	tab.focus()
	tab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
	await until(() => document.activeElement?.id === `app-tab-${second}`, "focus on the next tab")
	expect(document.activeElement?.getAttribute("aria-selected")).toBe("true")
	const island = await find(mounted.root, hero(second))
	await until(() => (island.textContent ?? "").length > 50, "the second app")
	document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
	await until(() => document.activeElement === island, "focus in the app")
	island.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))
	await until(() => document.activeElement?.id === `app-tab-${second}`, "focus back on its tab")

	// the first app kept what happened in it
	;(mounted.root.querySelector<HTMLButtonElement>(`#app-tab-${flagships[0]!.slug}`))!.click()
	await until(() => (mounted.root.querySelector(hero(flagships[0]!.slug)) as HTMLElement | null)?.checkVisibility() === true, "the first app again")
	expect(mounted.root.querySelectorAll(hero(flagships[0]!.slug))).toHaveLength(1)
})
