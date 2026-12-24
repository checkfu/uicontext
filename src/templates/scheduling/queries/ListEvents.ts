import { Query } from "effect/ui"
import { Schema } from "effect"
import { CalendarTag, ScheduleEvent } from "../domain/Scheduling.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Scheduling } from "../services/Scheduling.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every event on the team's calendars; views expand repeats for the days they show. */
export class ListEvents extends Query.Service<ListEvents>()("scheduling/ListEvents", {
	success: Schema.Array(ScheduleEvent),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => () => s.events))
}
