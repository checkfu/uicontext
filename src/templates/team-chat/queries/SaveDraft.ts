import { Command, Query } from "effect/ui"
import { Duration, Effect, Schema } from "effect"
import { WorkspaceTag } from "../domain/Chat.ts"
import { Chat } from "../services/Chat.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

const DraftTag = Query.Tag("team-chat/draft")

/** What the reader left unsent in a conversation, read fresh each time a conversation opens. */
export class GetDraft extends Query.Service<GetDraft>()("team-chat/GetDraft", {
	args: { conversation: Schema.String }, success: Schema.String, error: Unreachable, staleTime: 0, tags: [Reads, DraftTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation }) => chat.draft(conversation)))
}

/** Where a thread's unsent reply is kept, beside its conversation's draft. */
export const threadDraftKey = (conversation: string, thread: string) => `${conversation}/t/${thread}`

const DraftArgs = { conversation: Schema.String, text: Schema.String }

/**
 * Saves a conversation's draft once the writer pauses; a newer keystroke in the same conversation
 * cancels the wait. The app issues it, not the conversation, so leaving mid-word still saves.
 */
export class SaveDraft extends Command.Service<SaveDraft>()("team-chat/SaveDraft", {
	args: DraftArgs, mode: "switch", group: ["conversation"], invalidates: () => [WorkspaceTag, DraftTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (draft) => Effect.andThen(Effect.sleep(Duration.millis(400)), chat.saveDraft(draft))))
}

/**
 * SaveDraft for a screen that issues it itself and ends with it, as on a phone: a wait cut short,
 * by a keystroke or by leaving, saves what it had at once, so no draft is lost.
 */
export class KeepDraft extends Command.Service<KeepDraft>()("team-chat/KeepDraft", {
	args: DraftArgs, mode: "switch", group: ["conversation"], invalidates: () => [WorkspaceTag, DraftTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (draft) =>
		Effect.sleep(Duration.millis(400)).pipe(Effect.onInterrupt(() => chat.saveDraft(draft)), Effect.andThen(chat.saveDraft(draft)))))
}
