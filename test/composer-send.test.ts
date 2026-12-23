import { Effect, Schema, type Scope } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, Story, TestHost } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { Outcome, refused } from "../src/domain/Outcome.ts"
import { only } from "../src/Emit.ts"
import { attached, canSubmit, ComposerEvents, ComposerLogic, ComposerMessage, ComposerModel } from "../src/Composer.core.ts"
import { Composer } from "../src/Composer.ts"

// Where the app answers each send (`outcome`), the box empties the moment a message is sent and
// takes the next words at once. The words sent stay with the send, in one tagged state: on its way;
// refused and back in the box that was still empty; or refused and offered, once other words were
// written, to be put back before them. Nothing is lost, and nothing is sent twice.

const channel = { label: "Message the channel", outcome: null }
const why = "The channel is archived."

const words = "first words"
const wrote = (text: string) => ComposerMessage.UpdatedDraft({ text, caret: text.length })
const drafted = (text: string) => ComposerEvents.RequestedDraft({ text })
const send = () => ComposerMessage.SubmittedDraft()
const taken = (request: string) => ComposerMessage.SettledSubmission({ outcome: { _tag: "Accepted", request } })
const declined = (request: string, reason = why) => ComposerMessage.SettledSubmission({ outcome: refused(request, reason) })

/** The request the message on its way goes under. */
const requestOf = (model: ComposerModel): string => {
	const outgoing = model.submission?.send
	if (outgoing?._tag !== "Sending") throw new Error(`nothing is on its way: ${JSON.stringify(outgoing)}`)
	return outgoing.request
}
const stateOf = (model: ComposerModel) => model.submission?.send._tag

