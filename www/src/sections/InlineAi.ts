import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Block, fromMarkdown, fromText, Range, replaceRange } from "../../../src/kit/Blocks.ts"
import { Editor } from "../../../src/kit/Editor.ts"
import { InlineAi, type InlineAiPreset, InlineAiStatus } from "../../../src/kit/InlineAi.ts"
import { sx } from "../../../src/Sx.ts"
import { color, font, radius, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// AI on a selection in the editor (select text, then Ask AI), an AI block on its own, and AI cells.
// The "model" here is a stand-in that rewrites a few words, so the diff has something to show.

const presets: ReadonlyArray<InlineAiPreset> = [
	{ id: "improve", label: "Improve writing", prompt: "Improve the writing", group: "Edit" },
	{ id: "fix", label: "Fix spelling & grammar", prompt: "Fix spelling and grammar", group: "Edit" },
	{ id: "shorter", label: "Make shorter", prompt: "Make it shorter", group: "Edit" },
	{ id: "summarize", label: "Summarize", prompt: "Summarize", group: "Write" },
]

const swaps: ReadonlyArray<readonly [RegExp, string]> = [
	[/\bship\b/iu, "launch"],
	[/\bnew\b/iu, "redesigned"],
	[/\bcalm\b/iu, "quiet"],
	[/\bteh\b/giu, "the"],
	[/\bgood\b/iu, "clear"],
]

const rewrite = (text: string, preset: string | null) => {
	if (preset === "shorter" || preset === "summarize") return `${(text.split(/(?<=[.!?])\s/u)[0] ?? text).trim()}`
	const swapped = swaps.reduce((t, [from, to]) => t.replace(from, to), text)
	return swapped === text ? `${text.trim()} Everyone can follow along.` : swapped
}

const seed = fromMarkdown(
	"We ship the new editor on Thursday. Good writing is calm writing, and teh toolbar stays out of the way until you select text.\n\nSelect a sentence, then choose **Ask AI**.",
)

const Message = UiSchema.TaggedEnum({
	EditedDoc: { blocks: Schema.Array(Block) },
	AskedAi: { range: Range, text: Schema.String },
	Generated: { prompt: Schema.String, preset: Schema.NullOr(Schema.String) },
	Kept: {},
	Discarded: {},
	RanCell: { index: Schema.Number },
	ClickedReset: {},
})

const styles = stylex.create({
	page: {
		maxWidth: 640,
		paddingBlock: space.xl,
		paddingInline: space.xxl,
		borderRadius: radius.lg,
		backgroundColor: color.panel,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
	},
	table: { borderCollapse: "collapse", fontSize: font.base, maxWidth: 640, width: "100%" },
	th: {
		textAlign: "start",
		fontWeight: 500,
		color: color.faint,
		fontSize: font.sm,
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	td: {
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		maxWidth: 260,
	},
	block: { maxWidth: 640 },
})

type Cell = {
	readonly name: string
	readonly status: InlineAiStatus
	readonly result: string
	readonly notice?: string | undefined
}
const cells: ReadonlyArray<Cell> = [
	{ name: "Acme Corp", status: "succeeded", result: "Enterprise, logistics" },
	{ name: "Bluebird", status: "idle", result: "" },
	{ name: "Cobalt Labs", status: "streaming", result: "" },
	{ name: "Dune & Co", status: "stale", result: "Retail" },
	{ name: "Elm Studio", status: "failed", result: "", notice: "The model timed out" },
	{ name: "Fjord", status: "refused", result: "", notice: "Out of AI credits this month" },
	{ name: "Grove", status: "edited", result: "Agency (set by Ana)" },
]

export const InlineAiSection = Html.component({
	name: "InlineAiSection",
	model: Schema.Struct({
		blocks: Schema.Array(Block),
		held: Schema.NullOr(Range),
		original: Schema.String,
		status: InlineAiStatus,
		result: Schema.String,
		prompt: Schema.String,
		ran: Schema.Array(Schema.Number),
	}),
	message: Message,
}).make({
	init: () => ({ blocks: seed, held: null, original: "", status: "idle", result: "", prompt: "", ran: [] }),
	update: {
		EditedDoc: ($, { blocks }) => $.evolve({ blocks }),
		AskedAi: ($, { range, text }) => $.evolve({ held: range, original: text, status: "idle", result: "", prompt: "" }),
		Generated: ($, { prompt, preset }) =>
			$.evolve({
				status: "proposed",
				prompt,
				result: rewrite($.model.result === "" ? $.model.original : $.model.result, preset),
			}),
		Kept: ($) =>
			$.model.held === null
				? $.model
				: $.evolve({
						blocks: replaceRange($.model.blocks, $.model.held, fromText($.model.result)).blocks,
						held: null,
						status: "kept",
					}),
		Discarded: ($) => $.evolve({ held: null, status: "discarded" }),
		RanCell: ($, { index }) => $.evolve({ ran: (r) => [...r, index] }),
		ClickedReset: ($) => $.evolve({ blocks: seed, held: null, status: "idle", result: "", ran: [] }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Inline AI",
			children: [
				h.div.attrs(sx(gallery.column)).children(
					h.div.attrs(sx(styles.page)).children(
						Editor(h, {
							key: "doc",
							props: {
								id: "gallery-ai-doc",
								label: "Draft",
								blocks: model.blocks,
								actions: [{ id: "ask-ai", label: "Ask AI", agent: true }],
								held: model.held,
								aside: model.held !== null,
							},
							onEmit: {
								Changed: ({ blocks }) => Message.EditedDoc({ blocks }),
								RequestedAction: ({ range, text }) => Message.AskedAi({ range, text }),
								ChoseCommand: () => undefined,
								QueriedMention: () => undefined,
								OpenedLink: () => undefined,
								OpenedMention: () => undefined,
								OpenedComment: () => undefined,
								Blurred: () => undefined,
								RequestedUpload: () => undefined,
							},
							slots: {
								aside: InlineAi(h, {
									key: "ask",
									props: {
										id: "gallery-ask",
										status: model.held === null ? "idle" : model.status,
										result: model.result,
										original: model.original,
										prompt: model.prompt,
										presets,
										keepOptions: [
											{ id: "replace", label: "Replace selection" },
											{ id: "below", label: "Insert below" },
										],
										usage: "Uses 1 credit",
									},
									onEmit: {
										RequestedGenerate: ({ prompt, preset }) => Message.Generated({ prompt, preset }),
										RequestedRetry: ({ prompt }) => Message.Generated({ prompt, preset: null }),
										RequestedKeep: () => Message.Kept(),
										RequestedDiscard: () => Message.Discarded(),
										RequestedStop: () => Message.Discarded(),
									},
								}),
							},
						}),
					),
					h.span.attrs(sx(gallery.label)).children("AI block"),
					h.div.attrs(sx(styles.block)).children(
						InlineAi(h, {
							key: "streaming",
							props: {
								id: "gallery-ai-block",
								status: "streaming",
								result: "Three customers reported the checkout error after the last deploy. The payment",
								prompt: "Summarize the discussion",
								usage: "Uses 1 credit",
							},
							onEmit: {
								RequestedGenerate: () => undefined,
								RequestedRetry: () => undefined,
								RequestedKeep: () => undefined,
								RequestedDiscard: () => undefined,
								RequestedStop: () => undefined,
							},
						}),
					),
					h.span.attrs(sx(gallery.label)).children("AI cells"),
					h.table.attrs(sx(styles.table)).children(
						h.thead.children(
							h.tr.children(
								h.th.attrs(sx(styles.th)).children("Company"),
								h.th.attrs(sx(styles.th)).children("Industry ✦"),
							),
						),
						h.tbody.children(
							...cells.map((cell, index) =>
								h.tr.key(cell.name).children(
									h.td.attrs(sx(styles.td)).children(cell.name),
									h.td.attrs(sx(styles.td)).children(
										InlineAi(h, {
											key: cell.name,
											props: {
												id: `gallery-cell-${index}`,
												variant: "cell",
												label: `Industry for ${cell.name}`,
												status: model.ran.includes(index) ? "succeeded" : cell.status,
												result: model.ran.includes(index) ? "Software" : cell.result,
												prompt: "The company's industry, in two words",
												generatedAt: "2026-11-29T10:00:00Z",
												usage: "Uses 1 credit",
												notice: cell.notice,
											},
											onEmit: {
												RequestedGenerate: () => Message.RanCell({ index }),
												RequestedRetry: () => Message.RanCell({ index }),
												RequestedKeep: () => undefined,
												RequestedDiscard: () => undefined,
												RequestedStop: () => undefined,
											},
										}),
									),
								),
							),
						),
					),
					h.div
						.attrs(sx(gallery.row))
						.children(h.button.attrs({ type: "button" }).on("click", Message.ClickedReset()).children("Reset")),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
