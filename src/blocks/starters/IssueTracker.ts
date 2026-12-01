import { Mount, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Effect, Queue, Schema, Stream } from "effect"
import { Button } from "../../Button.ts"
import { Dialog, DialogFooter, DialogHeader } from "../../Dialog.ts"
import { FormField, Input } from "../../FormControls.ts"
import { sx } from "../../Sx.ts"
import { Board } from "../../kit/Board.ts"
import { Detail } from "../../kit/Detail.ts"
import { List } from "../../kit/List.ts"
import { Edit, Item, TITLE } from "../../kit/Property.ts"
import { initialIssues, issueNotes, issueProperties } from "./IssueTracker.data.ts"
import { StarterIcon, StarterLink, StarterShell, starter } from "./StarterShell.ts"

const Filter = Schema.Literals(["all", "mine", "done"])
const Layout = Schema.Literals(["List", "Board"])
const Message = UiSchema.TaggedEnum({
	Filtered: { filter: Filter }, Switched: { layout: Layout }, Searched: { query: Schema.String },
	Opened: { item: Schema.String }, Closed: {}, StartedCreate: { status: Schema.String }, Drafted: { title: Schema.String },
	Created: {}, Edited: Edit.fields, Resized: { compact: Schema.Boolean },
})
const ObserveLayout = Mount.makeStream("IssueTracker/ObserveLayout", {}, (node: HTMLElement) =>
	Stream.callback<typeof Message.Type>((queue) => Effect.acquireRelease(Effect.sync(() => {
		let compact = false
		const observer = new ResizeObserver(([entry]) => {
			const next = (entry?.contentRect.width ?? node.clientWidth) < 535
			if (next === compact) return
			compact = next
			Queue.offerUnsafe(queue, Message.Resized({ compact }))
		})
		observer.observe(node)
		return observer
	}), (observer) => Effect.sync(() => observer.disconnect()))),
)
const views = [
	{ id: "all", label: "All issues", icon: "issues" },
	{ id: "mine", label: "My issues", icon: "person" },
	{ id: "done", label: "Done", icon: "check" },
] as const
const issueColumns = [
	{ key: "priority", at: "start", compact: true },
	{ key: "status", at: "start", compact: true },
	{ key: "label" },
	{ key: "assignee", compact: true },
] as const
const matches = (item: Item, filter: typeof Filter.Type) => filter === "all" ||
	(filter === "mine" ? item.values["assignee"] === "maya" : item.values["status"] === "done")

