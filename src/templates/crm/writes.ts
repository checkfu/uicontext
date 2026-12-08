import { Command } from "effect/ui"
import { Schema } from "effect"
import { SavedView, Value, View } from "../../domain/Record.ts"
import { CrmNotFound, CrmRefused, CrmTag, Deal, ImportResult, ImportRow, NewDeal, NewTouch, RecordKind, Stage, Touch, ViewsTag } from "./domain/Crm.ts"
import { Crm } from "./services/Crm.ts"

// The writes both hosts make, over the template's service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match` or `Command.map`.

/** One field of one deal, company or person. */
export class EditRecord extends Command.Service<EditRecord>()("crm/EditRecord", {
	args: { kind: RecordKind, id: Schema.String, key: Schema.String, value: Value },
	error: Schema.Union([CrmRefused, CrmNotFound]),
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ kind, id, key, value }) => crm.update({ kind, id, key, value })))
}

/** A new deal, with its company: an existing one, or a new one by name. */
export class CreateDeal extends Command.Service<CreateDeal>()("crm/CreateDeal", {
	args: { deal: NewDeal },
	success: Deal,
	error: CrmRefused,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ deal }) => crm.createDeal(deal)))
}

/** Ticks a task off, or back on. */
export class SetTaskDone extends Command.Service<SetTaskDone>()("crm/SetTaskDone", {
	args: { id: Schema.String, done: Schema.Boolean },
	error: CrmNotFound,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ id, done }) => crm.setTaskDone(id, done)))
}

/** A call, a meeting, an email or a note on a deal, a company or the people in it. */
export class LogTouch extends Command.Service<LogTouch>()("crm/LogTouch", {
	args: { touch: NewTouch },
	success: Touch,
	error: CrmRefused,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ touch }) => crm.log(touch)))
}

/** Puts a deal back in the stage it left, for a move's Undo. */
export class UndoMove extends Command.Service<UndoMove>()("crm/UndoMove", {
	args: { deal: Schema.String, stage: Stage },
	error: Schema.Union([CrmRefused, CrmNotFound]),
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ deal, stage }) => crm.update({ kind: "deal", id: deal, key: "stage", value: stage })))
}

/** A move's toast id: it carries the deal and the stage it left, so the toast's Undo can put it back. */
export const movedToast = (deal: string, from: Stage) => `moved:${deal}:${from}`

/** What a toast's Undo puts back, from its id; undefined for any other toast. */
export const undoOf = (id: string): { readonly deal: string; readonly stage: Stage } | undefined => {
	const [kind, deal, stage] = id.split(":")
	return kind === "moved" && deal !== undefined && Schema.is(Stage)(stage) ? { deal, stage } : undefined
}

/** Why an Undo didn't take. */
export const undoFailure = (error: CrmRefused | CrmNotFound) => (error._tag === "CrmRefused" ? error.reason : "This deal no longer exists.")

/** A saved view of the deals: a new one (id null), or the same id again to rename or change it. */
export class SaveDealView extends Command.Service<SaveDealView>()("crm/SaveDealView", {
	args: { id: Schema.NullOr(Schema.String), label: Schema.String, view: View },
	success: SavedView,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => (draft) => crm.saveView(draft)))
}

/** Deletes a saved view of the deals. */
export class DeleteDealView extends Command.Service<DeleteDealView>()("crm/DeleteDealView", {
	args: { id: Schema.String },
	success: Schema.Void,
	invalidates: () => [ViewsTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ id }) => crm.deleteView(id)))
}

/** People from an import, with companies for names not yet on file. */
export class ImportPeople extends Command.Service<ImportPeople>()("crm/ImportPeople", {
	args: { rows: Schema.Array(ImportRow) },
	success: ImportResult,
	error: CrmRefused,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ rows }) => crm.importPeople(rows)))
}
