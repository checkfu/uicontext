import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { type DigestRecord, digestOf, isLatest, PeriodDigest, shiftPeriod, weekOf } from "../../../../src/PeriodDigest.ts"

// a bakery chain's weekly ops review: what the kitchens, shops and van drivers got done
const now = "2026-12-10T15:00:00Z"
const records: ReadonlyArray<DigestRecord> = [
	{ id: "o1", meta: "OPS-88", title: "Swap the proofer seals at the Harbor St kitchen", state: "done", createdAt: "2026-12-01T08:00:00Z", startedAt: "2026-12-07T07:00:00Z", doneAt: "2026-12-08T11:20:00Z" },
	{ id: "o2", meta: "OPS-91", title: "Holiday stollen order for the Elm Row shop", state: "done", createdAt: "2026-12-03T10:00:00Z", startedAt: "2026-12-04T06:00:00Z", doneAt: "2026-12-09T16:05:00Z" },
	{ id: "o3", meta: "OPS-93", title: "Train two weekend bakers on the sourdough schedule", state: "started", createdAt: "2026-12-05T09:00:00Z", startedAt: "2026-12-08T09:00:00Z" },
	{ id: "o4", meta: "OPS-94", title: "Walk-in fridge at Elm Row runs warm overnight", state: "open", urgent: true, createdAt: "2026-12-09T22:40:00Z" },
	{ id: "o5", meta: "OPS-79", title: "New delivery route for the north cafes", state: "started", createdAt: "2026-11-18T09:00:00Z", startedAt: "2026-11-24T09:00:00Z" },
	{ id: "o6", meta: "OPS-95", title: "Price cards for the winter menu", state: "open", createdAt: "2026-12-10T08:15:00Z" },
	{ id: "o7", meta: "OPS-84", title: "Flour supplier switch for rye", state: "done", createdAt: "2026-11-25T09:00:00Z", startedAt: "2026-11-30T09:00:00Z", doneAt: "2026-12-03T14:00:00Z" },
	{ id: "o8", meta: "OPS-86", title: "Fix the card reader at the station kiosk", state: "done", createdAt: "2026-12-02T07:30:00Z", startedAt: "2026-12-02T08:00:00Z", doneAt: "2026-12-02T12:45:00Z" },
]

const Message = UiSchema.TaggedEnum({ Shifted: { by: Schema.Int } })

export const PeriodDigestDemo = Html.component({
	name: "PeriodDigestDemo",
	model: Schema.Struct({ start: Schema.String, end: Schema.String }),
	message: Message,
}).make({
	init: () => weekOf(now),
	update: {
		Shifted: ($, { by }) => {
			const next = shiftPeriod($.model, by)
			return next.start > now.slice(0, 10) ? $.model : $.evolve(next)
		},
	},
	view: (h, period) => {
		const digest = digestOf(records, period, now)
		return PeriodDigest(h, {
			digest,
			summary: digest.going ? "Harbor St is back to full proofing. The Elm Row fridge needs a technician before the weekend rush." : null,
			notes: digest.going ? [{ id: "shops", heading: "From the shops", lines: ["Elm Row sold out of stollen by noon on Saturday.", "The station kiosk takes cards again."] }] : [],
			onPrevious: Message.Shifted({ by: -1 }),
			onNext: isLatest(period, now) ? undefined : Message.Shifted({ by: 1 }),
		})
	},
})

export const example = { title: "A bakery's week", description: "`digestOf` sorts the week's records into sections; the arrows step weeks with `shiftPeriod`, and `isLatest` stops at this one." }
