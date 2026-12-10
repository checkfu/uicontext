import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { CommandMenu } from "../../../CommandMenu.ts"
import { CommandItem } from "../../../CommandMenu.core.ts"
import { only } from "../../../Emit.ts"
import { openIssueId, searchId } from "../commands.ts"
import { hitCommand, withHits } from "../domain/Search.ts"
import { SearchIssues } from "../queries/SearchIssues.ts"
import { IssuesLive } from "../services/Issues.ts"

// The command menu every page mounts: Mod+K opens it, and a run command comes back to the page by
// id. Only one page shows at a time, so there's one menu listening for Mod+K. Past the page's own
// commands it searches every issue's title, description and comments; a hit opens its issue.

const TrackerCommandsMessage = UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
	Ran: { id: Schema.String },
})
const TrackerCommandsEvents = UiSchema.TaggedEnum({ RequestedCommand: { id: Schema.String } })

const TrackerCommandsNoDeps = Html.component({
	name: "TrackerCommands",
	props: Schema.Struct({
		commands: Schema.Array(CommandItem),
		context: Schema.optional(Schema.NullOr(Schema.String)),
		placeholder: Schema.optional(Schema.String),
		/** the group whose commands act on what's open: it leads the menu, even while searching */
		focusGroup: Schema.optional(Schema.String),
	}),
	model: Schema.Struct({ query: Schema.String }),
	message: TrackerCommandsMessage,
	events: TrackerCommandsEvents,
	queries: {
		// two letters before it searches: one finds everything
		hits: { query: SearchIssues, args: ({ model }) => (model.query.trim().length < 2 ? undefined : { query: model.query.trim() }) },
	},
}).make({
	init: () => ({ query: "" }),
	update: {
		Searched: ($, { query }) => $.evolve({ query }),
		Ran: ($, { id }) => $.emit(TrackerCommandsEvents.RequestedCommand({ id })),
	},
	view: (h, model) => {
		const hits = AsyncResult.getOrElse(h.queries.hits, () => [])
		const query = model.query.trim()
		// past the first few hits, the search page has them all
		const found = query.length < 2 ? [] : [
			...hits.slice(0, 8).map((hit) => hitCommand(hit, openIssueId(hit.issue), query)),
			...(hits.length > 8 ? [{ id: searchId(query), label: "See all results", group: "Search results", keywords: [query] }] : []),
		]
		return CommandMenu(h, {
			key: "commands",
			props: {
				label: "Commands",
				agentId: "issue-tracker-commands",
				placeholder: h.props.placeholder ?? "Type a command or search…",
				context: h.props.context ?? null,
				commands: withHits(h.props.commands, found),
				...(h.props.focusGroup === undefined ? {} : { focusGroup: h.props.focusGroup }),
				loading: query.length >= 2 && AsyncResult.isWaiting(h.queries.hits),
			},
			onEmit: only({
				RequestedCommand: ({ id }) => TrackerCommandsMessage.Ran({ id }),
				RequestedSearch: ({ query }) => TrackerCommandsMessage.Searched({ query }),
			}),
		})
	},
})

const TrackerCommandsLive = TrackerCommandsNoDeps.pipe(Component.provide(SearchIssues.layer.pipe(Layer.provide(IssuesLive))))

export const TrackerCommands = <M>(h: Html.H<M>, options: {
	readonly commands: ReadonlyArray<CommandItem>
	readonly context?: string | null | undefined
	readonly placeholder?: string | undefined
	readonly focusGroup?: string | undefined
	readonly onCommand: (id: string) => M
}) =>
	TrackerCommandsLive(h, {
		key: "commands",
		props: {
			commands: options.commands,
			...(options.context === undefined ? {} : { context: options.context }),
			...(options.placeholder === undefined ? {} : { placeholder: options.placeholder }),
			...(options.focusGroup === undefined ? {} : { focusGroup: options.focusGroup }),
		},
		onEmit: { RequestedCommand: ({ id }) => options.onCommand(id) },
	})
