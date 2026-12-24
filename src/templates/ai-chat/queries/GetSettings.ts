import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { Catalog, ChatSettings, SettingsTag } from "../domain/Chat.ts"
import { Chats } from "../services/Chats.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The person's settings, and the models they can pick from. */
export class GetSettings extends Query.Service<GetSettings>()("ai-chat/GetSettings", {
	success: Schema.Struct({ settings: ChatSettings, ...Catalog.fields }),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, SettingsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => () =>
		Effect.all({ settings: chats.settings, models: chats.models })))
}
