import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { Activity } from "../../../../src/Activity.ts"
import { Detail } from "../../../../src/Detail.ts"
import { Item, Value } from "../../../../src/Property.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, leading } from "../../../../src/tokens.stylex.ts"
import { applyEdit, issueFields, issues } from "../_shared/issues.ts"
import { ada, now, scout } from "../_shared/team.ts"
import { only } from "../../../../src/Emit.ts"

// A triage pass: the arrows in the header, or j and k, open the previous and next issue of the
// list this one came from. The activity slot holds the record's history; the app decides what
// goes there.

const styles = stylex.create({
	frame: { inlineSize: "100%" },
	body: { margin: 0, color: color.muted, lineHeight: leading.prose },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedOpenIssue: { item: Schema.String },
})

export const TriageDetail = Html.component({
	name: "TriageDetail",
	model: Schema.Struct({ records: Schema.Array(Item), open: Schema.String, outcomes: Schema.Array(Outcome) }),
	message: Message,
}).make({
	init: () => ({ records: issues, open: issues[2]!.id, outcomes: [] }),
	update: {
		RequestedEditIssue: ($, { request, item, key, value }) =>
			$.evolve({
				records: (records) => records.map((r) => (r.id === item ? applyEdit(r, key, value) : r)),
				outcomes: (o) => [...o.slice(-10), { _tag: "Accepted", request }],
			}),
		RequestedOpenIssue: ($, { item }) => $.evolve({ open: item }),
	},
	view: (h, { records, open, outcomes }) => {
		const index = Math.max(0, records.findIndex((r) => r.id === open))
		const record = records[index]!
		return h.div.attrs(sx(styles.frame)).children(
			Detail(h, {
				props: {
					agentId: "detail:triage",
					record,
					fields: issueFields,
					titleEditable: true,
					trail: ["Engineering", "Triage", record.prefix ?? record.id],
					position: {
						index,
						count: records.length,
						previous: records[index - 1]?.id ?? null,
						next: records[index + 1]?.id ?? null,
					},
					outcomes,
				},
				onEmit: only({
					RequestedEdit: (edit) => Message.RequestedEditIssue(edit),
					RequestedOpen: ({ item }) => Message.RequestedOpenIssue({ item }),
				}),
				slots: {
					body: h.p.attrs(sx(styles.body)).children(record.note ?? "No description yet."),
					activity: Activity(h, {
						key: record.id,
						props: {
							label: "Activity",
							agentId: "activity:triage",
							now,
							entries: [
								{ id: `${record.id}-1`, actor: ada, action: "created the issue", at: "2026-11-28T09:12:00Z" },
								{
									id: `${record.id}-2`,
									actor: scout,
									onBehalfOf: ada,
									action: "set the priority",
									to: { label: "High" },
									at: "2026-11-30T16:40:00Z",
								},
							],
						},
					}),
				},
			}),
		)
	},
})

export const example = {
	title: "Stepping through a list",
	description: "The arrows in the header, or `j` and `k`, open the previous and next record. Activity sits under the body.",
	order: 2,
	stage: "fill",
	uses: "activity-feed domain",
}
