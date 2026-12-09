import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { ChatRefused, ToolsTag } from "../domain/Chat.ts"
import { CanvasDestination, CanvasDraft } from "../domain/ChannelTools.ts"
import { ChannelAi } from "../services/ChannelAi.ts"

/** Asks the AI to write on a canvas; answers the draft, still being written. */
export class AskCanvas extends Command.Service<AskCanvas>()("team-chat/AskCanvas", {
	args: { conversation: Schema.String, prompt: Schema.String, fromConversation: Schema.Boolean },
	success: CanvasDraft,
	error: ChatRefused,
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => (ask) => ai.askCanvas(ask)))
}

/** A draft as it stands, a moment after the last look: the canvas reads it again until it's all in. */
export class ReadCanvasDraft extends Command.Service<ReadCanvasDraft>()("team-chat/ReadCanvasDraft", {
	args: { id: Schema.String },
	success: CanvasDraft,
	error: ChatRefused,
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => ({ id }) => Effect.andThen(Effect.sleep("250 millis"), ai.draft(id))))
}

/** The reader's draft on a canvas nobody settled yet: it opens again where they left it. */
export class OpenCanvasDraft extends Command.Service<OpenCanvasDraft>()("team-chat/OpenCanvasDraft", {
	args: { conversation: Schema.String },
	success: Schema.NullOr(CanvasDraft),
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => ({ conversation }) => ai.openDraft(conversation)))
}

/** Stops the writer: what it wrote so far is the draft. */
export class StopCanvasDraft extends Command.Service<StopCanvasDraft>()("team-chat/StopCanvasDraft", {
	args: { id: Schema.String },
	error: ChatRefused,
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => ({ id }) => ai.stop(id)))
}

/** Puts a draft on the canvas as the reader left it; answers where it went. */
export class SettleCanvasDraft extends Command.Service<SettleCanvasDraft>()("team-chat/SettleCanvasDraft", {
	args: { id: Schema.String, destination: CanvasDestination, text: Schema.String },
	success: Schema.String,
	error: ChatRefused,
	invalidates: () => [ToolsTag],
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => (settle) => ai.settle(settle)))
}

export class DiscardCanvasDraft extends Command.Service<DiscardCanvasDraft>()("team-chat/DiscardCanvasDraft", {
	args: { id: Schema.String },
	error: ChatRefused,
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => ({ id }) => ai.discard(id)))
}
