import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { ToolCall, ToolCallGroup } from "../../../../src/ToolCallGroup.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "An agent at work",
	description: "Press Run: each call shows what's happening now, then reads in the past tense. When the last one finishes the group folds into one line; press it to open the receipts again.",
	uses: "button",
}

const plan: ReadonlyArray<ToolCall> = [
	{ id: "1", kind: "search", target: "withRetry", status: "queued" },
	{ id: "2", kind: "read", target: "src/api/client.ts", status: "queued" },
	{ id: "3", kind: "edit", target: "src/api/client.ts", status: "queued", additions: 112, deletions: 84 },
	{ id: "4", kind: "create", target: "src/api/retry.ts", status: "queued", additions: 47, deletions: 0 },
	{ id: "5", kind: "run", target: "bun test src/api", status: "queued" },
]

const durations = [900, 300, 2100, 1400, 2400]

const Message = UiSchema.TaggedEnum({ ClickedRun: {}, CompletedCall: { index: Schema.Number } })

// stands in for the agent: each call takes a moment
const RunCall = Command.make("RunCall", { args: { index: Schema.Number } }, ({ index }) =>
	Effect.sleep(`${600 + index * 150} millis`).pipe(Effect.as(Message.CompletedCall({ index }))))

const styles = stylex.create({
	frame: { display: "grid", gap: space.lg, inlineSize: "min(100%, 34rem)" },
	text: { margin: 0, fontSize: font.base, color: color.fg },
})

export const AgentAtWork = Html.component({
	name: "AgentAtWork",
	model: Schema.Struct({ calls: Schema.Array(ToolCall), run: Schema.Number, done: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ calls: plan.map((c, i): ToolCall => ({ ...c, status: "succeeded", duration: durations[i] ?? 500 })), run: 0, done: true }),
	update: {
		ClickedRun: ($) => $.evolve({ calls: [{ ...plan[0]!, status: "running" }], run: (n) => n + 1, done: false }).run(RunCall.make({ index: 0 })),
		CompletedCall: ($, { index }) => {
			const calls = $.model.calls.map((c, i): ToolCall => (i === index ? { ...c, status: "succeeded", duration: durations[i] ?? 500 } : c))
			const next = plan[index + 1]
			return next === undefined
				? $.evolve({ calls, done: true })
				: $.evolve({ calls: [...calls, { ...next, status: "running" }] }).run(RunCall.make({ index: index + 1 }))
		},
	},
	view: (h, model) => {
		const calls = model.calls
		return h.div.attrs(sx(styles.frame)).children(
			h.p.attrs(sx(styles.text)).children("I’ll swap the HTTP client for fetch with a retry wrapper, then run the API tests."),
			calls.length > 0 && ToolCallGroup(h, { key: `run-${model.run}`, props: { id: `run-${model.run}`, calls } }),
			model.done && h.p.attrs(sx(styles.text)).children("Done: requests retry on a 429 or 503, up to three times. The tests pass."),
			h.div.children(Button(h, { size: "sm" }).disabled(calls.length > 0 && !model.done).on("click", Message.ClickedRun()).children("Run again")),
		)
	},
})
