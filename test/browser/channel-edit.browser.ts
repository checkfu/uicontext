import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import type { Actor } from "../../src/domain/Actor.ts"
import { Channel, ChannelMessage } from "../../src/Channel.ts"
import { find, mount, until } from "./harness.ts"

// Channel in a real browser: the "New" line sits before the first unread message, editing your own
// message saves with Enter and discards with Escape, and focus goes back to its Edit button.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const ben: Actor = { id: "ben", name: "Ben Okafor", kind: "person" }

const Message = UiSchema.TaggedEnum({
	EditedMessage: { message: Schema.String, body: Schema.String },
	DeletedMessage: { message: Schema.String },
	PinnedMessage: { message: Schema.String, on: Schema.Boolean },
})

const Host = Html.component({
	name: "ChannelEditHost",
	props: Schema.Struct({ canDelete: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ messages: Schema.Array(ChannelMessage), edits: Schema.Number }),
	message: Message,
}).make({
	init: () => ({
		edits: 0,
		messages: [
			{ id: "c1", actor: ada, at: "2026-12-01T09:00:00Z", body: "Can someone look at the checkout errors?" },
			{ id: "c2", actor: ben, at: "2026-12-01T09:05:00Z", body: "On it." },
			{ id: "c3", actor: ben, at: "2026-12-01T09:20:00Z", body: "Found it: the retry runs twice." },
		],
	}),
	update: {
		EditedMessage: ($, { message, body }) =>
			$.evolve({ messages: (all) => all.map((m) => (m.id === message ? { ...m, body, edited: true } : m)), edits: (n) => n + 1 }),
		DeletedMessage: ($, { message }) => $.evolve({ messages: (all) => all.filter((m) => m.id !== message) }),
		PinnedMessage: ($, { message, on }) => $.evolve({ messages: (all) => all.map((m) => (m.id === message ? { ...m, pinned: on } : m)) }),
	},
	view: (h, model) =>
		h.div.children(
			Channel(h, {
				props: {
					label: "#payments",
					agentId: "channel-edit-test",
					messages: model.messages,
					me: ada.id,
					lastRead: "c1",
					now: "2026-12-01T12:00:00Z",
					timeZone: "UTC",
					can: h.props.canDelete === true ? ["react", "reply", "edit", "delete", "pin"] : ["react", "reply", "edit"],
				},
				onEmit: {
					RequestedEdit: ({ message, body }) => Message.EditedMessage({ message, body }),
					FinishedEditRequest: () => undefined,
					RequestedReaction: () => undefined,
					RequestedOpenThread: () => undefined,
					RequestedDismiss: () => undefined,
					RequestedAction: () => undefined,
					RequestedSave: () => undefined,
					RequestedDelete: ({ message }) => Message.DeletedMessage({ message }),
					RequestedRetry: () => undefined,
					RequestedMarkUnread: () => undefined,
					RequestedPin: ({ message, on }) => Message.PinnedMessage({ message, on }),
					RequestedCopyLink: () => undefined,
					RequestedForward: () => undefined,
				},
			}),
			h.output.attrs({ "data-edits": String(model.edits) }),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

it("marks unread, edits your own message, and returns focus to Edit", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const root = mounted.root
	await find(root, "li")
	const rows = [...root.querySelectorAll("li")].map((li) => li.textContent ?? "")
	const newAt = rows.findIndex((t) => t.includes("New"))
	expect(newAt).toBeGreaterThanOrEqual(0)
	expect(rows.findIndex((t) => t.includes("On it."))).toBeGreaterThan(-1)
	const edit = await find<HTMLButtonElement>(root, 'button[aria-label="Edit message"]')
	edit.click()
	const box = await find<HTMLTextAreaElement>(root, "textarea")
	await until(() => document.activeElement === box, "the edit box has focus")
	await userEvent.keyboard("{End} Thanks!{Enter}")
	await until(() => root.querySelector("output")?.dataset["edits"] === "1", "the edit reaches the app")
	expect(root.textContent).toContain("Can someone look at the checkout errors? Thanks!")
	await until(() => (document.activeElement as HTMLElement | null)?.getAttribute("aria-label") === "Edit message", "focus is back on Edit")
	;(document.activeElement as HTMLButtonElement).click()
	const again = await find<HTMLTextAreaElement>(root, "textarea")
	await until(() => document.activeElement === again, "the edit box has focus again")
	await userEvent.keyboard(" never mind{Escape}")
	await until(() => root.querySelector("textarea") === null, "Escape closes the box")
	expect(root.textContent).not.toContain("never mind")
	expect(root.querySelector("output")?.dataset["edits"]).toBe("1")
	await until(() => (document.activeElement as HTMLElement | null)?.getAttribute("aria-label") === "Edit message", "focus is back on Edit")
})

it("keeps focus in the timeline when your message is deleted", async () => {
	const mounted = mount(Host, { canDelete: true })
	dispose = mounted.dispose
	const root = mounted.root
	await find(root, 'button[aria-label="More actions"]')
	const remove = [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Delete message")
	remove?.click()
	await until(() => !root.textContent?.includes("Can someone look at the checkout errors?"), "the message is gone")
	await until(() => (document.activeElement as HTMLElement | null)?.getAttribute("aria-label")?.startsWith("Ben Okafor") === true, "focus moves to the next message")
})

it("pins a message from its menu, marks it Pinned, and unpins it", async () => {
	const mounted = mount(Host, { canDelete: true })
	dispose = mounted.dispose
	const root = mounted.root
	await find(root, 'button[aria-label="More actions"]')
	const item = (label: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label)
	expect(item("Unpin")).toBeUndefined()
	item("Pin to channel")?.click()
	await until(() => root.textContent?.includes("Pinned") === true, "the message says it's pinned")
	await until(() => item("Unpin") !== undefined, "its menu offers Unpin")
	item("Unpin")?.click()
	await until(() => root.textContent?.includes("Pinned") !== true, "it's unpinned")
})

it("says whether a message's More actions menu is open", async () => {
	const mounted = mount(Host, { canDelete: true })
	dispose = mounted.dispose
	const more = await find<HTMLButtonElement>(mounted.root, 'button[aria-label="More actions"]')
	expect(more.getAttribute("aria-expanded")).toBe("false")
	more.click()
	await until(() => more.getAttribute("aria-expanded") === "true", "the trigger says the menu is open")
	await userEvent.keyboard("{Escape}")
	await until(() => more.getAttribute("aria-expanded") === "false", "and closed again")
})
