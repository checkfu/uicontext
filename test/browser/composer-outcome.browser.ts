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

it.each(["light", "dark"] as const)("retains a refused draft and ignores a stale acknowledgement in %s", async (scheme) => {
	const mounted = mount(Host, { tracked: true, scheme })
	dispose = mounted.dispose
	const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	const send = await find<HTMLButtonElement>(mounted.root, 'button[type="submit"]')
	const attachments = await find<HTMLInputElement>(mounted.root, 'input[type="file"]')
	const output = await find<HTMLOutputElement>(mounted.root, "output")
	const draft = "Review the current changes.  "
	await page.getByLabelText("Attach files").upload(new File(["draft"], "notes.txt", { type: "text/plain" }))
	await userEvent.fill(input, draft)
	await userEvent.keyboard("{Enter}")
	await until(() => output.dataset["sends"] === "1", "the host receives one submission")
	expect(input.value).toBe(draft)
	expect(document.activeElement).toBe(input)
	expect(output.textContent).toBe(draft.trim())
	expect(output.dataset["queued"]).toBe("true")
	const first = output.dataset["request"]
	expect(first).toBeDefined()
	await until(() => input.readOnly && send.getAttribute("aria-disabled") === "true", "the pending draft cannot be resubmitted")
	expect((await find(mounted.root, "[role=status]:not(:empty)")).textContent).toBe("Queuing…")
	await userEvent.keyboard("{Enter}")
	send.click()
	;(await find(mounted.root, "#refuse")).click()
	const failure = await find(mounted.root, 'form [role="alert"]')
	expect(failure.textContent).toBe("The session is full. Edit your message or try again.")
	expect(output.dataset["sends"]).toBe("1")
	expect(input.readOnly).toBe(false)
	expect(input.value).toBe(draft)
	expect(attachments.files?.item(0)?.name).toBe("notes.txt")
	expect(document.activeElement).toBe(input)
	await userEvent.fill(input, "Review only the current changes.")
	await userEvent.click(send)
	await until(() => output.dataset["sends"] === "2" && input.readOnly, "the edited message is retried")
	expect(output.dataset["request"]).not.toBe(first)
	;(await find(mounted.root, "#acknowledge-previous")).click()
	expect(input.value).toBe("Review only the current changes.")
	expect(input.readOnly).toBe(true)
	;(await find(mounted.root, "#accept")).click()
	await until(() => input.value === "" && !input.readOnly, "the matching receipt clears the draft")
	const cleared = await find<HTMLInputElement>(mounted.root, 'input[type="file"]')
	expect(cleared.files?.length).toBe(0)
	expect(input.isConnected).toBe(true)
	expect(send.isConnected).toBe(true)
	expect(output.dataset["sends"]).toBe("2")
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
})
