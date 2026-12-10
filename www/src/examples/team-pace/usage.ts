import type { Html } from "effect/ui/html"
import { type PaceRecord, paceOf, TeamPace } from "../../../../src/TeamPace.ts"

// map your records to what pace reads: a state, a size and the days it started and finished
interface Ticket { readonly id: string; readonly status: "todo" | "doing" | "done" | "wontfix"; readonly estimate?: number; readonly assignee?: { readonly id: string; readonly name: string }; readonly started?: string; readonly closed?: string }
const toPace = (t: Ticket): PaceRecord => ({
	id: t.id, size: t.estimate, owner: t.assignee, startedAt: t.started, doneAt: t.closed,
	state: t.status === "todo" ? "open" : t.status === "doing" ? "started" : t.status === "done" ? "done" : "dropped",
})

// the last eight weeks, sized in points
export const Pace = <M>(h: Html.H<M>, tickets: ReadonlyArray<Ticket>, now: string) =>
	TeamPace(h, { pace: paceOf(tickets.map(toPace), now, { weeks: 8 }), sizeLabel: "Points", countLabel: "Tickets" })