/** Mount in a route. The update handlers are the seam for your issue queries and commands. */
export const IssueTracker = Html.component({
	name: "IssueTracker",
	model: Schema.Struct({
		issues: Schema.Array(Item), filter: Filter, layout: Layout, query: Schema.String, next: Schema.Number,
		opened: Schema.NullOr(Schema.String), creating: Schema.NullOr(Schema.String), draft: Schema.String, compact: Schema.Boolean,
	}),
	message: Message,
	restore: false,
}).make({
	init: () => ({ issues: initialIssues, filter: "all", layout: "List", query: "", next: 43, opened: null, creating: null, draft: "", compact: false }),
	update: {
		Filtered: ($, { filter }) => $.evolve({ filter }),
		Switched: ($, { layout }) => $.evolve({ layout }),
		Searched: ($, { query }) => $.evolve({ query }),
		Resized: ($, { compact }) => $.evolve({ compact }),
		Opened: ($, { item }) => $.evolve({ opened: item }),
		Closed: ($) => $.evolve({ opened: null, creating: null }),
		StartedCreate: ($, { status }) => $.evolve({ draft: "", creating: status }),
		Drafted: ($, { title }) => $.evolve({ draft: title }),
		Created: ($) => {
			const { draft, next, creating, filter } = $.model
			const title = draft.trim()
			if (creating === null || title === "") return $.model
			const item: Item = { id: String(next), prefix: `ENG-${next}`, title, values: {
				status: creating, priority: "normal", assignee: filter === "mine" ? "maya" : null,
			} }
			return $.evolve({ issues: (issues) => [item, ...issues], next: next + 1, creating: null, filter: "all", query: "" })
		},
		Edited: ($, { item, key, value }) => $.evolve({ issues: (issues) => issues.map((issue) => {
			if (issue.id !== item) return issue
			return key === TITLE ? { ...issue, title: String(value ?? "") } : { ...issue, values: { ...issue.values, [key]: value } }
		}) }),
	},
	view: (h, { issues, filter, layout, query, opened, creating, draft, compact }) => {
		const selected = issues.find(({ id }) => id === opened)
		const needle = query.trim().toLowerCase()
		const items = issues.filter((item) => matches(item, filter) && `${item.prefix} ${item.title}`.toLowerCase().includes(needle))
		const label = views.find(({ id }) => id === filter)?.label ?? "All issues"
		const create = Message.StartedCreate({ status: filter === "done" ? "done" : "planned" })
		const props = { label, items, properties: issueProperties, groupBy: "status", selectable: false }
		return h.div.onMount(ObserveLayout()).children(StarterShell(h, {
			name: "Northstar", breadcrumb: "Engineering", current: "Issues", tone: "ink",
			nav: views.map((view) => StarterLink(h, {
				...view, active: view.id === filter, select: Message.Filtered({ filter: view.id }), count: issues.filter((issue) => matches(issue, view.id)).length,
			})),
			actions: [Button(h, { tone: "primary", size: "sm" }).on("click", create).children(StarterIcon(h, "plus"), "New issue")],
			children: [
				h.div.attrs(sx(starter.heading)).children(
					h.h2.attrs(sx(starter.title)).children(label),
					h.span.attrs(sx(starter.hint)).children(`${items.length} ${items.length === 1 ? "issue" : "issues"}`),
				),
				h.div.attrs(sx(starter.tools)).children(
					h.div.attrs({ role: "group", "aria-label": "Issue layout", ...sx(starter.segmented) }).children(Layout.literals.map((value) =>
						h.button.key(value).attrs({ type: "button", ...sx(starter.segment, layout === value && starter.segmentOn) })
							.attr("aria-pressed", String(layout === value)).on("click", Message.Switched({ layout: value }))
							.children(StarterIcon(h, value === "List" ? "issues" : "board"), value),
					)),
					h.div.attrs(sx(starter.search)).children(Input(h, { style: starter.control }).attrs({ type: "search", "aria-label": "Search issues", placeholder: "Search issues…" })
						.value(query).on("input", ({ value }) => Message.Searched({ query: value }))),
				),
				h.div.attrs(sx(starter.stage, starter.tall)).children(layout === "List"
					? List(h, { key: "list", props: { ...props, rowHeight: 39, empty: { title: "No issues found", create: "New issue" },
						columns: issueColumns.filter(({ key }) => !compact || (key !== "priority" && key !== "label")),
					}, onEmit: {
						RequestedEdit: (event) => Message.Edited(event), RequestedOpen: (event) => Message.Opened(event), RequestedCreate: () => create,
						RequestedAction: () => undefined, RequestedReorder: () => undefined, Selected: () => undefined,
					} })
					: Board(h, { key: "board", props: { ...props, create: "New issue", card: [
						{ key: "priority", compact: true }, { key: "label" }, { key: "assignee", at: "corner" },
					] }, onEmit: {
						RequestedEdit: (event) => Message.Edited(event), RequestedOpen: (event) => Message.Opened(event),
						RequestedCreate: ({ group }) => Message.StartedCreate({ status: group }),
						RequestedAction: () => undefined, RequestedReorder: () => undefined, Selected: () => undefined,
					} })),
				Dialog(h, { open: creating !== null, label: "New issue", size: "sm", onClose: Message.Closed(), children: [
					h.form.attrs(sx(starter.modal)).on("submit", Message.Created()).children(
						DialogHeader(h, { title: "New issue" }),
						FormField(h, { id: "new-issue-title", label: "Title" }, (attrs) => Input(h).attrs({ ...attrs, required: "", autofocus: "" })
							.value(draft).on("input", ({ value }) => Message.Drafted({ title: value }))),
						DialogFooter(h, [Button(h).on("click", Message.Closed()).children("Cancel"),
							Button(h, { tone: "primary" }).attr("type", "submit").children("Create issue")]),
					),
				] }),
				Dialog(h, { open: selected !== undefined, label: "Issue details", size: "lg", onClose: Message.Closed(), children: [
					selected !== undefined && Detail(h, { key: selected.id, props: { item: selected, properties: issueProperties, titleEditable: true, trail: [selected.prefix ?? "Issue"] },
						slots: { body: h.p.attrs(sx(starter.hint)).children(issueNotes[selected.id] ?? "No description yet.") },
						onEmit: { RequestedEdit: (event) => Message.Edited(event), RequestedAction: () => undefined } }),
					DialogFooter(h, [Button(h).on("click", Message.Closed()).children("Close")]),
				] }),
			],
		}))
	},
})
