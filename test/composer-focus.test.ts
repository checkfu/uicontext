import { Effect, Schema, type Scope } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { describe, it } from "vitest"
import { Composer } from "../src/Composer.ts"

// The caret stays in the message box: after Send, which goes quiet once the box is empty (the focus
// on it would fall to the page, where letters run the page's keys), and after a file is picked or
// pasted, as it does after a drop.

const Message = UiSchema.TaggedEnum({ Sent: { text: Schema.String } })

const Heard = Html.component({ name: "Heard", model: Schema.Struct({ sent: Schema.Array(Schema.String) }), message: Message }).make({
	init: () => ({ sent: [] }),
	update: { Sent: ($, { text }) => $.evolve({ sent: (all) => [...all, text] }) },
	view: (h, model) =>
		h.div.children(
			Composer(h, {
				props: { label: "Message Scout", attachments: true },
				onEmit: {
					RequestedSend: ({ text }) => Message.Sent({ text }),
					RequestedAttach: () => undefined,
					RequestedRetryUpload: () => undefined,
					RequestedStop: () => undefined,
					RequestedSchedule: () => undefined, RequestedPickShortcut: () => undefined, RequestedRemoveQuote: () => undefined, RequestedConfirm: () => undefined, RequestedEditLast: () => undefined,
					RequestedDraft: () => undefined,
				},
			}),
			h.ol.attrs({ "aria-label": "Sent" }).children(...model.sent.map((text, i) => h.li.key(String(i)).children(text))),
		),
})

const box = HtmlLocator.role("textbox", { name: "Message Scout" })
const attach = HtmlLocator.label("Attach files")

/** A Play on the test host, which tracks focus, for the life of the test. */
const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
	Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

describe("the composer's caret", () => {
	it("is back in the box after Send", () =>
		run(Effect.gen(function* () {
			const page = yield* HtmlPlay.make(Heard, {})
			const send = HtmlLocator.role("button", { name: "Send" })
			yield* page.type(box, "Ship it")
			// the click takes the caret to the button, and Send goes quiet once the box is empty
			yield* page.click(send)
			yield* page.expect(HtmlLocator.role("listitem")).toHaveText("Ship it")
			yield* page.expect(send).toBeDisabled()
			yield* page.expect(box).toHaveValue("")
			// the caret is in the box for what comes next
			yield* page.expect(box).toBeFocused()
			yield* page.type(box, "and this")
			yield* page.expect(box).toHaveValue("and this")
		})))

	it("stays in the box when a file is picked", () =>
		run(Effect.gen(function* () {
			const page = yield* HtmlPlay.make(Heard, {})
			yield* page.change(attach, { files: [new File(["TypeError"], "stacktrace.txt", { type: "text/plain" })] })
			yield* page.expect(Locator.text("stacktrace.txt")).toExist()
			yield* page.expect(box).toBeFocused()
		})))
})
