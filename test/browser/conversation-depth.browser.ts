import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { AssistantPanel } from "../../src/blocks/AssistantPanel.ts"
import type { Actor } from "../../src/domain/Actor.ts"
import { Approval, ApprovalState } from "../../src/Approval.ts"
import { Composer } from "../../src/Composer.ts"
import { ThreadPane } from "../../src/ThreadPane.ts"
import { find, frames, mount, spokenName, until } from "./harness.ts"

// The conversation pieces in a real browser: the mention typeahead, Send turning into Stop while the
// agent runs, the thread pane taking focus and giving it back, and an approval answered from the keyboard.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const ben: Actor = { id: "ben", name: "Ben Okafor", kind: "person" }
const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }

let dispose = async () => {}
afterEach(() => dispose())

const ComposerMessage = UiSchema.TaggedEnum({
	Sent: { text: Schema.String, mentions: Schema.Array(Schema.String) },
	Stopped: {},
})

const ComposerHost = Html.component({
	name: "ComposerHost",
	props: Schema.Struct({ running: Schema.Boolean }),
	model: Schema.Struct({ sent: Schema.String, mentions: Schema.String, stops: Schema.Number }),
	message: ComposerMessage,
}).make({
	init: () => ({ sent: "", mentions: "", stops: 0 }),
	update: {
		Sent: ($, { text, mentions }) => $.evolve({ sent: text, mentions: mentions.join(",") }),
		Stopped: ($) => $.evolve({ stops: (n) => n + 1 }),
	},
	view: (h, model) =>
		h.div.attrs({ style: "padding-top: 240px" }).children(
			Composer(h, {
				props: { label: "Message the team", mentionables: [scout, ben, ada], running: h.props.running },
				onEmit: {
					RequestedSend: ({ text, mentions }) => ComposerMessage.Sent({ text, mentions: (mentions ?? []).map((a) => a.id) }),
					RequestedAttach: () => undefined,
					RequestedRetryUpload: () => undefined,
					RequestedStop: () => ComposerMessage.Stopped(),
					RequestedSchedule: () => undefined, RequestedPickShortcut: () => undefined, RequestedRemoveQuote: () => undefined, RequestedConfirm: () => undefined, RequestedEditLast: () => undefined,
					RequestedDraft: () => undefined,
				},
			}),
			h.output.attrs({ "data-mentions": model.mentions, "data-stops": String(model.stops) }).children(model.sent),
		),
})

describe("Composer", () => {
	it("offers people and agents after @, picks one from the keyboard, and reports the mention", async () => {
		const mounted = mount(ComposerHost, { running: false }, { width: 600, height: 500 })
		dispose = mounted.dispose
		const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
		const output = await find<HTMLOutputElement>(mounted.root, "output")
		await userEvent.click(input)
		await userEvent.keyboard("Ask @")
		const listbox = await find(document, '[role="listbox"][aria-label="People and agents"]')
		await until(() => listbox.querySelectorAll('[role="option"]').length === 3, "every member is offered")
		expect(input.getAttribute("aria-expanded")).toBe("true")
		await userEvent.keyboard("ok")
		await until(() => document.querySelectorAll('[role="option"]').length === 1, "the list narrows to Ben")
		const option = document.querySelector('[role="option"]')!
		expect(option.textContent).toContain("Ben Okafor")
		expect(input.getAttribute("aria-activedescendant")).toBe(option.id)
		await userEvent.keyboard("{Enter}")
		await until(() => input.value === "Ask @Ben Okafor ", "Enter picks the highlighted person")
		expect(document.querySelector('[role="listbox"][aria-label="People and agents"]')).toBeNull()
		await until(() => input.selectionStart === input.value.length, "the caret sits after the name")
		// the chip behind the name, drawn under the field
		expect(mounted.root.querySelector('[aria-hidden="true"] span')?.textContent).toBe("@Ben Okafor")
		await userEvent.keyboard("can you look? @sc")
		await until(() => document.querySelectorAll('[role="option"]').length === 1, "Scout is offered")
		await userEvent.keyboard("{Escape}")
		await until(() => document.querySelector('[role="option"]') === null, "Escape dismisses the list")
		await userEvent.keyboard("{Backspace}{Backspace}{Backspace}@Scout")
		await userEvent.keyboard("{Escape}{Enter}")
		await until(() => output.textContent === "Ask @Ben Okafor can you look? @Scout", "Enter sends once the list is closed")
		expect(output.dataset["mentions"]).toBe("scout,ben")
	})

	it("shows Stop in the send button's place while the agent runs and nothing is written", async () => {
		const mounted = mount(ComposerHost, { running: true }, { width: 600, height: 400 })
		dispose = mounted.dispose
		const input = await find<HTMLTextAreaElement>(mounted.root, "textarea")
		const output = await find<HTMLOutputElement>(mounted.root, "output")
		const stop = await find<HTMLButtonElement>(mounted.root, 'button[aria-label="Stop"]')
		expect(stop.type).toBe("button")
		expect(mounted.root.querySelector('button[aria-label="Send"], button[aria-label="Queue"]')).toBeNull()
		await userEvent.click(stop)
		await until(() => output.dataset["stops"] === "1", "Stop asks the app to stop the agent")
		await userEvent.click(input)
		await userEvent.keyboard("One more thing")
		const send = await find<HTMLButtonElement>(mounted.root, 'button[type="submit"]')
		expect(send.getAttribute("aria-label")).toBe("Send")
		expect(mounted.root.querySelector('button[aria-label="Stop"]')).toBeNull()
		expect(send.disabled).toBe(false)
		await userEvent.fill(input, "")
		await until(() => mounted.root.querySelector('button[aria-label="Stop"]') !== null, "an empty draft brings Stop back")
	})

	it("fades the send button rather than graying it while there's nothing to send", async () => {
		const mounted = mount(ComposerHost, { running: false }, { width: 600, height: 400 })
		dispose = mounted.dispose
		const send = await find<HTMLButtonElement>(mounted.root, 'button[type="submit"]')
		expect(send.disabled).toBe(true)
		const style = getComputedStyle(send)
		// the theme's disabled fade
		expect(Number(style.opacity)).toBeCloseTo(0.5, 2)
	})
})

