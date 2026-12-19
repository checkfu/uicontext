import { Effect, Schema, type Scope } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, Story, TestHost } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { Outcome, refused } from "../src/domain/Outcome.ts"
import { only } from "../src/Emit.ts"
import { ComposerEvents, ComposerLogic, ComposerMessage, type ComposerModel } from "../src/Composer.core.ts"
import { Composer } from "../src/Composer.ts"

// With `keepsSending`, a message sent while the browser is offline waits, and goes by itself, once,
// when the browser is back: nothing reaches the app until then. Without the option a send goes out
// whatever the connection is.

const offline = { label: "Message the channel", outcome: null, keepsSending: true }
const words = "quokka"
const wrote = (text: string) => ComposerMessage.UpdatedDraft({ text, caret: text.length })
const drafted = (text: string) => ComposerEvents.RequestedDraft({ text })
const send = () => ComposerMessage.SubmittedDraft()
const requestOf = (model: ComposerModel): string => {
	const outgoing = model.submission?.send
	if (outgoing?._tag !== "Sending") throw new Error(`nothing is on its way: ${JSON.stringify(outgoing)}`)
	return outgoing.request
}
const stateOf = (model: ComposerModel) => model.submission?.send

describe("a send written while the browser is offline", () => {
	it("waits, and goes once the browser is back; those sent after it wait behind it", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, offline)
			s.send(ComposerMessage.ChangedConnection({ online: false }))
			s.send(wrote(words)).emitted(drafted(words))
			// nothing is said to the app: the box empties all the same
			s.send(send()).emitted(drafted(""))
			expect(stateOf(s.model)).toMatchObject({ _tag: "Waiting", message: { words }, queued: [] })
			// a second waits behind the first
			s.send(wrote("pangolin")).emitted(drafted("pangolin"))
			s.send(send()).emitted(drafted(""))
			expect(stateOf(s.model)).toMatchObject({ _tag: "Waiting", queued: [{ words: "pangolin" }] })
			// still offline: nothing goes
			s.send(ComposerMessage.ChangedConnection({ online: false }))
			expect(s.current.emitted).toEqual([])
			// back: the first goes, once, and the second still waits for its answer
			s.send(ComposerMessage.ChangedConnection({ online: true })).emitted(
				ComposerEvents.RequestedSend({ text: words, mode: null, queued: false, request: requestOf(s.model) }),
			)
			expect(stateOf(s.model)).toMatchObject({ _tag: "Sending", queued: [{ words: "pangolin" }] })
			s.send(ComposerMessage.ChangedConnection({ online: true }))
			expect(s.current.emitted).toEqual([])
			s.send(ComposerMessage.SettledSubmission({ outcome: { _tag: "Accepted", request: requestOf(s.model) } })).emitted(
				ComposerEvents.RequestedSend({ text: "pangolin", mode: null, queued: false, request: requestOf(s.model) }),
			)
			// offline again while it is refused: what's put back or offered is as online
			s.send(ComposerMessage.ChangedConnection({ online: false }))
			s.send(ComposerMessage.SettledSubmission({ outcome: refused(requestOf(s.model), "The channel is archived.") })).emitted(drafted("pangolin"))
			expect(s.model.draft).toBe("pangolin")
			expect(stateOf(s.model)).toEqual({ _tag: "PutBack", why: "The channel is archived." })
		}))))

	it("goes out at once without `keepsSending`, offline or not", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, { label: "Message the channel", outcome: null })
			s.send(ComposerMessage.ChangedConnection({ online: false }))
			s.send(wrote(words)).emitted(drafted(words))
			s.send(send()).emitted(
				ComposerEvents.RequestedSend({ text: words, mode: null, queued: false, request: requestOf(s.model) }),
				drafted(""),
			)
			expect(stateOf(s.model)).toMatchObject({ _tag: "Sending" })
		}))))
})

describe("a send written while the browser is offline, in the browser", () => {
	const Asked = UiSchema.TaggedEnum({ Sent: { request: Schema.String, text: Schema.String }, Answered: { refusal: Schema.NullOr(Schema.String) } })

	/** A place that answers each send when the test presses an answer, and lists what it got. */
	const Stage = Html.component({
		name: "Stage",
		model: Schema.Struct({ request: Schema.NullOr(Schema.String), outcome: Schema.NullOr(Outcome), got: Schema.Array(Schema.String) }),
		message: Asked,
	}).make({
		init: () => ({ request: null, outcome: null, got: [] }),
		update: {
			Sent: ($, { request, text }) => $.evolve({ request, got: (all) => [...all, text], outcome: { _tag: "Pending", request } }),
			Answered: ($, { refusal }) => $.model.request === null
				? $.model
				: $.evolve({ outcome: refusal === null ? { _tag: "Accepted", request: $.model.request } : refused($.model.request, refusal) }),
		},
		view: (h, model) =>
			h.div.children(
				Composer(h, {
					props: { label: "Message the channel", outcome: model.outcome, keepsSending: true },
					onEmit: only({
						RequestedSend: ({ request, text }) => (request === undefined ? undefined : Asked.Sent({ request, text })),
					}),
				}),
				h.button.attrs({ type: "button" }).on("click", Asked.Answered({ refusal: null })).children("Answer: taken"),
				h.ol.attrs({ "aria-label": "Got" }).children(...model.got.map((text, i) => h.li.key(String(i)).children(text))),
			),
	})
	const box = HtmlLocator.role("textbox", { name: "Message the channel" })
	const got = <Model, Msg, Events>(page: HtmlPlay.HtmlPlay<Model, Msg, Events>) =>
		page.root.all(HtmlLocator.role("listitem")).map((node) => Locator.textOf(node))
	const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
		Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

	it("emits nothing until the connection returns, then goes by itself, once", () =>
		run(Effect.gen(function* () {
			const page = yield* HtmlPlay.make(Stage, {})
			yield* TestHost.setOnline(false)
			yield* page.type(box, words)
			yield* page.keydown(box, "Enter")
			yield* page.expect(box).toHaveValue("")
			// nothing went: the words are shown as waiting, beside Send
			expect(got(page)).toEqual([])
			yield* page.expect(Locator.text("Waiting to send")).toExist()
			yield* page.expect(HtmlLocator.role("alert")).toBeAbsent()
			// the browser is back: no second Enter, and it goes once
			yield* TestHost.setOnline(true)
			yield* page.expect(HtmlLocator.role("listitem")).toHaveText(words)
			expect(got(page)).toEqual([words])
			yield* page.expect(Locator.text("Waiting to send")).toBeAbsent()
			yield* page.click(HtmlLocator.role("button", { name: "Answer: taken" }))
			expect(got(page)).toEqual([words])
		})))
})
