import type { Html } from "effect/ui/html"
import type { IsoDateTime } from "../../../../src/dates/DateMath.ts"
import { SnoozePicker } from "../../../../src/SnoozePicker.ts"

// keep what's typed in your Model; `now` is the person's clock, and a pick hands back the moment
export const Snooze = <M>(h: Html.H<M>, now: IsoDateTime, text: string, typed: (text: string) => M, snoozed: (until: IsoDateTime) => M) =>
	SnoozePicker(h, { now, text, onText: typed, onChange: snoozed, subject: "LAB-151 · Export drops the last row" })
