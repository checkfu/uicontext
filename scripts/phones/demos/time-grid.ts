import { TimeGrid } from "../../../src/native/TimeGrid.ts"
import { noop, scene } from "../demo.ts"

export default scene((h) => TimeGrid(h, {
	label: "Calendar",
	date: "2026-12-09",
	view: "day",
	views: ["day", "week"],
	timeZone: "America/New_York",
	secondZone: "Europe/London",
	now: "2026-12-09T15:20:00Z",
	locale: "en-US",
	scrollTo: 8 * 60,
	occurrences: [
		{ id: "a", event: "a", title: "Design review", start: "2026-12-09T14:00:00Z", end: "2026-12-09T15:00:00Z", color: "purple", location: "Room 2" },
		{ id: "b", event: "b", title: "Lunch with Priya", start: "2026-12-09T17:00:00Z", end: "2026-12-09T18:00:00Z", color: "green" },
		{ id: "c", event: "c", title: "Hiring sync", start: "2026-12-09T14:30:00Z", end: "2026-12-09T15:30:00Z", color: "blue" },
		{ id: "d", event: "d", title: "Product offsite", start: "2026-12-09", end: "2026-12-10", allDay: true, color: "orange" },
	],
	onView: () => noop,
	onDate: () => noop,
}))