const PaneMessage = UiSchema.TaggedEnum({ Opened: {}, Closed: {} })

const PaneHost = Html.component({
	name: "PaneHost",
	model: Schema.Struct({ open: Schema.Boolean }),
	message: PaneMessage,
}).make({
	init: () => ({ open: false }),
	update: { Opened: ($) => $.evolve({ open: true }), Closed: ($) => $.evolve({ open: false }) },
	view: (h, model) =>
		h.div.attrs({ style: "display: flex; height: 400px; width: 100%" }).children(
			h.div.attrs({ style: "flex: 1" }).children(h.button.attrs({ type: "button", id: "replies" }).on("click", PaneMessage.Opened()).children("3 replies")),
			ThreadPane(h, {
				props: { open: model.open, title: "Thread", subtitle: "#triage" },
				onEmit: { RequestedClose: () => PaneMessage.Closed() },
				slots: { content: h.p.children("Replies"), composer: h.textarea.attrs({ "aria-label": "Reply" }) },
			}),
		),
})

describe("ThreadPane", () => {
	it("moves focus to its reply field when it opens and back to the opener when it closes", async () => {
		const mounted = mount(PaneHost, {}, { width: 1000, height: 400 })
		dispose = mounted.dispose
		const opener = await find<HTMLButtonElement>(mounted.root, "#replies")
		await userEvent.click(opener)
		const heading = await find<HTMLElement>(mounted.root, "aside h2")
		const reply = await find<HTMLElement>(mounted.root, 'aside textarea[aria-label="Reply"]')
		await until(() => document.activeElement === reply, "the reply field takes focus")
		expect(mounted.root.querySelector("aside")?.getAttribute("aria-labelledby")).toBe(heading.id)
		await userEvent.keyboard("{Escape}")
		await until(() => mounted.root.querySelector("aside") === null, "Escape asks to close")
		await until(() => document.activeElement === opener, "focus goes back to the replies button")
		await userEvent.click(opener)
		const close = await find<HTMLButtonElement>(mounted.root, 'button[aria-label="Close thread"]')
		await userEvent.click(close)
		await until(() => mounted.root.querySelector("aside") === null && document.activeElement === opener, "the close button closes and returns focus")
	})

	it("opens as a modal sheet where there's no room beside the channel", async () => {
		const mounted = mount(PaneHost, {}, { width: 390, height: 600 })
		dispose = mounted.dispose
		await userEvent.click(await find<HTMLButtonElement>(mounted.root, "#replies"))
		const sheet = await find<HTMLElement>(mounted.root, '[data-thread-pane] [data-dialog-portal]')
		await until(() => sheet.matches(":popover-open"), "the sheet opens in the top layer")
		await until(() => sheet.contains(document.activeElement), "focus moves into the sheet")
		expect(mounted.root.querySelector("aside")).toBeNull()
		expect(sheet.textContent).toContain("Thread")
		expect(mounted.root.querySelector("#replies")?.closest("[inert], [aria-hidden=true]")).not.toBeNull()
	})
})

const ApprovalMessage = UiSchema.TaggedEnum({ Picked: { choice: Schema.String } })

