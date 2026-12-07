import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { rollUp, TreeTable, type TreeTableRow } from "../../../../src/TreeTable.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 44rem)" },
	panel: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden" },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
})

// a year's budget by department and team: each department adds up its teams
const team = (id: string, parent: string, name: string, budget: number, spent: number, owner: string): TreeTableRow => ({
	id,
	parent,
	cells: { name, budget, spent, owner },
})

const leaves: ReadonlyArray<TreeTableRow> = [
	{ id: "eng", parent: null, cells: { name: "Engineering", owner: "Priya Raman" } },
	{ id: "eng/platform", parent: "eng", cells: { name: "Platform", owner: "Marcus Chen" } },
	team("eng/platform/infra", "eng/platform", "Infrastructure", 1_240_000, 1_018_400, "Ana Souza"),
	team("eng/platform/data", "eng/platform", "Data", 860_000, 702_150, "Tomás Ortega"),
	team("eng/product", "eng", "Product engineering", 2_150_000, 1_640_000, "Lena Fischer"),
	team("eng/security", "eng", "Security", 540_000, 498_700, "Kwame Mensah"),
	{ id: "gtm", parent: null, cells: { name: "Go to market", owner: "Sofia Rossi" } },
	team("gtm/sales", "gtm", "Sales", 1_780_000, 1_402_300, "James Walker"),
	team("gtm/marketing", "gtm", "Marketing", 960_000, 1_011_200, "Yuki Tanaka"),
	team("gtm/success", "gtm", "Customer success", 610_000, 455_900, "Nadia Haddad"),
	{ id: "ops", parent: null, cells: { name: "Operations", owner: "Daniel Kim" } },
	team("ops/finance", "ops", "Finance", 380_000, 301_000, "Grace Liu"),
	team("ops/people", "ops", "People", 420_000, 377_800, "Omar Farouk"),
]

const rows = rollUp(leaves, ["budget", "spent"]).map((row) => {
	const { budget, spent } = row.cells
	return typeof budget === "number" && typeof spent === "number" ? { ...row, cells: { ...row.cells, used: spent / budget } } : row
})

const Message = UiSchema.TaggedEnum({
	ChangedExpanded: { expanded: Schema.Array(Schema.String) },
	ChangedSelected: { selected: Schema.Array(Schema.String) },
	OpenedTeam: { id: Schema.String },
})

export const TeamBudgets = Html.component({
	name: "TeamBudgets",
	model: Schema.Struct({ expanded: Schema.Array(Schema.String), selected: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ expanded: ["eng", "eng/platform"], selected: ["eng/platform/data"] }),
	update: {
		ChangedExpanded: ($, { expanded }) => $.evolve({ expanded }),
		ChangedSelected: ($, { selected }) => $.evolve({ selected }),
		OpenedTeam: ($, { id }) => $.evolve({ selected: [id] }),
	},
	view: (h, model) => {
		const picked = rows.find((r) => r.id === model.selected[0])
		return h.div.attrs(sx(styles.wrap)).children(
			h.div.attrs(sx(styles.panel)).children(
				TreeTable(h, {
					props: {
						label: "Budget by team",
						columns: [
							{ key: "name", label: "Team" },
							{ key: "budget", label: "Budget", format: "currency", width: "7rem" },
							{ key: "spent", label: "Spent", format: "currency", width: "7rem" },
							{ key: "used", label: "Used", format: "percent", width: "4.5rem" },
							{ key: "owner", label: "Owner", width: "9rem", optional: true },
						],
						rows,
						expanded: model.expanded,
						selected: model.selected,
						currency: "USD",
						locale: "en-US",
					},
					onEmit: {
						RequestedExpanded: ({ expanded }) => Message.ChangedExpanded({ expanded }),
						RequestedChange: ({ selected }) => Message.ChangedSelected({ selected }),
						RequestedOpen: ({ id }) => Message.OpenedTeam({ id }),
					},
				}),
			),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.note) }).children(picked === undefined ? "Nothing selected" : `${String(picked.cells["name"])}, run by ${String(picked.cells["owner"])}`),
		)
	},
})

export const example = { title: "Budget by team", description: "Departments add up their teams with `rollUp`. Arrow keys move, Right and Left open and close, Space selects." }
