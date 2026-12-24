import { Query } from "effect/ui"
import { NotifySettings, NotifyTag } from "../domain/Notify.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** How loudly the person hears about the workspace and its pages, and where. */
export class GetNotify extends Query.Service<GetNotify>()("doc-workspace/GetNotify", {
	success: NotifySettings,
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads, NotifyTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.notify))
}
