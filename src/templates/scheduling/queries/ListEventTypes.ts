import { Query } from "effect/ui"
import { Schema } from "effect"
import { BookingTag, EventTypeRecord } from "../domain/Scheduling.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Scheduling } from "../services/Scheduling.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every booking page the team has, on or off. */
export class ListEventTypes extends Query.Service<ListEventTypes>()("scheduling/ListEventTypes", {
	success: Schema.Array(EventTypeRecord),
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads, BookingTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => () => s.types))
}