describe("a send the app answers", () => {
	it("empties the box at once, takes the next words, and keeps them when the send is taken", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, channel)
			s.send(wrote(words)).emitted(drafted(words))
			s.send(send())
			const request = requestOf(s.model)
			s.emitted(ComposerEvents.RequestedSend({ text: words, mode: null, queued: false, request }), drafted(""))
			expect(s.model.draft).toBe("")
			expect(stateOf(s.model)).toBe("Sending")
			// the box is open: Send queues the next message behind the one on its way
			expect(canSubmit({ ...s.model, draft: "next" }, channel)).toBe(true)
			s.send(wrote("next")).emitted(drafted("next"))
			// taken: what was typed meanwhile stays, and nothing more is said of it
			s.send(taken(request))
			expect(s.model.draft).toBe("next")
			expect(stateOf(s.model)).toBe("Idle")
			// an answer that comes again for the same send changes nothing
			s.send(taken(request))
			expect(s.model.draft).toBe("next")
			expect(s.current.emitted).toEqual([])
		}))))

	it("says which files a message on its way still needs when the attachments change", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const file = { id: "f1", name: "plan.pdf", size: 1, type: "application/pdf", preview: null }
			const s = yield* Story.make(ComposerLogic, channel)
			s.given((model) => ({ ...model, draft: words, files: [file] }))
			s.send(send())
			const request = requestOf(s.model)
			s.emitted(ComposerEvents.RequestedSend({ text: words, mode: null, files: [file], queued: false, request }), drafted(""))
			expect(attached(s.model, [])).toEqual(ComposerEvents.RequestedAttach({ names: [], files: [], added: [], retained: ["f1"] }))
			s.send(taken(request))
			expect(attached(s.model, [])).toEqual(ComposerEvents.RequestedAttach({ names: [], files: [], added: [] }))
		}))))

	it("refused with the box still empty, puts its words back with why", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, channel)
			s.send(wrote(words)).emitted(drafted(words))
			s.send(send()).emitted(
				ComposerEvents.RequestedSend({ text: words, mode: null, queued: false, request: requestOf(s.model) }),
				drafted(""),
			)
			s.send(declined(requestOf(s.model))).emitted(drafted(words))
			expect(s.model.draft).toBe(words)
			expect(s.model.submission?.send).toEqual({ _tag: "PutBack", why })
			// the words can be sent again, as a new send
			s.send(send()).emitted(
				ComposerEvents.RequestedSend({ text: words, mode: null, queued: false, request: requestOf(s.model) }),
				drafted(""),
			)
			expect(s.model.draft).toBe("")
		}))))

	it("refused with new words written, keeps both and offers the first to be put back before them", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, channel)
			s.send(wrote(words)).emitted(drafted(words))
			s.send(send()).emitted(
				ComposerEvents.RequestedSend({ text: words, mode: null, queued: false, request: requestOf(s.model) }),
				drafted(""),
			)
			s.send(wrote("next")).emitted(drafted("next"))
			s.send(declined(requestOf(s.model)))
			// the new words stay in the box; the refused ones are offered beside them, with why
			expect(s.model.draft).toBe("next")
			expect(s.model.submission?.send).toEqual({ _tag: "Offered", words, files: [], why })
			// put back: before the new ones, on a line of their own, the caret after them
			s.send(ComposerMessage.ClickedPutBack()).emitted(drafted(`${words}\nnext`))
			expect(s.model.draft).toBe(`${words}\nnext`)
			expect(s.model.caret).toBe(words.length)
			expect(stateOf(s.model)).toBe("Idle")
			// nothing is offered any more
			s.send(ComposerMessage.ClickedPutBack())
			expect(s.model.draft).toBe(`${words}\nnext`)
		}))))

	it("lets an offer go when something new is sent, and puts a refused message's files back with it", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const file = { id: "file-1", name: "notes.txt", size: 3, type: "text/plain", preview: null }
			const s = yield* Story.make(ComposerLogic, { ...channel, attachments: true })
			s.given((model) => ({ ...model, draft: "next", files: [file], submission: { nonce: "n", sequence: 3, send: { _tag: "Offered", words, files: [], why } } }))
			// sending anew lets the offer go
			s.send(send()).emitted(
				ComposerEvents.RequestedSend({ text: "next", mode: null, queued: false, files: [file], request: "n.3" }),
				drafted(""),
			)
			expect(stateOf(s.model)).toBe("Sending")
			// refused once other words were typed: offered with its file, which comes back with it
			s.send(wrote("later")).emitted(drafted("later"))
			s.send(declined("n.3"))
			expect(s.model.submission?.send).toEqual({ _tag: "Offered", words: "next", files: [file], why })
			s.send(ComposerMessage.ClickedPutBack()).emitted(drafted("next\nlater"), ComposerEvents.RequestedAttach({ names: ["notes.txt"], files: [file], added: [] }))
			expect(s.model.draft).toBe("next\nlater")
			expect(s.model.files.map((f) => f.id)).toEqual(["file-1"])
		}))))

	it("keeps nothing when the app doesn't answer sends: the message goes and the box empties", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, { label: "Message Scout" })
			s.send(wrote(words)).emitted(drafted(words))
			s.send(send()).emitted(ComposerEvents.RequestedSend({ text: words, mode: null, queued: false }), drafted(""))
			expect(s.model.draft).toBe("")
			expect(s.model.submission).toBeUndefined()
			// an answer nobody asked for changes nothing
			s.send(taken("n.0"))
			expect(s.model.draft).toBe("")
		}))))
})

describe("state kept by an earlier build", () => {
	it("decodes with nothing on its way: the send is Idle, and no mode is in force until modes arrive", () => {
		const old = {
			draft: "kept",
			mode: null,
			files: [],
			submission: { nonce: "n", sequence: 2, request: "n.1", refusal: null, accepted: "n.0" },
		}
		const model = Schema.decodeUnknownSync(ComposerModel)(old)
		expect(model.submission).toEqual({ nonce: "n", sequence: 2, send: { _tag: "Idle" } })
		// and encodes back with the send
		expect(Schema.encodeSync(ComposerModel)(model)).toMatchObject({ submission: { send: { _tag: "Idle" } } })
	})
})

