import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { SettingsWindow } from "../../www/src/examples/settings/window.ts"
import { find, mount, until } from "./harness.ts"

// Settings in a window over the app: pages in groups, a search that narrows them and opens the first
// found on Enter, and the close button and Escape.

let dispose: (() => Promise<void>) | undefined
afterEach(async () => {
	await dispose?.()
	dispose = undefined
})

const titles = () => [...document.querySelectorAll("[role=dialog] h2")].map((h) => h.textContent)
const current = () => document.querySelector("[role=dialog] [aria-current=page]")?.textContent

it("opens over the app, finds a page by its words, and closes", async () => {
	const mounted = mount(SettingsWindow, {}, { width: 1100, height: 760 })
	dispose = mounted.dispose
	;(await find<HTMLButtonElement>(mounted.root, "button")).click()
	await until(() => current() === "Preferences", "it opens on the open page")
	expect(titles()).toEqual(["Settings", "Preferences"])
	await page.getByRole("button", { name: "Notifications" }).click()
	await until(() => current() === "Notifications" && titles().includes("Notifications"), "a page opens")
	await page.getByRole("searchbox", { name: "Search settings" }).fill("invite")
	await until(() => [...document.querySelectorAll("[role=dialog] nav button")].map((b) => b.textContent).join() === "Members", "the search narrows the pages")
	await userEvent.keyboard("{Enter}")
	await until(() => current() === "Members", "Enter opens the first found")
	await page.getByRole("searchbox", { name: "Search settings" }).fill("zzz")
	await until(() => document.querySelector("[role=dialog] [role=status]")?.textContent === "No settings match “zzz”", "it says when nothing matches")
	await page.getByRole("button", { name: "Close settings" }).click()
	await until(() => document.querySelector("[role=dialog]")?.checkVisibility() !== true, "the close button closes it")
})
