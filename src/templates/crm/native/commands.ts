import { Command } from "effect/ui"
import { Schema } from "effect"
import { Value } from "../../../domain/Record.ts"
import { CrmNotFound, CrmRefused, CrmTag, Deal, NewDeal, NewTask, RecordKind, Task } from "../domain/Crm.ts"
import { Crm } from "../services/Crm.ts"

// The writes the phone's screens make, over the same `Crm` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`.

/** One field of one deal, company or person. */
export class EditRecord extends Command.Service<EditRecord>()("crm/native/EditRecord", {
	args: { kind: RecordKind, id: Schema.String, key: Schema.String, value: Value },
	error: Schema.Union([CrmRefused, CrmNotFound]),
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ kind, id, key, value }) => crm.update({ kind, id, key, value })))
}

/** A new deal, with its company: an existing one, or a new one by name. */
export class CreateDeal extends Command.Service<CreateDeal>()("crm/native/CreateDeal", {
	args: { deal: NewDeal },
	success: Deal,
	error: CrmRefused,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ deal }) => crm.createDeal(deal)))
}

/** A task, on a deal or a person or on its own. */
export class CreateTask extends Command.Service<CreateTask>()("crm/native/CreateTask", {
	args: { task: NewTask },
	success: Task,
	error: CrmRefused,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ task }) => crm.createTask(task)))
}

/** Ticks a task off, or back on. */
export class SetTaskDone extends Command.Service<SetTaskDone>()("crm/native/SetTaskDone", {
	args: { id: Schema.String, done: Schema.Boolean },
	error: CrmNotFound,
	mode: "queue",
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ id, done }) => crm.setTaskDone(id, done)))
}