describe("messages written faster than they are taken", () => {
	type Steps = Story.Steps<typeof ComposerLogic>
	type Heard = readonly [typeof ComposerEvents.Type, ...Array<typeof ComposerEvents.Type>]
	/** Writes `text` and sends it. `out` says what the app hears of a send that goes out at once; one that waits is heard as the box emptying. */
	const enter = (s: Steps, text: string, out?: (request: string) => Heard) => {
		s.send(wrote(text)).emitted(drafted(text))
		s.send(send())
		const request = requestOf(s.model)
		s.emitted(...(out === undefined ? [drafted("")] as const : out(request)))
	}
	/** What the app hears as `text` goes out of the queue: the box emptied when it was written, so only the send. */
	const going = (text: string) => (request: string): Heard => [ComposerEvents.RequestedSend({ text, mode: null, queued: false, request })]

	it("waits behind the one on its way, and each goes once, in order, once the one before is taken", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, channel)
			enter(s, "one", (request) => [going("one")(request)[0], drafted("")])
			const first = requestOf(s.model)
			// each empties the box at once and waits; nothing more is said until the first is taken
			enter(s, "two")
			enter(s, "three")
			expect(s.model.submission?.send).toMatchObject({ _tag: "Sending", request: first, queued: [{ words: "two" }, { words: "three" }] })
			// Send has nothing left to send, and is not Stop's while messages wait
			expect(canSubmit(s.model, channel)).toBe(false)
			s.send(taken(first)).emitted(...going("two")(requestOf(s.model)))
			expect(s.model.submission?.send).toMatchObject({ _tag: "Sending", queued: [{ words: "three" }] })
			s.send(taken(first))
			expect(s.current.emitted).toEqual([])
			s.send(taken(requestOf(s.model))).emitted(...going("three")(requestOf(s.model)))
			expect(s.model.submission?.send).toMatchObject({ _tag: "Sending", queued: [] })
			s.send(taken(requestOf(s.model)))
			expect(stateOf(s.model)).toBe("Idle")
			s.send(taken(first))
			expect(s.current.emitted).toEqual([])
		}))))

	it("refused first: it and all that waited behind it come back to the box, in order", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, channel)
			enter(s, "one", (request) => [going("one")(request)[0], drafted("")])
			const first = requestOf(s.model)
			enter(s, "two")
			enter(s, "three")
			s.send(declined(first)).emitted(drafted("one\n\ntwo\n\nthree"))
			expect(s.model.draft).toBe("one\n\ntwo\n\nthree")
			expect(s.model.submission?.send).toEqual({ _tag: "PutBack", why })
			// none was sent again, and the words can be sent anew, as one message
			s.send(send()).emitted(...going("one\n\ntwo\n\nthree")(requestOf(s.model)), drafted(""))
		}))))

	it("refused in the middle: the first stays sent, and the rest come back", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, channel)
			enter(s, "one", (request) => [going("one")(request)[0], drafted("")])
			const first = requestOf(s.model)
			enter(s, "two")
			enter(s, "three")
			s.send(taken(first)).emitted(...going("two")(requestOf(s.model)))
			const second = requestOf(s.model)
			s.send(declined(second)).emitted(drafted("two\n\nthree"))
			expect(s.model.draft).toBe("two\n\nthree")
		}))))

	it("refused with new words written: all of them are offered, and Put it back puts them first", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(ComposerLogic, channel)
			enter(s, "one", (request) => [going("one")(request)[0], drafted("")])
			const first = requestOf(s.model)
			enter(s, "two")
			s.send(wrote("draft")).emitted(drafted("draft"))
			s.send(declined(first))
			expect(s.model.draft).toBe("draft")
			expect(s.model.submission?.send).toEqual({ _tag: "Offered", words: "one\n\ntwo", files: [], why })
			s.send(ComposerMessage.ClickedPutBack()).emitted(drafted("one\n\ntwo\ndraft"))
		}))))

	it("keeps each message's own mode, files and words as they were sent, and says the agent is busy when it goes", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const file = { id: "file-1", name: "b.txt", size: 1, type: "text/plain", preview: null }
			const modes = [{ id: "agent", label: "Agent" }, { id: "ask", label: "Ask" }]
			const s = yield* Story.make(ComposerLogic, { ...channel, modes, attachments: true, mentionables: [{ id: "scout", name: "Scout", kind: "agent" }] })
			enter(s, "@Scout one", (request) => [
				ComposerEvents.RequestedSend({ text: "@Scout one", mode: "agent", queued: false, request, mentions: [{ id: "scout", name: "Scout", kind: "agent" }] }),
				drafted(""),
			])
			const first = requestOf(s.model)
			// the second was written in another mode, with a file
			s.send(ComposerMessage.ChangedMode({ mode: "ask" }))
			s.given((model) => ({ ...model, files: [file] }))
			s.send(wrote("two")).emitted(drafted("two"))
			s.send(send()).emitted(drafted(""))
			expect(s.model.files).toEqual([])
			// the agent is busy by the time the second goes: said then
			s.props({ ...channel, modes, attachments: true, mentionables: [{ id: "scout", name: "Scout", kind: "agent" }], busy: true })
			s.send(taken(first)).emitted(
				ComposerEvents.RequestedSend({ text: "two", mode: "ask", queued: true, mentions: [], files: [file], request: requestOf(s.model) }),
			)
			expect(s.model.submission?.send).toMatchObject({ _tag: "Sending", message: { words: "two", files: [file] } })
		}))))
})

