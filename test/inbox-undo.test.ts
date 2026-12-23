import { Html } from "effect/ui/html"
import { HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { it } from "vitest"
import { only } from "../src/Emit.ts"
import { Inbox, type InboxProps } from "../src/Inbox.ts"
import { pageKeys } from "../src/PageKeys.ts"

// After a row was marked done, z and the bar's Undo brought it back, but Mod+Z, what a person reaches
// for first, went to the page's own undo, which has no such change.

const Heard = UiSchema.TaggedEnum({ AskedUndo: { id: Schema.String }, PressedPageUndo: {} })
const Stage = Html.component({ name: "Stage", props: Schema.Struct({ undo: Schema.Boolean }), model: Schema.Struct({ asked: Schema.Array(Schema.String) }), message: Heard }).make({
	init: () => ({ asked: [] }),
	subscriptions: () => [pageKeys([{ key: "z", mod: true, message: Heard.PressedPageUndo() }])],
	update: { PressedPageUndo: ($) => $.evolve({ asked: (asked) => [...asked, "page"] }), AskedUndo: ($, { id }) => $.evolve({ asked: (asked) => [...asked, id] }) },
	view: (h, model) => {
		const props: InboxProps = { label: "Inbox", items: [], now: "2026-11-29T12:00:00Z", pageKeys: true, undo: h.props.undo ? { id: "u1", text: "Marked done: ENG-12" } : null }
		return h.div.children(
			h.p.attrs({ role: "note", "aria-label": "Asked" }).children(`asked: ${model.asked.join(",")}`),
			Inbox(h, { props, onEmit: only({ RequestedUndo: ({ id }) => Heard.AskedUndo({ id }) }) }),
		)
	},
})

const presses = (undo: boolean, asked: string) =>
	Effect.gen(function* () {
		const page = yield* HtmlPlay.make(Stage, { undo })
		yield* page.press("z", { meta: true })
		yield* page.expect(Locator.text(asked, { exact: true })).toExist()
	}).pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise)

it("takes the last Done back by Mod+Z too", () => presses(true, "asked: u1"))

it("leaves the press to the page with none to take back", () => presses(false, "asked: page"))
