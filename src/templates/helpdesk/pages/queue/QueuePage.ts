import { Command, Component, Mount, Router, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { Dialog, DialogBody } from "../../../../Dialog.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Input, Select } from "../../../../FormControls.ts"
import { Kbd } from "../../../../Kbd.ts"
import { RecordList } from "../../../../RecordList.ts"
import { Edit } from "../../../../Property.ts"
import { collectionKeymap, KeymapLegend } from "../../../../RecordKeys.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Combobox } from "../../../../Picker.ts"
import { sx } from "../../../../Sx.ts"
import { TagInput } from "../../../../TagInput.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { color, font, motion, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { FocusInside } from "../../../shared/focus.ts"
import { TrackWidth } from "../../../shared/width.ts"
import { ChangeTickets, undoId, UpdateTicket, writeMessages } from "../../components/commands.ts"
import { count } from "../../components/format.ts"
import { agentName, knownTags, me, queueOrder, QueueView, queueViews, team, type Ticket, ticketFields, ticketItem } from "../../domain/Helpdesk.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute, SIDEBAR, ticketHref, ticketRoute } from "../../routes.ts"
import { HelpdeskLive } from "../../services/Helpdesk.ts"
import { pageKeys } from "../../../../PageKeys.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/` and `/views/:view`: the queue. One view of the tickets, nearest SLA first, as a keyboard list:
// j/k to move, x to select, a to assign, s for the status, p for the priority, t to tag, e to solve,
// Enter to open and Space to peek. Every change shows at once and settles from the service; a
// refusal puts the old value back with a toast. Solving offers Undo, from the app's toasts, so it
// survives opening the next ticket.

export const QueuePageMessage = UiSchema.TaggedEnum({
	...writeMessages,
	SearchedTickets: { query: Schema.String },
	PickedSort: { sort: Schema.String },
	RequestedEdit: Edit.fields,
	RequestedOpen: { item: Schema.String },
	RequestedAction: { action: Schema.String, items: Schema.Array(Schema.String) },
	ClosedBulk: {},
	PickedBulkAssignee: { value: Schema.String },
	ChangedBulkTags: { tags: Schema.Array(Schema.String) },
	SubmittedBulk: {},
	Resized: { compact: Schema.Boolean },
	ResizedStage: { medium: Schema.Boolean },
	/** j or k with focus outside the list: move into it */
	PressedMoveKey: {},
	PressedSearchKey: {},
	/** the empty desk's next step: check the channels tickets come in on */
	ClickedChannels: {},
	ClickedRetry: {},
})
type QueuePageMessage = typeof QueuePageMessage.Type

const Sort = Schema.Literals(["sla", "newest", "oldest", "priority"])
type Sort = typeof Sort.Type
const sorts: ReadonlyArray<{ readonly value: Sort; readonly label: string }> = [
	{ value: "sla", label: "Next SLA" },
	{ value: "newest", label: "Newest" },
	{ value: "oldest", label: "Oldest" },
	{ value: "priority", label: "Priority" },
]
const priorityRank = { urgent: 0, high: 1, normal: 2, low: 3 } as const

const sorted = (tickets: ReadonlyArray<Ticket>, sort: Sort) => {
	switch (sort) {
		case "sla": return tickets
		case "newest": return [...tickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		case "oldest": return [...tickets].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
		case "priority": return [...tickets].sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority])
	}
}

const shortcuts = [
	{ key: "a", field: "assignee", label: "the assignee" },
	{ key: "s", field: "status", label: "the status" },
	{ key: "p", field: "priority", label: "the priority" },
	{ key: "t", field: "tags", label: "the tags" },
]
const actions = [
	{ id: "solve", label: "Solve", key: "e", tone: "accent" as const },
	{ id: "assign-me", label: "Assign to me" },
	{ id: "assign", label: "Assign…" },
	{ id: "tag", label: "Tag…" },
]

