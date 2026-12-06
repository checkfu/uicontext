import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { TimeEntry, TimeTracker, type TrackedProject } from "../../../../src/TimeTracker.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 44rem)" } })

export const projects: ReadonlyArray<TrackedProject> = [
	{ id: "harbor", label: "Harbor Street site", color: 1 },
	{ id: "birchwood", label: "Birchwood app", color: 3 },
	{ id: "admin", label: "Admin", color: "quiet" },
]

// a freelancer's last two days, written from now so the timer is always mid-task
const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60e3).toISOString()
export const entries: ReadonlyArray<TimeEntry> = [
	{ id: "e7", description: "Checkout page review", project: "harbor", start: at(23), end: null },
	{ id: "e6", description: "Standup", project: "admin", start: at(95), end: at(80) },
	{ id: "e5", description: "Sign-in flow fixes", project: "birchwood", start: at(210), end: at(100) },
	{ id: "e4", description: "", project: null, start: at(250), end: at(232) },
	{ id: "e3", description: "Invoices for March", project: "admin", start: at(1460), end: at(1420) },
	{ id: "e2", description: "Product grid layout", project: "harbor", start: at(1700), end: at(1520) },
	{ id: "e1", description: "Push notification copy", project: "birchwood", start: at(1830), end: at(1745) },
]

const Message = UiSchema.TaggedEnum({
	Started: { description: Schema.String, project: Schema.NullOr(Schema.String), start: Schema.String },
	Stopped: { id: Schema.String, end: Schema.String },
	Discarded: { id: Schema.String },
	Renamed: { id: Schema.String, description: Schema.String },
	Moved: { id: Schema.String, project: Schema.NullOr(Schema.String) },
	Deleted: { id: Schema.String },
})

export const Freelance = Html.component({
	name: "Freelance",
	model: Schema.Struct({ entries: Schema.Array(TimeEntry), next: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ entries, next: 8 }),
	update: {
		// starting one stops whatever was running, at the same moment
		Started: ($, { description, project, start }) =>
			$.evolve({
				entries: [{ id: `e${$.model.next}`, description, project, start, end: null }, ...$.model.entries.map((e) => (e.end === null ? { ...e, end: start } : e))],
				next: $.model.next + 1,
			}),
		Stopped: ($, { id, end }) => $.evolve({ entries: $.model.entries.map((e) => (e.id === id ? { ...e, end } : e)) }),
		Discarded: ($, { id }) => $.evolve({ entries: $.model.entries.filter((e) => e.id !== id) }),
		Renamed: ($, { id, description }) => $.evolve({ entries: $.model.entries.map((e) => (e.id === id ? { ...e, description } : e)) }),
		Moved: ($, { id, project }) => $.evolve({ entries: $.model.entries.map((e) => (e.id === id ? { ...e, project } : e)) }),
		Deleted: ($, { id }) => $.evolve({ entries: $.model.entries.filter((e) => e.id !== id) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			TimeTracker(h, {
				key: "time",
				props: { entries: model.entries, projects, locale: "en-US" },
				onEmit: {
					RequestedStart: (e) => Message.Started(e),
					RequestedStop: ({ id, end }) => Message.Stopped({ id, end }),
					RequestedDiscard: ({ id }) => Message.Discarded({ id }),
					RequestedRename: ({ id, description }) => Message.Renamed({ id, description }),
					RequestedMove: ({ id, project }) => Message.Moved({ id, project }),
					RequestedDelete: ({ id }) => Message.Deleted({ id }),
				},
			}),
		),
})

export const example = { title: "A freelancer's day", description: "The timer runs; Stop logs it under Today. Press a row's play to pick that task up again, its name to rename it, or the bin to delete it." }