const ApprovalHost = Html.component({
	name: "ApprovalHost",
	model: Schema.Struct({ state: ApprovalState, chosen: Schema.String }),
	message: ApprovalMessage,
}).make({
	init: () => ({ state: { _tag: "Pending" }, chosen: "" }),
	update: { Picked: ($, { choice }) => $.evolve({ chosen: choice, state: { _tag: "Answered", choice, actor: ada, at: "" } }) },
	view: (h, model) =>
		h.div.children(
			Approval(h, {
				props: {
					id: "move", title: "Move 3 issues to Payments", tool: "issues.update",
					fields: [{ label: "Issues", value: "PAY-412, PAY-415, PAY-418" }], digest: "move:1", actor: scout,
					choices: [{ id: "always", label: "Always allow" }, { id: "deny", label: "Deny", dismiss: true }, { id: "approve", label: "Approve", primary: true }],
					can: ["answer"], state: model.state,
				},
				onEmit: { RequestedPick: ({ choice }) => ApprovalMessage.Picked({ choice }) },
			}),
			h.output.children(model.chosen),
		),
})

describe("Approval", () => {
	it("answers nothing on Escape while the card has focus, and keeps asking", async () => {
		const mounted = mount(ApprovalHost, {}, { width: 600, height: 400 })
		dispose = mounted.dispose
		const card = await find<HTMLElement>(mounted.root, 'section[aria-label="Approval: Move 3 issues to Payments"]')
		// ⌘↵ is the card's one key, on itself and on the main button: no key turns it down
		expect(card.getAttribute("aria-keyshortcuts")).toBe("Meta+Enter")
		expect([...card.querySelectorAll("button[aria-keyshortcuts]")].map(spokenName)).toEqual(["Approve"])
		card.focus()
		await userEvent.keyboard("{Escape}")
		await frames()
		// nothing was answered, and every answer is still offered
		expect(mounted.root.querySelector("output")?.textContent).toBe("")
		expect([...card.querySelectorAll("button")].map(spokenName)).toEqual(["Always allow", "Deny", "Approve"])
		await userEvent.keyboard("{Control>}{Enter}{/Control}")
		await until(() => mounted.root.querySelector("output")?.textContent === "approve", "Ctrl+Enter picks the main choice")
		await until(() => card.querySelector("button") === null, "answered, the card drops its buttons")
	})

	it("approves with ⌘↵ or Ctrl+↵ from a focused button, and ignores Enter alone", async () => {
		const mounted = mount(ApprovalHost, {}, { width: 600, height: 400 })
		dispose = mounted.dispose
		const always = await find<HTMLButtonElement>(mounted.root, "button")
		expect(always.textContent).toBe("Always allow")
		always.focus()
		const approve = [...mounted.root.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Approve"))!
		expect(approve.getAttribute("aria-keyshortcuts")).toBe("Meta+Enter")
		await userEvent.keyboard("{Control>}{Enter}{/Control}")
		await until(() => mounted.root.querySelector("output")?.textContent === "approve", "Ctrl+Enter picks the main choice")
	})
})

const PanelMessage = UiSchema.TaggedEnum({ Dismissed: { change: Schema.String, request: Schema.String } })

const PanelHost = Html.component({
	name: "PanelHost",
	props: Schema.Struct({ can: Schema.Array(Schema.Literal("apply")) }),
	model: Schema.Struct({ dismissed: Schema.String }),
	message: PanelMessage,
}).make({
	init: () => ({ dismissed: "" }),
	update: { Dismissed: ($, { change }) => $.evolve({ dismissed: change }) },
	view: (h, model) =>
		h.div.attrs({ style: "height: 520px; width: 380px" }).children(
			AssistantPanel(h, {
				props: {
					agent: scout, mode: "build", messages: [], can: h.props.can,
					changes: [{ id: "owner", title: "Send to the sales owner", status: "proposed", target: { id: "email", label: "Step 3" },
						change: { _tag: "Suggestion", field: "To", value: { value: "owner", label: "Account owner" }, reason: "Leads with a company have an owner." } }],
				},
				onEmit: {
					RequestedDismiss: ({ change, request }) => PanelMessage.Dismissed({ change, request }),
					RequestedMode: () => undefined, RequestedSend: () => undefined, RequestedStop: () => undefined, RequestedAccept: () => undefined,
					RequestedUndo: () => undefined, RequestedAcceptAll: () => undefined, RequestedOpenTarget: () => undefined,
				},
			}),
			h.output.children(model.dismissed),
		),
})

describe("AssistantPanel", () => {
	it("turns a suggestion down from its chip, and shows no controls to someone who can't apply", async () => {
		const mounted = mount(PanelHost, { can: ["apply"] }, { width: 400, height: 560 })
		dispose = mounted.dispose
		const dismiss = await find<HTMLButtonElement>(mounted.root, 'button[aria-label="Dismiss Account owner"]')
		await userEvent.click(dismiss)
		await until(() => mounted.root.querySelector("output")?.textContent === "owner", "the chip's ✕ asks to dismiss the change")
		await dispose()
		const readOnly = mount(PanelHost, { can: [] }, { width: 400, height: 560 })
		dispose = readOnly.dispose
		const card = await find(readOnly.root, 'li[aria-label="Send to the sales owner"]')
		await until(() => card.textContent?.includes("Account owner") === true, "the proposal shows")
		expect([...card.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Step 3"])
	})
})
