import { Query } from "effect/ui"
import { Schema } from "effect"
import { CalendarTag, Person } from "../domain/Scheduling.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Scheduling } from "../services/Scheduling.ts"
import { Reads } from "../../shared/Reload.ts"

/** The team: whose calendars there are, their zones and colors. */
export class ListPeople extends Query.Service<ListPeople>()("scheduling/ListPeople", {
	success: Schema.Array(Person),
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [Reads, CalendarTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => () => s.people))
}
