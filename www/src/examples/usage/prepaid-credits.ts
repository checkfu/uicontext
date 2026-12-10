import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { CreditGrant, creditBalance, drawCredits, limitPassed, UsageMeter } from "../../../../src/Usage.ts"
import { liveRegion, sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 28rem)", display: "flex", flexDirection: "column", gap: space.lg },
	grants: { margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: space.xs, fontSize: font.sm },
	grant: { display: "flex", justifyContent: "space-between", gap: space.md, fontVariantNumeric: "tabular-nums" },
	ended: { color: color.faint },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.sm, color: color.muted },
})

const NOW = "2026-03-02T09:00:00.000Z"
/** what one summary costs, in credits */
const COST = 6
const WEEKLY_CAP = 40

const names: Readonly<Record<string, string>> = { welcome: "Welcome credits", refund: "Goodwill refund", pack: "500-credit pack", old: "Last year's pack" }
const ends = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })

const Message = UiSchema.TaggedEnum({ ClickedRun: {} })

export const PrepaidCredits = Html.component({
	name: "PrepaidCredits",
	model: Schema.Struct({ grants: Schema.Array(CreditGrant), spent: Schema.Number, said: Schema.String }),
	message: Message,
}).make({
	init: () => ({
		grants: [
			{ id: "pack", left: 412, expires: "2027-01-15T00:00:00.000Z" },
			{ id: "welcome", left: 9, expires: "2026-03-09T00:00:00.000Z" },
			{ id: "refund", left: 25, expires: "2026-04-30T00:00:00.000Z" },
			{ id: "old", left: 60, expires: "2026-02-01T00:00:00.000Z" },
		],
		spent: 28,
		said: "",
	}),
	update: {
		ClickedRun: ($) => {
			const over = limitPassed([{ cap: WEEKLY_CAP, spent: $.model.spent }], COST)
			if (over !== undefined) return $.evolve({ said: `Not run: that passes this week's limit of ${WEEKLY_CAP} credits.` })
			const { grants, short } = drawCredits($.model.grants, COST, NOW)
			if (short > 0) return $.evolve({ said: "Not run: not enough credits left." })
			return $.evolve({ grants, spent: $.model.spent + COST, said: `Ran it for ${COST} credits.` })
		},
	},
	view: (h, model) =>
		h.section.attrs({ "aria-label": "Prepaid credits", ...sx(styles.frame) }).children(
			UsageMeter(h, { label: "This week", used: model.spent, limit: WEEKLY_CAP, unit: "credits", atLimit: "Summaries wait until Monday." }),
			h.p.attrs(sx(styles.said)).children(`${creditBalance(model.grants, NOW)} credits left, the soonest to end spent first`),
			h.ul.attrs(sx(styles.grants)).children(
				...model.grants.map((g) => {
					const ended = g.expires <= NOW
					return h.li.attrs(sx(styles.grant, ended && styles.ended)).children(
						h.span.children(names[g.id] ?? g.id),
						h.span.children(ended ? `Ended ${ends(g.expires)}` : `${g.left} left · ends ${ends(g.expires)}`),
					)
				}),
			),
			h.div.children(Button(h).attr("type", "button").on("click", Message.ClickedRun()).children(`Summarize (${COST} credits)`)),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.said) }).children(model.said),
		),
})

export const example = {
	title: "Prepaid credits",
	description: "Credits come in grants that each end on their own date. A run draws on the soonest to end first, and stops at the weekly limit.",
	order: 2,
}
