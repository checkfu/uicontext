import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { expect, it } from "vitest"
import { page, userEvent } from "vitest/browser"
import type { Actor } from "../../src/domain/Actor.ts"
import { Composer } from "../../src/Composer.ts"
import { ConversationViewport } from "../../src/ConversationViewport.ts"
import { Stream } from "../../src/Stream.ts"
import { Conversation } from "../../src/Conversation.ts"
import { sx } from "../../src/Sx.ts"
import { scheme } from "../../src/themes.stylex.ts"
import { mount, until } from "./harness.ts"

const Message = UiSchema.TaggedEnum({ Grew: {}, Sent: { text: Schema.String } })
const assistant: Actor = { id: "agent", name: "Assistant", kind: "agent" }

const Host = Html.component({
	name: "ConversationViewportHost",
	props: Schema.Struct({ appearance: Schema.Literals(["light", "dark"]) }),
	model: Schema.Struct({ messages: Schema.Array(Schema.String), lines: Schema.Number }),
	message: Message,
}).make({
	init: () => ({
		messages: Array.from({ length: 8 }, (_, index) => `Earlier reply ${index + 1}`),
		lines: 1,
	}),
	update: {
		Grew: ($) => $.evolve({ lines: (lines) => lines + 4 }),
		Sent: ($, { text }) => $.evolve({ messages: (messages) => [...messages, text] }),
	},
	view: (h, model) => h.div.attrs(sx(scheme[h.props.appearance])).children(
		ConversationViewport(h, {
			key: "history",
			props: { label: "Conversation history", maxHeight: 240 },
			slots: { content: Conversation(h, {
				label: "Messages",
				// replies ten minutes apart, so each opens its own group with a header
				messages: model.messages.map((text, index) => ({ id: String(index), actor: assistant, at: `2026-03-12T${String(9 + Math.floor(index / 6)).padStart(2, "0")}:${String((index % 6) * 10).padStart(2, "0")}:00`, body: text })),
				pending: { actor: assistant, children: [Stream(h, {
					status: "streaming",
					text: Array.from({ length: model.lines }, (_, index) => `Streaming line ${index + 1}`).join("\n\n"),
				})] },
			}) },
		}),
		Composer(h, {
			key: "composer", props: { label: "Write a reply" },
			onEmit: (event) => event._tag === "RequestedSend" ? Message.Sent({ text: event.text }) : undefined,
		}),
		h.button.attr("type", "button").on("click", Message.Grew()).children("Grow stream"),
	),
})

it.each(["light", "dark"] as const)("follows new content and preserves native history reading in %s", async (appearance) => {
	const { dispose } = mount(Host, { appearance })
	try {
		const region = page.getByRole("region", { name: "Conversation history" })
		await expect.element(region).toBeVisible()
		const viewport = region.element() as HTMLElement
		const transcript = region.getByRole("list", { name: "Messages" })
		const firstRow = transcript.getByText("Earlier reply 1", { exact: true }).element()
		const input = page.getByRole("textbox", { name: "Write a reply" })
		const grow = page.getByRole("button", { name: "Grow stream" })
		const jump = page.getByRole("button", { name: "Jump to latest" })
		const remaining = () => viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop

		await until(() => viewport.scrollTop > 200 && remaining() <= 2, "initial latest message")
		await expect.element(jump).not.toBeInTheDocument()
		await grow.click()
		await expect.element(transcript.getByText("Streaming line 5", { exact: true })).toBeVisible()
		await until(() => remaining() <= 2, "follow the taller pending reply")
		await expect.element(grow).toHaveFocus()

		viewport.focus({ preventScroll: true })
		await userEvent.keyboard("{Home}")
		await until(() => viewport.scrollTop <= 2, "native Home goes to the beginning")
		await expect.element(region).toHaveFocus()
		await expect.element(jump).toBeVisible()
		const reading = viewport.scrollTop

		await input.fill("An incoming reply")
		await userEvent.keyboard("{Enter}")
		await expect.element(transcript.getByText("An incoming reply", { exact: true })).toBeVisible()
		await grow.click()
		await expect.element(transcript.getByText("Streaming line 9", { exact: true })).toBeVisible()
		expect(viewport.scrollTop).toBe(reading)
		expect(transcript.getByText("Earlier reply 1", { exact: true }).element()).toBe(firstRow)
		expect(region.element()).toBe(viewport)

		viewport.focus({ preventScroll: true })
		await userEvent.tab()
		await expect.element(jump).toHaveFocus()
		await userEvent.keyboard("{Enter}")
		await until(() => remaining() <= 2, "return to the latest reply")
		await expect.element(jump).not.toBeInTheDocument()
		await expect.element(region).toHaveFocus()

		await userEvent.keyboard("{Home}")
		await expect.element(jump).toBeVisible()
		await userEvent.keyboard("{End}")
		await until(() => remaining() <= 2, "native End resumes following")
		await expect.element(jump).not.toBeInTheDocument()
	} finally {
		await dispose()
	}
})

