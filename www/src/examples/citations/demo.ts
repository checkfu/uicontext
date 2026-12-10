import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type Citation, CitedProse, CiteList } from "../../../../src/Cite.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, tracking } from "../../../../src/tokens.stylex.ts"

// An assistant's answer about churn, with its sources. Hover or focus a number to see what it
// points to and the passage it used; press it to open the source beside the answer.

const styles = stylex.create({
	answer: { display: "flex", flexDirection: "column", gap: space.lg, inlineSize: "min(36rem, 100%)", paddingBlockStart: space.xxl },
	heading: { margin: 0, color: color.muted, fontSize: font.xs, fontWeight: 600, textTransform: "uppercase", letterSpacing: tracking.caps },
	opened: { margin: 0, color: color.muted, fontSize: font.sm },
})

const sources: ReadonlyArray<Citation> = [
	{
		id: "forecast",
		label: "1",
		title: "Q3 retention forecast",
		kind: "file",
		source: "Finance / Forecasts",
		snippet: "Monthly churn fell from 3.1% in June to 2.4% in September.",
	},
	{
		id: "interviews",
		label: "2",
		title: "Customer interviews: onboarding",
		kind: "page",
		source: "Research",
		snippet: "Seven of nine admins said the import checklist got them live in a day.",
	},
	{
		id: "thread",
		label: "3",
		title: "Pricing change rollout",
		kind: "message",
		source: "#revenue",
		snippet: "Annual plans moved to the default on the pricing page on August 4.",
	},
]

const answer = [
	"Churn dropped about **a fifth** this quarter [1]. Two changes line up with it:",
	"",
	"- The new import checklist, which admins credit for getting their team live in a day [2].",
	"- Annual plans became the default on the pricing page in early August [3].",
	"",
	"The forecast doesn't separate the two, so treat the split between them as unknown.",
].join("\n")

const Message = UiSchema.TaggedEnum({ OpenedSource: { id: Schema.String } })

export const ChurnAnswer = Html.component({
	name: "ChurnAnswer",
	model: Schema.Struct({ opened: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ opened: null }),
	update: { OpenedSource: ($, { id }) => $.evolve({ opened: id }) },
	view: (h, { opened }) =>
		h.article.attrs({ "aria-label": "Answer", ...sx(styles.answer) }).children(
			CitedProse(h, answer, sources, { onOpen: (id) => Message.OpenedSource({ id }) }),
			h.h3.attrs(sx(styles.heading)).children("Sources"),
			CiteList(h, { citations: sources, onOpen: (id) => Message.OpenedSource({ id }) }),
			h.p
				.attrs({ role: "status", ...sx(styles.opened) })
				.children(opened === null ? "" : `Opened “${sources.find((s) => s.id === opened)?.title ?? opened}” beside the answer.`),
		),
})

export const example = { title: "An answer with sources" }
