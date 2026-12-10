import { TriageActions } from "../../../src/native/TriageActions.ts"
import { only } from "../../../src/Emit.ts"
import type { IsoDateTime } from "../../../src/dates/DateMath.ts"
import type { TriagePanel } from "../../../src/TriageActions.core.ts"
import { padded } from "../demo.ts"

export default padded((h, s) =>
	TriageActions(h, {
		key: "triage",
		props: { subject: "LAB-148", open: s.get("open", "accept") as TriagePanel | null, now: "2026-12-09T22:10", snoozedUntil: s.get("until", null) as IsoDateTime | null },
		onEmit: only({ RequestedPanel: ({ panel }) => s.set("open")(panel), Snoozed: ({ until }) => s.set("until")(until), Unsnoozed: () => s.set("until")(null) }),
	}))
