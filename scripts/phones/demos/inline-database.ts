import { InlineDatabase } from "../../../src/native/InlineDatabase.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { padded } from "../demo.ts"

// a database in a page: its views as tabs, a few records, Open for the rest
export default padded((h) => InlineDatabase(h, {
	props: {
		block: "tasks",
		title: "Launch tasks",
		views: [{ id: "all", label: "All tasks", layout: "table" }, { id: "mine", label: "My tasks", layout: "list" }, { id: "board", label: "Board", layout: "board" }],
		view: "all",
		count: 3,
		create: "New task",
	},
	slots: {
		view: h.view.style({ gap: themeOf(h).space.md }).children(
			...[["Room and clinician views", "Done · Theo"], ["Conflict detection on drag", "In progress · Kofi"], ["Pilot with two clinics", "Not started · Freya"]].map(([title, meta]) =>
				h.view.key(title!).children(
					h.text.style({ ...themeOf(h).type.body, color: themeOf(h).color.fg }).children(title!),
					h.text.style({ ...themeOf(h).type.body, fontSize: themeOf(h).font.sm, color: themeOf(h).color.muted }).children(meta!),
				)),
		),
	},
}))
