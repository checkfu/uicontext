import { Command } from "effect/ui"
import { CrmRefused, CrmTag, NewTask, Task } from "../domain/Crm.ts"
import { Crm } from "../services/Crm.ts"

// The writes the phone's screens make, over the same `Crm` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`.

/** A task, on a deal or a person or on its own. */
export class CreateTask extends Command.Service<CreateTask>()("crm/native/CreateTask", {
	args: { task: NewTask },
	success: Task,
	error: CrmRefused,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ task }) => crm.createTask(task)))
}

