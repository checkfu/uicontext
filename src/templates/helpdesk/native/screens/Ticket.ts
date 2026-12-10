import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Edit } from "../../../../domain/RecordQuery.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Button } from "../../../../native/Button.ts"
import { Composer } from "../../../../native/Composer.ts"
import { Detail } from "../../../../native/Detail.ts"
import { Menu } from "../../../../native/Menu.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SearchList } from "../../../../native/SearchList.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { since } from "../../../shared/clock.ts"
import { localeSource } from "../../../../locale/key.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { appendReply, articleUrl, fillMacro, knownTags, me, mergeCandidates, type Post, slaSentence, Status, statuses, statusLabel, team, ticketFields, ticketItem } from "../../domain/Helpdesk.ts"
import { day } from "../../components/format.ts"
import { HelpdeskRoute, ticketRoute } from "../../routes.ts"
import { only } from "../../../../Emit.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { GetTicket } from "../../queries/GetTicket.ts"
import { ListArticles } from "../../queries/ListArticles.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { EditTicket } from "../commands.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { MergeTickets, mergeRefusal, PostToTicket, unmergeId } from "../../components/commands.ts"

// One ticket on a phone, pushed over the queue: its subject and fields as rows, then the
// conversation, then the composer. A tap on a field edits it in a sheet; the new value shows at once,
// and a refusal puts the old one back and says why. A note goes to the team only, and @ mentions a
// teammate in it. Merge moves the ticket into another, picked in a sheet, with Undo.

const Kind = Schema.Literals(["reply", "note"])

const TicketMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	RequestedEdit: Edit.fields,
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
	PickedKind: { kind: Kind },
	Sent: { text: Schema.String, request: Schema.String },
	SucceededPost: { kind: Kind, request: Schema.String },
	FailedPost: { request: Schema.String, reason: Schema.String },
	/** what's typed, kept so a macro or an article goes after it */
	ChangedDraft: { text: Schema.String },
	PickedMacro: { id: Schema.String },
	PickedArticle: { id: Schema.String },
	/** the status a reply leaves the ticket in: "keep" leaves it as it is */
	PickedAfterSend: { value: Schema.String },
	PressedMerge: {},
	ClosedMerge: {},
	TypedMerge: { query: Schema.String },
	PickedMergeTarget: { id: Schema.String },
	SubmittedMerge: {},
	SucceededMerge: { from: Schema.String, into: Schema.String },
	FailedMerge: { reason: Schema.String },
})

const TicketProps = Schema.Struct({ id: Schema.String, now: Schema.String })

const PANEL = ["status", "priority", "assignee", "group", "requester", "sla", "channel", "tags"]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	// Detail pads itself to the screen's gutter
	content: { paddingBottom: t.space.xxl },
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
	tools: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs, marginHorizontal: -t.space.sm },
	refused: { ...t.type.meta, color: t.color.danger },
	actions: { flexDirection: "row" },
} as const))

