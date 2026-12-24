import { Command, Component, Query } from "effect/ui"
import { Effect } from "effect"

/** Every query of a template lists this tag, beside the tags of what it reads. */
export const Reads = Query.Tag("templates/Reads")

/** Asks for every read again: a page's Try again after a failed load. */
export const Reload = Command.make("templates/Reload", {}, () => Effect.as(Query.invalidate(Reads), Component.noop))
