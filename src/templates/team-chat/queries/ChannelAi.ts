import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { ChatRefused, ToolsTag } from "../domain/Chat.ts"
import { CanvasDestination, CanvasDraft, FillColumn, ListFill } from "../domain/ChannelTools.ts"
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

/** Asks the AI to fill one column of a channel's list; answers the fill, still reading. */
export class FillList extends Command.Service<FillList>()("team-chat/FillList", {
	args: { conversation: Schema.String, column: FillColumn },
	success: ListFill,
	error: ChatRefused,
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => (ask) => ai.fillList(ask)))
}

/** A fill as it stands, a moment after the last look: the list reads it again until it's ready. */
export class ReadFill extends Command.Service<ReadFill>()("team-chat/ReadFill", {
	args: { id: Schema.String },
	success: ListFill,
	error: ChatRefused,
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => ({ id }) => Effect.andThen(Effect.sleep("400 millis"), ai.fill(id))))
}

/** The reader's fill on a list nobody finished: it opens again where they left it. */
export class OpenFill extends Command.Service<OpenFill>()("team-chat/OpenFill", {
	args: { conversation: Schema.String },
	success: Schema.NullOr(ListFill),
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => ({ conversation }) => ai.openFill(conversation)))
}

/** Sets the column of these items (every waiting one when null) to what the fill proposed. */
export class ApplyFill extends Command.Service<ApplyFill>()("team-chat/ApplyFill", {
	args: { id: Schema.String, items: Schema.NullOr(Schema.Array(Schema.String)) },
	success: ListFill,
	error: ChatRefused,
	invalidates: () => [ToolsTag],
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => (apply) => ai.applyFill(apply)))
}

/** Leaves one item as it is. */
export class SkipFill extends Command.Service<SkipFill>()("team-chat/SkipFill", {
	args: { id: Schema.String, item: Schema.String },
	success: ListFill,
	error: ChatRefused,
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => (skip) => ai.skipFill(skip)))
}

export class DiscardFill extends Command.Service<DiscardFill>()("team-chat/DiscardFill", {
	args: { id: Schema.String },
	error: ChatRefused,
}) {
	static readonly layer = this.toLayer(ChannelAi.useSync((ai) => ({ id }) => ai.discardFill(id)))
}