export const TicketScreen = Native.component({
	name: "TicketScreen",
	props: TicketProps,
	model: Schema.Struct({
		outcomes: Schema.Array(Outcome),
		kind: Kind,
		send: Schema.NullOr(Outcome),
		draft: Schema.String,
		/** words put in the reply box by a macro or an article; a new version starts the box over */
		seed: Schema.Struct({ text: Schema.String, version: Schema.Number }),
		afterSend: Schema.NullOr(Status),
		/** a macro's tags, added when the reply goes */
		tags: Schema.Array(Schema.String),
		/** the merge sheet: what's typed, the ticket picked, why it was refused */
		merge: Schema.NullOr(Schema.Struct({ query: Schema.String, target: Schema.NullOr(Schema.String), error: Schema.NullOr(Schema.String), busy: Schema.Boolean })),
		seq: Schema.Number,
	}),
	message: TicketMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		detail: { query: GetTicket, args: ({ props }) => ({ id: props.id }) },
		tickets: { query: ListTickets, args: () => ({}) },
		customers: { query: ListCustomers, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
		articles: { query: ListArticles, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [], kind: "reply" as const, send: null, draft: "", seed: { text: "", version: 0 }, afterSend: null, tags: [], merge: null, seq: 0 }),
	update: {
		PressedRetry: ($) => $.run(ReloadDesk.make()),
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(
				EditTicket.make({ id: item, key, value }).pipe(Command.match({
					onSuccess: () => TicketMessage.SucceededEdit({ request }),
					onFailure: (e) => TicketMessage.FailedEdit({ request, reason: e._tag === "HelpdeskRefused" ? e.reason : "This ticket no longer exists." }),
				})),
			),
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEdit: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
		PickedKind: ($, { kind }) => $.evolve({ kind }),
		// the composer keeps the words until the post lands, and says why if it doesn't
		Sent: ($, { text, request }) => {
			const kind = $.model.kind
			// a note never changes the ticket's status
			const status = kind === "reply" ? $.model.afterSend : null
			return $.evolve({ send: pending(request) }).run(
				PostToTicket.make({ post: { ticket: $.props.id, kind, body: text, attachments: [], status, tags: kind === "reply" ? $.model.tags : [] } }).pipe(Command.match({
					onSuccess: () => TicketMessage.SucceededPost({ kind, request }),
					onFailure: (e) => TicketMessage.FailedPost({ request, reason: e._tag === "HelpdeskRefused" ? e.reason : "This ticket no longer exists." }),
				})),
			)
		},
		SucceededPost: ($, { kind, request }) => {
			const status = kind === "reply" ? $.model.afterSend : null
			const title = kind === "note" ? "Note added" : status === null ? "Reply sent" : `Reply sent, ticket ${statuses.find((x) => x.value === status)?.label.toLowerCase() ?? status}`
			return $.evolve({ send: accepted(request), draft: "", tags: [], afterSend: null }).send(ToastProvider, showToast({ id: `posted:${$.props.id}`, title, variant: "success" }))
		},
		ChangedDraft: ($, { text }) => $.evolve({ draft: text }),
		// a macro writes the reply, tags the ticket, and sets where it goes after
		PickedMacro: ($, { id }) => {
			const detail = AsyncResult.getOrElse($.queries.detail, () => undefined)
			const macro = AsyncResult.getOrElse($.queries.settings, () => undefined)?.macros.find((m) => m.id === id)
			if (detail === undefined || macro === undefined) return $.model
			const text = appendReply($.model.draft, fillMacro(macro.body, { customer: detail.requester.name, org: detail.org?.name ?? null, agent: me.name, ticket: detail.ticket.id }))
			return $.evolve({
				kind: "reply",
				draft: text,
				seed: { text, version: $.model.seed.version + 1 },
				tags: macro.tags,
				afterSend: macro.status === null || macro.status === "new" ? $.model.afterSend : macro.status,
			})
		},
		PickedArticle: ($, { id }) => {
			const article = AsyncResult.getOrElse($.queries.articles, () => []).find((a) => a.id === id)
			if (article === undefined) return $.model
			const text = appendReply($.model.draft, `[${article.title}](${articleUrl(article)})`)
			return $.evolve({ draft: text, seed: { text, version: $.model.seed.version + 1 } })
		},
		PickedAfterSend: ($, { value }) => $.evolve({ afterSend: Schema.is(Status)(value) ? value : null }),
		FailedPost: ($, { request, reason }) => $.evolve({ send: refused(request, reason) }),
		PressedMerge: ($) => $.evolve({ merge: { query: "", target: null, error: null, busy: false } }),
		ClosedMerge: ($) => $.evolve({ merge: null }),
		TypedMerge: ($, { query }) => $.evolve({ merge: (m) => (m === null ? null : { ...m, query, error: null }) }),
		PickedMergeTarget: ($, { id }) => $.evolve({ merge: (m) => (m === null ? null : { ...m, target: id, error: null }) }),
		SubmittedMerge: ($) => {
			const merge = $.model.merge
			if (merge === null || merge.busy) return $.model
			if (merge.target === null) return $.evolve({ merge: { ...merge, error: "Pick the ticket to merge into." } })
			const [from, into] = [$.props.id, merge.target]
			return $.evolve({ merge: { ...merge, busy: true, error: null } }).run(MergeTickets.make({ from, into }).pipe(Command.match({
				onSuccess: () => TicketMessage.SucceededMerge({ from, into }),
				onFailure: (error) => TicketMessage.FailedMerge({ reason: mergeRefusal(error) }),
			}), Command.afterRefetch("3 seconds")))
		},
		// this ticket is closed now: the one it went into opens over it, and the toast's Undo takes it back
		SucceededMerge: ($, { from, into }) =>
			$.evolve({ merge: null, seq: (n) => n + 1 })
				.send(ToastProvider, showToast({ id: unmergeId($.model.seq, from), title: `Merged #${from} into #${into}`, variant: "success" }))
				.run(Router.push(HelpdeskRoute, ticketRoute(into)).pipe(Command.asNoop)),
		FailedMerge: ($, { reason }) => $.evolve({ merge: (m) => (m === null ? null : { ...m, busy: false, error: reason }) }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { now } = h.props
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the ticket", fill: true, retry: TicketMessage.PressedRetry(), copy: { HelpdeskNotFound: { sentence: "This ticket is gone.", nextStep: "It may have been deleted." } }, ready: () => null }),
			)
		}
		const { ticket, posts, requester } = result.value
		const tickets = AsyncResult.getOrElse(h.queries.tickets, () => [ticket])
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [requester])
		const fields = ticketFields({ tickets, customers, tags: knownTags(tickets, []), now })
		const merged = ticket.mergedInto
		const macros = AsyncResult.getOrElse(h.queries.settings, () => undefined)?.macros ?? []
		const articles = AsyncResult.getOrElse(h.queries.articles, () => []).filter((a) => a.status === "published")
		const locale = localeRead(h)?.locale ?? "en-US"

		const mergeSheet = () => {
			const merge = model.merge
			const query = merge?.query.trim() ?? ""
			return Sheet(h, {
				key: "merge",
				open: merge !== null,
				title: `Merge #${ticket.id} into another ticket`,
				description: "Its messages move to the ticket you pick, and this one closes. You can undo it.",
				onOpenChange: (open) => (open ? undefined : TicketMessage.ClosedMerge()),
				children: merge === null ? null : h.view.style(s.section).children(
					SearchList(h, {
						key: `merge:${ticket.id}`,
						props: {
							label: "Find a ticket",
							placeholder: "Number or subject",
							filter: "none",
							selected: merge.target,
							empty: query === "" ? "No other open tickets from this requester. Search for one." : `No ticket matches “${query}”.`,
							items: mergeCandidates(tickets, ticket, merge.query).map((t) => ({
								value: t.id,
								key: `#${t.id}`,
								label: t.subject,
								detail: `${statusLabel(t.status)} · ${t.requester === ticket.requester ? "Same requester" : "Another requester"} · ${day(t.createdAt, now, locale)}`,
							})),
						},
						onEmit: only({
							Searched: ({ query }) => TicketMessage.TypedMerge({ query }),
							Picked: ({ value }) => TicketMessage.PickedMergeTarget({ id: value }),
						}),
					}),
					merge.error !== null && h.text.style(s.refused).prop("accessibilityLiveRegion", "polite").children(merge.error),
				),
				footer: merge === null ? null : Button(h, {
					label: merge.target === null ? "Merge" : `Merge into #${merge.target}`,
					tone: "primary",
					testID: "merge-submit",
					...(merge.target === null || merge.busy ? { disabled: true } : { onPress: TicketMessage.SubmittedMerge() }),
				}),
			})
		}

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
						// a ticket that repeats another goes into it
						merged === null && h.view.style(s.actions).children(Button(h, { label: "Merge into another ticket", size: "sm", emphasis: "outline", onPress: TicketMessage.PressedMerge() })),
						mergeSheet(),
					),
					...(merged === null ? { footer: h.view.style(s.composer).children(
						SegmentedControl(h, {
							label: "Send as",
							value: model.kind,
							options: [{ value: "reply", label: "Reply" }, { value: "note", label: "Note" }],
							onChange: (kind) => TicketMessage.PickedKind({ kind: kind === "note" ? "note" : "reply" }),
							size: "sm",
						}),
						model.kind === "reply" && h.view.style(s.tools).children(
							Menu(h, {
								key: "macros",
								props: { label: "Macros", size: "sm", emphasis: "ghost", entries: macros.map((m) => ({ _tag: "Item" as const, value: m.id, label: m.name })) },
								onEmit: only({ RequestedPick: ({ value }) => TicketMessage.PickedMacro({ id: value }) }),
							}),
							Menu(h, {
								key: "articles",
								props: { label: "Article", size: "sm", emphasis: "ghost", entries: articles.map((a) => ({ _tag: "Item" as const, value: a.id, label: a.title })) },
								onEmit: only({ RequestedPick: ({ value }) => TicketMessage.PickedArticle({ id: value }) }),
							}),
							Menu(h, {
								key: "after",
								props: {
									label: model.afterSend === null ? "Then: keep status" : `Then: ${statuses.find((x) => x.value === model.afterSend)?.label ?? model.afterSend}`,
									size: "sm",
									emphasis: "ghost",
									icon: "chevron",
									entries: [{ _tag: "Radio", group: "after", label: "After sending", value: model.afterSend ?? "keep", options: [{ value: "keep", label: "Keep status" }, ...statuses.filter((x) => x.value !== "new").map((x) => ({ value: x.value, label: x.label }))] }],
								},
								onEmit: only({ RequestedPickRadio: ({ value }) => TicketMessage.PickedAfterSend({ value }) }),
							}),
						),
						Composer(h, {
							key: `reply:${h.props.id}:${model.seed.version}`,
							props: {
								initialDraft: model.seed.text,
								label: model.kind === "note" ? "Note to the team" : `Reply to ${requester.name}`,
								placeholder: model.kind === "note" ? "Only the team sees this. @ to mention." : "Write a reply",
								outcome: model.send,
								...(model.kind === "note" ? { mentionables: team.filter((t) => t.id !== me.id).map((t) => ({ id: t.id, name: t.name, kind: "person" as const })) } : {}),
							},
							onEmit: only({
								RequestedSend: ({ text, request }) => (request === undefined ? undefined : TicketMessage.Sent({ text, request })),
								RequestedDraft: ({ text }) => TicketMessage.ChangedDraft({ text }),
							}),
						}),
					) } : {}),
				},
			}),
		)
	},
})
