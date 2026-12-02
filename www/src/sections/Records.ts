import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Calendar } from "../../../src/kit/Calendar.ts"
import { Gallery } from "../../../src/kit/Gallery.ts"
import { type Item, type Property, ValueView } from "../../../src/kit/Property.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius, space } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"
import { backlogFields, backlogRecords, customers, people, statusOptions } from "./Board.ts"

// K-GALLERY and K-CALENDAR. The gallery shows a team's projects as cards with a cover, a lead, the
// customers they're for, a health rating and their files. The calendar shows the backlog's issues on
// their due dates, each chip with its priority and assignee. The month is the page's (an app keeps
// it in the URL); the calendar's own Previous, Today and Next buttons, PageUp and PageDown, and an
// agent's ChoseMonth all ask the page for another month with RequestedMonth.

const Message = UiSchema.TaggedEnum({
	RequestedOpenRecord: { item: Schema.String },
	RequestedMonthCalendar: { month: Schema.String },
})

const styles = stylex.create({
	frame: {
		display: "flex",
		flexDirection: "column",
		maxHeight: 640,
		overflow: "auto",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.app,
	},
	stack: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	status: { color: color.muted },
})

/** A soft abstract cover, drawn as SVG so the docs need no image files. */
const cover = (hue: number, shape: number) => {
	const a = `hsl(${hue} 70% 62%)`
	const b = `hsl(${(hue + 40) % 360} 75% 48%)`
	const marks = [
		`<circle cx='250' cy='40' r='90' fill='white' fill-opacity='.18'/><circle cx='70' cy='150' r='60' fill='white' fill-opacity='.12'/>`,
		`<rect x='40' y='30' width='120' height='120' rx='24' fill='white' fill-opacity='.16' transform='rotate(18 100 90)'/><rect x='170' y='70' width='90' height='90' rx='18' fill='white' fill-opacity='.12'/>`,
		`<path d='M0 140 C 80 80 160 180 320 100 L320 180 L0 180 Z' fill='white' fill-opacity='.16'/><path d='M0 160 C 100 120 200 200 320 140 L320 180 L0 180 Z' fill='white' fill-opacity='.14'/>`,
	][shape % 3]
	const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 180'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs><rect width='320' height='180' fill='url(#g)'/>${marks}</svg>`
	return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

const projectFields: ReadonlyArray<Property> = [
	{ key: "cover", label: "Cover", kind: "url" },
	{ key: "status", label: "Status", kind: "select", options: statusOptions },
	{ key: "lead", label: "Lead", kind: "person", options: people, empty: "No lead" },
	{ key: "customers", label: "Customers", kind: "relation", relation: { target: "Companies" }, options: customers },
	{ key: "health", label: "Health", kind: "rating", max: 5 },
	{ key: "target", label: "Target", kind: "date" },
	{ key: "files", label: "Files", kind: "attachment" },
	{ key: "budget", label: "Budget", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 } },
]

const project = (n: number, title: string, values: Item["values"], hue: number): Item => ({
	id: `prj-${n}`,
	prefix: `PRJ-${n}`,
	title,
	href: `#PRJ-${n}`,
	values: { cover: cover(hue, n), ...values },
})

const projects: ReadonlyArray<Item> = [
	project(1, "Checkout redesign", { status: "doing", lead: "maya", customers: ["acct-1", "acct-2"], health: 4, target: "2026-12-18", files: ["/files/checkout-flows.fig", "/files/checkout-brief.pdf"], budget: 48000 }, 250),
	project(2, "Onboarding emails", { status: "review", lead: "leo", customers: ["acct-3"], health: 5, target: "2026-12-04", files: ["/files/email-copy.docx"], budget: 12000 }, 160),
	project(3, "Search ranking", { status: "todo", lead: "priya", customers: [], health: 3, target: "2027-01-22", files: [], budget: 30000 }, 20),
	project(4, "Partner API", { status: "backlog", lead: "tomas", customers: ["acct-4", "acct-2"], health: 2, target: "2027-02-26", files: ["/files/api-draft.yaml"], budget: 64000 }, 300),
	project(5, "Billing migration", { status: "done", lead: "maya", customers: ["acct-1"], health: 5, target: "2026-11-20", files: ["/files/migration-runbook.pdf"], budget: 22000 }, 200),
	project(6, "Status page", { status: "todo", lead: null, customers: [], health: 1, target: "2027-01-08", files: [], budget: null }, 340),
]

// the calendar shows December 2026 at first; the backlog's due dates fall in it, a few in January
const issues: ReadonlyArray<Item> = backlogRecords(36).map((item, i) =>
	i >= 32 ? { ...item, values: { ...item.values, due: `2027-01-0${i - 28}` } } : item,
)

const allEvents = {
	RequestedOpen: ({ item }: { readonly item: string }) => Message.RequestedOpenRecord({ item }),
	RequestedEdit: () => undefined,
	RequestedCreate: () => undefined,
	RequestedAction: () => undefined,
	RequestedReorder: () => undefined,
	RequestedView: () => undefined,
	Selected: () => undefined,
}

export const RecordsSection = Html.component({
	name: "RecordsSection",
	props: Schema.Struct({ example: Schema.String }),
	model: Schema.Struct({ month: Schema.String, opened: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ month: "2026-12", opened: null }),
	update: {
		RequestedOpenRecord: ($, { item }) => $.evolve({ opened: item }),
		RequestedMonthCalendar: ($, { month }) => $.evolve({ month }),
	},
	view: (h, model) => {
		const { example } = h.props
		const calendar = example === "calendar"
		if (example === "property") {
			const sample = issues[0]!
			return Section(h, {
				title: "Record fields",
				children: [
					h.dl
						.attr("class", "example-fields")
						.children(
							backlogFields.map((property) =>
								h.div
									.key(property.key)
									.children(
										h.dt.children(property.label),
										h.dd.children(
											ValueView(h, { property, value: sample.values[property.key] ?? null, labelEmpty: true }),
										),
									),
							),
						),
				],
			})
		}
		const opened = model.opened === null ? "" : `Opened ${[...projects, ...issues].find((i) => i.id === model.opened)?.prefix ?? model.opened}`
		return Section(h, {
			title: calendar ? "Schedule" : "Project gallery",
			children: [
				h.div.attrs(sx(styles.stack)).children(
					!calendar &&
						h.div.attrs(sx(styles.frame)).children(
							Gallery(h, {
								key: "gallery",
								props: {
									label: "Projects",
									records: projects,
									fields: projectFields,
									view: { cover: "cover", hidden: ["target"] },
									cardFields: 6,
									agentId: "gallery-cards",
								},
								onEmit: allEvents,
							}),
						),
					h.span.attrs({ role: "status", ...sx(styles.status) }).children(opened),
					calendar &&
						h.div.attrs(sx(styles.frame)).children(
							Calendar(h, {
								key: "calendar",
								props: {
									label: "Issues",
									records: issues.map((item, i) => (i === 3 ? { ...item, href: undefined } : item)),
									fields: backlogFields,
									view: { start: "due", sort: [{ key: "priority", direction: "asc" }] },
									chip: ["priority"],
									month: model.month,
									locale: "en-US",
									// no `today`: the prerendered page marks no day, and the calendar marks the
									// reader's own date once it hydrates, so the build date never shows
									agentId: "gallery-calendar",
								},
								onEmit: {
									...allEvents,
									RequestedMonth: ({ month }) => Message.RequestedMonthCalendar({ month }),
								},
							}),
						),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
