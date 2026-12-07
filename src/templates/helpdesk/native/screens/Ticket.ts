import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Edit } from "../../../../domain/RecordQuery.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Button } from "../../../../native/Button.ts"
import { Detail } from "../../../../native/Detail.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { since } from "../../../shared/clock.ts"
import { knownTags, type Post, slaSentence, ticketFields, ticketItem } from "../../domain/Helpdesk.ts"
import { GetTicket } from "../../queries/GetTicket.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { EditTicket } from "../commands.ts"
import { PostToTicket } from "../../components/commands.ts"

// One ticket on a phone, pushed over the queue: its subject and fields as rows, then the
// conversation, then the reply box. A tap on a field edits it in a sheet; the new value shows at once,
// and a refusal puts the old one back and says why. A note goes to the team only.

const Kind = Schema.Literals(["reply", "note"])

const TicketMessage = UiSchema.TaggedEnum({
	RequestedEdit: Edit.fields,
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
	ChangedDraft: { text: Schema.String },
	PickedKind: { kind: Kind },
	PressedSend: {},
	SucceededPost: { kind: Kind },
	FailedPost: { reason: Schema.String },
})

const TicketProps = Schema.Struct({ id: Schema.String, now: Schema.String })

const PANEL = ["status", "priority", "assignee", "group", "requester", "sla", "channel", "tags"]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, paddingBottom: t.space.xxl },
	section: { gap: t.space.md },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	post: { flexDirection: "row", gap: t.space.md },
	note: { backgroundColor: t.color.selected, borderRadius: t.corner.card, borderCurve: "continuous", padding: t.space.md, marginHorizontal: -t.space.md },
	postText: { flex: 1, minWidth: 0, gap: 2 },
	postHead: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	who: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	when: { ...t.type.meta, color: t.color.muted },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	composer: { gap: t.space.md },
	composerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

export const TicketScreen = Native.component({
	name: "TicketScreen",
	props: TicketProps,
	model: Schema.Struct({ outcomes: Schema.Array(Outcome), draft: Schema.String, kind: Kind, sending: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
	message: TicketMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: GetTicket, args: ({ props }) => ({ id: props.id }) },
		tickets: { query: ListTickets, args: () => ({}) },
		customers: { query: ListCustomers, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [], draft: "", kind: "reply" as const, sending: false, error: null }),
	update: {
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(
				EditTicket.make({ id: item, key, value }).pipe(Command.match({
					onSuccess: () => TicketMessage.SucceededEdit({ request }),
					onFailure: (e) => TicketMessage.FailedEdit({ request, reason: e._tag === "HelpdeskRefused" ? e.reason : "This ticket no longer exists." }),
				})),
			),
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEdit: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		ChangedDraft: ($, { text }) => $.evolve({ draft: text, error: null }),
		PickedKind: ($, { kind }) => $.evolve({ kind }),
		PressedSend: ($) => {
			const body = $.model.draft.trim()
			if (body === "" || $.model.sending) return $.model
			const kind = $.model.kind
			return $.evolve({ sending: true, error: null }).run(
				PostToTicket.make({ post: { ticket: $.props.id, kind, body, attachments: [], status: null, tags: [] } }).pipe(Command.match({
					onSuccess: () => TicketMessage.SucceededPost({ kind }),
					onFailure: (e) => TicketMessage.FailedPost({ reason: e._tag === "HelpdeskRefused" ? e.reason : "This ticket no longer exists." }),
				})),
			)
		},
		SucceededPost: ($, { kind }) =>
			$.evolve({ sending: false, draft: "" }).send(ToastProvider, showToast({ id: `posted:${$.props.id}`, title: kind === "note" ? "Note added" : "Reply sent", variant: "success" })),
		FailedPost: ($, { reason }) => $.evolve({ sending: false, error: reason }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { now } = h.props
		const result = h.queries.detail
		if (AsyncResult.isInitial(result)) {
			return h.view.style(s.screen).children(h.view.style(s.loading).children(Skeleton(h, { lines: 2 }), Skeleton(h, { shape: "rect", height: 160 })))
		}
		if (!AsyncResult.isSuccess(result)) {
			const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "HelpdeskNotFound")
			return h.view.style(s.screen).children(
				EmptyState(h, missing ? { title: "This ticket is gone", hint: "It may have been deleted." } : { title: "Couldn't load this ticket", hint: "Check your connection and go back." }),
			)
		}
		const { ticket, posts, requester } = result.value
		const tickets = AsyncResult.getOrElse(h.queries.tickets, () => [ticket])
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [requester])
		const fields = ticketFields({ tickets, customers, tags: knownTags(tickets, []), now })
		const merged = ticket.mergedInto

		const post = (p: Post) =>
			h.view.key(p.id).style(p.kind === "note" ? { ...s.post, ...s.note } : s.post).prop("testID", `post-${p.id}`).children(
				Avatar(h, { id: p.actor.id, name: p.actor.name, size: "sm", decorative: true }),
				h.view.style(s.postText).children(
					h.view.style(s.postHead).children(
						h.text.style(s.who).children(p.actor.name),
						h.text.style(s.when).children(`${p.kind === "note" ? "Note · " : ""}${since(p.at, now)}`),
					),
					h.text.style(s.body).prop("selectable", true).children(p.body),
				),
			)

		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			Detail(h, {
				key: ticket.id,
				props: {
					record: ticketItem(ticket, now, ""),
					fields,
					panel: PANEL,
					outcomes: model.outcomes,
					titleEditable: true,
					// the bar already says the ticket number
					trail: [requester.name],
					...(merged === null ? {} : { readOnly: `Merged into #${merged}` }),
				},
				// the screen shows no header actions and no previous and next, so only edits come up
				onEmit: { RequestedEdit: (e) => TicketMessage.RequestedEdit(e), RequestedAction: () => undefined, RequestedOpen: () => undefined },
				slots: {
					body: h.view.style(s.section).children(
						ticket.sla !== null && h.text.style(s.when).children(slaSentence(ticket.sla, now)),
						h.text.style(s.heading).prop("role", "heading").children("Conversation"),
						...posts.map(post),
					),
					...(merged === null ? { footer: h.view.style(s.composer).children(
						h.view.style(s.composerRow).children(
							SegmentedControl(h, {
								label: "Send as",
								value: model.kind,
								options: [{ value: "reply", label: "Reply" }, { value: "note", label: "Note" }],
								onChange: (kind) => TicketMessage.PickedKind({ kind: kind === "note" ? "note" : "reply" }),
								size: "sm",
							}),
							Button(h, {
								label: model.kind === "note" ? "Add note" : "Send",
								tone: "primary",
								onPress: TicketMessage.PressedSend(),
								disabled: model.draft.trim() === "",
								busy: model.sending,
								testID: "send-reply",
							}),
						),
						TextField(h, {
							label: model.kind === "note" ? "Note to the team" : `Reply to ${requester.name}`,
							value: model.draft,
							onChange: (text) => TicketMessage.ChangedDraft({ text }),
							multiline: true,
							placeholder: model.kind === "note" ? "Only the team sees this" : "Write a reply",
							...(model.error === null ? {} : { error: model.error }),
							testID: "reply-field",
						}),
					) } : {}),
				},
			}),
		)
	},
})
