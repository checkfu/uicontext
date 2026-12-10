import { Html, HtmlServer } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { problem, SettingListCoreMessage } from "../src/SettingList.core.ts"
import { SettingList, SettingListEvents, type SettingListProps } from "../src/SettingList.ts"

// A setting row that opens its own page: a summary with a status dot and a ›, and a press asks.

const props: SettingListProps = {
	label: "Notifications",
	items: [
		{ id: "digest", label: "Daily digest", description: "A summary of what changed", on: true },
		{ id: "slack", label: "Slack", opens: true, summary: "#eng-alerts", status: "on" },
		{ id: "email", label: "Email", opens: true, summary: "Not set up", status: "off" },
	],
}

describe("an opening row", () => {
	it("asks to open its page, and never to switch", () => {
		const s = Story.start(SettingList, props)
		s.send(SettingListCoreMessage.PressedOpen({ id: "slack" }))
		s.emitted(SettingListEvents.RequestedOpen({ id: "slack" }))
		s.send(SettingListCoreMessage.Toggled({ id: "slack", on: true }))
		s.send(SettingListCoreMessage.PressedOpen({ id: "digest" }))
		expect(problem(props, "slack", "switch", undefined)).toBe("Slack opens its own page; it has no value to set here.")
	})

	it("is one button with its summary, dot and ›", async () => {
		const { html } = await Effect.runPromise(
			HtmlServer.renderToHtml(
				Html.component({ name: "Shown", model: Schema.Struct({}), message: Schema.Never }).make({
					init: () => ({}),
					update: ($) => $.model,
					view: (h) => SettingList(h, { props, onEmit: () => undefined }),
				}),
				{},
			),
		)
		expect(html).toMatch(/<button[^>]*type="button"[^>]*>.*Slack.*#eng-alerts.*›<\/span><\/button>/s)
		expect(html).toContain('data-status="on"')
		expect(html).toContain('data-status="off"')
	})
})
