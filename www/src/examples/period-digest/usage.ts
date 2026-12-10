import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type DigestRecord, digestOf, isLatest, PeriodDigest, shiftPeriod, weekOf } from "../../../../src/PeriodDigest.ts"

const Message = UiSchema.TaggedEnum({ Shifted: { by: Schema.Int } })

// map your records to what a digest reads: a state and the days it changed
interface Order { readonly id: string; readonly name: string; readonly status: "new" | "baking" | "delivered" | "canceled"; readonly placed: string; readonly started?: string; readonly delivered?: string; readonly rush: boolean }
const toRecord = (o: Order): DigestRecord => ({
	id: o.id, title: o.name, href: `/orders/${o.id}`, urgent: o.rush, createdAt: o.placed, startedAt: o.started, doneAt: o.delivered,
	state: o.status === "new" ? "open" : o.status === "baking" ? "started" : o.status === "delivered" ? "done" : "dropped",
})

// this week, with arrows that stop at this one; a summary written by a person or a model goes on top
export const Week = (h: Html.H<typeof Message.Type>, orders: ReadonlyArray<Order>, period: { readonly start: string; readonly end: string }, now: string, summary: string | null) =>
	PeriodDigest(h, {
		digest: digestOf(orders.map(toRecord), period, now, { staleDays: 3 }),
		summary,
		onPrevious: Message.Shifted({ by: -1 }),
		onNext: isLatest(period, now) ? undefined : Message.Shifted({ by: 1 }),
	})

// the week that holds a day, starting Sunday, and the one before it
export const lastWeek = (now: string) => shiftPeriod(weekOf(now, 0), -1)
