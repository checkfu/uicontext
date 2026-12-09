import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { ChannelHeader, ChannelHeaderEvents, ChannelHeaderMessage, type ChannelHeaderProps } from "../src/ChannelHeader.ts"
import { applyFormat, Composer, ComposerEvents, ComposerMessage } from "../src/Composer.ts"

// The chat pieces a team chat leans on: the composer's send carrying every key typed, scheduled
// sends, shortcuts and formatting, and the channel header's tabs and Summarize.

const composer = {
	label: "Message #general",
	mentionables: [{ id: "scout", name: "Scout", kind: "agent" as const }],
	schedule: [{ id: "later", label: "Later today at 13:00" }, { id: "monday", label: "Monday at 09:00" }],
	shortcuts: [{ id: "standup", label: "Daily standup" }],
	formatting: true,
}

describe("composer", () => {
	it("sends the draft as the last key left it", () => {
		const s = Story.start(Composer, composer)
		s.send(ComposerMessage.UpdatedDraft({ text: "Ship it", caret: 7 })).emitted(ComposerEvents.RequestedDraft({ text: "Ship it" }))
		s.send(ComposerMessage.UpdatedDraft({ text: "Ship it today", caret: 13 })).emitted(ComposerEvents.RequestedDraft({ text: "Ship it today" }))
		s.send(ComposerMessage.SubmittedDraft())
		expect(s.current.emitted[0]).toMatchObject({ _tag: "RequestedSend", text: "Ship it today" })
		for (const event of s.current.emitted) s.emitted(event)
		expect(s.model.draft).toBe("")
	})

	it("schedules the draft with a preset and empties the field", () => {
		const s = Story.start(Composer, composer)
		s.send(ComposerMessage.UpdatedDraft({ text: "@Scout recap the launch", caret: 23 })).emitted(ComposerEvents.RequestedDraft({ text: "@Scout recap the launch" }))
		s.send(ComposerMessage.PickedScheduleMenu({ value: "monday" }))
		s.emitted(
			ComposerEvents.RequestedSchedule({ preset: "monday", text: "@Scout recap the launch", mentions: [{ id: "scout", name: "Scout", kind: "agent" }] }),
			ComposerEvents.RequestedDraft({ text: "" }),
		)
		s.resolve(HtmlCommand.Focus, { found: true })
		expect(s.model.draft).toBe("")
	})

	it("schedules nothing from an empty field", () => {
		const s = Story.start(Composer, composer)
		s.send(ComposerMessage.PickedScheduleMenu({ value: "custom" }))
		expect(s.current.emitted).toEqual([])
	})

	it("asks for a shortcut it offers, and only those", () => {
		const s = Story.start(Composer, composer)
		s.send(ComposerMessage.PickedShortcutMenu({ value: "standup" })).emitted(ComposerEvents.RequestedPickShortcut({ id: "standup" }))
		s.send(ComposerMessage.PickedShortcutMenu({ value: "nope" }))
		expect(s.current.emitted).toEqual([])
	})

	it("wraps the selection in bold with Mod+B, keeping the words selected", () => {
		const s = Story.start(Composer, composer)
		s.send(ComposerMessage.UpdatedDraft({ text: "ship it today", caret: 13 })).emitted(ComposerEvents.RequestedDraft({ text: "ship it today" }))
		s.send(ComposerMessage.PressedFormatKey({ format: "bold", start: 5, end: 7 })).emitted(ComposerEvents.RequestedDraft({ text: "ship **it** today" }))
		expect(s.model.draft).toBe("ship **it** today")
		expect([s.model.caret, s.model.end]).toEqual([7, 9])
		s.resolve(HtmlCommand.Focus, { found: true })
		s.resolve(HtmlCommand.Select, { found: true })
	})
})

