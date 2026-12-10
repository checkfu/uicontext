import type { WeeklyHoursValue } from "../../../src/native/WeeklyHours.ts"
import { WeeklyHours } from "../../../src/native/WeeklyHours.ts"
import { padded } from "../demo.ts"

const initial: WeeklyHoursValue = { days: [1, 2, 3, 4, 5], from: "08:30", to: "18:00" }

export default padded((h, s) =>
	WeeklyHours(h, { label: "Deliver alerts", description: "Alerts outside these hours wait for the next one.", value: s.get("hours", initial), onChange: s.set("hours") }))
