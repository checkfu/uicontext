import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../native/Avatar.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { Tabs } from "../../../../native/Tabs.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { me, priorities, QueueView, queueOrder, queueViews, slaSentence, slaState, slaText, statuses, statusLabel, team, type Ticket } from "../../domain/Helpdesk.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute, ticketRoute, viewRoute } from "../../routes.ts"

// The queue on a phone: its views as tabs, each view's tickets in working order (the nearest SLA
// first). A row shows the status, number, subject, the customer's newest words, the SLA clock and
// who owns it; a tap opens the ticket over the queue. Past 50 rows only what's on screen is drawn.

const QueueMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: QueueView },
	PressedTicket: { id: Schema.String },
})

const QueueProps = Schema.Struct({ view: QueueView, now: Schema.String })

const ROW = 84

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	row: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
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

export const Queue = Native.component({
	name: "Queue",
	props: QueueProps,
	model: Schema.Struct({}),
	message: QueueMessage,
	reads: { theme: themeSource },
	queries: {
		tickets: { query: ListTickets, args: () => ({}) },
		customers: { query: ListCustomers, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDesk.make()),
		// the tabs swap the view in place, so Back leaves the queue rather than walking its tabs
		PickedView: ($, { view }) => $.run(Router.replace(HelpdeskRoute, viewRoute(view)).pipe(Command.asNoop)),
		PressedTicket: ($, { id }) => $.run(Router.push(HelpdeskRoute, ticketRoute(id, $.props.view)).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { view, now } = h.props
		const all = AsyncResult.getOrElse(h.queries.tickets, () => [])
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [])
		const shown = queueOrder(view, all, me.id, now)
		const about = queueViews.find((v) => v.id === view)!

		const row = (ticket: Ticket) => {
			const owner = team.find((a) => a.id === ticket.assignee)
			const requester = customers.find((c) => c.id === ticket.requester)?.name ?? ticket.requester
			const sla = ticket.sla
			const state = sla === null ? null : slaState(sla, now)
			const priority = priorities.find((p) => p.value === ticket.priority)!
			return Pressable(h, { onPress: QueueMessage.PressedTicket({ id: ticket.id }), props: { pressedStyle: s.rowPressed } })
				.key(ticket.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", [`#${ticket.id} ${ticket.subject}`, requester, statusLabel(ticket.status), `${priority.label} priority`, sla === null ? undefined : slaSentence(sla, now), owner?.name ?? "Unassigned"].filter((x) => x !== undefined).join(". "))
				.prop("testID", `ticket-row-${ticket.id}`)
				.children(
					h.view.style(s.mark).children(GlyphView(h, statusGlyph(ticket), 16)),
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
				)
		}

		const list = () => {
			if (!AsyncResult.isSuccess(h.queries.tickets)) return h.view.style(s.screen).children(QueryView(h, h.queries.tickets, { label: "Loading tickets", fill: true, retry: QueueMessage.PressedRetry(), ready: () => null }))
			if (shown.length === 0) return EmptyState(h, { title: about.empty, hint: about.hint })
			if (shown.length <= 50) return h.scroll.style(s.list).contentContainerStyle(s.content).prop("accessibilityLabel", about.label).children(shown.map(row))
			return VirtualList(h, {
				props: { keys: shown.map((t) => t.id), itemSize: ROW },
				view: (v) =>
					v.list(h.scroll.style(s.list).prop("accessibilityLabel", about.label))
						.children(v.items.map((index) => v.item({ element: row(shown[index]!), index }))),
			})
		}

		return h.view.style(s.screen).children(
			Tabs(h, {
				label: "Views",
				value: view,
				items: queueViews.map((v) => ({ value: v.id, label: v.label, count: v.id === "solved" ? undefined : all.filter((t) => queueOrder(v.id, [t], me.id, now).length > 0).length })),
				onChange: (picked) => QueueMessage.PickedView({ view: picked }),
				panelMode: "shared",
				panel: list,
			}),
		)
	},
})
