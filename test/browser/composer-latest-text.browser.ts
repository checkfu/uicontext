import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { commands, page, userEvent } from "vitest/browser"
import { Composer } from "../../src/Composer.ts"
import { find, mount, until } from "./harness.ts"

// On a slow device the last keys can still be on their way to the composer's update when Enter (or
// Send) is pressed. The send must still carry every key typed before it.

const Message = UiSchema.TaggedEnum({ Sent: { text: Schema.String }, Scheduled: { text: Schema.String, preset: Schema.String } })

const Host = Html.component({
	name: "ComposerLatestTextHost",
	props: Schema.Struct({ scheme: Schema.optional(Schema.Literals(["light", "dark"])) }),
	model: Schema.Struct({ sent: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ sent: [] }),
	update: {
		Sent: ($, { text }) => $.evolve({ sent: (all) => [...all, text] }),
		Scheduled: ($, { text, preset }) => $.evolve({ sent: (all) => [...all, `${preset}: ${text}`] }),
	},
	view: (h, model) =>
		h.div.attr("style", `color-scheme: ${h.props.scheme ?? "light"}; padding: 24px; background: Canvas; color: CanvasText`).children(
			Composer(h, {
				props: {
					label: "Message #general",
					mentionables: [{ id: "ben", name: "Ben Okafor", kind: "person" }, { id: "scout", name: "Scout", kind: "agent" }],
					channels: [{ id: "general", name: "general" }],
					emoji: true,
					formatting: true,
					schedule: [{ id: "later", label: "Later today at 13:00" }, { id: "monday", label: "Monday at 09:00" }],
					shortcuts: [{ id: "standup", label: "Daily standup" }, { id: "request", label: "Request time off" }],
				},
				onEmit: {
					RequestedSend: ({ text }) => Message.Sent({ text }),
					RequestedAttach: () => undefined,
					RequestedRetryUpload: () => undefined,
					RequestedStop: () => undefined,
					RequestedEditLast: () => undefined,
					RequestedDraft: () => undefined,
					RequestedSchedule: ({ text, preset }) => Message.Scheduled({ text, preset }),
					RequestedPickShortcut: () => undefined, RequestedRemoveQuote: () => undefined, RequestedConfirm: () => undefined,
				},
			}),
			h.ol.children(...model.sent.map((text, i) => h.li.key(String(i)).attrs({ "data-sent": "" }).children(text))),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

const sentence = "Shipping the pricing page tomorrow morning, thanks everyone"

it("sends every key typed before Enter on a slow machine", async () => {
	const mounted = mount(Host, {})
	dispose = async () => {
		await commands.throttleCpu(1)
		await mounted.dispose()
	}
	const field = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	await userEvent.click(field)
	await commands.throttleCpu(6)
	await userEvent.keyboard(`${sentence}{Enter}`)
	await until(() => mounted.root.querySelector("[data-sent]") !== null, "the message is sent")
	await commands.throttleCpu(1)
	expect([...mounted.root.querySelectorAll("[data-sent]")].map((li) => li.textContent)).toEqual([sentence])
	await until(() => field.value === "", "the field empties")
})

it("sends every key typed before a click on Send on a slow machine", async () => {
	const mounted = mount(Host, {})
	dispose = async () => {
		await commands.throttleCpu(1)
		await mounted.dispose()
	}
	const field = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	await userEvent.click(field)
	await userEvent.keyboard("Draft")
	await until(() => !(mounted.root.querySelector<HTMLButtonElement>('button[aria-label="Send"]')?.disabled ?? true), "Send is ready")
	await commands.throttleCpu(6)
	await userEvent.keyboard(" plan for Monday")
	mounted.root.querySelector<HTMLButtonElement>('button[aria-label="Send"]')!.click()
	await until(() => mounted.root.querySelector("[data-sent]") !== null, "the message is sent")
	await commands.throttleCpu(1)
	expect(mounted.root.querySelector("[data-sent]")?.textContent).toBe("Draft plan for Monday")
})

it.each(["light", "dark"] as const)("bolds a selected word from the toolbar and schedules the message, in %s", async (scheme) => {
	const mounted = mount(Host, { scheme }, { width: 640, height: 360 })
	dispose = mounted.dispose
	const field = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	await userEvent.click(field)
	await userEvent.keyboard("Launch moves to Friday")
	await userEvent.click(await find(mounted.root, 'button[aria-label="Formatting"]'))
	// select "Friday" with the keyboard, then press Bold
	await userEvent.keyboard("{Shift>}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{ArrowLeft}{/Shift}")
	await userEvent.click(await find(mounted.root, 'button[aria-label="Bold"]'))
	await until(() => field.value === "Launch moves to **Friday**", "the word is bold")
	expect(document.activeElement).toBe(field)
	expect(field.value.slice(field.selectionStart, field.selectionEnd)).toBe("Friday")
	await page.screenshot({ path: `composer-toolbar-${scheme}.png` })
	await userEvent.click(await find(mounted.root, 'button[aria-label="Schedule message"]'))
	const later = await find<HTMLElement>(document.body, '[role="menuitem"]')
	await page.screenshot({ path: `composer-schedule-${scheme}.png` })
	await userEvent.click([...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) => item.textContent?.includes("Monday")) ?? later)
	await until(() => mounted.root.querySelector("[data-sent]") !== null, "the message is scheduled")
	expect(mounted.root.querySelector("[data-sent]")?.textContent).toBe("monday: Launch moves to **Friday**")
	expect(field.value).toBe("")
})
