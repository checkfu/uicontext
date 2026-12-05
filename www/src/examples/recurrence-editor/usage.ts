import type { Html } from "effect/ui/html"
import { type Recurrence, RecurrenceEditor, weekdayMornings } from "../../../../src/RecurrenceEditor.ts"

export const Schedule = <M>(h: Html.H<M>, rule: Recurrence | null, now: string, onChange: (rule: Recurrence) => M) =>
	RecurrenceEditor(h, {
		props: { label: "Runs", value: rule ?? weekdayMornings(now.slice(0, 10)), from: now, timeZone: "Europe/Berlin" },
		onEmit: { RequestedChange: ({ value }) => onChange(value) },
	})
