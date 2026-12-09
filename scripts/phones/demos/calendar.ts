import type { CalendarProps } from "../../../src/Calendar.core.ts"
import { Calendar } from "../../../src/native/Calendar.ts"
import { scene } from "../demo.ts"

const calendar: CalendarProps = {
	label: "Tasks",
	month: "2026-12",
	today: "2026-12-03",
	locale: "en-US",
	create: "New task",
	fields: [{ key: "due", label: "Due", kind: "date" }],
	records: [
		{ id: "a", title: "Write the brief", values: { due: "2026-12-03T09:30" } },
		{ id: "b", title: "Review", values: { due: "2026-12-03" } },
		{ id: "c", title: "Ship it", values: { due: "2026-12-10" } },
	],
}

export default scene((h) => Calendar(h, { props: calendar }))
