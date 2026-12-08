import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { accepted, Outcome, refused } from "../../../domain/Outcome.ts"
import { MemoryViewer } from "../../../Memory.ts"
import { QueryView } from "../../../QueryView.ts"
import { InlineNotice } from "../../../InlineNotice.ts"
import { sx } from "../../../Sx.ts"
import { Bot, BotRefused, type MemoryEntry, timeZone } from "../domain/Bot.ts"
import { ListMemory, MemoryTag } from "../queries/ListMemory.ts"
import { Bots, BotsLive, type MemoryChange } from "../services/Bots.ts"
import { only } from "../../../Emit.ts"
import { notesFrom } from "../memoryImport.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// What a bot remembers, in its side panel: correct a memory in place, forget it, approve what the
// bot proposes to remember, or start it over. Teach it new things in the conversation, or import
// notes another assistant exported: they arrive as proposals, to approve one by one.

const styles = stylex.create({ frame: { display: "contents" } })

const Action = Schema.Literals(["Correct", "Forget", "Approve", "Reset"])

export const MemoryPanelMessage = UiSchema.TaggedEnum({
	RequestedMemoryChange: { action: Action, entry: Schema.optional(Schema.String), text: Schema.optional(Schema.String), request: Schema.optional(Schema.String) },
	SucceededChangeMemory: { request: Schema.optional(Schema.String) },
	FailedChangeMemory: { request: Schema.optional(Schema.String), reason: Schema.String },
	RequestedImport: { files: Schema.Array(Schema.instanceOf(File)) },
	ClickedRetry: {},
})

export class ChangeMemory extends Command.Service<ChangeMemory>()("bot-console/ChangeMemory", {
	args: { bot: Schema.String, action: Action, entry: Schema.optional(Schema.String), text: Schema.optional(Schema.String), request: Schema.optional(Schema.String) },
	success: MemoryPanelMessage,
	invalidates: () => [MemoryTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, action, entry, text, request }) => {
		const change: MemoryChange = action === "Reset" ? { _tag: "Reset" }
			: action === "Correct" ? { _tag: "Correct", entry: entry ?? "", text: text ?? "" }
			: { _tag: action, entry: entry ?? "" }
		return bots.changeMemory(bot, change).pipe(Effect.match({
			onSuccess: () => MemoryPanelMessage.SucceededChangeMemory(request === undefined ? {} : { request }),
			onFailure: ({ reason }) => MemoryPanelMessage.FailedChangeMemory(request === undefined ? { reason } : { request, reason }),
		}))
	}))
}

/** Reads each file, takes its notes, and gives them to the bot as proposals. */
export class ImportMemory extends Command.Service<ImportMemory>()("bot-console/ImportMemory", {
	args: { bot: Schema.String, files: Schema.Array(Schema.instanceOf(File)) },
	success: MemoryPanelMessage,
	invalidates: () => [MemoryTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot, files }) =>
		Effect.forEach(files, (file) => HtmlFiles.readAsText(file).pipe(
			Effect.map((text) => notesFrom(file.name, text)),
			Effect.mapError(() => new BotRefused({ reason: `${file.name} couldn’t be read. Save it as Markdown, text or JSON.` })),
		)).pipe(
			Effect.flatMap((each) => {
				const notes = each.flat()
				const from = files.length === 1 ? files[0]!.name : `${files.length} files`
				return notes.length === 0
					? Effect.fail(new BotRefused({ reason: `No notes in ${from}. Use a list in Markdown or text, or JSON.` }))
					: bots.changeMemory(bot, { _tag: "Import", notes, from })
			}),
			Effect.match({
				onSuccess: () => MemoryPanelMessage.SucceededChangeMemory({}),
				onFailure: ({ reason }) => MemoryPanelMessage.FailedChangeMemory({ reason }),
			}),
		)))
}

const ReloadMemory = Command.make("bot-console/ReloadMemory", { args: { bot: Schema.String } }, ({ bot }) =>
	Effect.as(ListMemory.invalidate({ bot }), Component.noop))

