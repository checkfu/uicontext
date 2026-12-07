import { formatTime, formatTimeRange } from "../../../domain/Time.ts"
import { timeZone } from "../domain/Scheduling.ts"

// How the phone writes times: always in the team's zone, as the browser's calendar does.

const locale = "en-US"

/** "Mon, Dec 7" for an instant */
export const dayOf = (iso: string) => formatTime(iso, { locale }, { weekday: "short", month: "short", day: "numeric", timeZone })

/** "Mon, Dec 7" for a calendar day */
export const dateOf = (date: string) => formatTime(`${date}T12:00:00Z`, { locale }, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })

/** "9:30 AM" */
export const timeOf = (iso: string) => formatTime(iso, { locale }, { hour: "numeric", minute: "2-digit", timeZone })

/** "9:30 – 10:00 AM" */
export const spanOf = (start: string, end: string) => formatTimeRange(start, end, { locale, timeZone }, { hour: "numeric", minute: "2-digit" })

/** "4:30 PM" for an instant, in someone else's zone */
export const timeIn = (iso: string, zone: string) => formatTime(iso, { locale }, { hour: "numeric", minute: "2-digit", timeZone: zone })