describe("applyFormat", () => {
	it("takes marks off a selection they already wrap", () => {
		expect(applyFormat("ship **it** today", 7, 9, "bold")).toEqual({ text: "ship it today", start: 5, end: 7 })
	})
	it("puts the caret between new marks when nothing is selected", () => {
		expect(applyFormat("ship ", 5, 5, "code")).toEqual({ text: "ship ``", start: 6, end: 6 })
	})
	it("prefixes every selected line, numbering a list, and takes the prefixes off again", () => {
		const on = applyFormat("milk\neggs", 0, 9, "numbers")
		expect(on.text).toBe("1. milk\n2. eggs")
		expect(applyFormat(on.text, on.start, on.end, "numbers").text).toBe("milk\neggs")
	})
	it("selects the address of a new link", () => {
		expect(applyFormat("see the plan", 8, 12, "link")).toEqual({ text: "see the [plan](https://)", start: 15, end: 23 })
	})
})

const header = (extra: Partial<ChannelHeaderProps> = {}): ChannelHeaderProps => ({
	name: "launch",
	kind: "public",
	members: { total: 9, faces: [] },
	call: null,
	notify: "all",
	muted: false,
	tab: "messages",
	tabs: ["messages", "canvas", "list", "files", "pins"],
	summarize: true,
	...extra,
})

describe("channel header", () => {
	it("asks for a summary from its menu", () => {
		const s = Story.start(ChannelHeader, header())
		s.send(ChannelHeaderMessage.PickedNotifyMenu({ value: "summarize" })).emitted(ChannelHeaderEvents.RequestedSummary())
	})

	it("rings a person from a DM's menu, by voice or video, and only where asked", () => {
		const s = Story.start(ChannelHeader, header({ kind: "dm", name: "Ada", callMenu: true }))
		s.send(ChannelHeaderMessage.PickedNotifyMenu({ value: "video" })).emitted(ChannelHeaderEvents.RequestedCall({ video: true }))
		s.send(ChannelHeaderMessage.PickedNotifyMenu({ value: "call" })).emitted(ChannelHeaderEvents.RequestedCall({ video: false }))
		const channel = Story.start(ChannelHeader, header())
		channel.send(ChannelHeaderMessage.PickedNotifyMenu({ value: "video" }))
		expect(channel.current.emitted).toEqual([])
	})

	it("picks what pushes from here apart from what notifies, and only where asked", () => {
		const s = Story.start(ChannelHeader, header({ push: null }))
		s.send(ChannelHeaderMessage.PickedNotifyLevel({ group: "push", value: "nothing" })).emitted(ChannelHeaderEvents.RequestedPush({ level: "nothing" }))
		const quiet = Story.start(ChannelHeader, header({ push: "mentions" }))
		quiet.send(ChannelHeaderMessage.PickedNotifyLevel({ group: "push", value: "same" })).emitted(ChannelHeaderEvents.RequestedPush({ level: null }))
		const plain = Story.start(ChannelHeader, header())
		plain.send(ChannelHeaderMessage.PickedNotifyLevel({ group: "push", value: "nothing" }))
		expect(plain.current.emitted).toEqual([])
	})

	it("moves between its tabs with the arrow keys, wrapping at the ends", () => {
		const s = Story.start(ChannelHeader, header())
		s.send(ChannelHeaderMessage.PressedTabKey({ key: "ArrowRight" })).emitted(ChannelHeaderEvents.RequestedTab({ tab: "canvas" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.props(header({ tab: "messages" }))
		s.send(ChannelHeaderMessage.PressedTabKey({ key: "ArrowLeft" })).emitted(ChannelHeaderEvents.RequestedTab({ tab: "pins" }))
		s.resolve(HtmlCommand.Focus, { found: true })
		s.props(header({ tab: "pins" }))
		s.send(ChannelHeaderMessage.PressedTabKey({ key: "Home" })).emitted(ChannelHeaderEvents.RequestedTab({ tab: "messages" }))
		s.resolve(HtmlCommand.Focus, { found: true })
	})
})