const wideColumns = [
	{ key: "priority", at: "start", iconOnly: true },
	{ key: "tags", width: 150 },
	{ key: "channel", iconOnly: true },
	{ key: "requester", width: 150 },
	{ key: "sla", width: 84 },
	{ key: "assignee", iconOnly: true },
] as const
// a mid-width list (a laptop with the sidebar open) keeps the tags and gives the subject the requester's room
const mediumColumns = [
	{ key: "priority", at: "start", iconOnly: true },
	{ key: "tags", width: 140 },
	{ key: "requester", iconOnly: true },
	{ key: "sla", width: 84 },
	{ key: "assignee", iconOnly: true },
] as const
const narrowColumns = [
	{ key: "priority", at: "start", iconOnly: true },
	{ key: "tags", width: 120 },
	{ key: "requester", iconOnly: true },
	{ key: "sla", width: 72 },
	{ key: "assignee", iconOnly: true },
] as const

const Search = Html.ref("QueuePage.search", "input")
const silent = () => Component.noop

const styles = stylex.create({
	// an element only for the mount that brings focus to the list
	contents: { display: "contents" },
	stage: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "hidden" },
	tools: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	search: { width: { default: "15rem", "@container (max-width: 640px)": "8.5rem" }, minWidth: 0, flexShrink: 1 },
	sort: { width: "8.5rem", flexShrink: 0 },
	sortWrap: { display: { default: "block", "@container (max-width: 640px)": "none" } },
	loading: { padding: space.xl },
	// keys mean nothing to a finger: a touch screen gets no shortcuts footer
	footer: { display: { default: "block", "@media (hover: none) and (pointer: coarse)": "none" }, flexShrink: 0, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, color: color.muted, fontSize: font.sm },
	summary: {
		display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md, minHeight: 40, paddingInline: space.xl, cursor: "pointer",
		listStyle: "none", userSelect: "none", color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		transitionProperty: "color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
	hints: { display: { default: "flex", "@container (max-width: 760px)": "none" }, alignItems: "center", flexWrap: "wrap", gap: space.md, marginInlineStart: "auto", color: color.faint, fontSize: font.xs },
	hint: { display: "inline-flex", alignItems: "center", gap: space.xs },
	legend: { paddingInline: space.xl, paddingBottom: space.lg, paddingTop: space.xs, maxWidth: 560 },
	bulk: { display: "grid", gap: space.lg },
	bulkHint: { margin: 0, color: color.muted, fontSize: font.sm },
})

const QueuePageModel = Schema.Struct({
	query: Schema.String,
	sort: Sort,
	outcomes: Schema.Array(Outcome),
	/** the Assign… or Tag… dialog for the selected tickets */
	bulk: Schema.NullOr(Schema.Struct({ mode: Schema.Literals(["assign", "tag"]), items: Schema.Array(Schema.String), assignee: Schema.NullOr(Schema.String), tags: Schema.Array(Schema.String) })),
	compact: Schema.Boolean,
	/** narrower than a full row: the requester shows as a face */
	medium: Schema.Boolean,
	seq: Schema.Number,
	/** counts move keys pressed outside the list, each of which brings focus to its current row */
	focusAsked: Schema.Number,
})
type QueuePageModel = typeof QueuePageModel.Type
const QueuePageProps = Schema.Struct({ view: QueueView, now: Schema.String })

const QueueAgent = Agent.contract({
	component: "QueuePage",
	message: QueuePageMessage,
	id: () => "helpdesk-queue",
	label: (_model: QueuePageModel, props: typeof QueuePageProps.Type) => `Queue: ${queueViews.find((v) => v.id === props.view)?.label ?? props.view}`,
	snapshot: {
		schema: Schema.Struct({ view: Schema.String, search: Schema.String, sort: Schema.String }),
		from: (model, props) => ({ view: props.view, search: model.query, sort: model.sort }),
	},
	actions: {
		SearchedTickets: { description: "Search this view's tickets by number, subject, requester or words in the newest message" },
		PickedSort: { description: "Order the view: sla (nearest SLA first), newest, oldest or priority" },
		RequestedEdit: { description: "Change one field of one ticket (item is its number): status, priority, assignee, group or tags" },
		RequestedAction: { description: "Act on tickets by number: solve, assign-me", consequential: true },
	},
})

/** Puts a write's outcome in place of its pending one. */
const settle = (outcomes: ReadonlyArray<Outcome>, outcome: Outcome) => [...outcomes.filter((o) => o.request !== outcome.request), outcome]