// Sizes in pixels, so no font decides the answer: rows above, then the unread line and what follows.
const Opening = Html.component({
	name: "ConversationViewportOpening",
	props: Schema.Struct({ after: Schema.Number }),
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { Grew: ($) => $, Sent: ($) => $ },
	view: (h) => ConversationViewport(h, {
		key: "opening",
		props: { label: "Opening", maxHeight: 200, unread: "opening-unread" },
		slots: { content: h.div.children(
			h.div.attrs({ "data-anchor": "", style: "height: 100px" }),
			h.div.attrs({ id: "opening-unread", "data-anchor": "", style: `height: ${h.props.after}px` }),
		) },
	}),
})

it.each([
	// the line still shows whole at the bottom: only the room above it would be lost
	{ after: 200, opens: 100 },
	// more unread than fits: it opens on the line, with room above it
	{ after: 220, opens: 88 },
])("opens on the unread line only when the bottom would hide it ($after px unread)", async ({ after, opens }) => {
	const { dispose } = mount(Opening, { after })
	try {
		const region = page.getByRole("region", { name: "Opening" })
		await expect.element(region).toBeVisible()
		const viewport = region.element() as HTMLElement
		await until(() => viewport.scrollTop > 0, "the opening position")
		expect(viewport.scrollTop).toBe(opens)
	} finally {
		await dispose()
	}
})

// older messages arrive above when the top is reached; a script, Find in page or a screen reader
// moves the view with no wheel or key, and the place still holds
const OlderMessage = UiSchema.TaggedEnum({ ReachedStart: {} })
const OlderHost = Html.component({
	name: "ConversationViewportOlderHost",
	model: Schema.Struct({ from: Schema.Number }),
	message: OlderMessage,
}).make({
	init: () => ({ from: 40 }),
	update: { ReachedStart: ($) => ($.model.from === 0 ? $.model : $.evolve({ from: (n) => Math.max(0, n - 20) })) },
	view: (h, model) => ConversationViewport(h, {
		key: "older",
		props: { label: "Older history", maxHeight: 240 },
		onEmit: {
			ReachedStart: () => OlderMessage.ReachedStart(),
			ReachedEnd: () => undefined,
			RequestedLatest: () => undefined,
			Following: () => undefined,
		},
		slots: { content: h.div.children(...Array.from({ length: 60 - model.from }, (_, i) =>
			h.p.key(`m${model.from + i}`).attrs({ "data-anchor": "", style: "margin: 0; height: 40px" }).children(`Message ${model.from + i}`))) },
	}),
})

it("keeps the reader's place when older messages load above a jump to the top", async () => {
	const { dispose } = mount(OlderHost, {})
	try {
		const region = page.getByRole("region", { name: "Older history" })
		await expect.element(region).toBeVisible()
		const viewport = region.element() as HTMLElement
		await until(() => viewport.scrollTop > 0, "opens at the newest")
		const first = viewport.querySelector("[data-anchor]") as HTMLElement
		viewport.scrollTop = 0
		await until(() => viewport.querySelectorAll("[data-anchor]").length > 20, "older messages")
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
		const offset = first.getBoundingClientRect().top - viewport.getBoundingClientRect().top
		expect(Math.abs(offset)).toBeLessThan(40)
		expect(viewport.scrollTop).toBeLessThan(viewport.scrollHeight - viewport.clientHeight - 100)
	} finally {
		dispose()
	}
})
