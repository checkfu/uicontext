import { Query } from "effect/ui"
import { Schema } from "effect"
import { AssistantState, AssistantTag, RunsTag } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The assistant's conversation about one workflow, the changes it proposes, and its fixes for failed runs (new runs can bring one). */
export class GetAssistant extends Query.Service<GetAssistant>()("automation-builder/GetAssistant", {
	args: { id: Schema.String },
	success: AssistantState,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, AssistantTag, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id }) => workflows.assistant(id)))
}
