import { Query } from "effect/ui"
import { AvailabilityByPerson, BookingTag } from "../domain/Scheduling.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Scheduling } from "../services/Scheduling.ts"
import { Reads } from "../../shared/Reload.ts"

/** Each person's weekly hours and booking rules, by their id. */
export class ListAvailability extends Query.Service<ListAvailability>()("scheduling/ListAvailability", {
	success: AvailabilityByPerson,
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads, BookingTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => () => s.availability))
}
