import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { a11yState } from "../../../../native/AccessibilityState.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { Icon } from "../../../../native/Icon.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TagInput } from "../../../../native/TagInput.ts"
import { TabRow } from "../../../../native/Tabs.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { PullToRefresh } from "../../../../native/PullToRefresh.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { localeSource } from "../../../../locale/key.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { batchToasts, ChangeTickets, writeMessages } from "../../components/commands.ts"
import { count } from "../../components/format.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { knownTags, me, priorities, QueueSort, queueSorts, QueueView, queueOrder, queueViews, searchQueue, slaSentence, slaState, slaText, sortQueue, statuses, statusLabel, team, type Ticket } from "../../domain/Helpdesk.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute, ticketRoute, viewRoute } from "../../routes.ts"

// The queue on a phone: its views as tabs, each view's tickets in working order (the nearest SLA
// first), or by age or priority, narrowed by a search. A row shows the status, number, subject, the
// customer's newest words, the SLA clock and who owns it; a tap opens the ticket over the queue. A
// long press selects tickets to solve, assign or tag together, with Undo. Past 50 rows only what's on
// screen is drawn. The title, the tabs and the search head the list and scroll away with it.

const QueueMessage = UiSchema.TaggedEnum({
	/** pulled the list down: everything again */
	Pulled: {},
	Refreshed: {},
	PressedRetry: {},
	PickedView: { view: QueueView },
	PressedTicket: { id: Schema.String },
	LongPressedTicket: { id: Schema.String },
	TypedSearch: { query: Schema.String },
	PickedSort: { sort: Schema.String },
	PressedBatch: { action: Schema.Literals(["solve", "assign", "tag"]) },
	ClosedBatch: {},
	PickedAssignee: { id: Schema.String },
	ChangedBatchTags: { tags: Schema.Array(Schema.String) },
	SubmittedTags: {},
	PressedClear: {},
	...writeMessages,
})

const QueueProps = Schema.Struct({ view: QueueView, now: Schema.String, page: Schema.optional(PageProp) })

const ROW = 84

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	grow: { flexGrow: 1 },
	tabs: { paddingHorizontal: t.space.xl, paddingBottom: t.space.sm },
	row: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	rowSelected: { backgroundColor: t.color.selected },
	check: { width: 18, height: 18, marginTop: 1, borderRadius: 9, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	checkOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	tools: { paddingHorizontal: t.space.lg, paddingVertical: t.space.md, gap: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.xs, borderRadius: t.corner.control, borderCurve: "continuous" },
	optionLabel: { ...t.type.body, fontSize: t.font.lg, flex: 1, color: t.color.fg },
	sheetBody: { gap: t.space.md },
	barText: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.semibold, flexGrow: 1 },
	mark: { paddingTop: 2 },
	text: { flex: 1, minWidth: 0, gap: 2 },
	top: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	number: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	requester: { ...t.type.meta, color: t.color.muted, flex: 1 },
	subject: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	preview: { ...t.type.body, color: t.color.muted },
	end: { alignItems: "flex-end", gap: t.space.xs },
	sla: { ...t.type.meta, fontVariant: ["tabular-nums"], fontWeight: t.weight.semibold },
} as const))

const statusGlyph = (ticket: Ticket) => {
	const s = statuses.find((x) => x.value === ticket.status)!
	return { _tag: "Ring" as const, color: s.color, progress: s.progress, label: s.label, ...(s.value === "solved" ? { mark: "check" as const } : {}), ...(s.value === "new" ? { dashed: true } : {}) }
}

/** The selected tickets as a batch write takes them, from what the list last loaded. */
const selectedTickets = ($: { readonly model: { readonly selected: ReadonlyArray<string> }; readonly queries: { readonly tickets: AsyncResult.AsyncResult<ReadonlyArray<Ticket>, unknown> } }) =>
	AsyncResult.getOrElse($.queries.tickets, () => [])
		.filter((t) => $.model.selected.includes(t.id))
		.map(({ id, status, assignee, tags }) => ({ id, status, assignee, tags }))

