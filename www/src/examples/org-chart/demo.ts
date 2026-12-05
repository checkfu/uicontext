import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { OrgChart, type OrgPerson } from "../../../../src/OrgChart.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "100%" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

export const people: ReadonlyArray<OrgPerson> = [
	{ id: "ceo", name: "Maren Holt", title: "Chief Executive", manager: null },
	{ id: "cto", name: "Tomasz Wieczorek", title: "Chief Technology Officer", manager: "ceo", team: "Engineering" },
	{ id: "coo", name: "Adaeze Nwosu", title: "Chief Operating Officer", manager: "ceo", team: "Operations" },
	{ id: "cpo", name: "Lucía Ferrer", title: "Head of Product", manager: "ceo", team: "Product" },
	{ id: "eng1", name: "Kenji Arai", title: "Engineering Manager, Platform", manager: "cto", team: "Platform" },
	{ id: "eng2", name: "Sofia Lindqvist", title: "Engineering Manager, Apps", manager: "cto", team: "Apps" },
	{ id: "sec", name: "Security Lead", title: "Reports to the CTO", manager: "cto", open: true, note: "Interviewing" },
	{ id: "p1", name: "Ravi Menon", title: "Staff Engineer", manager: "eng1", note: "Lisbon" },
	{ id: "p2", name: "Hannah Okoye", title: "Senior Engineer", manager: "eng1" },
	{ id: "p3", name: "Jonas Brandt", title: "Engineer", manager: "eng1", note: "On leave until April" },
	{ id: "a1", name: "Mei Takahashi", title: "Senior Engineer", manager: "eng2" },
	{ id: "a2", name: "Diego Alvarez", title: "Engineer", manager: "eng2" },
	{ id: "ops1", name: "Grace Mutua", title: "Finance Lead", manager: "coo", team: "Finance" },
	{ id: "ops2", name: "Oliver Brooks", title: "People Partner", manager: "coo", team: "People" },
	{ id: "f1", name: "Ines Carvalho", title: "Accountant", manager: "ops1" },
	{ id: "pm1", name: "Yusuf Demir", title: "Product Manager", manager: "cpo" },
	{ id: "pm2", name: "Clara Jensen", title: "Product Designer", manager: "cpo" },
]

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String } })

export const Company = Html.component({
	name: "Company",
	model: Schema.Struct({ said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ said: "" }),
	update: { Opened: ($, { id }) => $.evolve({ said: `Opened ${people.find((p) => p.id === id)?.name ?? id}.` }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			OrgChart(h, {
				key: "company",
				props: { label: "Birchwood", people },
				onEmit: { RequestedOpen: ({ id }) => Message.Opened({ id }), RequestedChange: () => undefined },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "A company", description: "Open a count to see reports. Search opens the way to each match; from the keyboard it's a tree: arrows, Home, End, * and Enter." }
