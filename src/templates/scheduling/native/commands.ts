import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { CalendarTag, SchedulingNotFound, SchedulingRefused } from "../domain/Scheduling.ts"
import { Scheduling } from "../services/Scheduling.ts"

// The writes the phone's screens make, over the same `Scheduling` service as the browser's. Each
// answers with the service's own result; a screen maps it to its message with `Command.match`.

const refusal = Schema.Union([SchedulingRefused, SchedulingNotFound])

/** Puts a move back; one already undone stays as it is. */
export class UndoMove extends Command.Service<UndoMove>()("scheduling/native/UndoMove", {
	args: { key: Schema.String },
	invalidates: () => [CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ key }) => Effect.ignore(s.undo(key))))
}

/** The sentence a refusal shows. */
export const reasonOf = (e: SchedulingRefused | SchedulingNotFound) => (e._tag === "SchedulingRefused" ? e.reason : "This booking is gone.")
