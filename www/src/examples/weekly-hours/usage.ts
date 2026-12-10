import type { Html } from "effect/ui/html"
import { hoursSummary, WeeklyHours, type WeeklyHoursValue, withinHours } from "../../../../src/WeeklyHours.ts"

// keep the hours in your model; every change hands back the whole new value
export const QuietHours = <M>(h: Html.H<M>, hours: WeeklyHoursValue, changed: (hours: WeeklyHoursValue) => M) =>
	WeeklyHours(h, { label: "Quiet hours", value: hours, onChange: changed })

// "Weekdays, 10:00 PM – 7:00 AM": the summary for the settings row that opens them
export const summary = <M>(h: Html.H<M>, hours: WeeklyHoursValue) => hoursSummary(h, hours)

// whether to hold a notification now: Wednesday at 6:30 AM is still inside Tuesday night's window
export const quiet = (hours: WeeklyHoursValue) => withinHours(hours, 3, "06:30")
