import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { only } from "../../src/Emit.ts"
import { ReplayInput } from "../../src/ReplayInput.ts"
import { find, mount, until } from "./harness.ts"

// A trigger value that arrived over several lines is edited in a textarea, so its line breaks
// survive an edit and go out with Replay.

const Message = UiSchema.TaggedEnum({ Replayed: { values: Schema.Record(Schema.String, Schema.String) } })

const Host = Html.component({ name: "ReplayLinesHost", model: Schema.Struct({ sent: Schema.String }), message: Message }).make({
	init: () => ({ sent: "" }),
	update: { Replayed: ($, { values }) => $.evolve({ sent: JSON.stringify(values) }) },
	view: (h, { sent }) =>
		h.div.children(
			ReplayInput(h, {
				props: { label: "Replay", fields: [{ path: "memo", label: "Memo", value: "First line\nSecond line" }, { path: "id", label: "ID", value: "evt_1" }] },
				onEmit: only({ RequestedReplay: ({ values }) => Message.Replayed({ values }) }),
			}),
			h.output.children(sent),
		),
})

let dispose = async () => {}
afterEach(() => dispose())

it("keeps a multi-line value's breaks through an edit and Replay", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const memo = await find<HTMLTextAreaElement>(mounted.root, "textarea")
	expect(memo.value).toBe("First line\nSecond line")
	expect(mounted.root.querySelector<HTMLInputElement>("input[name=id]")?.value).toBe("evt_1")
	await userEvent.click(memo)
	await userEvent.keyboard("{Control>}{End}{/Control}!")
	await userEvent.click(mounted.root.querySelector<HTMLButtonElement>("button[type=submit]")!)
	await until(() => (mounted.root.querySelector("output")?.textContent ?? "") !== "", "Replay sends the values")
	expect(JSON.parse(mounted.root.querySelector("output")!.textContent!)).toMatchObject({ memo: "First line\nSecond line!", id: "evt_1" })
})
