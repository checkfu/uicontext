import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { followAnchor, withAttr } from "../src/Anchor.ts"
import { EmojiPicker, EmojiPickerEvents } from "../src/Emoji.ts"
import { Reaction, Reactions, toggleReaction } from "../src/Reactions.ts"
import { ssr } from "./kit-harness.ts"

// Reactions: the chips under a message, and the picker that adds to them. The picker is the kit's
// EmojiPicker, so typing finds an emoji by its name, and the reader's own reactions are marked.

const Message = UiSchema.TaggedEnum({
	Reacted: { emoji: Schema.String, on: Schema.Boolean },
	ToggledPicker: { open: Schema.Boolean },
})

const Host = Html.component({
	name: "ReactionsHost",
	props: Schema.Struct({ open: Schema.Boolean }),
	model: Schema.Struct({ reactions: Schema.Array(Reaction), open: Schema.Boolean }),
	message: Message,
}).make({
	init: ($) => ({ open: $.props.open, reactions: [{ emoji: "🎉", count: 2, mine: true, names: ["Ada Lovelace", "Mira Patel"] }] }),
	update: {
		Reacted: ($, { emoji, on }) => $.evolve({ reactions: (all) => toggleReaction(all, emoji, on, "Ada Lovelace") }),
		ToggledPicker: ($, { open }) => $.evolve({ open }),
	},
	view: (h, model) =>
		h.div.children(Reactions(h, {
			reactions: model.reactions,
			onToggle: (emoji, on) => Message.Reacted({ emoji, on }),
			picker: { id: "react-m1", open: model.open, onOpenChange: (open) => Message.ToggledPicker({ open }) },
		})),
})

const add = HtmlLocator.role("button", { name: "Add a reaction" })
const search = HtmlLocator.role("searchbox", { name: "Search emoji" })
const plusOne = HtmlLocator.role("button", { name: "+1" })

describe("Reactions", () => {
	it("draws the emoji picker in its popover while open, with the reader's own reaction marked", async () => {
		const open = await ssr(Host, { open: true })
		expect(open).toContain('aria-label="Search emoji"')
		expect(open).toMatch(/aria-label="tada, yours"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*aria-label="tada, yours"/u)
		expect(open).not.toContain("+1, yours")
		// the chip says the same of the reader's reaction
		expect(open).toContain('aria-label="🎉 2: Ada Lovelace and Mira Patel reacted, including you"')
		// it holds hundreds of buttons and a page has one per message: closed, none is drawn
		expect(await ssr(Host, { open: false })).not.toContain('aria-label="Search emoji"')
	})

	it("opens the picker from its button, and asks the app for what the picker picks", () => {
		// the popover follows its button for as long as it shows
		const s = HtmlScene.start(Host, { open: false }).expectMount(followAnchor(withAttr("popovertarget", "react-m1"), { side: "top", align: "start", sideOffset: 4 }))
		s.click(add)
			.childEmit(EmojiPicker, "picker-react-m1", EmojiPickerEvents.RequestedChange({ emoji: "🚀", on: true }))
			.expect(HtmlLocator.role("button", { name: "🚀 1: Ada Lovelace reacted, including you" })).toExist()
			// the reader's own, picked again, is taken back
			.childEmit(EmojiPicker, "picker-react-m1", EmojiPickerEvents.RequestedChange({ emoji: "🎉", on: false }))
			.expect(HtmlLocator.role("button", { name: "🎉 1: Mira Patel reacted" })).toExist()
	})

	it("narrows the picker's emoji as the reader types, and Enter picks the first match", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(Host, { open: false })
			yield* play.click(add)
			// what is used most is there before a word is typed
			yield* play.expect(plusOne).toExist()
			yield* play.type(search, "tada")
			yield* play.expect(plusOne).toBeAbsent()
			yield* play.expect(HtmlLocator.role("button", { name: "tada, yours" })).toHaveAttribute("aria-pressed", "true")
			yield* play.keydown(search, "Enter")
			yield* play.expect(HtmlLocator.role("button", { name: "🎉 1: Mira Patel reacted" })).toExist()
			// a pick clears the search, and the mark follows the chips
			yield* play.expect(search).toHaveValue("")
			yield* play.expect(HtmlLocator.role("button", { name: "tada" })).toHaveAttribute("aria-pressed", "false")
		}).pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise))
})
