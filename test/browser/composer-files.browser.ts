import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Composer } from "../../src/Composer.ts"
import { find, mount, until } from "./harness.ts"

// The Composer in a real browser: pasted, dropped and picked files reach the app as `File`s and
// are named again by `Sent`; a slash command is picked from the keyboard; Enter while an IME is
// composing doesn't send; Escape in an empty field stops a running agent.

const Message = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, files: Schema.Array(Schema.String), command: Schema.NullOr(Schema.String) },
	Attached: { added: Schema.Array(Schema.String) },
	Stopped: {},
})

const Host = Html.component({
	name: "ComposerFilesHost",
	model: Schema.Struct({
		sent: Schema.Array(Schema.String),
		added: Schema.Array(Schema.String),
		stops: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({ sent: [], added: [], stops: 0 }),
	update: {
		Sent: ($, { text, files, command }) => $.evolve({ sent: (all) => [...all, `${command ?? "-"}|${text}|${files.join(",")}`] }),
		Attached: ($, { added }) => $.evolve({ added: (all) => [...all, ...added] }),
		Stopped: ($) => $.evolve({ stops: (n) => n + 1 }),
	},
	view: (h, model) =>
		h.div.children(
			Composer(h, {
				props: {
					label: "Message Forge",
					attachments: true,
					running: true,
					commands: [
						{ name: "test", description: "Run the test suite" },
						{ name: "review", description: "Review the open diff" },
					],
				},
				onEmit: {
					RequestedSend: ({ text, files, command }) =>
						Message.Sent({ text, files: (files ?? []).map((f) => f.name), command: command ?? null }),
					RequestedAttach: ({ added }) => Message.Attached({ added: (added ?? []).map((a) => `${a.file.name}:${a.file.size}`) }),
					RequestedRetryUpload: () => undefined,
					RequestedStop: () => Message.Stopped(), RequestedSchedule: () => undefined, RequestedPickShortcut: () => undefined, RequestedRemoveQuote: () => undefined, RequestedConfirm: () => undefined, RequestedEditLast: () => undefined, RequestedDraft: () => undefined,
				},
			}),
			h.output.attrs({ "data-sent": model.sent.join("\n"), "data-added": model.added.join(","), "data-stops": String(model.stops) }),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const setup = async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const field = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	const output = await find<HTMLOutputElement>(mounted.root, "output")
	return { root: mounted.root, field, output }
}

it("hands pasted and dropped files to the app, and names them when the message is sent", async () => {
	const { field, output } = await setup()
	field.focus()
	const pasted = new DataTransfer()
	pasted.items.add(new File(["TypeError: total is undefined"], "stacktrace.txt", { type: "text/plain" }))
	field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: pasted, bubbles: true, cancelable: true }))
	await until(() => output.dataset["added"] === "stacktrace.txt:29", "the pasted file reaches the app")
	const dropped = new DataTransfer()
	dropped.items.add(new File(["{}"], "invoice.json", { type: "application/json" }))
	const form = field.closest("form") ?? field
	for (const type of ["dragenter", "dragover", "drop"]) {
		form.dispatchEvent(new DragEvent(type, { dataTransfer: dropped, bubbles: true, cancelable: true }))
	}
	await until(() => output.dataset["added"] === "stacktrace.txt:29,invoice.json:2", "the dropped file joins it")
	await userEvent.type(field, "Why does checkout fail?")
	await userEvent.keyboard("{Enter}")
	await until(() => (output.dataset["sent"] ?? "") !== "", "the message is sent")
	expect(output.dataset["sent"]).toBe("-|Why does checkout fail?|stacktrace.txt,invoice.json")
})

it("picks a slash command from the keyboard, and Enter while composing with an IME doesn't send", async () => {
	const { field, output } = await setup()
	await userEvent.type(field, "/re")
	await until(() => document.querySelector('[role="option"]')?.textContent?.includes("review") === true, "the commands show")
	await userEvent.keyboard("{Enter}")
	await until(() => field.value === "/review ", "the command fills in")
	await userEvent.type(field, "the tax change")
	field.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }))
	field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, isComposing: true }))
	field.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "" }))
	// the Enter that ends a composition sends nothing: one more letter, then Enter, sends it all as one
	await userEvent.keyboard("s{Enter}")
	await until(() => output.dataset["sent"] === "review|/review the tax changes|", "the command is sent")
})

it("stops a running agent with Escape in an empty field", async () => {
	const { field, output } = await setup()
	field.focus()
	await userEvent.keyboard("{Escape}")
	await until(() => output.dataset["stops"] === "1", "Escape asks to stop")
})

it("shows a file tile in place of an image preview that can't be drawn", async () => {
	const { root, field } = await setup()
	field.focus()
	const pasted = new DataTransfer()
	pasted.items.add(new File(["not really a png"], "broken.png", { type: "image/png" }))
	field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: pasted, bubbles: true, cancelable: true }))
	const card = await find(root, 'li[title="broken.png"]')
	await until(() => card.querySelector("img") === null, "the broken thumbnail gives way")
	expect(card.textContent).toContain("PNG")
	expect(card.textContent).toContain("broken.png")
})
