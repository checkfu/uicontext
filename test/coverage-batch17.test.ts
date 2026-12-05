import { describe, expect, it } from "vitest"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { AddressInput, formatAddress, isComplete, postalProblem } from "../src/AddressInput.ts"
import { channelState, NotificationMatrix } from "../src/NotificationMatrix.ts"
import { normalizeShortcut, shortcutClashes, ShortcutEditor, shortcutFromKey, shortcutOf } from "../src/ShortcutEditor.ts"
import { ssr, textOf } from "./kit-harness.ts"

const page = (view: (h: Html.H<never>) => unknown) =>
	Html.component({ name: "Page", model: Schema.Struct({}), message: Schema.Never }).make({ init: () => ({}), update: ($) => $.model, view: (h) => view(h as never) as never })

const us = { country: "US", line1: "1 Ferry Plaza", line2: "", city: "San Francisco", region: "CA", postal: "94111" }

describe("address input", () => {
	it("checks postcodes against the country", () => {
		expect(postalProblem(us)).toBeNull()
		expect(postalProblem({ ...us, postal: "9411" })).toContain("It looks like 94107")
		expect(postalProblem({ ...us, postal: "" })).toBe("Enter a zip code.")
		expect(postalProblem({ ...us, country: "GB", postal: "sw1a 1aa" })).toBeNull()
		expect(postalProblem({ ...us, country: "CA", postal: "K1A0B1" })).toBeNull()
		expect(postalProblem({ ...us, country: "ZZ", postal: "anything" })).toBeNull()
	})

	it("knows when an address has what its country needs", () => {
		expect(isComplete(us)).toBe(true)
		expect(isComplete({ ...us, region: "" })).toBe(false)
		expect(isComplete({ ...us, country: "GB", region: "", postal: "BS1 5DB" })).toBe(true)
		expect(isComplete({ ...us, city: " " })).toBe(false)
	})

	it("prints the address in the country's order", () => {
		expect(formatAddress(us, "United States")).toEqual(["1 Ferry Plaza", "San Francisco CA 94111", "UNITED STATES"])
		expect(formatAddress({ country: "JP", line1: "2-1 Marunouchi", line2: "", city: "Chiyoda", region: "Tokyo", postal: "100-0005" }, "Japan")).toEqual(["100-0005", "Tokyo Chiyoda", "2-1 Marunouchi", "JAPAN"])
		expect(formatAddress({ country: "DE", line1: "Hafenstraße 4", line2: "", city: "Berlin", region: "", postal: "10115" }, "Germany")).toEqual(["Hafenstraße 4", "10115 Berlin", "GERMANY"])
	})

	it("draws the country's fields with their names", async () => {
		const html = await ssr(page((h) => AddressInput(h, { props: { label: "Shipping", value: us, locale: "en-US" } })), {})
		expect(textOf(html)).toContain("ZIP code")
		expect(textOf(html)).toContain("State")
		expect(html).toContain("autocomplete=\"postal-code\"")
		expect(textOf(html)).toContain("On the label")
		const gb = await ssr(page((h) => AddressInput(h, { props: { label: "Shipping", value: { ...us, country: "GB", region: "" }, locale: "en-US" } })), {})
		expect(textOf(gb)).toContain("Postcode")
		expect(gb).not.toContain("for=\"address-region\"")
	})
})

describe("notification matrix", () => {
	const groups = [{ name: "Issues", events: [{ id: "a", label: "Assigned" }, { id: "m", label: "Mentioned" }, { id: "s", label: "Sign-in", locked: { email: "Always" } }] }]

	it("says whether a channel is on for all, none or some, leaving locked boxes out", () => {
		expect(channelState(groups, { a: ["email"], m: ["email"] }, "email")).toBe("on")
		expect(channelState(groups, { a: ["email"] }, "email")).toBe("mixed")
		expect(channelState(groups, {}, "email")).toBe("off")
	})

	it("draws a box per event and channel, locked ones ticked and marked", async () => {
		const html = await ssr(page((h) => NotificationMatrix(h, {
			props: { label: "Notifications", channels: [{ id: "email", name: "Email", cadences: ["Right away", "Daily"] }, { id: "chat", name: "Chat", unavailable: "Connect a chat app" }], groups, value: { a: ["email"] } },
		})), {})
		expect(textOf(html)).toContain("Assigned by Email")
		expect(textOf(html)).toContain("Connect a chat app")
		expect(html).toContain("aria-disabled=\"true\"")
		expect(textOf(html)).toContain("How often")
		expect((html.match(/tabindex="0"/g) ?? []).length).toBe(1)
	})
})

describe("shortcut editor", () => {
	const commands = [
		{ id: "search", label: "Search", default: "mod+k" },
		{ id: "link", label: "Insert link", default: "Mod+Shift+K" },
		{ id: "none", label: "Label", default: null },
	]

	it("writes a combination one way", () => {
		expect(normalizeShortcut("Shift+Mod+K")).toBe("mod+shift+k")
		expect(normalizeShortcut("⌘⇧K")).toBe("mod+shift+k")
		expect(normalizeShortcut("cmd+option+n")).toBe("mod+alt+n")
	})

	it("reads a key press by the key's place, for a Mac or not", () => {
		const press = { code: "KeyK", key: "˚", shift: false, ctrl: false, alt: true, meta: true }
		expect(shortcutFromKey(press, true)).toBe("mod+alt+k")
		expect(shortcutFromKey({ code: "Digit1", key: "!", shift: true, ctrl: true, alt: false, meta: false }, false)).toBe("mod+shift+1")
		expect(shortcutFromKey({ code: "ShiftLeft", key: "Shift", shift: true, ctrl: false, alt: false, meta: false }, true)).toBeNull()
		expect(shortcutFromKey({ code: "BracketLeft", key: "[", shift: false, ctrl: false, alt: false, meta: true }, true)).toBe("mod+[")
	})

	it("applies changes and finds clashes", () => {
		expect(shortcutOf(commands[1]!, {})).toBe("mod+shift+k")
		expect(shortcutOf(commands[0]!, { search: null })).toBeNull()
		expect(shortcutClashes(commands, {}).size).toBe(0)
		const clashes = shortcutClashes(commands, { link: "mod+k" })
		expect(clashes.get("search")).toEqual(["link"])
		expect(clashes.get("link")).toEqual(["search"])
	})

	it("draws each command with its keys, spoken and shown", async () => {
		const html = await ssr(page((h) => ShortcutEditor(h, { props: { label: "Keys", commands, value: { search: "mod+j" }, mac: false } })), {})
		expect(textOf(html)).toContain("Search, Control J")
		expect(textOf(html)).toContain("no shortcut")
		expect(textOf(html)).toContain("Reset all (1)")
	})
})
