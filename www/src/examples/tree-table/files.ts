import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { formatNumber } from "../../../../src/domain/Format.ts"
import { sx } from "../../../../src/Sx.ts"
import { TreeTable, TreeTableRow } from "../../../../src/TreeTable.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 40rem)" },
	panel: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden" },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
})

// a shared drive: the top folders come with the page, a folder's files load when it opens
const top: ReadonlyArray<TreeTableRow> = [
	{ id: "design", parent: null, cells: { name: "Design", size: 2_140, modified: "Today" }, hasChildren: true },
	{ id: "finance", parent: null, cells: { name: "Finance", size: 312, modified: "Yesterday" }, hasChildren: true },
	{ id: "legal", parent: null, cells: { name: "Legal", size: 96, modified: "Nov 28" }, hasChildren: true },
	{ id: "roadmap.pdf", parent: null, cells: { name: "Roadmap 2027.pdf", size: 4.2, modified: "Nov 30" } },
]

const below: Readonly<Record<string, ReadonlyArray<readonly [string, number, string]>>> = {
	design: [["Brand guidelines.pdf", 38, "Today"], ["Icons.fig", 1_204, "Today"], ["Onboarding flows.fig", 898, "Dec 2"]],
	finance: [["Q4 forecast.xlsx", 2.8, "Yesterday"], ["Invoices", 309, "Dec 1"]],
	legal: [["Master services agreement.docx", 0.4, "Nov 28"], ["Data processing addendum.pdf", 95.6, "Nov 12"]],
}

const Message = UiSchema.TaggedEnum({
	ChangedExpanded: { expanded: Schema.Array(Schema.String) },
	ChangedSelected: { selected: Schema.Array(Schema.String) },
	Loaded: { parent: Schema.String, rows: Schema.Array(TreeTableRow) },
	OpenedFile: { id: Schema.String },
})

// stands in for the API: answers after a moment
const LoadFolder = Command.make("TreeTableFiles.LoadFolder", { args: { parent: Schema.String } }, ({ parent }) =>
	Effect.sleep(700).pipe(
		Effect.as(Message.Loaded({ parent, rows: (below[parent] ?? []).map(([name, size, modified]) => ({ id: `${parent}/${name}`, parent, cells: { name, size, modified } })) })),
	),
)

export const DriveFiles = Html.component({
	name: "DriveFiles",
	model: Schema.Struct({ rows: Schema.Array(TreeTableRow), expanded: Schema.Array(Schema.String), selected: Schema.Array(Schema.String), opened: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ rows: top, expanded: [], selected: [], opened: null }),
	update: {
		ChangedExpanded: ($, { expanded }) => {
			const missing = expanded.filter((id) => !$.model.expanded.includes(id) && !$.model.rows.some((r) => r.parent === id))
			return missing.reduce((step, parent) => step.run(LoadFolder.make({ parent })), $.evolve({ expanded }))
		},
		ChangedSelected: ($, { selected }) => $.evolve({ selected }),
		Loaded: ($, { rows }) => $.evolve({ rows: [...$.model.rows, ...rows] }),
		OpenedFile: ($, { id }) => $.evolve({ opened: id }),
	},
	view: (h, model) => {
		// a ticked folder's size already counts its files
		const megabytes = model.rows
			.filter((r) => model.selected.includes(r.id) && (r.parent === null || !model.selected.includes(r.parent)))
			.reduce((sum, r) => sum + (typeof r.cells["size"] === "number" ? r.cells["size"] : 0), 0)
		return h.div.attrs(sx(styles.wrap)).children(
			h.div.attrs(sx(styles.panel)).children(
				TreeTable(h, {
					props: {
						label: "Files",
						columns: [
							{ key: "name", label: "Name" },
							{ key: "modified", label: "Modified", width: "7rem", optional: true },
							{ key: "size", label: "Size (MB)", format: "number", width: "7rem" },
						],
						rows: model.rows,
						expanded: model.expanded,
						selected: model.selected,
						selection: "multiple",
						density: "comfortable",
					},
					onEmit: {
						RequestedExpanded: ({ expanded }) => Message.ChangedExpanded({ expanded }),
						RequestedChange: ({ selected }) => Message.ChangedSelected({ selected }),
						RequestedOpen: ({ id }) => Message.OpenedFile({ id }),
					},
				}),
			),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.note) }).children([
				model.selected.length === 0 ? "Nothing selected" : `${model.selected.length} selected, ${formatNumber(megabytes, "en-US", { maximumFractionDigits: 1 })} MB`,
				model.opened === null ? "" : ` · Opened ${model.rows.find((r) => r.id === model.opened)?.cells["name"] ?? ""}`,
			].join("")),
		)
	},
})

export const example = { title: "Files, loaded as they open", description: "`selection: \"multiple\"` adds a checkbox to each row; ticking a folder ticks what's in it. A folder with `hasChildren` loads its files when it opens.", order: 1 }
