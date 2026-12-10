import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Block, fromMarkdown, plainText } from "../../../../src/Blocks.ts"
import { alignBlocks, applyBlockChange, blockChanges } from "../../../../src/domain/BlockChanges.ts"
import { ChangeDecision, SuggestedEdits } from "../../../../src/SuggestedEdits.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	page: { display: "grid", gap: space.lg, inlineSize: "min(100%, 40rem)" },
	text: { margin: 0, fontSize: font.base, lineHeight: leading.prose, color: color.fg },
})

const page = fromMarkdown("Your laptop arrives at least 2 working days before you start.\n\nHave lunch with your buddy; it's on us.\n\nRead the handbook in your first week.")
// what a model writes back: every block new
const proposed = fromMarkdown("Your laptop arrives 2 working days before you start.\n\nRead the handbook in your first week.\n\n- [ ] Pick your benefits by your second Friday.")
const changes = blockChanges(page, alignBlocks(page, proposed))

const Message = UiSchema.TaggedEnum({
	Decided: { index: Schema.Number, how: Schema.String, force: Schema.Boolean },
	Settled: { how: Schema.String },
})

export const ReviewSuggestedEdits = Html.component({
	name: "ReviewSuggestedEdits",
	model: Schema.Struct({ blocks: Schema.Array(Block), decisions: Schema.Array(ChangeDecision) }),
	message: Message,
}).make({
	init: () => ({ blocks: page, decisions: changes.map(() => "pending" as const) }),
	update: {
		Decided: ($, { index, how, force }) => {
			const applied = how === "accept" ? applyBlockChange($.model.blocks, changes[index]!, force).blocks : $.model.blocks
			if (applied === null) return $.model
			return $.evolve({ blocks: applied, decisions: (d) => d.map((x, i) => (i === index ? (how === "accept" ? "accepted" : "rejected") : x)) })
		},
		Settled: ($, { how }) => {
			let blocks = $.model.blocks
			const decisions = $.model.decisions.map((d, i) => {
				if (d !== "pending") return d
				if (how !== "accept") return "rejected" as const
				const applied = applyBlockChange(blocks, changes[i]!).blocks
				if (applied === null) return d
				blocks = applied
				return "accepted" as const
			})
			return $.evolve({ blocks, decisions })
		},
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.page)).children(
			SuggestedEdits(h, {
				props: {
					id: "onboarding",
					by: { id: "scribe", name: "Scribe", kind: "agent" },
					summary: "Tightened the first steps and added the benefits deadline.",
					changes: changes.map((change, i) => ({ change, decision: model.decisions[i] ?? "pending" })),
				},
				onEmit: {
					RequestedAccept: ({ index, force }) => Message.Decided({ index, how: "accept", force }),
					RequestedReject: ({ index }) => Message.Decided({ index, how: "reject", force: false }),
					RequestedSettle: ({ how }) => Message.Settled({ how }),
				},
			}),
			...model.blocks.map((b) => h.p.key(b.id).attrs(sx(styles.text)).children(`${b.type === "todo" ? "☐ " : ""}${plainText(b.content)}`)),
		),
})

export const example = {
	title: "Review an agent's edits",
	description: "Accept or reject each change, or all at once. The page below takes each accepted change.",
}
