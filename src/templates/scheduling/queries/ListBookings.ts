import { Query } from "effect/ui"
import { Schema } from "effect"
import { Booking, BookingTag } from "../domain/Scheduling.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Scheduling } from "../services/Scheduling.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every booking made on the team's pages, cancelled ones included. */
export class ListBookings extends Query.Service<ListBookings>()("scheduling/ListBookings", {
	success: Schema.Array(Booking),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, BookingTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => () => s.bookings))
}
