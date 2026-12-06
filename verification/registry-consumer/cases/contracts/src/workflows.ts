import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { Outcome, type Property, Value } from "./ui/uicontext/components/Property.ts"
import { DataGrid } from "./ui/uicontext/components/DataGrid.ts"

const Status = Schema.Literals(["Ready", "Paused"])
const isStatus = Schema.is(Status)
const Workflow = Schema.Struct({ id: Schema.String, name: Schema.String, status: Status })
const Edit = { request: Schema.String, item: Schema.String, key: Schema.String, value: Value }
const SaveResult = Schema.Union([
	Schema.TaggedStruct("Saved", { status: Status }),
	Schema.TaggedStruct("Refused", { reason: Schema.String }),
])

export class SaveWorkflow extends Command.Service<SaveWorkflow>()("recipe/SaveWorkflow", {
	args: Edit,
	success: SaveResult,
	mode: "queue",
	group: ["item"],
}) {
	static readonly layer = this.toLayer(({ item, key, value }) =>
		Effect.sleep("350 millis").pipe(Effect.map(() => {
			if (key !== "status" || !isStatus(value)) {
				return { _tag: "Refused", reason: "Enter Ready or Paused." }
			}
			if (item === "billing" && value === "Paused") {
				return { _tag: "Refused", reason: "Billing sync must stay ready." }
			}
			return { _tag: "Saved", status: value }
		})),
	)
}

const Message = UiSchema.TaggedEnum({
	RequestedEdit: Edit,
	SavedEdit: { request: Schema.String, item: Schema.String, result: SaveResult },
	RequestedArchive: { items: Schema.Array(Schema.String) },
})

const properties: ReadonlyArray<Property> = [{ key: "status", label: "Status", kind: "text" }]
const archive = [{ id: "archive", label: "Archive selected", consequential: true }] as const

export const Workflows = Html.component({
	name: "WorkflowStatus",
	model: Schema.Struct({
		workflows: Schema.Array(Workflow),
		pending: Schema.Array(Schema.String),
		outcomes: Schema.Array(Outcome),
		notice: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({
		workflows: [
			{ id: "digest", name: "Daily digest", status: "Ready" },
			{ id: "billing", name: "Billing sync", status: "Ready" },
		],
		pending: [],
		outcomes: [],
		notice: "Changes are kept until you reload this page.",
	}),
	update: {
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ pending: (pending) => [...pending, request] })
				.run(Command.map(
					SaveWorkflow.make({ request, item, key, value }),
					(result) => Message.SavedEdit({ request, item, result }),
				)),
		SavedEdit: ($, { request, item, result }) => {
			if (!$.model.pending.includes(request)) return $.model
			const saved = result._tag === "Saved"
			return $.evolve({
				workflows: saved
					? $.model.workflows.map((workflow) => workflow.id === item ? { ...workflow, status: result.status } : workflow)
					: $.model.workflows,
				pending: (pending) => pending.filter((id) => id !== request),
				outcomes: (outcomes) => [...outcomes, saved ? { _tag: "Accepted" as const, request } : { _tag: "Refused" as const, request, reason: result.reason }],
				notice: saved ? "Status saved." : "Status left unchanged.",
			})
		},
		RequestedArchive: ($, { items }) => {
			if ($.model.pending.length !== 0) return $.model
			return $.evolve({
				workflows: (workflows) => workflows.filter(({ id }) => !items.includes(id)),
				notice: "Selection archived.",
			})
		},
	},
	view: (h, model) => {
		const items = model.workflows.map(({ id, name, status }) => ({ id, title: name, values: { status } }))
		return h.section.attr("aria-labelledby", "workflow-heading").children(
			h.header.children(
				h.h2.attr("id", "workflow-heading").children("Workflow status"),
				h.p.children("Press Enter on a status to edit it. Try pausing Billing sync to see a refused save."),
			),
			h.div.attr("class", "table").children(
				DataGrid(h, {
					key: "workflows",
					props: {
						agentId: "workflows",
						label: "Workflows",
						title: { label: "Workflow", width: 176 },
						view: { widths: { status: 160 } },
						rowHeight: 40,
						records: items,
						fields: properties,
						outcomes: model.outcomes,
						actions: model.pending.length === 0 ? archive : [],
					},
					onEmit: {
						RequestedEdit: (edit) => Message.RequestedEdit(edit),
						RequestedAction: ({ action, items }) => action === "archive" ? Message.RequestedArchive({ items }) : undefined,
						RequestedOpen: () => undefined,
						RequestedCreate: () => undefined,
						RequestedReorder: () => undefined,
						RequestedView: () => undefined,
						RequestedCellAction: () => undefined,
						RequestedAddColumn: () => undefined,
						RequestedColumnAction: () => undefined,
						Selected: () => undefined,
					},
				}),
			),
			h.p.attrs({ class: "feedback", role: "status" }).children(
				model.pending.length > 0 ? "Saving changes…" : model.notice,
			),
		)
	},
})
