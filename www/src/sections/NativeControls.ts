import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../src/Button.ts"
import { Callout } from "../../../src/Callout.ts"
import { DataTable } from "../../../src/DataTable.ts"
import { FormField, Input, Select } from "../../../src/FormControls.ts"
import { StatusBadge } from "../../../src/kit/Status.ts"
import { PageHeader } from "../../../src/PageHeader.ts"
import { sx } from "../../../src/Sx.ts"
import { space } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"

const rows = [
	{ id: "workflow-1", name: "Daily digest", status: "Complete", duration: 18 },
	{ id: "workflow-2", name: "Document index", status: "In Progress", duration: 42 },
	{ id: "workflow-3", name: "Inbox summary", status: "Complete", duration: 6 },
] as const
const styles = stylex.create({
	form: { display: "flex", alignItems: "start", flexWrap: "wrap", gap: space.lg },
	field: { inlineSize: "min(100%, 17rem)" },
	submit: { alignSelf: "start", marginBlockStart: "1.4rem" },
})

const Message = UiSchema.TaggedEnum({
	SubmittedFilters: { name: Schema.String, status: Schema.String },
	ChangedName: {},
})

export const NativeControlsSection = Html.component({
	name: "NativeControlsSection",
	model: Schema.Struct({ name: Schema.String, status: Schema.String, error: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ name: "", status: "", error: false }),
	update: {
		SubmittedFilters: ($, { name, status }) => {
			const query = name.trim()
			return query.length === 1 ? $.evolve({ error: true }) : { name: query, status, error: false }
		},
		ChangedName: ($) => $.evolve({ error: false }),
	},
	view: (h, model) => Section(h, {
		title: "Native forms and tables",
		children: [
			PageHeader(h, { title: "Run history", headingLevel: 3, description: "Find a workflow run by name or status." }),
			h.form.attrs(sx(styles.form))
				.on("submit", ({ fields }) => Message.SubmittedFilters({ name: fields.name ?? "", status: fields.status ?? "" }))
				.children(
					FormField(h, {
						id: "run-filter-name",
						label: "Workflow",
						description: "Search by all or part of a name.",
						...(model.error ? { error: "Enter at least two characters." } : {}),
						style: styles.field,
					}, (attrs) =>
						Input(h).attrs({ ...attrs, type: "search", name: "name", autocomplete: "off", placeholder: "Daily digest…" })
							.on("input", Message.ChangedName()),
					),
					FormField(h, { id: "run-filter-status", label: "Status", style: styles.field }, (attrs) =>
						Select(h).attrs(attrs).attr("name", "status").children(
							h.option.attr("value", "").children("All statuses"),
							h.option.attr("value", "Complete").children("Complete"),
							h.option.attr("value", "In Progress").children("In Progress"),
						),
					),
					Button(h, { type: "submit", tone: "primary", style: styles.submit }).children("Apply Filters"),
				),
			DataTable(h, {
				caption: "Workflow runs",
				rows: rows.filter((row) =>
					row.name.toLowerCase().includes(model.name.toLowerCase()) && (model.status === "" || model.status === row.status),
				),
				rowKey: (row) => row.id,
				columns: [
					{ key: "name", heading: "Workflow", rowHeader: true, cell: (row) => row.name },
					{ key: "status", heading: "Status", cell: (row) =>
						StatusBadge(h, { tone: row.status === "Complete" ? "success" : "info", label: row.status }) },
					{ key: "duration", heading: "Duration", numeric: true, cell: (row) => `${row.duration} s` },
				],
				empty: "No workflow runs match these filters.",
			}),
			Callout(h, "info", "Run durations are shown in seconds."),
		],
	}),
})
