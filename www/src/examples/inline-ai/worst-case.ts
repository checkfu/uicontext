import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { InlineAi, type InlineAiPreset, type InlineAiStatus } from "../../../../src/InlineAi.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle, longUrl } from "../_shared/worst-data.ts"

const styles = stylex.create({
	column: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xl, inlineSize: "min(100%, 38rem)" },
	cells: { display: "grid", gridTemplateColumns: "8rem minmax(0, 12rem)", gap: space.sm, alignItems: "center", fontSize: font.sm, color: color.fg },
	company: { minInlineSize: 0, overflowWrap: "anywhere" },
})

const presets: ReadonlyArray<InlineAiPreset> = [
	{ id: "improve", label: "Improve writing", prompt: "Improve the writing", group: "Edit" },
	{ id: "german", label: "Ins Deutsche übersetzen und Benachrichtigungseinstellungen erklären", prompt: "Translate into German", group: "Übersetzen" },
	{ id: "ja", label: "日本語に翻訳", prompt: "Translate into Japanese", group: "Übersetzen" },
	{ id: "ar", label: "ترجم إلى العربية", prompt: "Translate into Arabic", group: "Übersetzen" },
	...Array.from({ length: 8 }, (_, i): InlineAiPreset => ({ id: `tone-${i}`, label: `Tone ${i + 1}`, prompt: `Use tone ${i + 1}`, group: "Tone" })),
]

const original = `${longTitle}. See ${longUrl} for the full thread, which has 1,284 replies.`
const result = `Long company names are cut off on invoice PDFs when the legal entity includes a registration number. 詳しくは ${longUrl} をご覧ください。 التفاصيل في الرابط.`

// cells: an answer with nowhere to break, Chinese, a long failure, a refusal, a person's own edit
const cells: ReadonlyArray<{ readonly company: string; readonly status: InlineAiStatus; readonly result: string; readonly notice?: string }> = [
	{ company: "Northwind Industries Holdings International", status: "succeeded", result: `${germanLabel}verwaltungssoftware` },
	{ company: "株式会社サンプル", status: "succeeded", result: "産業機械の製造と販売" },
	{ company: "J", status: "failed", result: "", notice: "The model didn't answer within 60 seconds. Try again, or shorten the prompt so it reads fewer sources." },
	{ company: "شركة الأمل", status: "refused", result: "", notice: "Your workspace has used all 10,000 credits for December." },
	{ company: "🦊 Fox & Co.", status: "edited", result: "Pet food, typed by a person" },
]

export const InlineAiWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(
		InlineAi(h, {
			key: "block",
			props: {
				id: "worst",
				agentId: "inline-ai-worst",
				status: "proposed",
				result,
				original,
				prompt: `Rewrite this so a customer understands it, keep the link, and say it in English, 日本語 and العربية. ${"Be brief. ".repeat(20).trim()}`,
				presets,
				keepOptions: [
					{ id: "replace", label: "Replace selection" },
					{ id: "below", label: "Insert below as a new paragraph with a link back to the original" },
				],
				usage: "Uses 12 of your 10,000 credits",
			},
		}),
		h.div.attrs(sx(styles.cells)).children(
			cells.flatMap((cell) => [
				h.span.key(`${cell.company}-name`).attrs({ dir: "auto", ...sx(styles.company) }).children(cell.company),
				InlineAi(h, {
					key: cell.company,
					props: {
						id: cell.company,
						agentId: `inline-ai-worst-cell:${cell.company}`,
						variant: "cell",
						label: `Industry for ${cell.company}`,
						status: cell.status,
						result: cell.result,
						prompt: "The company's industry, in a few words",
						generatedAt: "2019-02-28T10:00:00Z",
						timeZone: "UTC",
						usage: "Uses 1 credit",
						...(cell.notice === undefined ? {} : { notice: cell.notice }),
					},
				}),
			]),
		),
	)

export const example = { title: "Worst case" }
