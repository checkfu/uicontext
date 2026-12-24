import { Query } from "effect/ui"
import { RunsTag, TaskUsage } from "../domain/Workflow.ts"
import { Workflows } from "../services/Workflows.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Tasks used this month against the plan's limit, by workflow. */
export class GetUsage extends Query.Service<GetUsage>()("automation-builder/GetUsage", {
	success: TaskUsage,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => () => workflows.usage))
}
