import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { InlineAi, type InlineAiPreset, InlineAiStatus } from "../../../../src/InlineAi.ts"
import { sx } from "../../../../src/Sx.ts"
import { tint } from "../../../../src/tints.stylex.ts"
import { color, corner, font, leading, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	page: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr)",
		gap: space.md,
		inlineSize: "min(100%, 38rem)",
		paddingBlock: space.xl,
		paddingInline: space.xl,
		borderRadius: corner.card,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	text: { margin: 0, fontSize: font.lg, lineHeight: leading.prose, color: color.fg },
	selected: { backgroundColor: tint.accentStrong, borderRadius: corner.tag },
	ask: { justifySelf: "start" },
})

const presets: ReadonlyArray<InlineAiPreset> = [
	{ id: "improve", label: "Improve writing", prompt: "Improve the writing", group: "Edit" },
	{ id: "shorter", label: "Make shorter", prompt: "Make it shorter", group: "Edit" },
	{ id: "friendly", label: "Make it friendlier", prompt: "Make the tone friendlier", group: "Tone" },
]

const original =
	"Due to the fact that the migration is taking longer than we originally anticipated, the release of the new billing page will be pushed out to next week."

// what the stand-in model answers, by prompt; anything typed gets the "improve" answer
const answers: Record<string, string> = {
	improve: "The migration is taking longer than planned, so the new billing page ships next week.",
	shorter: "The new billing page ships next week.",
	friendly: "Quick update: the migration needs a little more time, so the new billing page is coming next week instead.",
}

const Message = UiSchema.TaggedEnum({
	ClickedAskAi: {},
	RequestedRewrite: { prompt: Schema.String, preset: Schema.NullOr(Schema.String) },
	ReceivedWords: { run: Schema.Number },
	StoppedRewrite: {},
	KeptRewrite: { option: Schema.String },
	DiscardedRewrite: {},
})

// stands in for the model: a first token after 500ms, then a few words every 50ms
const WaitForWords = Command.make("Example.WaitForRewriteWords", { args: { run: Schema.Number, first: Schema.Boolean } }, ({ run, first }) =>
	Effect.sleep(first ? "500 millis" : "50 millis").pipe(Effect.as(Message.ReceivedWords({ run }))),
)

export const RewriteSelection = Html.component({
	name: "RewriteSelection",
	model: Schema.Struct({
		text: Schema.String,
		open: Schema.Boolean,
		status: InlineAiStatus,
		prompt: Schema.String,
		answer: Schema.String,
		shown: Schema.Number,
		run: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({ text: original, open: true, status: "idle", prompt: "", answer: "", shown: 0, run: 0 }),
	update: {
		ClickedAskAi: ($) => $.evolve({ open: true, status: "idle", answer: "", shown: 0 }),
		RequestedRewrite: ($, { prompt, preset }) =>
			$.evolve({
				status: "waiting",
				prompt,
				answer: answers[preset ?? "improve"] ?? answers["improve"]!,
				shown: 0,
				run: (n) => n + 1,
			}).run(WaitForWords.make({ run: $.model.run + 1, first: true })),
		ReceivedWords: ($, { run }) => {
			if (run !== $.model.run || ($.model.status !== "waiting" && $.model.status !== "streaming")) return $.model
			const total = $.model.answer.split(" ").length
			const shown = Math.min(total, $.model.shown + 2)
			return shown === total
				? $.evolve({ status: "proposed", shown })
				: $.evolve({ status: "streaming", shown }).run(WaitForWords.make({ run, first: false }))
		},
		StoppedRewrite: ($) => $.evolve({ status: "proposed" }),
		// nothing lands in the document until it's kept
		KeptRewrite: ($, { option }) => {
			const answer = $.model.answer.split(" ").slice(0, $.model.shown).join(" ")
			return $.evolve({ text: option === "below" ? `${$.model.text} ${answer}` : answer, open: false, status: "kept" })
		},
		DiscardedRewrite: ($) => $.evolve({ open: false, status: "discarded" }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.page)).children(
			h.p
				.attrs(sx(styles.text))
				.children(h.span.attrs(sx(model.open && styles.selected)).children(model.text)),
			model.open
				? InlineAi(h, {
						props: {
							id: "billing-update",
							agentId: "inline-ai-rewrite",
							status: model.status,
							result: model.answer.split(" ").slice(0, model.shown).join(" "),
							original: model.text,
							prompt: model.prompt,
							presets,
							keepOptions: [
								{ id: "replace", label: "Replace selection" },
								{ id: "below", label: "Insert below" },
							],
							usage: "Uses 1 credit",
						},
						onEmit: {
							RequestedGenerate: ({ prompt, preset }) => Message.RequestedRewrite({ prompt, preset }),
							RequestedRetry: ({ prompt }) => Message.RequestedRewrite({ prompt, preset: null }),
							RequestedKeep: ({ option }) => Message.KeptRewrite({ option }),
							RequestedDiscard: () => Message.DiscardedRewrite(),
							RequestedStop: () => Message.StoppedRewrite(),
						},
					})
				: Button(h, { size: "sm", style: styles.ask })
						.on("click", Message.ClickedAskAi())
						.children(model.status === "kept" ? "Kept. Ask AI again" : "Discarded. Ask AI again"),
		),
})

export const example = {
	title: "Rewrite a selection",
	description:
		"Pick a quick action or type what to change. The answer streams in as a word diff; Replace selection or Ctrl+Enter keeps it, Escape or Discard throws it away.",
}
