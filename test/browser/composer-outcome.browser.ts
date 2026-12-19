import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import { Outcome } from "../../src/domain/Outcome.ts"
import { Composer } from "../../src/Composer.ts"
import { find, mount, until } from "./harness.ts"

const Message = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, queued: Schema.Boolean, request: Schema.optional(Schema.String) },
	Refused: {},
	Accepted: {},
	AcknowledgedPrevious: {},
})

const Host = Html.component({
	name: "ComposerOutcomeHost",
	props: Schema.Struct({ tracked: Schema.Boolean, scheme: Schema.Literals(["light", "dark"]) }),
	model: Schema.Struct({
		text: Schema.String,
		sends: Schema.Number,
		queued: Schema.Boolean,
		request: Schema.NullOr(Schema.String),
		previous: Schema.NullOr(Schema.String),
		outcome: Schema.NullOr(Outcome),
	}),
	message: Message,
}).make({
	init: () => ({ text: "", sends: 0, queued: false, request: null, previous: null, outcome: null }),
	update: {
		Sent: ($, { text, queued, request }) =>
			$.evolve({ text, queued, sends: $.model.sends + 1, request: request ?? null, previous: $.model.request }),
		Refused: ($) => $.model.request === null
			? $.model
			: $.evolve({ outcome: { _tag: "Refused", request: $.model.request, reason: "The session is full. Edit your message or try again." } }),
		Accepted: ($) => $.model.request === null
			? $.model
			: $.evolve({ outcome: { _tag: "Accepted", request: $.model.request } }),
		AcknowledgedPrevious: ($) => $.model.previous === null
			? $.model
			: $.evolve({ outcome: { _tag: "Accepted", request: $.model.previous } }),
	},
	view: (h, model) =>
		h.div.attr("style", `color-scheme: ${h.props.scheme}`).children(
			Composer(h, {
				props: {
					label: "Message the agent",
					busy: true,
					attachments: h.props.tracked,
					outcome: h.props.tracked ? model.outcome : undefined,
				},
				onEmit: {
					RequestedSend: ({ text, queued, request }) => Message.Sent({ text, queued, request }),
					RequestedAttach: () => undefined,
					RequestedRetryUpload: () => undefined,
					RequestedStop: () => undefined,
					RequestedSchedule: () => undefined, RequestedPickShortcut: () => undefined, RequestedRemoveQuote: () => undefined, RequestedConfirm: () => undefined, RequestedEditLast: () => undefined,
					RequestedDraft: () => undefined,
				},
			}),
			h.output.attrs({
				"data-request": model.request ?? undefined,
				"data-sends": model.sends.toString(),
				"data-queued": String(model.queued),
			}).children(model.text),
			h.button.attrs({ type: "button", id: "refuse" }).on("click", Message.Refused()),
			h.button.attrs({ type: "button", id: "accept" }).on("click", Message.Accepted()),
			h.button.attrs({ type: "button", id: "acknowledge-previous" }).on("click", Message.AcknowledgedPrevious()),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

/** What the composer's status line says ("" while it says nothing). */
const status = (root: HTMLElement) => root.querySelector("[role=status]:not(:empty)")?.textContent ?? ""

it.each(["light", "dark"] as const)("empties at once where sends are answered, offers a refused draft back, and ignores a stale acknowledgement in %s", async (scheme) => {
	const mounted = mount(Host, { tracked: true, scheme })
	dispose = mounted.dispose
	const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	const send = await find<HTMLButtonElement>(mounted.root, 'button[type="submit"]')
	const output = await find<HTMLOutputElement>(mounted.root, "output")
	const draft = "Review the current changes."
	// a picked file leaves the caret in the box, as the next keys are still the message's
	await page.getByLabelText("Attach files").upload(new File(["draft"], "notes.txt", { type: "text/plain" }))
	await find(mounted.root, 'li[title="notes.txt"]')
	expect(document.activeElement).toBe(input)
	await userEvent.fill(input, draft)
	await userEvent.keyboard("{Enter}")
	await until(() => output.dataset["sends"] === "1", "the host receives the submission")
	// the box is empty and open the moment the message is sent, with the caret in it, and says it is queued
	expect(input.value).toBe("")
	expect(input.readOnly).toBe(false)
	expect(document.activeElement).toBe(input)
	expect(output.textContent).toBe(draft)
	expect(output.dataset["queued"]).toBe("true")
	const first = output.dataset["request"]
	expect(first).toBeDefined()
	await until(() => mounted.root.querySelector("[role=status]:not(:empty)")?.textContent === "Queuing…", "it says the message is queued")
	await userEvent.fill(input, "Second thought")
	;(await find(mounted.root, "#refuse")).click()
	// refused with new words written: the new words stay, and the refused ones are offered back, with why
	const failure = await find(mounted.root, 'form [role="alert"]')
	expect(failure.textContent).toBe("The session is full. Edit your message or try again.")
	expect(output.dataset["sends"]).toBe("1")
	expect(input.value).toBe("Second thought")
	expect(status(mounted.root)).not.toBe("Queuing…")
	const putBack = [...mounted.root.querySelectorAll<HTMLButtonElement>("form button")].find((button) => button.textContent === "Put it back")
	expect(putBack).toBeDefined()
	putBack?.click()
	// nothing is lost: the refused words (and their file) come back before the new ones
	await until(() => input.value === `${draft}\nSecond thought`, "the refused words come back first")
	await find(mounted.root, 'li[title="notes.txt"]')
	expect(document.activeElement).toBe(input)
	expect(mounted.root.querySelector('form [role="alert"]')).toBeNull()
	await userEvent.click(send)
	await until(() => output.dataset["sends"] === "2", "the edited message is retried")
	expect(output.dataset["request"]).not.toBe(first)
	expect(input.value).toBe("")
	expect(document.activeElement).toBe(input)
	await userEvent.fill(input, "Typed meanwhile")
	// the answer to the first send arrives late: it is not the answer to this one
	;(await find(mounted.root, "#acknowledge-previous")).click()
	expect(input.value).toBe("Typed meanwhile")
	await until(() => status(mounted.root) === "Queuing…", "the retry is still on its way")
	;(await find(mounted.root, "#accept")).click()
	// the matching receipt settles the send; what was typed meanwhile stays
	await until(() => input.value === "Typed meanwhile" && status(mounted.root) !== "Queuing…", "the matching receipt settles the send")
	expect(output.dataset["sends"]).toBe("2")
	expect(input.isConnected).toBe(true)
	expect(send.isConnected).toBe(true)
})

it("keeps immediate submission and native multiline input when the app omits tracking", async () => {
	const mounted = mount(Host, { tracked: false, scheme: "light" })
	dispose = mounted.dispose
	const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	const output = await find<HTMLOutputElement>(mounted.root, "output")
	await userEvent.fill(input, "Line one")
	await userEvent.keyboard("{Shift>}{Enter}{/Shift}Line two")
	await until(() => input.value === "Line one\nLine two", "Shift+Enter enters a line break")
	expect(output.dataset["sends"]).toBe("0")
	await userEvent.keyboard("{Enter}")
	await until(() => output.dataset["sends"] === "1" && input.value === "", "Enter submits and clears immediately")
	expect(output.dataset["request"]).toBeUndefined()
	expect(output.textContent).toBe("Line one\nLine two")
	// sent by a click on Send, which goes quiet with the box empty: the caret is back in the box
	await userEvent.fill(input, "By the button")
	await userEvent.click(await find(mounted.root, 'button[type="submit"]'))
	await until(() => output.dataset["sends"] === "2" && input.value === "", "Send submits and clears immediately")
	expect(document.activeElement).toBe(input)
	await userEvent.keyboard("typed after Send")
	expect(input.value).toBe("typed after Send")
})
