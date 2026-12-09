import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { AiDraft, AiDraftStatus } from "../../../../src/AiDraft.ts"
import { Button } from "../../../../src/Button.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	page: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, inlineSize: "min(100%, 40rem)" },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.lg, color: color.fg },
	asks: { display: "flex", flexWrap: "wrap", gap: space.sm },
	posted: { margin: 0, fontSize: font.sm, color: color.muted, whiteSpace: "pre-wrap" },
})

// what the stand-in writer answers, by action
const answers: Readonly<Record<string, { readonly title: string; readonly text: string }>> = {
	spec: {
		title: "Draft a spec",
		text: "## Goal\nCustomers export invoices as CSV from the billing page.\n\n## Scope\n- One file per month, every column the table shows\n- Large exports arrive by email\n\n## Open questions\n- Do refunds get their own rows?",
	},
	next: {
		title: "Suggest next steps",
		text: "1. Agree on refunds with finance.\n2. Build the export behind a flag.\n3. Ask two customers to try it before it ships.",
	},
}

const Message = UiSchema.TaggedEnum({
	Picked: { value: Schema.String },
	ReceivedWords: { run: Schema.Number },
	Stopped: {},
	Confirmed: { destination: Schema.String, text: Schema.String },
	Discarded: {},
	Closed: {},
	Rated: { rating: Schema.NullOr(Schema.Literals(["up", "down"])) },
})

// stands in for the model: a first word after 600ms, then a few every 60ms
const WaitForWords = Command.make("Example.WaitForDraftWords", { args: { run: Schema.Number, first: Schema.Boolean } }, ({ run, first }) =>
	Effect.sleep(first ? "600 millis" : "60 millis").pipe(Effect.as(Message.ReceivedWords({ run }))),
)

const places = [{ id: "comment", label: "Post as a comment" }, { id: "description", label: "Replace the description" }]

export const DraftFromIssue = Html.component({
	name: "DraftFromIssue",
	model: Schema.Struct({ action: Schema.NullOr(Schema.String), status: AiDraftStatus, shown: Schema.Number, run: Schema.Number, posted: Schema.String, note: Schema.String, rating: Schema.NullOr(Schema.Literals(["up", "down"])) }),
	message: Message,
}).make({
	init: () => ({ action: "spec", status: "draft", shown: answers["spec"]!.text.split(" ").length, run: 0, posted: "", note: "", rating: null }),
	update: {
		Picked: ($, { value }) => $.evolve({ action: value, status: "writing", shown: 0, run: (n) => n + 1, rating: null }).run(WaitForWords.make({ run: $.model.run + 1, first: true })),
		ReceivedWords: ($, { run }) => {
			if (run !== $.model.run || $.model.status !== "writing" || $.model.action === null) return $.model
			const total = (answers[$.model.action]?.text ?? "").split(" ").length
			const shown = Math.min(total, $.model.shown + 3)
			return shown === total ? $.evolve({ status: "draft", shown }) : $.evolve({ shown }).run(WaitForWords.make({ run, first: false }))
		},
		Stopped: ($) => $.evolve({ status: "draft" }),
		// nothing changes on the page until the person confirms
		Confirmed: ($, { destination, text }) =>
			$.evolve({ status: "applied", posted: text, note: destination === "comment" ? "Posted as a comment on ENG-12." : "Replaced the description of ENG-12." }),
		Discarded: ($) => $.evolve({ action: null }),
		Closed: ($) => $.evolve({ action: null }),
		Rated: ($, { rating }) => $.evolve({ rating }),
	},
	view: (h, model) => {
		const answer = model.action === null ? undefined : answers[model.action]
		return h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs(sx(styles.title)).children("ENG-12 Export invoices as CSV"),
				h.div.attrs(sx(styles.asks)).children(
					...Object.entries(answers).map(([value, a]) =>
						Button(h, { size: "sm", emphasis: "outline" }).attrs(model.status === "writing" && model.action !== null ? { "aria-disabled": "true" } : {}).on("click", Message.Picked({ value })).children(a.title)),
				),
			),
			answer !== undefined && AiDraft(h, {
				key: `draft-${model.run}`,
				props: {
					id: `draft-${model.run}`,
					title: answer.title,
					source: "From ENG-12",
					status: model.status,
					text: answer.text.split(" ").slice(0, model.shown).join(" "),
					writingLabel: "Reading the issue…",
					destinations: places,
					...(model.status === "applied" ? { note: model.note } : {}),
					rating: model.rating,
				},
				onEmit: {
					RequestedConfirm: ({ destination, text }) => Message.Confirmed({ destination, text }),
					RequestedDiscard: () => Message.Discarded(),
					RequestedStop: () => Message.Stopped(),
					RequestedClose: () => Message.Closed(),
					RequestedRate: ({ rating }) => Message.Rated({ rating }),
				},
			}),
			model.posted !== "" && h.p.attrs(sx(styles.posted)).children(model.posted),
		)
	},
})

export const example = {
	title: "Draft from an issue",
	description: "Ask for a spec or next steps. The draft streams in with Stop; edit it, pick where it goes, and confirm. Nothing on the page changes until you do.",
}
