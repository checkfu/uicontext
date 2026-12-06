import { Command, Component, Query, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { QueryView } from "../../../../src/QueryView.ts"

// A query service feeding QueryView. A query that can fail names its error as a Schema, and `copy`
// words it by its tag. Try again invalidates the query, so it asks again: here a load fails until
// Try again is pressed.

class Unreachable extends Schema.TaggedError<Unreachable>()("Unreachable", {}) {}

// stands in for a flaky network: it fails until someone presses Try again
let retried = false

class ListNotes extends Query.Service<ListNotes>()("example/ListNotes", {
	args: {},
	success: Schema.Array(Schema.String),
	error: Unreachable,
	staleTime: "30 seconds",
}) {
	static readonly layer = this.toLayer(() =>
		Effect.sleep("600 millis").pipe(Effect.flatMap(() => (retried ? Effect.succeed(["Water the ferns", "Order compost"]) : Effect.fail(new Unreachable())))))
}

const Reload = Command.make("example/ReloadNotes", {}, () =>
	Effect.sync(() => (retried = true)).pipe(Effect.andThen(ListNotes.invalidate()), Effect.as(Component.noop)))

const Message = UiSchema.TaggedEnum({ ClickedRetry: {} })

const NotesNoDeps = Html.component({
	name: "NotesQuery",
	model: Schema.Struct({}),
	message: Message,
	queries: { notes: { query: ListNotes, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: { ClickedRetry: ($) => $.run(Reload.make({})) },
	view: (h) =>
		h.section.children(QueryView(h, h.queries.notes, {
			label: "Loading notes",
			copy: { Unreachable: "Couldn't load your notes." },
			retry: Message.ClickedRetry(),
			isEmpty: (all) => all.length === 0,
			empty: () => h.p.children("No notes yet"),
			ready: (all) => h.ul.children(all.map((note) => h.li.key(note).children(note))),
		})),
})

export const NotesQuery = NotesNoDeps.pipe(Component.provide([ListNotes.layer]))

export const example = {
	title: "With a query",
	description: "A query service with a typed failure, worded by `copy`. It fails until Try again asks again.",
	order: 2,
}
