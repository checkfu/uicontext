import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { Edit, type Item, Value } from "../../../../src/Property.ts"
import { DataGrid } from "../../../../src/DataGrid.ts"
import { sx } from "../../../../src/Sx.ts"
import { applyEdit, issueFields } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// Five thousand issues. Only the rows near the visible part are drawn, so scrolling, sorting and
// moving with the keys stay quick. The records are made once; the Model keeps only the edits the
// app accepted, so the page state stays small.

const areas = ["Billing", "Sign-in", "Search", "Exports", "Notifications", "Admin console", "Mobile app", "Webhooks"]
const problems = [
	"times out for large workspaces",
	"shows the wrong currency",
	"loses the draft on reload",
	"needs an empty state",
	"ignores the saved filter",
	"is slow on the first load",
	"misses keyboard focus",
	"sends a duplicate email",
]
const statuses = ["todo", "doing", "review", "done"]
const priorities = ["urgent", "high", "medium", "low", null]
const assignees = ["ada", "grace", "alan", "scout", null]

const backlog: ReadonlyArray<Item> = Array.from({ length: 5000 }, (_, i) => {
	const n = 5000 - i
	return {
		id: `big-${n}`,
		prefix: `ENG-${n}`,
		title: `${areas[i % areas.length]} ${problems[(i * 7) % problems.length]}`,
		values: {
			status: statuses[(i * 3) % statuses.length]!,
			priority: priorities[(i * 5) % priorities.length]!,
			assignee: assignees[(i * 11) % assignees.length]!,
			labels: i % 3 === 0 ? ["bug"] : i % 3 === 1 ? ["feature"] : [],
			estimate: (i * 13) % 9 || null,
			due: `2027-0${1 + (i % 9)}-${String(1 + (i % 28)).padStart(2, "0")}`,
			customer: [],
			impact: (i % 4) || null,
		},
	}
})

const styles = stylex.create({
	frame: { blockSize: 480, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditBacklog: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedBacklogView: { view: View },
})

// the records with the accepted edits applied, made again only when the edits change
let applied: { readonly edits: ReadonlyArray<Edit>; readonly records: ReadonlyArray<Item> } = { edits: [], records: backlog }
const recordsWith = (edits: ReadonlyArray<Edit>) => {
	if (applied.edits !== edits) {
		const byId = Map.groupBy(edits, (e) => e.item)
		applied = {
			edits,
			records: backlog.map((r) => (byId.get(r.id) ?? []).reduce((record, e) => applyEdit(record, e.key, e.value), r)),
		}
	}
	return applied.records
}

export const LargeBacklog = Html.component({
	name: "LargeBacklog",
	model: Schema.Struct({ edits: Schema.Array(Edit), outcomes: Schema.Array(Outcome), view: View }),
	message: Message,
}).make({
	init: () => ({
		edits: [],
		outcomes: [],
		view: viewOf({ hidden: ["customer", "labels"], sort: [{ key: "due", direction: "asc" }] }),
	}),
	update: {
		RequestedEditBacklog: ($, edit) =>
			$.evolve({
				edits: (edits) => [...edits, edit],
				outcomes: (o) => [...o.slice(-20), { _tag: "Accepted", request: edit.request }],
			}),
		RequestedBacklogView: ($, { view }) => $.evolve({ view }),
	},
	view: (h, { edits, outcomes, view }) =>
		h.div.attrs(sx(styles.frame)).children(
			DataGrid(h, {
				props: {
					label: "Backlog",
					agentId: "table:backlog",
					records: recordsWith(edits),
					fields: issueFields,
					view,
					title: { label: "Issue", editable: true, width: 300 },
					resizable: true,
					movable: true,
					outcomes,
				},
				onEmit: only({
					RequestedEdit: (edit) => Message.RequestedEditBacklog(edit),
					RequestedView: ({ view }) => Message.RequestedBacklogView({ view }),
				}),
			}),
		),
})

export const example = {
	title: "Five thousand rows",
	description: "Only the rows near the visible part are drawn, so scrolling, sorting and editing stay quick.",
	order: 5,
	stage: "fill",
}
