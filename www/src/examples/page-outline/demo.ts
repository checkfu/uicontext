import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PageOutline } from "../../../../src/PageOutline.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../../../src/tokens.stylex.ts"

// a long plan in its own scroll: the marks at its edge open into the sections' names; one jumps there

const styles = stylex.create({
	frame: { containerType: "inline-size", blockSize: 420, inlineSize: "100%", overflowY: "auto", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	body: { display: "grid", gap: space.xl, paddingBlock: space.xl, paddingInlineStart: `calc(${space.xxl} + ${space.md})`, paddingInlineEnd: space.xl },
	heading: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, scrollMarginBlockStart: space.lg },
	text: { margin: 0, color: color.muted, fontSize: font.base, lineHeight: leading.body, maxInlineSize: "60ch" },
})

const sections = [
	{ id: "outline-why", label: "Why now", text: "Volunteers sign up on paper at the front desk. Half the sheets never reach the coordinators, and the ones that do arrive a week late." },
	{ id: "outline-scope", label: "Scope", text: "A sign-up form on the library's site, a list the coordinators share, and a reminder the day before each shift." },
	{ id: "outline-out", label: "Left out", level: 2 as const, text: "Payments, background checks and a phone app wait for the next round." },
	{ id: "outline-plan", label: "Plan", text: "Two weeks on the form, one on the shared list, one on reminders, then a month with two branches before the rest join." },
	{ id: "outline-risks", label: "Risks", text: "Branches with no staff email can't confirm sign-ups. Older volunteers may keep using paper, so the desk keeps a printed sheet for a while." },
	{ id: "outline-done", label: "Done when", text: "Every branch takes sign-ups online, coordinators stop retyping sheets, and no-shows drop by a third." },
]

export const PlanOutline = Html.component({ name: "PlanOutline", model: Schema.Struct({}) }).make({
	init: () => ({}),
	view: (h) =>
		h.div.attrs(sx(styles.frame)).children(
			PageOutline(h, { props: { label: "Sections of the plan", sections: sections.map(({ id, label, level }) => ({ id, label, ...(level === undefined ? {} : { level }) })) } }),
			h.div.attrs(sx(styles.body)).children(
				...sections.map((s) => h.section.key(s.id).children(
					h.h3.attrs({ id: s.id, ...sx(styles.heading) }).children(s.label),
					h.p.attrs(sx(styles.text)).children(s.text),
					h.p.attrs(sx(styles.text)).children("Each section runs long enough to scroll, so the lit mark follows along as you read."),
				)),
			),
		),
})

export const example = { title: "Volunteer sign-up plan", description: "Hover the marks at the start edge, or Tab into them, to see the sections; the one being read is lit." }