const MemoryPanelModel = Schema.Struct({
	pending: Schema.NullOr(Schema.Struct({ action: Schema.String, entry: Schema.optional(Schema.String) })),
	refusal: Schema.NullOr(Schema.String),
	outcome: Schema.NullOr(Outcome),
})

export const MemoryPanelNoDeps = Html.component({
	name: "MemoryPanel",
	props: Schema.Struct({ bot: Bot }),
	model: MemoryPanelModel,
	message: MemoryPanelMessage,
	reads: { locale: localeSource },
	queries: { memory: { query: ListMemory, args: ({ props }) => ({ bot: props.bot.id }) } },
	restore: () => ({ pending: null, refusal: null, outcome: null }),
}).make({
	init: () => ({ pending: null, refusal: null, outcome: null }),
	update: {
		RequestedMemoryChange: ($, change) => $.evolve({
			pending: { action: change.action.toLowerCase(), ...(change.entry === undefined ? {} : { entry: change.entry }) },
			refusal: null,
		}).run(ChangeMemory.make({ bot: $.props.bot.id, ...change })),
		SucceededChangeMemory: ($, { request }) => $.evolve({ pending: null, outcome: request === undefined ? $.model.outcome : accepted(request) }),
		FailedChangeMemory: ($, { request, reason }) => $.evolve({ pending: null, refusal: reason, outcome: request === undefined ? $.model.outcome : refused(request, reason) }),
		RequestedImport: ($, { files }) => $.evolve({ pending: { action: "import" }, refusal: null }).run(ImportMemory.make({ bot: $.props.bot.id, files: [...files] })),
		ClickedRetry: ($) => $.run(ReloadMemory.make({ bot: $.props.bot.id })),
	},
	view: (h, model) => {
		const { bot } = h.props
		const ask = (action: typeof Action.Type, entry?: string, text?: string, request?: string) =>
			MemoryPanelMessage.RequestedMemoryChange({ action, ...(entry === undefined ? {} : { entry }), ...(text === undefined ? {} : { text }), ...(request === undefined ? {} : { request }) })
		const viewer = (entries: ReadonlyArray<typeof MemoryEntry.Type>, status: "loading" | "ready") => MemoryViewer(h, {
			key: bot.id,
			props: {
				id: bot.id, label: "Memory", hideLabel: true, agentId: `bot-console-memory:${bot.id}`,
				entries, status,
				can: bot.locked === undefined ? ["correct", "forget", "approve", "reset", "import"] : [], timeZone, locale: localeOf(h, undefined) ?? "en-US",
				empty: { title: "Nothing yet", hint: bot.locked !== undefined ? `Tell ${bot.name} something to remember, like “I only take meetings after 10.”` : `Tell ${bot.name} something to remember, like “I only take meetings after 10,” or import notes from another assistant.` },
				resetText: `Everything ${bot.name} remembers. It starts from nothing in its next conversation.`,
				pending: model.pending, refusal: model.refusal, outcome: model.outcome,
			},
			onEmit: only({
				RequestedCorrect: ({ entry, text, request }) => ask("Correct", entry, text, request),
				RequestedForget: ({ entry }) => ask("Forget", entry),
				RequestedApprove: ({ entry }) => ask("Approve", entry),
				RequestedReject: ({ entry }) => ask("Forget", entry),
				RequestedReset: () => ask("Reset"),
				RequestedImport: ({ files }) => MemoryPanelMessage.RequestedImport({ files: [...files] }),
			}),
		})
		// the panel lays out its own parts; the wrapper holds why it is read-only, if it is, and whichever state shows
		return h.div.attrs(sx(styles.frame)).children(bot.locked !== undefined && InlineNotice(h, { tone: "info", text: bot.locked }), QueryView(h, h.queries.memory, {
			label: `Loading what ${bot.name} remembers`,
			loading: () => viewer([], "loading"),
			copy: { Unreachable: "Couldn’t load memory." },
			retry: MemoryPanelMessage.ClickedRetry(),
			ready: (entries) => viewer(entries, "ready"),
		}))
	},
})

export const MemoryPanel = MemoryPanelNoDeps.pipe(Component.provide(Layer.mergeAll(ListMemory.layer, ChangeMemory.layer, ImportMemory.layer).pipe(Layer.provide(BotsLive))))
