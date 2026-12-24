import { Query } from "effect/ui"
import { AssistantTag } from "../domain/Base.ts"
import { AssistantState, Base } from "../services/Base.ts"
import { Reads } from "../../shared/Reload.ts"

/** The assistant's conversation and the changes it proposes. */
export class GetAssistant extends Query.Service<GetAssistant>()("tables/GetAssistant", {
	success: AssistantState,
	staleTime: "30 seconds",
	tags: [Reads, AssistantTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => () => base.assistant))
}
