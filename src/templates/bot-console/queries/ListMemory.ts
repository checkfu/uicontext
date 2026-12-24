import { Query } from "effect/ui"
import { Schema } from "effect"
import { MemoryEntry } from "../domain/Bot.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

export const MemoryTag = Query.Tag("bot-console/memory")

/** What a bot remembers, and what it proposes to remember. */
export class ListMemory extends Query.Service<ListMemory>()("bot-console/ListMemory", {
	args: { bot: Schema.String },
	success: Schema.Array(MemoryEntry),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, MemoryTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.memory(bot)))
}
