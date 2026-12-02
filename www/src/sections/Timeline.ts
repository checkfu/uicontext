import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Item, Outcome, type Property, Value } from "../../../src/kit/Property.ts"
import { Timeline } from "../../../src/kit/Timeline.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { Toaster } from "../../../src/Toast.ts"
import { people, statusOptions } from "./Board.ts"

// K-TIMELINE: projects between a start and a target date (the view's start and end), by week, each
// bar with its lead and confidence. A pretend server answers each date after a moment and refuses a
// target past the quarter's end: the bar goes back and a toast says why.

const Message = UiSchema.TaggedEnum({
	RequestedEditTimeline: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	CompletedAnswerTimeline: {
		request: Schema.String,
		item: Schema.String,
		key: Schema.String,
		value: Value,
		refused: Schema.NullOr(Schema.String),
	},
	ChoseScale: { scale: Schema.Literals(["day", "week", "month"]) },
	ChoseRange: { from: Schema.String, to: Schema.String },
	ToggledMany: {},
})

const Answer = Command.make(
	"AnswerTimeline",
	{
		args: {
			request: Schema.String,
			item: Schema.String,
			key: Schema.String,
			value: Value,
			refused: Schema.NullOr(Schema.String),
		},
	},
	(args) => Effect.sleep("500 millis").pipe(Effect.as(Message.CompletedAnswerTimeline(args))),
)

const properties: ReadonlyArray<Property> = [
	{ key: "status", label: "Status", kind: "select", options: statusOptions },
	{ key: "lead", label: "Lead", kind: "person", options: people, empty: "No lead" },
	{ key: "confidence", label: "Confidence", kind: "rating", max: 3 },
	{ key: "start", label: "Start", kind: "date" },
	{ key: "target", label: "Target", kind: "date" },
]

const project = (
	n: number,
	title: string,
	status: string,
	lead: string | null,
	confidence: number,
	start: string | null,
	target: string | null,
): Item => ({
	id: `p${n}`,
	prefix: `PRJ-${n}`,
	title,
	values: { status, lead, confidence, start, target },
})

const items: ReadonlyArray<Item> = [
	project(1, "Checkout redesign", "doing", "maya", 2, "2026-11-09", "2026-12-18"),
	project(2, "Onboarding emails", "review", "leo", 3, "2026-11-16", "2026-12-04"),
	project(3, "Search ranking", "todo", "priya", 2, "2026-12-07", "2027-01-22"),
	project(4, "Partner API", "backlog", "tomas", 1, "2027-01-04", "2027-02-26"),
	project(5, "Billing migration", "done", "maya", 3, "2026-11-02", "2026-11-20"),
	{
		...project(6, "Status page", "todo", "scout", 2, "2026-12-14", "2027-01-08"),
		locked: "Only the owner can move this project",
	},
	project(7, "Mobile offline mode", "backlog", null, 0, null, null),
]

// 500 more rows, to show the rows are virtualized
const more: ReadonlyArray<Item> = Array.from({ length: 500 }, (_, i) =>
	project(
		100 + i,
		`Workstream ${i + 1}`,
		"backlog",
		people[i % people.length]!.value,
		1 + (i % 3),
		`2026-12-${String(1 + (i % 27)).padStart(2, "0")}`,
		"2027-01-29",
	),
)

const styles = stylex.create({
	frame: {
		height: 404,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
})

export const TimelineSection = Html.component({
	name: "TimelineSection",
	model: Schema.Struct({
		items: Schema.Array(Item),
		outcomes: Schema.Array(Outcome),
		scale: Schema.Literals(["day", "week", "month"]),
		many: Schema.Boolean,
		from: Schema.String,
		to: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({ items, outcomes: [], scale: "week", many: false, from: "2026-11-02", to: "2027-03-28" }),
	update: {
		RequestedEditTimeline: ($, { request, item, key, value }) =>
			$.run(
				Answer.make({
					request,
					item,
					key,
					value,
					refused:
						key === "target" && typeof value === "string" && value > "2027-03-31"
							? "Targets stay inside the quarter (by Mar 31)."
							: null,
				}),
			),
		CompletedAnswerTimeline: ($, { request, item, key, value, refused }) =>
			refused === null
				? $.evolve({
						items: (all) => all.map((i) => (i.id === item ? { ...i, values: { ...i.values, [key]: value } } : i)),
						outcomes: (o) => [...o.slice(-20), { _tag: "Accepted" as const, request }],
					})
				: $.evolve({ outcomes: (o) => [...o.slice(-20), { _tag: "Refused" as const, request, reason: refused }] }),
		ChoseScale: ($, { scale }) => $.evolve({ scale }),
		ChoseRange: ($, { from, to }) => $.evolve({ from, to }),
		ToggledMany: ($) =>
			$.evolve({
				many: !$.model.many,
				items: (all) => ($.model.many ? all.filter((i) => !more.some((m) => m.id === i.id)) : [...all, ...more]),
			}),
	},
	view: (h, model) =>
		Section(h, {
			title: "Timeline",
			children: [
				Toaster(h, {
					children: [
						h.div.attrs(sx(gallery.row)).children(
							h.label
								.attrs(sx(gallery.note))
								.children(
									h.input.attrs({ type: "checkbox" }).checked(model.many).on("change", Message.ToggledMany()),
									" 500 more rows",
								),
						),
						h.div.attrs(sx(styles.frame)).children(
							Timeline(h, {
								props: {
									label: "Projects",
									agentId: "gallery-timeline",
									records: model.items,
									fields: properties,
									view: { start: "start", end: "target" },
									colorBy: "status",
									bar: ["lead", "confidence"],
									from: model.from,
									to: model.to,
									scale: model.scale,
									today: "2026-11-29",
									milestones: [
										{ id: "m1", label: "Code freeze", date: "2026-12-18" },
										{ id: "m2", label: "Q1 review", date: "2027-02-12" },
									],
									dependencies: [
										{ from: "p2", to: "p3" },
										{ from: "p1", to: "p6" },
									],
									outcomes: model.outcomes,
								},
								onEmit: {
									RequestedEdit: (e) => Message.RequestedEditTimeline(e),
									RequestedRange: ({ from, to }) => Message.ChoseRange({ from, to }),
									RequestedScale: ({ scale }) => Message.ChoseScale({ scale }),
									RequestedOpen: () => undefined,
									RequestedCreate: () => undefined,
									RequestedAction: () => undefined,
									RequestedReorder: () => undefined,
									RequestedView: () => undefined,
									Selected: () => undefined,
								},
							}),
						),
					],
				}),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
