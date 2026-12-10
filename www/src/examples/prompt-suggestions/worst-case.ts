import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PromptSuggestions, promptOf, type PromptSuggestion } from "../../../../src/chat/PromptSuggestions.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle, longUrl } from "../_shared/worst-data.ts"

const Message = UiSchema.TaggedEnum({ PickedSuggestion: { prompt: Schema.String } })

const styles = stylex.create({
	frame: { display: "grid", gap: space.xl, inlineSize: "min(100%, 40rem)" },
	picked: { margin: 0, color: color.muted, fontSize: font.sm, textAlign: "center", minHeight: "1.5em", overflowWrap: "anywhere" },
})

// a title with no detail, a 120-character title, a URL with nowhere to break, Arabic and a one-letter title
const cards: ReadonlyArray<PromptSuggestion> = [
	{ id: "long", title: longTitle, detail: "and draft the fix for the PDF template, the tests and the release note for customers" },
	{ id: "url", title: "Summarize", detail: longUrl },
	{ id: "ar", title: "اكتب رسالة ترحيب", detail: "للعملاء الجدد في نورثويند" },
	{ id: "x", title: "x" },
]

// eight chips, one with a German word, one Chinese, one with an emoji and a mark that doesn't exist
const chips: ReadonlyArray<PromptSuggestion> = [
	{ id: "de", title: germanLabel, icon: "page" },
	{ id: "zh", title: "总结第三季度报告", icon: "document" },
	{ id: "emoji", title: "🎉 Plan a party", icon: "rocket" },
	{ id: "q", title: "Q", icon: "search" },
	{ id: "code", title: "Write a retry helper with exponential backoff and jitter", icon: "code", prompt: "Write a retry helper with exponential backoff and jitter in TypeScript, with tests" },
	{ id: "chart", title: "Chart 10,000 rows", icon: "chart" },
	{ id: "table", title: "Compare plans", icon: "table" },
	{ id: "idea", title: "Brainstorm names", icon: "idea" },
]

export const PromptSuggestionsWorstCase = Html.component({
	name: "PromptSuggestionsWorstCase",
	model: Schema.Struct({ picked: Schema.String }),
	message: Message,
}).make({
	init: () => ({ picked: "" }),
	update: { PickedSuggestion: ($, { prompt }) => $.evolve({ picked: prompt }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			PromptSuggestions(h, { suggestions: cards, onSelect: (s) => Message.PickedSuggestion({ prompt: promptOf(s) }) }),
			PromptSuggestions(h, { suggestions: chips, variant: "chips", onSelect: (s) => Message.PickedSuggestion({ prompt: promptOf(s) }) }),
			h.p.attrs({ role: "status", ...sx(styles.picked) }).children(model.picked === "" ? "" : `Sends “${model.picked}”`),
		),
})

export const example = { title: "Worst case" }