export const QueuePageNoDeps = Html.component({
	name: "QueuePage",
	props: QueuePageProps,
	model: QueuePageModel,
	message: QueuePageMessage,
	queries: {
		tickets: { query: ListTickets, args: () => ({}) },
		customers: { query: ListCustomers, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
	},
	restore: (model) => ({ ...model, outcomes: [], bulk: null }),
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
}).make({
	init: () => ({ query: "", sort: "sla", outcomes: [], bulk: null, compact: false, medium: false, seq: 0, focusAsked: 0 }),
	subscriptions: ($) => [
		QueueAgent($),
		pageKeys("HelpdeskQueue", [
			{ key: "j", message: QueuePageMessage.PressedMoveKey() },
			{ key: "k", message: QueuePageMessage.PressedMoveKey() },
			{ key: "/", message: QueuePageMessage.PressedSearchKey() },
		]),
	],
	update: {
		SearchedTickets: ($, { query }) => $.evolve({ query }),
		PickedSort: ($, { sort }) => $.evolve({ sort: Schema.is(Sort)(sort) ? sort : "sla" }),
		Resized: ($, { compact }) => $.evolve({ compact }),
		ResizedStage: ($, { medium }) => $.evolve({ medium }),
		PressedMoveKey: ($) => $.evolve({ focusAsked: (n) => n + 1 }),
		PressedSearchKey: ($) => $.run(HtmlCommand.focus(Search, silent)),
		ClickedRetry: ($) => $.run(ReloadDesk.make()),
		ClickedChannels: ($) => $.run(Router.push(HelpdeskRoute, HelpdeskRoute.SettingsTab({ params: { tab: "channels" } })).pipe(Command.asNoop)),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-60), pending(request)] })
				.run(UpdateTicket.make({ request, id: item, key, value }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededWrite: ($, { request }) => $.evolve({ outcomes: (o) => settle(o, accepted(request)) }),
		FailedWrite: ($, { request, reason }) => $.evolve({ outcomes: (o) => settle(o, refused(request, reason)) }),
		RequestedOpen: ($, { item }) => $.run(Router.push(HelpdeskRoute, ticketRoute(item, $.props.view)).pipe(Command.asNoop)),
		RequestedAction: ($, { action, items }) => {
			const all = AsyncResult.getOrElse($.queries.tickets, () => [])
			const tickets = all.filter((t) => items.includes(t.id)).map(({ id, status, assignee, tags }) => ({ id, status, assignee, tags }))
			if (tickets.length === 0) return $.model
			switch (action) {
				case "solve": return $.run(ChangeTickets.make({ change: { _tag: "Solve" }, tickets }).pipe(Command.afterRefetch("3 seconds")))
				case "assign-me": return $.run(ChangeTickets.make({ change: { _tag: "Assign", assignee: me.id }, tickets }).pipe(Command.afterRefetch("3 seconds")))
				case "assign": return $.evolve({ bulk: { mode: "assign", items: tickets.map((t) => t.id), assignee: null, tags: [] } })
				case "tag": return $.evolve({ bulk: { mode: "tag", items: tickets.map((t) => t.id), assignee: null, tags: [] } })
				default: return $.model
			}
		},
		ClosedBulk: ($) => $.evolve({ bulk: null }),
		PickedBulkAssignee: ($, { value }) => $.evolve({ bulk: (b) => (b === null ? null : { ...b, assignee: value }) }),
		ChangedBulkTags: ($, { tags }) => $.evolve({ bulk: (b) => (b === null ? null : { ...b, tags }) }),
		SubmittedBulk: ($) => {
			const bulk = $.model.bulk
			if (bulk === null) return $.model
			const tickets = AsyncResult.getOrElse($.queries.tickets, () => []).filter((t) => bulk.items.includes(t.id)).map(({ id, status, assignee, tags }) => ({ id, status, assignee, tags }))
			if (bulk.mode === "assign" && bulk.assignee === null) return $.model
			if (bulk.mode === "tag" && bulk.tags.length === 0) return $.model
			return $.evolve({ bulk: null }).run(ChangeTickets.make({
				change: bulk.mode === "assign" ? { _tag: "Assign", assignee: bulk.assignee } : { _tag: "Tag", tags: bulk.tags },
				tickets,
			}).pipe(Command.afterRefetch("3 seconds")))
		},
		SettledBatch: ($, { action, done, refused: left, value }) => {
			const seq = $.model.seq + 1
			const locale = localeOf($, undefined) ?? "en-US"
			const one = done.length === 1 ? `#${done[0]!.id}` : count(done.length, "ticket", "tickets", locale)
			const title = done.length === 0 ? "Nothing changed"
				: action === "solve" ? `Solved ${one}`
				: action === "assign" ? `Assigned ${one} to ${value === me.id ? "you" : agentName(value)}`
				: `Tagged ${one} ${value}`
			const refusal = showToast({ id: `refused-batch:${seq}`, title: `${count(left.length, "ticket", "tickets", locale)} unchanged`, description: left[0]?.reason ?? "", variant: "danger" })
			if (done.length === 0) return $.evolve({ seq }).send(ToastProvider, refusal)
			const posted = $.evolve({ seq }).send(ToastProvider, showToast({ id: action === "tag" ? `tagged:${seq}` : undoId(seq, done), title, variant: "success" }))
			return left.length === 0 ? posted : posted.send(ToastProvider, refusal)
		},
	},
	view: (h, model) => {
		const { now, view } = h.props
		const locale = localeOf(h, undefined) ?? "en-US"
		const result = h.queries.tickets
		const tickets = AsyncResult.getOrElse(result, () => [])
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [])
		const macros = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.macros : []
		const label = queueViews.find((v) => v.id === view)!
		const needle = model.query.trim().toLowerCase().replace(/^#/u, "")
		const names = new Map(customers.map((c) => [c.id, `${c.name} ${c.email}`.toLowerCase()]))
		const shown = sorted(queueOrder(view, tickets, me.id, now), model.sort)
			.filter((t) => needle === "" || `${t.id} ${t.subject} ${t.preview}`.toLowerCase().includes(needle) || (names.get(t.requester) ?? "").includes(needle))
		const records = shown.map((t) => ticketItem(t, now, ticketHref(t.id, view)))
		const fields = ticketFields({ tickets: shown, customers, tags: knownTags(tickets, macros), now })
		const bulk = model.bulk
		const stage = () => QueryView(h, result, {
			label: "Loading tickets",
			fill: true,
			loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading tickets", shape: "rows", count: 10 })),
			copy: { Unreachable: "Couldn’t load tickets." },
			retry: QueuePageMessage.ClickedRetry(),
			ready: () => RecordList(h, {
				key: `queue:${view}`,
				props: {
					label: `${label.label} tickets`, agentId: `helpdesk-queue-list:${view}`, records: model.compact ? records.map(({ prefix: _, note: __, ...item }) => item) : records,
					fields, columns: model.compact ? narrowColumns : model.medium ? mediumColumns : wideColumns, shortcuts, actions, outcomes: model.outcomes, selectable: !model.compact,
					rowHeight: 44, locale: localeOf(h, undefined) ?? "en-US",
					empty: tickets.length === 0
						? { title: "No tickets yet", hint: "Tickets arrive by email, chat and the web form. Make sure the channels you use are on.", create: "Check channels" }
						: needle === "" ? { title: label.empty, hint: label.hint } : { title: "No tickets match", hint: `Nothing in ${label.label} matches “${model.query.trim()}”. Clear the search to see them all.` },
				},
				onEmit: only({
					RequestedEdit: (e) => QueuePageMessage.RequestedEdit(e),
					RequestedOpen: ({ item }) => QueuePageMessage.RequestedOpen({ item }),
					RequestedAction: ({ action, items }) => QueuePageMessage.RequestedAction({ action, items }),
					RequestedCreate: () => QueuePageMessage.ClickedChannels(),
				}),
			}),
		})
		return h.div.attrs(sx(frame.page)).onMount(TrackWidth({ at: 600 }).pipe(Mount.map((wide) => QueuePageMessage.Resized({ compact: !wide })))).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Queue", href: HelpdeskRoute.print(HelpdeskRoute.Queue()) }, { label: label.label }],
				actions: [h.div.attrs(sx(styles.tools)).children(
					h.div.attrs(sx(styles.search)).children(Input(h, { style: frame.control }).ref(Search).attrs({ id: "queue-search", type: "search", "aria-label": `Search ${label.label}`, "aria-keyshortcuts": "/", placeholder: "Search tickets…", autocomplete: "off" })
						.value(model.query).on("input", ({ value }) => QueuePageMessage.SearchedTickets({ query: value }))),
					h.div.attrs(sx(styles.sortWrap)).children(Select(h, { style: [frame.control, styles.sort] }).attrs({ "aria-label": "Order" }).value(model.sort)
						.on("change", ({ value }) => QueuePageMessage.PickedSort({ sort: value }))
						.children(sorts.map((s) => h.option.attrs({ value: s.value }).children(s.label)))),
				)],
			}),
			h.div.attrs(sx(styles.stage)).onMount(TrackWidth({ at: 960 }).pipe(Mount.map((wide) => QueuePageMessage.ResizedStage({ medium: !wide })))).children(
				h.div.attrs(sx(styles.contents)).onMount(FocusInside({ asked: model.focusAsked, target: '[role="treegrid"] [tabindex="0"]' })).children(stage()),
			),
			h.details.attrs(sx(styles.footer)).children(
				h.summary.attrs(sx(styles.summary)).children(
					h.span.children("Keyboard shortcuts"),
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.hints) }).children(
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "j"), Kbd(h, "k"), "move"),
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "x"), "select"),
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "a"), "assign"),
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "s"), "status"),
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "e"), "solve"),
						h.span.attrs(sx(styles.hint)).children(Kbd(h, "enter"), "open"),
					),
				),
				h.div.attrs(sx(styles.legend)).children(KeymapLegend(h, [
					...collectionKeymap(shortcuts),
					{ keys: ["e"], does: "Solve the focused or selected tickets" },
					{ keys: ["/"], does: "Search the view" },
				], "Queue keyboard shortcuts")),
			),
			Dialog(h, {
				open: bulk !== null,
				title: bulk === null ? "Assign tickets" : bulk.mode === "tag" ? `Tag ${count(bulk.items.length, "ticket", "tickets", locale)}` : `Assign ${count(bulk.items.length, "ticket", "tickets", locale)}`,
				onSubmit: QueuePageMessage.SubmittedBulk(),
				size: "sm",
				onOpenChange: () => QueuePageMessage.ClosedBulk(),
				children: bulk === null ? [] : [DialogBody(h, [bulk.mode === "assign"
						? Combobox(h, {
							key: "bulk-assignee",
							props: { name: "Assignee", selected: bulk.assignee, empty: { value: "", label: "Pick someone", glyph: { _tag: "Ring", color: "#a1a1aa", progress: 0, dashed: true, label: "Nobody" } }, options: team.map((t) => ({ value: t.id, label: t.id === me.id ? `${t.name} (you)` : t.name, glyph: { _tag: "Person", id: t.id, name: t.name, agent: false } })) },
							onEmit: { RequestedChange: ({ value }) => QueuePageMessage.PickedBulkAssignee({ value }) },
						})
						: h.div.attrs(sx(styles.bulk)).children(
							TagInput(h, {
								key: "bulk-tags",
								props: { label: "Tags to add", tags: bulk.tags, suggestions: knownTags(tickets, macros), placeholder: "Type a tag, then Enter" },
								onEmit: { RequestedChange: ({ tags }) => QueuePageMessage.ChangedBulkTags({ tags }) },
							}),
							h.p.attrs(sx(styles.bulkHint)).children("Tags are added; tags the tickets already have stay."),
						)])],
				footer: bulk === null ? [] : [
					Button(h).attrs({ type: "button" }).on("click", QueuePageMessage.ClosedBulk()).children("Cancel"),
					Button(h, { tone: "primary" }).attrs({ type: "submit", disabled: (bulk.mode === "assign" ? bulk.assignee === null : bulk.tags.length === 0) ? "" : undefined })
						.children(bulk.mode === "assign" ? "Assign" : "Add tags"),
				],
			}),
		)
	},
})

/** The page with its queries and Commands, over the root's `Helpdesk`. */
export const QueuePage = QueuePageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListTickets.layer, ListCustomers.layer, GetSettings.layer, UpdateTicket.layer, ChangeTickets.layer).pipe(Layer.provide(HelpdeskLive)),
))
