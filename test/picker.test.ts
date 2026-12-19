import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { Picker, type PickerOption } from "../src/Picker.ts"
import { run } from "./kit-harness.ts"
import { withAgent } from "./agent-harness.ts"

// Picker registers its own contract, unless the component it sits in exposes the value itself.

const options: ReadonlyArray<PickerOption> = [
	{ value: "todo", label: "Todo", glyph: { _tag: "Swatch", color: "gray" } },
	{ value: "done", label: "Done", glyph: { _tag: "Swatch", color: "green" } },
]

const HostMessage = UiSchema.TaggedEnum({ PickedStatus: { value: Schema.String } })

const Host = Html.component({
	name: "Host",
	props: Schema.Struct({ embedded: Schema.Boolean }),
	model: Schema.Struct({ status: Schema.String }),
	message: HostMessage,
}).make({
	init: () => ({ status: "todo" }),
	update: { PickedStatus: ($, { value }) => $.evolve({ status: value }) },
	view: (h, model) =>
		Picker(h, {
			props: {
				agentId: "status",
				name: "Status",
				options,
				selected: model.status,
				empty: options[0]!,
				agent: !h.props.embedded,
			},
			onEmit: { RequestedChange: ({ value }) => HostMessage.PickedStatus({ value }) },
		}),
})

describe("Picker", () => {
	it("registers its contract on its own, and picks through it", () =>
		run(
			Effect.gen(function* () {
				const { snapshot, act } = yield* withAgent(Host, { embedded: false }, { allow: ["Picker.*"] })
				expect((yield* snapshot("status")).state).toEqual({ value: "todo", label: "Todo" })
				const result = yield* act([{ id: "status", action: "PickedOption", input: { value: "done" } }])
				expect(result.results[0].after).toEqual({ value: "done", label: "Done" })
			}),
		))

	it("registers nothing with agent: false, so the component around it is the one agents see", () =>
		run(
			Effect.gen(function* () {
				const { registry, snapshot } = yield* withAgent(Host, { embedded: true }, { allow: ["Picker.*"] })
				expect(registry.list()).toEqual([])
				expect(yield* snapshot("status")).toBeUndefined()
			}),
		))
})
