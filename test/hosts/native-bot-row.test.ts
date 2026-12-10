import * as Native from "@effect/ui-native/Native"
import { Locator, Scene } from "effect/ui/testing"
import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { themeSource } from "../../src/native/Theme.ts"
import { Row } from "../../src/templates/bot-console/native/Row.ts"

const Harness = Native.component({ name: "BotRowHarness", props: Schema.Struct({}), model: Schema.Struct({}), message: Schema.Never, reads: { theme: themeSource } }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => Row(h, { key: "p", bot: undefined, title: "Support this week", line: "Shared by link · Tickets by topic", when: "3 hours ago", onPress: undefined as never, testID: "row" }),
})

describe("bot console row on native", () => {
	// at the largest text sizes a time beside the title left it a word or two
	it("puts the time under the line at the largest text sizes, so the title keeps the width", () => {
		const layout = (textScale: number) => {
			const s = Scene.start(Harness, {})
			s.shared(themeSource.provider, { name: "default", scheme: "light", reduceMotion: false, fonts: {}, textScale })
			const row = s.get(Locator.testId("row"))
			const when = s.get(Locator.testId("row-when"))
			const title = s.get(Locator.text("Support this week"))
			const text = (row.children ?? []).find((n) => n.children?.includes(title))!
			return { under: text.children?.includes(when) === true, lines: title.props?.["numberOfLines"] }
		}
		expect(layout(1)).toEqual({ under: false, lines: 1 })
		expect(layout(1.65)).toEqual({ under: true, lines: 2 })
	})
})
