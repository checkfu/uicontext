import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Reaction, Reactions, toggleReaction } from "../../src/Reactions.ts"
import { find, mount, until } from "./harness.ts"

// The Reactions picker from the keyboard: it is the kit's EmojiPicker, so opening it focuses the
// search field, typing narrows the emoji, Down moves into them, the arrows, Home and End move
// between them, and Enter picks. The chips stay plain buttons: Tab reaches each and Enter toggles it.

const Message = UiSchema.TaggedEnum({
	Toggled: { emoji: Schema.String, on: Schema.Boolean },
	ToggledPicker: { open: Schema.Boolean },
})

const Host = Html.component({
	name: "ReactionsKeyboardHost",
	model: Schema.Struct({ reactions: Schema.Array(Reaction), open: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({
		reactions: [
			{ emoji: "🎉", count: 2, mine: true, names: ["Ada Lovelace", "Mira Patel"] },
			{ emoji: "👀", count: 1, mine: false, names: ["Ben Okafor"] },
		],
		open: false,
	}),
	update: {
		Toggled: ($, { emoji, on }) => $.evolve({ reactions: (all) => toggleReaction(all, emoji, on, "Ada Lovelace") }),
		ToggledPicker: ($, { open }) => $.evolve({ open }),
	},
	view: (h, model) =>
		h.div.children(
			Reactions(h, {
				reactions: model.reactions,
				onToggle: (emoji, on) => Message.Toggled({ emoji, on }),
				picker: { id: "react-keyboard", open: model.open, onOpenChange: (open) => Message.ToggledPicker({ open }) },
			}),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

/** What a screen reader calls the focused element. */
const focused = () => document.activeElement?.getAttribute("aria-label") ?? ""
/** The names of the emoji the picker shows, in order. */
const shown = (root: HTMLElement) => [...root.querySelectorAll("[data-emoji-grid] button")].map((b) => b.getAttribute("aria-label") ?? "")
/** The chip for `emoji`: the picker's buttons are named for the emoji's name, a chip for the emoji itself. */
const chip = (root: HTMLElement, emoji: string) => root.querySelector<HTMLButtonElement>(`button[aria-label^="${emoji} "]`)

/** Opens the picker from its button and waits for its search field to take focus. */
const open = async (root: HTMLElement) => {
	const trigger = await find<HTMLButtonElement>(root, 'button[aria-label="Add a reaction"]')
	trigger.focus()
	await userEvent.keyboard("{Enter}")
	await until(() => focused() === "Search emoji", "the search field takes focus as the picker opens")
	return trigger
}

it("opens on its search field, narrows as the reader types, and moves from the search into the emoji", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	await open(mounted.root)
	const grid = await find(mounted.root, "[data-emoji-grid]")
	// what is used most is there before a word is typed, as one Tab stop
	await until(() => shown(mounted.root)[0] === "+1", "the frequent emoji are drawn")
	await until(() => [...grid.querySelectorAll("button")].filter((b) => b.tabIndex === 0).length === 1, "the grid is one Tab stop")
	await userEvent.keyboard("party")
	await until(() => shown(mounted.root).join("|") === "partying|tada, yours|confetti|balloon", "typing narrows the emoji")
	await userEvent.keyboard("{ArrowDown}")
	expect(focused()).toBe("partying")
	await userEvent.keyboard("{ArrowRight}")
	// the reader's own reaction is marked
	expect(focused()).toBe("tada, yours")
	expect(document.activeElement?.getAttribute("aria-pressed")).toBe("true")
	await userEvent.keyboard("{End}")
	expect(focused()).toBe("balloon")
	await userEvent.keyboard("{Home}")
	expect(focused()).toBe("partying")
	// up from the top row goes back to the search
	await userEvent.keyboard("{ArrowUp}")
	expect(focused()).toBe("Search emoji")
	// picking their own again takes it back
	await userEvent.keyboard("{ArrowDown}{ArrowRight}{Enter}")
	await until(() => chip(mounted.root, "🎉")?.getAttribute("aria-pressed") === "false", "Enter on the reader's own reaction takes it back")
	expect(chip(mounted.root, "🎉")?.textContent).toBe("🎉1")
})

it("picks the first match from the search and clears it; Escape closes the picker, which opens fresh", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const trigger = await open(mounted.root)
	await until(() => shown(mounted.root)[0] === "+1", "the emoji are drawn")
	await userEvent.keyboard("tada")
	await until(() => shown(mounted.root).join("|") === "tada, yours", "the search narrows to the reader's own reaction")
	await userEvent.keyboard("{Enter}")
	await until(() => shown(mounted.root)[0] === "+1", "a pick clears the search")
	await until(() => chip(mounted.root, "🎉")?.getAttribute("aria-pressed") === "false", "Enter in the search picks the first match")
	await userEvent.keyboard("{Escape}")
	await until(() => mounted.root.querySelector('input[aria-label="Search emoji"]') === null, "closed, the picker is not drawn")
	trigger.focus()
	await userEvent.keyboard("{Enter}")
	await until(() => shown(mounted.root).includes("tada"), "the picker opens again")
	const search = await find<HTMLInputElement>(mounted.root, 'input[aria-label="Search emoji"]')
	expect(search.value).toBe("")
	// and the reader's reaction, taken back, is no longer marked
	expect(shown(mounted.root)).not.toContain("tada, yours")
})

it("keeps the chips plain buttons: Tab reaches each, and Enter toggles it", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const party = await find<HTMLButtonElement>(mounted.root, 'button[aria-label^="🎉 "]')
	party.focus()
	await userEvent.keyboard("{Tab}")
	expect(focused()).toBe("👀 1: Ben Okafor reacted")
	await userEvent.keyboard("{Enter}")
	await until(() => focused() === "👀 2: Ben Okafor and Ada Lovelace reacted, including you", "Enter on a chip adds the reader's reaction")
})
