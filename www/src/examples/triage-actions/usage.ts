import type { Html } from "effect/ui/html"
import type { IsoDateTime } from "../../../../src/dates/DateMath.ts"
import { TriageActions } from "../../../../src/TriageActions.ts"
import type { TriagePanel } from "../../../../src/TriageActions.core.ts"

// keep which window is open in your Model; each decision also asks to close it
export const Triage = <M>(h: Html.H<M>, id: string, open: TriagePanel | null, now: IsoDateTime, on: {
	readonly opened: (panel: TriagePanel | null) => M
	readonly accepted: (note: string, subscribe: boolean) => M
	readonly declined: (note: string) => M
	readonly duplicate: () => M
	readonly marked: (original: string) => M
	readonly snoozed: (until: IsoDateTime) => M
	readonly unsnoozed: () => M
}) =>
	TriageActions(h, {
		key: id,
		props: { subject: id, open, now },
		onEmit: {
			RequestedPanel: ({ panel }) => on.opened(panel),
			Accepted: ({ note, subscribe }) => on.accepted(note, subscribe),
			Declined: ({ note }) => on.declined(note),
			RequestedDuplicate: () => on.duplicate(),
			MarkedDuplicate: ({ of }) => on.marked(of),
			Snoozed: ({ until }) => on.snoozed(until),
			Unsnoozed: () => on.unsnoozed(),
		},
	})
