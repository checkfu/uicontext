import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { slaClockFor, slaLengthLabel, type SlaRules } from "../../../../src/domain/Sla.ts"
import { SlaBadge } from "../../../../src/SlaBadge.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Rules by plan",
	description: "Each plan gives a ticket its own length; a plan without a rule starts no clock.",
}

const styles = stylex.create({
	list: { display: "grid", gridTemplateColumns: "auto auto auto", alignItems: "center", justifyContent: "start", columnGap: space.lg, rowGap: space.sm, margin: 0, padding: 0 },
	plan: { fontSize: font.sm, color: color.fg },
	length: { fontSize: font.sm, color: color.muted },
	row: { display: "contents" },
})

const now = "2026-12-09T15:00:00.000Z"

// a help desk's reply targets: paid plans get an answer sooner
const rules: SlaRules = {
	enterprise: { amount: 4, unit: "hours" },
	team: { amount: 24, unit: "hours" },
	starter: { amount: 3, unit: "businessDays" },
}

const tickets = [
	{ plan: "enterprise", name: "Enterprise", opened: "2026-12-09T13:20:00.000Z" },
	{ plan: "team", name: "Team", opened: "2026-12-08T20:00:00.000Z" },
	{ plan: "starter", name: "Starter", opened: "2026-12-04T16:00:00.000Z" },
	{ plan: "free", name: "Free", opened: "2026-12-09T09:00:00.000Z" },
]

export const SlaRulesDemo = <M>(h: Html.H<M>) =>
	h.div.attrs({ role: "list", "aria-label": "Reply targets by plan", ...sx(styles.list) }).children(
		...tickets.map(({ plan, name, opened }) => {
			const clock = slaClockFor(rules, plan, opened)
			return h.div.attrs({ role: "listitem", ...sx(styles.row) }).children(
				h.span.attrs(sx(styles.plan)).children(name),
				h.span.attrs(sx(styles.length)).children(slaLengthLabel(rules[plan])),
				clock === null ? h.span : SlaBadge(h, { clock, now }),
			)
		}),
	)
