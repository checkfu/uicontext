import { Query } from "effect/ui"
import { Schema } from "effect"
import { InboxItem, InboxTag, PagesTag, TreeTag } from "../domain/Doc.ts"
import { Docs } from "../services/Docs.ts"
import { Unreachable } from "../../shared/sample.ts"

/** What waits on you: requests, reminders, what automations said, pages of yours to verify, and mentions of you. */
export class GetInbox extends Query.Service<GetInbox>()("doc-workspace/GetInbox", {
	success: Schema.Array(InboxItem),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [PagesTag, TreeTag, InboxTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.inbox))
}
