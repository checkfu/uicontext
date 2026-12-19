import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { afterEach, beforeEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { only } from "../../src/Emit.ts"
import { keptDraftsLayer, type KeptDraftStore } from "../../src/KeptDraft.ts"
import { Composer } from "../../src/Composer.ts"
import { find, frames, mount, until } from "./harness.ts"

// With `draftKey`, the browser's composer keeps its draft in this tab's session storage: about 300
// ms after the typing rests, the latest words in place of what was kept, and a send lets it go at
// once. A composer drawn again under the key starts with the draft, as a reload draws it, into an
// empty field only; and it gives way to a store provided above it.

const general = "ada@acme.com:channel:general"
const design = "ada@acme.com:channel:design"
/** The session storage entry a draft is kept under. */
const at = (key: string) => `uicontext:kept-draft:${key}`
const kept = (text: string) => JSON.stringify({ text })

const Message = UiSchema.TaggedEnum({ Sent: { text: Schema.String }, Opened: { place: Schema.String } })

/** A composer under `draftKey`, with words of its own (`own`) or none, and a button that opens another place under it. */
const Host = Html.component({
	name: "ComposerDraftHost",
	props: Schema.Struct({ own: Schema.optional(Schema.String) }),
	model: Schema.Struct({ place: Schema.String, sent: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ place: "general", sent: [] }),
	update: {
		Sent: ($, { text }) => $.evolve({ sent: (all) => [...all, text] }),
		Opened: ($, { place }) => $.evolve({ place }),
	},
	view: (h, model) =>
		h.div.children(
			Composer(h, {
				props: { label: "Message the channel", draftKey: `ada@acme.com:channel:${model.place}`, ...(h.props.own === undefined ? {} : { initialDraft: h.props.own }) },
				onEmit: only({ RequestedSend: ({ text }) => Message.Sent({ text }) }),
			}),
			h.button.attrs({ type: "button", id: "design" }).on("click", Message.Opened({ place: "design" })).children("Open #design"),
			h.ol.children(...model.sent.map((text, i) => h.li.key(String(i)).attrs({ "data-sent": "" }).children(text))),
		),
})

let dispose = async () => {}
beforeEach(() => sessionStorage.clear())
afterEach(async () => {
	await dispose()
	sessionStorage.clear()
	dispose = async () => {}
})

it("keeps what's typed under the key once it rests, the latest words in place of the earlier, and a composer drawn again under the key starts with them", async () => {
	let mounted = mount(Host, {})
	dispose = mounted.dispose
	const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	await userEvent.fill(input, "Review the launch copy")
	await until(() => sessionStorage.getItem(at(general)) === kept("Review the launch copy"), "the draft is kept once the typing rests")
	await userEvent.fill(input, "Review the launch copy before Friday")
	await until(() => sessionStorage.getItem(at(general)) === kept("Review the launch copy before Friday"), "the later words replace it")
	expect(sessionStorage.length).toBe(1)
	// drawn again under the key, as a reload draws it: the field starts with the words
	await dispose()
	mounted = mount(Host, {})
	dispose = mounted.dispose
	const again = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	await until(() => again.value === "Review the launch copy before Friday", "the kept draft comes back")
})

it("lets a send let the draft go at once, before the words typed would have rested", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	await userEvent.fill(input, "Ship it")
	await until(() => sessionStorage.getItem(at(general)) === kept("Ship it"), "the draft is kept")
	await userEvent.fill(input, "Ship it now")
	await userEvent.keyboard("{Enter}")
	await find(mounted.root, "[data-sent]")
	expect(sessionStorage.getItem(at(general))).toBeNull()
	// and the keep still waiting for those words never writes
	await Effect.runPromise(Effect.sleep("600 millis"))
	expect(sessionStorage.getItem(at(general))).toBeNull()
})

it("gives way to words of the app's own", async () => {
	sessionStorage.setItem(at(general), kept("kept earlier"))
	const mounted = mount(Host, { own: "words of its own" })
	dispose = mounted.dispose
	const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	expect(input.value).toBe("words of its own")
	await frames()
	expect(input.value).toBe("words of its own")
})

it("brings back the draft kept under a key that changes", async () => {
	// as an earlier visit left it
	sessionStorage.setItem(at(design), kept("For design: the hero copy"))
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	;(await find(mounted.root, "#design")).click()
	await until(() => input.value === "For design: the hero copy", "the other place's draft comes back under its key")
})

it("keeps drafts in a store provided above it instead", async () => {
	const written: Array<[string, string]> = []
	const store: KeptDraftStore = {
		read: (key) => Effect.sync(() => (key === general ? "from the store above" : null)),
		keep: (key, draft) =>
			Effect.sync(() => {
				written.push([key, draft])
			}),
		forget: (key) =>
			Effect.sync(() => {
				written.push([key, ""])
			}),
	}
	const mounted = mount(Host, {}, { layer: keptDraftsLayer(store) })
	dispose = mounted.dispose
	const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	await until(() => input.value === "from the store above", "the draft is read from the store above")
	await userEvent.fill(input, "typed")
	await expect.poll(() => written).toEqual([[general, "typed"]])
	expect(sessionStorage.length).toBe(0)
})
