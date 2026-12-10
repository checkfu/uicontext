import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { only } from "../../../../src/Emit.ts"
import { TriageActions } from "../../../../src/TriageActions.ts"
import { TriagePanel } from "../../../../src/TriageActions.core.ts"

// A long subject, snoozed into next year, the accept window open, a decision on its way.

const Message = UiSchema.TaggedEnum({ Opened: { panel: Schema.NullOr(TriagePanel) } })

export const TriageActionsWorstCase = Html.component({
	name: "TriageActionsWorstCase",
	model: Schema.Struct({ open: Schema.NullOr(TriagePanel) }),
	message: Message,
}).make({
	init: () => ({ open: null }),
	update: { Opened: ($, { panel }) => $.evolve({ open: panel }) },
	view: (h, { open }) =>
		TriageActions(h, {
			key: "worst",
			props: {
				subject: "OPS-20418 Billing export drops the last row when an account has more than ten thousand invoices in one month",
				open,
				now: "2026-12-31T23:40",
				snoozedUntil: "2027-01-04T09:00",
				shortcuts: false,
			},
			onEmit: only({ RequestedPanel: ({ panel }) => Message.Opened({ panel }) }),
		}),
})

export const example = { title: "Worst case", uses: "snooze-picker" }