export const Queue = Native.component({
	name: "Queue",
	props: QueueProps,
	model: Schema.Struct({
		query: Schema.String,
		sort: QueueSort,
		/** the tickets a long press selected; while any are, a tap selects rather than opens */
		selected: Schema.Array(Schema.String),
	refreshing: Schema.Boolean,
		/** the sheet that picks who the selected tickets go to, or the tags they get */
		batch: Schema.NullOr(Schema.Struct({ mode: Schema.Literals(["assign", "tag"]), tags: Schema.Array(Schema.String) })),
		seq: Schema.Number,
	}),
	message: QueueMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		tickets: { query: ListTickets, args: () => ({}) },
		customers: { query: ListCustomers, args: () => ({}) },
	},
}).make({
	init: () => ({ query: "", sort: "sla", selected: [], batch: null, seq: 0, refreshing: false }),
	update: {
		PressedRetry: ($) => $.run(ReloadDesk.make()),
		Pulled: ($) => ($.model.refreshing ? $.model : $.evolve({ refreshing: true }).run(ReloadDesk.make().pipe(Command.map(() => QueueMessage.Refreshed())))),
		Refreshed: ($) => $.evolve({ refreshing: false }),
		// the tabs swap the view in place, so Back leaves the queue rather than walking its tabs
		PickedView: ($, { view }) => $.evolve({ selected: [] }).run(Router.replace(HelpdeskRoute, viewRoute(view)).pipe(Command.asNoop)),
		PressedTicket: ($, { id }) => {
			const { selected } = $.model
			if (selected.length > 0) return $.evolve({ selected: selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id] })
			return $.run(Router.push(HelpdeskRoute, ticketRoute(id, $.props.view)).pipe(Command.asNoop))
		},
		LongPressedTicket: ($, { id }) => ($.model.selected.includes(id) ? $.model : $.evolve({ selected: [...$.model.selected, id] })),
		TypedSearch: ($, { query }) => $.evolve({ query }),
		PickedSort: ($, { sort }) => $.evolve({ sort: Schema.is(QueueSort)(sort) ? sort : "sla" }),
		PressedClear: ($) => $.evolve({ selected: [] }),
		PressedBatch: ($, { action }) => {
			if (action !== "solve") return $.evolve({ batch: { mode: action, tags: [] } })
			const tickets = selectedTickets($)
			return tickets.length === 0 ? $.model : $.evolve({ selected: [] }).run(ChangeTickets.make({ change: { _tag: "Solve" }, tickets }).pipe(Command.afterRefetch("3 seconds")))
		},
		ClosedBatch: ($) => $.evolve({ batch: null }),
		PickedAssignee: ($, { id }) => {
			const tickets = selectedTickets($)
			return tickets.length === 0 ? $.evolve({ batch: null }) : $.evolve({ batch: null, selected: [] }).run(ChangeTickets.make({ change: { _tag: "Assign", assignee: id }, tickets }).pipe(Command.afterRefetch("3 seconds")))
		},
		ChangedBatchTags: ($, { tags }) => $.evolve({ batch: (b) => (b === null ? null : { ...b, tags }) }),
		SubmittedTags: ($) => {
			const tags = $.model.batch?.tags ?? []
			const tickets = selectedTickets($)
			return tags.length === 0 || tickets.length === 0 ? $.model : $.evolve({ batch: null, selected: [] }).run(ChangeTickets.make({ change: { _tag: "Tag", tags }, tickets }).pipe(Command.afterRefetch("3 seconds")))
		},
		SettledBatch: ($, settled) => {
			const seq = $.model.seq + 1
			const toasts = batchToasts(settled, seq, localeRead($)?.locale ?? "en-US")
			const step = $.evolve({ seq })
			if (toasts.done === undefined) return toasts.refused === undefined ? step : step.send(ToastProvider, showToast(toasts.refused))
			const posted = step.send(ToastProvider, showToast(toasts.done))
			return toasts.refused === undefined ? posted : posted.send(ToastProvider, showToast(toasts.refused))
		},
		SucceededWrite: ($) => $.model,
		FailedWrite: ($) => $.model,
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { view, now } = h.props
		const locale = localeRead(h)?.locale ?? "en-US"
		const all = AsyncResult.getOrElse(h.queries.tickets, () => [])
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [])
		const shown = searchQueue(sortQueue(queueOrder(view, all, me.id, now), model.sort), model.query, customers)
		const selecting = model.selected.length > 0
		const about = queueViews.find((v) => v.id === view)!

		const row = (ticket: Ticket, last: boolean) => {
			const owner = team.find((a) => a.id === ticket.assignee)
			const requester = customers.find((c) => c.id === ticket.requester)?.name ?? ticket.requester
			const sla = ticket.sla
			const state = sla === null ? null : slaState(sla, now)
			const priority = priorities.find((p) => p.value === ticket.priority)!
			const on = model.selected.includes(ticket.id)
			return Pressable(h, { onPress: QueueMessage.PressedTicket({ id: ticket.id }), onLongPress: QueueMessage.LongPressedTicket({ id: ticket.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(ticket.id)
				.style(on ? { ...s.row, ...s.rowSelected } : s.row)
				.prop("role", selecting ? "checkbox" : "button")
				.prop("accessibilityLabel", [`#${ticket.id} ${ticket.subject}`, requester, statusLabel(ticket.status), `${priority.label} priority`, sla === null ? undefined : slaSentence(sla, now), owner?.name ?? "Unassigned"].filter((x) => x !== undefined).join(". "))
				.prop("accessibilityState", selecting ? { checked: on } : undefined)
				.prop("testID", `ticket-row-${ticket.id}`)
				.children(
					selecting
						? h.view.style(on ? { ...s.check, ...s.checkOn } : s.check).children(on && Icon(h, "check", { size: 14, color: theme.color.accentFg }))
						: h.view.style(s.mark).children(GlyphView(h, statusGlyph(ticket), 16)),
					h.view.style(s.text).children(
						h.view.style(s.top).children(
							h.text.style(s.number).children(`#${ticket.id}`),
							h.text.style(s.requester).prop("numberOfLines", 1).children(requester),
						),
						h.text.style(s.subject).prop("numberOfLines", 1).children(ticket.subject),
						h.text.style(s.preview).prop("numberOfLines", 1).children(ticket.preview),
					),
					h.view.style(s.end).children(
						sla !== null && h.text.style({ ...s.sla, color: state === "breached" ? theme.color.danger : state === "risk" ? theme.color.warning : theme.color.muted }).children(slaText(sla, now)),
						owner !== undefined && Avatar(h, { id: owner.id, name: owner.name, size: "xs", decorative: true }),
					),
					// from the number's edge: the status glyph or check hangs in the margin
					!last && RowSeparator(h, { inset: theme.space.xl + (selecting ? 18 : 16) + theme.space.md }),
				)
		}

		const tools = () =>
			h.view.key("tools").style(s.tools).children(
				TextField(h, { key: "search", label: "Search tickets", value: model.query, placeholder: "Number, subject or requester", onChange: (query) => QueueMessage.TypedSearch({ query }), returnKey: "search", autoCapitalize: "none", testID: "queue-search" }),
				SegmentedControl(h, { label: "Order", value: model.sort, options: queueSorts, onChange: (sort) => QueueMessage.PickedSort({ sort }) }),
			)
		// what a long press starts: act on the selected tickets together
		const bar = () =>
			h.view.key("bar").style(s.bar).prop("role", "toolbar").prop("accessibilityLabel", "Selected tickets").children(
				h.text.style(s.barText).prop("accessibilityLiveRegion", "polite").children(`${formatNumber(model.selected.length, locale)} selected`),
				Button(h, { label: "Solve", size: "sm", tone: "primary", onPress: QueueMessage.PressedBatch({ action: "solve" }) }),
				Button(h, { label: "Assign…", size: "sm", emphasis: "outline", onPress: QueueMessage.PressedBatch({ action: "assign" }) }),
				Button(h, { label: "Tag…", size: "sm", emphasis: "outline", onPress: QueueMessage.PressedBatch({ action: "tag" }) }),
				Button(h, { label: "Clear", size: "sm", emphasis: "ghost", onPress: QueueMessage.PressedClear() }),
			)

		const many = count(model.selected.length, "ticket", "tickets", locale)
		const batchSheet = () => {
			const batch = model.batch
			return Sheet(h, {
				key: "batch",
				open: batch !== null,
				title: batch?.mode === "tag" ? `Tag ${many}` : `Assign ${many}`,
				onOpenChange: (open) => (open ? undefined : QueueMessage.ClosedBatch()),
				children: batch === null
					? null
					: batch.mode === "assign"
						? h.view.prop("role", "radiogroup").prop("accessibilityLabel", "Assignee").children(
							// you first: taking tickets is the usual pick
							[...team].sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id)).map((agent) =>
								Pressable(h, { onPress: QueueMessage.PickedAssignee({ id: agent.id }), props: { ...pressFeedback(s.rowPressed) } })
									.key(agent.id)
									.style(s.option)
									.prop("role", "radio")
									.prop("accessibilityLabel", agent.id === me.id ? `${agent.name} (you)` : agent.name)
									.prop("accessibilityState", a11yState({ checked: false }))
									.children(
										Avatar(h, { id: agent.id, name: agent.name, size: "sm", decorative: true }),
										h.text.style(s.optionLabel).prop("numberOfLines", 1).children(agent.id === me.id ? `${agent.name} (you)` : agent.name),
									)),
						)
						: h.view.style(s.sheetBody).children(
							h.text.style(s.preview).children("Each ticket keeps its tags and gets these."),
							TagInput(h, { key: "tags", props: { label: "Tags", tags: batch.tags, suggestions: knownTags(all, []), placeholder: "Add a tag" }, onEmit: { RequestedChange: ({ tags }) => QueueMessage.ChangedBatchTags({ tags }) } }),
						),
				...(batch?.mode === "tag"
					? { footer: Button(h, { label: `Tag ${many}`, tone: "primary", testID: "batch-tag", ...(batch.tags.length === 0 ? { disabled: true } : { onPress: QueueMessage.SubmittedTags() }) }) }
					: {}),
			})
		}

		const page = h.props.page
		// the title, the views and the search, over the list and scrolling with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			h.view.style(s.tabs).children(
				TabRow(h, {
					label: "Views",
					value: view,
					items: queueViews.map((v) => ({ value: v.id, label: v.label, count: v.id === "solved" ? undefined : all.filter((t) => queueOrder(v.id, [t], me.id, now).length > 0).length })),
					onChange: (picked) => QueueMessage.PickedView({ view: picked }),
				}),
			),
			!selecting && tools(),
		)
		const refresh = PullToRefresh(h, { refreshing: model.refreshing, onRefresh: QueueMessage.Pulled() })

		const list = () => {
			if (!AsyncResult.isSuccess(h.queries.tickets)) return h.view.style(s.screen).children(header, QueryView(h, h.queries.tickets, { label: "Loading tickets", fill: true, retry: QueueMessage.PressedRetry(), ready: () => null }))
			if (shown.length <= 50) {
				// one scroll whether or not anything matches, so the search keeps its focus as it narrows
				const empty = shown.length === 0 && h.view.key("empty").style(s.list).children(model.query.trim() === ""
					? EmptyState(h, { title: about.empty, hint: about.hint })
					: EmptyState(h, { title: "No tickets match", hint: `Nothing in ${about.label} matches “${model.query.trim()}”.` }))
				return h.scroll.style(s.list).contentContainerStyle({ ...s.content, ...(empty === false ? {} : s.grow) }).prop("accessibilityLabel", about.label).pipe(pageScroll(h, page))
					.children(refresh, header, empty, ...shown.map((t, i) => row(t, i === shown.length - 1)))
			}
			return VirtualList(h, {
				props: { keys: shown.map((t) => t.id), itemSize: ROW },
				view: (v) =>
					v.list(h.scroll.style(s.list).prop("accessibilityLabel", about.label).pipe(pageScroll(h, page)))
						.children(refresh, header, ...v.items.map((index) => v.item({ element: row(shown[index]!, index === shown.length - 1), index }))),
			})
		}

		// a selection's actions stay over the list while it scrolls
		return h.view.style(s.screen).children(selecting && bar(), list(), batchSheet())
	},
})