describe("a send the app answers, in the browser", () => {
	const Asked = UiSchema.TaggedEnum({
		Sent: { request: Schema.String, text: Schema.String },
		Answered: { refusal: Schema.NullOr(Schema.String) },
	})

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
					props: { label: "Message the channel", outcome: model.outcome },
					onEmit: only({
						RequestedSend: ({ request, text }) => (request === undefined ? undefined : Asked.Sent({ request, text })),
					}),
				}),
				h.button.attrs({ type: "button" }).on("click", Asked.Answered({ refusal: null })).children("Answer: taken"),
				h.button.attrs({ type: "button" }).on("click", Asked.Answered({ refusal: why })).children("Answer: refused"),
				h.ol.attrs({ "aria-label": "Got" }).children(...model.got.map((text, i) => h.li.key(String(i)).children(text))),
			),
	})

	const box = HtmlLocator.role("textbox", { name: "Message the channel" })
	const sendButton = HtmlLocator.role("button", { name: "Send" })
	const take = HtmlLocator.role("button", { name: "Answer: taken" })
	const refuse = HtmlLocator.role("button", { name: "Answer: refused" })
	const sending = Locator.text("Sending…")

	const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
		Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(TestHost.layer())))

	it("is empty and open the moment a message is sent, and says the send is on its way beside Send", () =>
		run(Effect.gen(function* () {
			const page = yield* HtmlPlay.make(Stage, {})
			yield* page.type(box, words)
			yield* page.keydown(box, "Enter")
			yield* page.expect(box).toHaveValue("")
			// not read-only: the next words go in at once
			yield* page.type(box, "next")
			yield* page.expect(box).toHaveValue("next")
			// the send is said beside Send, in Send's own row, which is there before and after
			yield* page.expect(sending).toExist()
			// its words show once, where the app puts them, and not again above the box
			yield* page.expect(Locator.inside(HtmlLocator.role("form", { name: "Message the channel" }), Locator.text(words))).toBeAbsent()
			yield* page.expect(sendButton).toBeDisabled(false)
			yield* page.click(take)
			yield* page.expect(sending).toBeAbsent()
			yield* page.expect(box).toHaveValue("next")
			yield* page.expect(HtmlLocator.role("listitem")).toHaveText(words)
		})))

	/** The sends the place got, in order. */
	const got = <Model, Msg, Events>(page: HtmlPlay.HtmlPlay<Model, Msg, Events>) =>
		page.root.all(HtmlLocator.role("listitem")).map((node) => Locator.textOf(node))

	/** Writes `words` in the box and presses Enter. */
	const enter = <Model, Msg, Events>(page: HtmlPlay.HtmlPlay<Model, Msg, Events>, text: string) =>
		Effect.gen(function* () {
			yield* page.type(box, text)
			yield* page.keydown(box, "Enter")
		})

	it("shows those waiting behind the one on its way, and sends each once, in order", () =>
		run(Effect.gen(function* () {
			const page = yield* HtmlPlay.make(Stage, {})
			const waiting = Locator.text("Waiting to send")
			yield* enter(page, "one")
			yield* enter(page, "two")
			yield* enter(page, "three")
			yield* page.expect(box).toHaveValue("")
			expect(got(page)).toEqual(["one"])
			// two and three wait here, in the order they will go
			yield* page.expect(waiting).toHaveCount(2)
			yield* page.expect(sending).toExist()
			yield* page.click(take)
			expect(got(page)).toEqual(["one", "two"])
			yield* page.expect(waiting).toHaveCount(1)
			yield* page.click(take)
			expect(got(page)).toEqual(["one", "two", "three"])
			yield* page.expect(waiting).toHaveCount(0)
			// nothing was sent twice
			yield* page.click(take)
			expect(got(page)).toEqual(["one", "two", "three"])
			yield* page.expect(sending).toBeAbsent()
			yield* page.expect(box).toHaveValue("")
		})))

	it("refused first: all of them come back to the empty box, in order, and none is sent again", () =>
		run(Effect.gen(function* () {
			const page = yield* HtmlPlay.make(Stage, {})
			yield* enter(page, "one")
			yield* enter(page, "two")
			yield* enter(page, "three")
			yield* page.click(refuse)
			yield* page.expect(box).toHaveValue("one\n\ntwo\n\nthree")
			yield* page.expect(HtmlLocator.role("alert")).toHaveText(why)
			yield* page.expect(sending).toBeAbsent()
			yield* page.expect(Locator.text("Waiting to send")).toHaveCount(0)
			expect(got(page)).toEqual(["one"])
		})))

	it("refused with the box still empty, shows why under the words it put back", () =>
		run(Effect.gen(function* () {
			const page = yield* HtmlPlay.make(Stage, {})
			yield* page.type(box, words)
			yield* page.keydown(box, "Enter")
			yield* page.click(refuse)
			yield* page.expect(box).toHaveValue(words)
			yield* page.expect(HtmlLocator.role("alert")).toHaveText(why)
			yield* page.expect(sending).toBeAbsent()
		})))

	it("refused with new words written, offers the first with Put it back, which puts them first", () =>
		run(Effect.gen(function* () {
			const page = yield* HtmlPlay.make(Stage, {})
			const putBack = HtmlLocator.role("button", { name: "Put it back" })
			yield* page.type(box, words)
			yield* page.keydown(box, "Enter")
			yield* page.type(box, "next")
			yield* page.click(refuse)
			yield* page.expect(box).toHaveValue("next")
			yield* page.expect(HtmlLocator.role("alert")).toHaveText(why)
			yield* page.expect(Locator.text(words)).toExist()
			yield* page.click(putBack)
			// nothing is lost: the first words come back before the new ones, the caret after them
			yield* page.expect(box).toHaveValue(`${words}\nnext`)
			yield* page.expect(putBack).toBeAbsent()
			yield* page.expect(HtmlLocator.role("alert")).toBeAbsent()
			yield* page.expect(box).toBeFocused()
		})))
})
