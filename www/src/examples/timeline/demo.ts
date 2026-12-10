import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { Item, type Property, Value } from "../../../../src/Property.ts"
import { Timeline } from "../../../../src/Timeline.ts"
import { sx } from "../../../../src/Sx.ts"
import { Toaster } from "../../../../src/Toast.ts"
import { people } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// A quarter's roadmap. Drag a bar to move it or an edge to change one date, or focus it and press
// Left or Right (Alt changes the end). Hold Shift as you drag and what waits on the bar moves too.
// The app refuses a target past March, so that bar goes back and a toast says why. Earlier, Today and Later ask for another range; the app passes it back.

const fields: ReadonlyArray<Property> = [
	{
		key: "status",
		label: "Status",
		kind: "select",
		options: [
			{ value: "planned", label: "Planned", tone: "gray" },
			{ value: "building", label: "Building", tone: "blue" },
			{ value: "shipped", label: "Shipped", tone: "green" },
		],
	},
	{ key: "lead", label: "Lead", kind: "person", options: people, empty: "No lead" },
	{ key: "start", label: "Start", kind: "date" },
	{ key: "target", label: "Target", kind: "date" },
]

const project = (n: number, title: string, status: string, lead: string | null, start: string | null, target: string | null): Item => ({
	id: `prj-${n}`,
	prefix: `PRJ-${n}`,
	title,
	values: { status, lead, start, target },
})

const roadmap: ReadonlyArray<Item> = [
	project(1, "Saved views for every layout", "building", "ada", "2026-11-16", "2026-12-18"),
	project(2, "SAML sign-in", "building", "alan", "2026-11-23", "2027-01-15"),
	project(3, "Bulk edit in the grid", "planned", "grace", "2026-12-07", "2027-01-29"),
	project(4, "Triage suggestions", "planned", "scout", "2027-01-04", "2027-02-26"),
	project(5, "Webhook retries", "shipped", "alan", "2026-11-02", "2026-11-27"),
	project(6, "Offline mode for mobile", "planned", null, null, null),
]

const styles = stylex.create({ frame: { blockSize: 380, inlineSize: "100%" } })

const Message = UiSchema.TaggedEnum({
	RequestedEditRoadmap: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedRoadmapRange: { from: Schema.String, to: Schema.String },
	RequestedRoadmapScale: { scale: Schema.Literals(["day", "week", "month"]) },
})

export const Roadmap = Html.component({
	name: "Roadmap",
	model: Schema.Struct({
		records: Schema.Array(Item),
		outcomes: Schema.Array(Outcome),
		from: Schema.String,
		to: Schema.String,
		scale: Schema.Literals(["day", "week", "month"]),
	}),
	message: Message,
}).make({
	init: () => ({ records: roadmap, outcomes: [], from: "2026-11-02", to: "2027-03-28", scale: "week" }),
	update: {
		RequestedEditRoadmap: ($, { request, item, key, value }) =>
			key === "target" && typeof value === "string" && value > "2027-03-31"
				? $.evolve({ outcomes: (o) => [...o.slice(-20), { _tag: "Refused", request, reason: "Targets stay inside the quarter, by March 31." }] })
				: $.evolve({
						records: (records) => records.map((r) => (r.id === item ? { ...r, values: { ...r.values, [key]: value } } : r)),
						outcomes: (o) => [...o.slice(-20), { _tag: "Accepted", request }],
					}),
		RequestedRoadmapRange: ($, { from, to }) => $.evolve({ from, to }),
		RequestedRoadmapScale: ($, { scale }) => $.evolve({ scale }),
	},
	view: (h, { records, outcomes, from, to, scale }) =>
		Toaster(h, {
			children: [h.div.attrs(sx(styles.frame)).children(
				Timeline(h, {
					props: {
						label: "Roadmap",
						agentId: "timeline:roadmap",
						records,
						fields,
						view: { start: "start", end: "target" },
						colorBy: "status",
						bar: ["lead"],
						from,
						to,
						scale,
						today: "2026-12-01",
						milestones: [{ id: "beta", date: "2027-01-15", label: "Beta" }], dependencies: [{ from: "prj-2", to: "prj-4" }],
						outcomes,
						controls: true,
						locale: "en-US",
					},
					onEmit: only({
						RequestedEdit: (edit) => Message.RequestedEditRoadmap(edit),
						RequestedRange: ({ from, to }) => Message.RequestedRoadmapRange({ from, to }),
						RequestedScale: ({ scale }) => Message.RequestedRoadmapScale({ scale }),
					}),
				}),
			)],
		}),
})

export const example = { title: "A roadmap", stage: "fill" }
