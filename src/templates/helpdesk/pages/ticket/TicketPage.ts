import { Command, Component, Mount, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { Button } from "../../../../Button.ts"
import { Dialog, DialogBody, DialogFooter, DialogHeader } from "../../../../Dialog.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Value } from "../../../../domain/Record.ts"
import { Input, Select } from "../../../../FormControls.ts"
import { Approval } from "../../../../kit/Approval.ts"
import { Composer, ComposerFile } from "../../../../kit/Composer.ts"
import { ConversationViewport } from "../../../../kit/ConversationViewport.ts"
import { Prose } from "../../../../kit/Prose.ts"
import { Empty, Skeleton } from "../../../../kit/States.ts"
import { Suggest, SuggestStatus } from "../../../../kit/Suggest.ts"
import { Menu } from "../../../../Menu.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { Sheet } from "../../../../Sheet.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { choice, color, corner, density, font, motion, space, stroke } from "../../../../tokens.stylex.ts"
import { frame, PageBar, TemplateIcon } from "../../../shared/Frame.ts"
import { since } from "../../../shared/clock.ts"
import { TrackWidth } from "../../../shared/width.ts"
import { ChangeTickets, undoId, unmergeId, UpdateTicket, writeMessages } from "../../components/commands.ts"
import { Conversation } from "../../components/Conversation.ts"
import { day, dueText, localDate } from "../../components/format.ts"
import { TicketSide } from "../../components/TicketSide.ts"
import { ChannelMark, SlaBadge, StatusMark } from "../../components/Tickets.ts"
import {
	articleUrl, fillMacro, firstName, HelpdeskTag, me, NewPost, Post, priorityLabel, queueOrder, QueueView, queueViews, Status, statusLabel,
	team, type Ticket, type TicketDetail, Viewer, knownTags,
} from "../../domain/Helpdesk.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { GetTicket } from "../../queries/GetTicket.ts"
import { ListArticles } from "../../queries/ListArticles.ts"
import { ListTickets } from "../../queries/ListTickets.ts"
import { articleHref, customerHref, HelpdeskRoute, ticketHref, ticketRoute, viewRoute } from "../../routes.ts"
import { Helpdesk, HelpdeskLive } from "../../services/Helpdesk.ts"
import { safeArea } from "../../../../safeArea.stylex.ts"
import { ownKeys, pageKeys } from "../../../../kit/PageKeys.ts"

// `/tickets/:id`: one ticket. The conversation runs down the middle, newest at the bottom, with the
// drafted reply after the customer's last message; the reply box sits under it, as a public reply or
// an internal note (amber, so nobody sends a note by mistake), with macros, help articles and the
// status the ticket takes when it goes. The ticket's fields, the requester and their history sit
// beside it, or in a sheet on a phone. A teammate on the same ticket shows at the top, and while
// they type, above the reply box. j and k step through the view the ticket came from; e solves it
// and opens the next one, with Undo.

const Mode = Schema.Literals(["reply", "note"])
type Mode = typeof Mode.Type
const AfterSend = Schema.Literals(["keep", "open", "pending", "hold", "solved"])
type AfterSend = typeof AfterSend.Type

export const TicketPageMessage = UiSchema.TaggedEnum({
	...writeMessages,
	LoadedTicket: {},
	ChangedPresence: { viewers: Schema.Array(Viewer) },
	PickedMode: { mode: Mode },
	DraftedComposer: { text: Schema.String },
	SentComposer: { text: Schema.String, request: Schema.optional(Schema.String), files: Schema.Array(ComposerFile) },
	SucceededPost: { request: Schema.String },
	FailedPost: { request: Schema.String, reason: Schema.String },
	PickedAfterSend: { value: Schema.String },
	PickedMacro: { id: Schema.String },
	PickedArticle: { id: Schema.String },
	AnsweredSuggestion: { status: SuggestStatus },
	RequestedEdit: { key: Schema.String, value: Value },
	ClickedSolve: {},
	PressedStep: { by: Schema.Literals([1, -1]) },
	PressedModeKey: { mode: Mode },
	ChoseDuplicate: { choice: Schema.String },
	OpenedMerge: {},
	ClosedMerge: {},
	SearchedMerge: { query: Schema.String },
	PickedMergeTarget: { id: Schema.String },
	SubmittedMerge: {},
	SucceededMerge: { from: Schema.String, into: Schema.String },
	FailedMerge: { reason: Schema.String },
	ToggledSheet: { open: Schema.Boolean },
	Resized: { wide: Schema.Boolean },
	/** an agent writes a public reply or a note and sends it, with the status it sets */
	RequestedReply: { kind: Mode, body: Schema.String, status: Schema.optional(Status) },
})
type TicketPageMessage = typeof TicketPageMessage.Type

export const TicketPageEvents = UiSchema.TaggedEnum({
	/** the reply or the note changed: keep it until it's sent */
	Drafted: { ticket: Schema.String, kind: Mode, text: Schema.String },
})

// --- commands ----------------------------------------------------------------------------------------

export class PostToTicket extends Command.Service<PostToTicket>()("helpdesk/PostToTicket", {
	args: { request: Schema.String, post: NewPost },
	success: TicketPageMessage,
	mode: "queue",
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ request, post }) =>
		desk.post(post).pipe(Effect.match({
			onSuccess: () => TicketPageMessage.SucceededPost({ request }),
			onFailure: (error) => TicketPageMessage.FailedPost({ request, reason: error._tag === "HelpdeskRefused" ? error.reason : "This ticket no longer exists." }),
		}))))
}

export class MergeTickets extends Command.Service<MergeTickets>()("helpdesk/MergeTickets", {
	args: { from: Schema.String, into: Schema.String },
	success: TicketPageMessage,
	invalidates: () => [HelpdeskTag],
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ from, into }) =>
		desk.merge(from, into).pipe(Effect.match({
			onSuccess: () => TicketPageMessage.SucceededMerge({ from, into }),
			onFailure: (error) => TicketPageMessage.FailedMerge({ reason: error._tag === "HelpdeskRefused" ? error.reason : `#${error.id} no longer exists.` }),
		}))))
}

/** Who else is on the ticket, as they come and go. */
export class WatchPresence extends Command.Service<WatchPresence>()("helpdesk/WatchPresence", {
	args: { ticket: Schema.String },
	success: TicketPageMessage,
	stream: true,
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Helpdesk.useSync((desk) => ({ ticket }) =>
		desk.presence(ticket).pipe(Stream.map((viewers) => TicketPageMessage.ChangedPresence({ viewers })))))
}

const FocusComposer = Command.make("TicketPage/FocusComposer", {}, () => Effect.sync(() => {
	document.querySelector<HTMLTextAreaElement>("[data-ticket-composer] textarea")?.focus({ preventScroll: true })
	return Component.noop
}))

/** Puts focus in the reply box as a ticket opens, unless a touch keyboard would cover the ticket. */
const FocusComposerOnOpen = Command.make("TicketPage/FocusComposerOnOpen", {}, () => Effect.sync(() => {
	if (!window.matchMedia("(pointer: coarse)").matches) document.querySelector<HTMLTextAreaElement>("[data-ticket-composer] textarea")?.focus({ preventScroll: true })
	return Component.noop
}))

// --- the page ------------------------------------------------------------------------------------------

const narrow = "@container (max-width: 640px)"
const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0 },
	body: { display: "flex", flexGrow: 1, minWidth: 0, minHeight: 0 },
	main: { display: "grid", gridTemplateRows: "minmax(0, 1fr) auto", flexGrow: 1, minWidth: 0, minHeight: 0 },
	aside: { flexShrink: 0, width: 340, overflowY: "auto", overscrollBehavior: "contain", padding: space.lg, boxSizing: "border-box",
		borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, backgroundColor: color.app },
	column: { width: "100%", maxWidth: 820, minWidth: 0, marginInline: "auto", boxSizing: "border-box", paddingInline: { default: space.xl, [narrow]: space.md }, paddingBlock: space.lg,
		display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg, overflowWrap: "anywhere" },
	head: { display: "grid", gap: space.sm },
	subject: { margin: 0, fontSize: { default: font.xl, [narrow]: font.lg }, lineHeight: 1.25, fontWeight: 600, letterSpacing: "-0.01em", overflowWrap: "anywhere", textWrap: "pretty" },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.md, rowGap: space.xs, color: color.muted, fontSize: font.sm },
	metaLink: { color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontWeight: 500, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 2 },
	dot: { color: color.faint },
	banner: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md, paddingBlock: space.sm, paddingInline: space.md, borderRadius: `calc(${corner.card} - 4px)`,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.raised, fontSize: font.sm },
	bannerText: { flexGrow: 1, minWidth: 0 },
	viewers: { display: "inline-flex", alignItems: "center", gap: space.sm, color: color.muted, fontSize: font.sm },
	typing: { color: choice.orange, fontWeight: 500 },
	pulse: { width: 8, height: 8, borderRadius: corner.pill, backgroundColor: choice.orange, flexShrink: 0,
		animationName: { default: stylex.keyframes({ "0%": { opacity: 1 }, "50%": { opacity: 0.35 }, "100%": { opacity: 1 } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.4s", animationIterationCount: "infinite", animationTimingFunction: motion.easeInOut },
	csat: { display: "grid", gap: space.xs, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	csatGood: { borderColor: `color-mix(in srgb, ${choice.green} 40%, ${color.line})` },
	csatBad: { borderColor: `color-mix(in srgb, ${choice.red} 40%, ${color.line})` },
	csatHead: { display: "flex", alignItems: "center", gap: space.sm, margin: 0, fontSize: font.sm, fontWeight: 600 },
	csatText: { margin: 0, color: color.muted, fontSize: font.sm },
	quote: { margin: 0, fontSize: font.base, lineHeight: 1.5 },
	suggestion: { display: "grid", gap: space.md },
	draft: { padding: space.md, borderRadius: corner.control, backgroundColor: color.raised, maxHeight: 280, overflowY: "auto", overscrollBehavior: "contain" },
	sources: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, margin: 0, padding: 0, listStyle: "none", fontSize: font.xs, color: color.muted },
	source: { display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: 24, paddingBlock: 2, paddingInline: space.sm, borderRadius: corner.control, minWidth: 0, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, textDecoration: "none" },
	reply: {
		display: "grid", gap: space.sm, paddingTop: space.sm, paddingBottom: { default: space.md, [narrow]: `max(${space.sm}, ${safeArea.bottom})` },
		paddingInline: { default: space.xl, [narrow]: space.sm }, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, backgroundColor: color.panel,
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	replyNote: { backgroundColor: `color-mix(in srgb, ${choice.yellow} 9%, ${color.panel})`, borderTopColor: `color-mix(in srgb, ${choice.yellow} 45%, ${color.line})` },
	replyInner: { width: "100%", maxWidth: 820, marginInline: "auto", display: "grid", gap: space.sm },
	replyBar: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm, minWidth: 0 },
	replyHint: { color: color.muted, fontSize: font.xs, marginInlineStart: "auto", minWidth: 0, overflowWrap: "anywhere", textAlign: "end" },
	noteHint: { color: choice.yellow, fontWeight: 500 },
	after: { width: "auto", minWidth: 0, maxWidth: "11rem" },
	afterLabel: { display: "inline-flex", alignItems: "center", gap: space.xs, color: color.muted, fontSize: font.xs, whiteSpace: "nowrap" },
	hideNarrow: { display: { default: "inline-flex", [narrow]: "none" } },
	loading: { padding: space.xl },
	mergeList: { display: "grid", gap: space.xxs, maxHeight: 280, overflowY: "auto", overscrollBehavior: "contain", margin: 0, padding: 0, listStyle: "none" },
	mergeOption: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", alignItems: "center", gap: space.md, width: "100%", minHeight: `calc(${density.control} + 12px)`, paddingInline: space.md,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: "transparent", borderRadius: corner.control, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		cursor: "pointer", textAlign: "start", fontFamily: "inherit", fontSize: font.sm, color: color.fg,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	mergeOn: { borderColor: color.accent, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	mergeId: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	mergeText: { display: "grid", minWidth: 0 },
	mergeSubject: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	mergeMeta: { color: color.muted, fontSize: font.xs },
	mergeBody: { display: "grid", gap: space.md },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	hint: { margin: 0, color: color.muted, fontSize: font.sm },
	sheetBody: { padding: space.md },
})

const TicketPageModel = Schema.Struct({
	mode: Mode,
	/** the composer starts over with this text: a macro, an article link or the drafted reply went in */
	seed: Schema.NullOr(Schema.Struct({ mode: Mode, text: Schema.String })),
	version: Schema.Number,
	/** the status the ticket takes when the reply goes; null until picked, then the default for the mode */
	afterSend: Schema.NullOr(AfterSend),
	/** tags a macro adds when the reply goes */
	macroTags: Schema.Array(Schema.String),
	/** the composer's latest send and how it settled */
	send: Schema.NullOr(Outcome),
	/** the post on its way, shown faded until the conversation has it */
	sending: Schema.NullOr(Post),
	/** field changes asked for and not settled, newest last */
	edits: Schema.Array(Schema.Struct({ request: Schema.String, key: Schema.String, value: Value })),
	refusals: Schema.Record(Schema.String, Schema.String),
	seq: Schema.Number,
	suggestion: SuggestStatus,
	duplicate: Schema.Literals(["pending", "merged", "dismissed"]),
	merge: Schema.NullOr(Schema.Struct({ query: Schema.String, target: Schema.NullOr(Schema.String), error: Schema.NullOr(Schema.String), busy: Schema.Boolean })),
	viewers: Schema.Array(Viewer),
	sheet: Schema.Boolean,
	wide: Schema.Boolean,
	/** the ticket's place in its view when it was solved here: open the next one */
	advance: Schema.NullOr(Schema.String),
	/** a solve is on its way: a second press waits for it, so one ticket is solved once */
	solving: Schema.Boolean,
})
type TicketPageModel = typeof TicketPageModel.Type

const TicketPageProps = Schema.Struct({
	id: Schema.String,
	view: Schema.NullOr(QueueView),
	now: Schema.String,
	/** the reply and the note as last written, kept by the app */
	drafts: Schema.Array(Schema.Struct({ ticket: Schema.String, kind: Mode, text: Schema.String })),
})
type TicketPageProps = typeof TicketPageProps.Type

const TicketAgent = Agent.contract({
	component: "TicketPage",
	message: TicketPageMessage,
	id: (props: TicketPageProps) => `helpdesk-ticket:${props.id}`,
	label: (_model: TicketPageModel, props) => `Ticket #${props.id}`,
	snapshot: {
		schema: Schema.Struct({ id: Schema.String, mode: Mode, viewers: Schema.Array(Schema.String) }),
		from: (model, props) => ({ id: props.id, mode: model.mode, viewers: model.viewers.map((v) => `${v.name}${v.replying ? " (replying)" : ""}`) }),
	},
	actions: {
		RequestedReply: { description: "Send a public reply (kind reply) or add an internal note (kind note), optionally setting the status: open, pending, hold or solved" },
		RequestedEdit: { description: "Change a field of this ticket: status, priority, assignee, group, tags (a list) or due (YYYY-MM-DD or null)" },
		PickedMacro: { description: "Put a macro's reply in the reply box by the macro's id", consequential: false },
		ClickedSolve: { description: "Solve this ticket and open the next one in its view" },
		PickedMergeTarget: { description: "Pick the ticket to merge this one into, by number; then SubmittedMerge", consequential: false },
		SubmittedMerge: { description: "Merge this ticket into the picked one" },
	},
})

type Step = { readonly model: TicketPageModel; readonly props: TicketPageProps; readonly queries: { readonly detail: AsyncResult.AsyncResult<TicketDetail, unknown>; readonly tickets: AsyncResult.AsyncResult<ReadonlyArray<Ticket>, unknown> } }

const detailOf = ($: Step) => (AsyncResult.isSuccess($.queries.detail) ? $.queries.detail.value : undefined)
const draftOf = (props: TicketPageProps, mode: Mode) => props.drafts.find((d) => d.ticket === props.id && d.kind === mode)?.text ?? ""
/** What the reply box holds now: the seed if it was just replaced, else the kept draft. */
const currentText = (model: TicketPageModel, props: TicketPageProps) => (model.seed?.mode === model.mode ? model.seed.text : draftOf(props, model.mode))
/** The status a send sets by default: a reply waits on the customer; a note leaves it. */
const defaultAfter = (mode: Mode, ticket: Ticket | undefined): AfterSend =>
	mode === "note" || ticket === undefined || ticket.status === "solved" || ticket.status === "hold" ? "keep" : "pending"

/** The neighbours of the ticket in the view it came from. */
const neighbours = (props: TicketPageProps, tickets: ReadonlyArray<Ticket>) => {
	if (props.view === null) return { index: -1, count: 0, previous: null, next: null }
	const order = queueOrder(props.view, tickets, me.id, props.now).map((t) => t.id)
	const index = order.indexOf(props.id)
	return { index, count: order.length, previous: index > 0 ? order[index - 1]! : null, next: index >= 0 ? order[index + 1] ?? null : order[0] ?? null }
}

const append = (current: string, addition: string) => (current.trim() === "" ? addition : `${current.trimEnd()}\n\n${addition}`)

const push = (route: HelpdeskRoute) => Router.push(HelpdeskRoute, route).pipe(Command.asNoop)

/** Sends the reply or the note: it shows faded at once, and the reply box keeps the text until it's in. */
const send = ($: Step & { readonly emitDraft?: never }, text: string, files: ReadonlyArray<ComposerFile>, request: string, override?: { readonly kind: Mode; readonly status: Status | null }) => {
	const detail = detailOf($)
	if (detail === undefined) return undefined
	const kind = override?.kind ?? $.model.mode
	const after = override === undefined ? ($.model.afterSend ?? defaultAfter(kind, detail.ticket)) : override.status ?? "keep"
	const attachments = files.map(({ id, name, size, type }) => ({ id, name, size, type }))
	const post: Post = { id: `sending-${request}`, ticket: detail.ticket.id, kind, actor: { id: me.id, name: me.name, kind: "person" }, body: text.trim(), at: $.props.now, attachments, via: null, mergedFrom: null }
	return {
		model: { ...$.model, send: pending(request), sending: post },
		command: PostToTicket.make({ request, post: { ticket: detail.ticket.id, kind, body: text, attachments, status: after === "keep" ? null : after, tags: kind === "reply" ? $.model.macroTags : [] } })
			.pipe(Command.afterRefetch("3 seconds")),
	}
}

export const TicketPageNoDeps = Html.component({
	name: "TicketPage",
	props: TicketPageProps,
	model: TicketPageModel,
	message: TicketPageMessage,
	events: TicketPageEvents,
	queries: {
		detail: { query: GetTicket, args: ({ props }) => ({ id: props.id }) },
		tickets: { query: ListTickets, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
		articles: { query: ListArticles, args: () => ({}) },
	},
	restore: (model) => ({ ...model, send: null, sending: null, merge: null, viewers: [], sheet: false, edits: [], advance: null, solving: false }),
	reads: { toast: { owner: ToastProvider, optional: true } },
}).make({
	init: () => ({
		mode: "reply", seed: null, version: 0, afterSend: null, macroTags: [], send: null, sending: null, edits: [], refusals: {}, seq: 0,
		suggestion: "pending", duplicate: "pending", merge: null, viewers: [], sheet: false, wide: true, advance: null, solving: false,
	}),
	subscriptions: ($) => {
		const loaded = AsyncResult.isSuccess($.queries.detail)
		return [
			TicketAgent($),
			loaded && Subscription.make("helpdesk-ticket-loaded", $.props.id, () => Stream.make(TicketPageMessage.LoadedTicket())),
			$.model.merge === null && pageKeys("HelpdeskTicket", [
				{ key: "j", message: TicketPageMessage.PressedStep({ by: 1 }) },
				{ key: "k", message: TicketPageMessage.PressedStep({ by: -1 }) },
				{ key: "r", message: TicketPageMessage.PressedModeKey({ mode: "reply" }) },
				{ key: "n", message: TicketPageMessage.PressedModeKey({ mode: "note" }) },
				{ key: "e", message: TicketPageMessage.ClickedSolve() },
			]),
		]
	},
	update: {
		// an opened ticket is answered: typing goes to the reply box, never to the ticket's keys
		LoadedTicket: ($) => $.run(WatchPresence.make({ ticket: $.props.id }), FocusComposerOnOpen.make()),
		ChangedPresence: ($, { viewers }) => $.evolve({ viewers }),
		Resized: ($, { wide }) => $.evolve({ wide, sheet: wide ? false : $.model.sheet }),
		ToggledSheet: ($, { open }) => $.evolve({ sheet: open }),
		PickedMode: ($, { mode }) => $.evolve({ mode, afterSend: null }),
		PressedModeKey: ($, { mode }) => $.evolve({ mode, afterSend: mode === $.model.mode ? $.model.afterSend : null }).run(FocusComposer.make()),
		DraftedComposer: ($, { text }) => $.emit(TicketPageEvents.Drafted({ ticket: $.props.id, kind: $.model.mode, text })),
		PickedAfterSend: ($, { value }) => $.evolve({ afterSend: Schema.is(AfterSend)(value) ? value : null }),
		SentComposer: ($, { text, request, files }) => {
			const next = send($, text, files, request ?? `send:${$.model.seq}`)
			return next === undefined ? $.model : $.set({ ...next.model, seq: $.model.seq + 1 }).run(next.command)
		},
		RequestedReply: ($, { kind, body, status }) => {
			const request = `agent:${$.model.seq}`
			const next = send($, body, [], request, { kind, status: status ?? null })
			return next === undefined ? $.model : $.set({ ...next.model, seq: $.model.seq + 1 }).run(next.command)
		},
		SucceededPost: ($, { request }) => {
			if ($.model.send?.request !== request) return $.model
			const solved = $.model.afterSend === "solved"
			// a sent reply starts the next one fresh: back to the default status, no macro tags
			return $.evolve({ send: accepted(request), sending: null, seed: null, macroTags: [], afterSend: null, suggestion: (s) => (s === "pending" ? "stale" : s) })
				.emit(TicketPageEvents.Drafted({ ticket: $.props.id, kind: $.model.mode, text: "" }))
				.send(ToastProvider, showToast({ id: `sent:${request}`, title: solved ? `Replied and solved #${$.props.id}` : $.model.mode === "note" ? "Note added" : "Reply sent", variant: "success" }))
		},
		FailedPost: ($, { request, reason }) => ($.model.send?.request === request ? $.evolve({ send: refused(request, reason), sending: null }) : $.model),
		PickedMacro: ($, { id }) => {
			const detail = detailOf($)
			const macro = AsyncResult.isSuccess($.queries.settings) ? $.queries.settings.value.macros.find((m) => m.id === id) : undefined
			if (detail === undefined || macro === undefined) return $.model
			const text = append(currentText($.model, $.props), fillMacro(macro.body, { customer: detail.requester.name, org: detail.org?.name ?? null, agent: me.name, ticket: detail.ticket.id }))
			return $.evolve({ mode: "reply", seed: { mode: "reply", text }, version: (v) => v + 1, macroTags: macro.tags, afterSend: macro.status === null || macro.status === "new" ? $.model.afterSend : macro.status })
				.emit(TicketPageEvents.Drafted({ ticket: $.props.id, kind: "reply", text }))
				.run(FocusComposer.make())
		},
		PickedArticle: ($, { id }) => {
			const article = AsyncResult.getOrElse($.queries.articles, () => []).find((a) => a.id === id)
			if (article === undefined) return $.model
			const text = append(currentText($.model, $.props), `[${article.title}](${articleUrl(article)})`)
			return $.evolve({ seed: { mode: $.model.mode, text }, version: (v) => v + 1 })
				.emit(TicketPageEvents.Drafted({ ticket: $.props.id, kind: $.model.mode, text }))
				.run(FocusComposer.make())
		},
		AnsweredSuggestion: ($, { status }) => {
			if (status !== "accepted") return $.evolve({ suggestion: status })
			const suggestion = detailOf($)?.suggestion
			if (suggestion == null) return $.model
			// the draft goes into the reply box, to read and change before it's sent
			return $.evolve({ suggestion: "accepted", mode: "reply", seed: { mode: "reply", text: suggestion.body }, version: (v) => v + 1 })
				.emit(TicketPageEvents.Drafted({ ticket: $.props.id, kind: "reply", text: suggestion.body }))
				.run(FocusComposer.make())
		},
		RequestedEdit: ($, { key, value }) => {
			const request = `field:${key}:${$.model.seq}`
			return $.evolve({ edits: (e) => [...e, { request, key, value }], refusals: (r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== key)), seq: (n) => n + 1 })
				.run(UpdateTicket.make({ request, id: $.props.id, key, value }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededWrite: ($, { request }) => $.evolve({ edits: (e) => e.filter((x) => x.request !== request) }),
		FailedWrite: ($, { request, reason }) => {
			const edit = $.model.edits.find((x) => x.request === request)
			return $.evolve({ edits: (e) => e.filter((x) => x.request !== request), refusals: (r) => (edit === undefined ? r : { ...r, [edit.key]: reason }) })
		},
		ClickedSolve: ($) => {
			const detail = detailOf($)
			if (detail === undefined || $.model.solving || detail.ticket.status === "solved" || detail.ticket.mergedInto !== null) return $.model
			const { next } = neighbours($.props, AsyncResult.getOrElse($.queries.tickets, () => []))
			const { id, status, assignee, tags } = detail.ticket
			return $.evolve({ advance: next, solving: true }).run(ChangeTickets.make({ change: { _tag: "Solve" }, tickets: [{ id, status, assignee, tags }] }).pipe(Command.afterRefetch("3 seconds")))
		},
		SettledBatch: ($, { done, refused: left }) => {
			const seq = $.model.seq + 1
			if (done.length === 0) {
				return $.evolve({ seq, advance: null, solving: false }).send(ToastProvider, showToast({ id: `solve-refused:${seq}`, title: `Couldn’t solve #${$.props.id}`, description: left[0]?.reason ?? "", variant: "danger" }))
			}
			const toasted = $.evolve({ seq, advance: null, solving: false }).send(ToastProvider, showToast({ id: undoId(seq, done), title: `Solved #${$.props.id}`, variant: "success" }))
			// solved from a view: on to the next ticket, as the queue would
			return $.model.advance !== null && $.props.view !== null ? toasted.run(push(ticketRoute($.model.advance, $.props.view))) : toasted
		},
		PressedStep: ($, { by }) => {
			const near = neighbours($.props, AsyncResult.getOrElse($.queries.tickets, () => []))
			const target = by === 1 ? near.next : near.previous
			return target === null || $.props.view === null ? $.model : $.run(push(ticketRoute(target, $.props.view)))
		},
		ChoseDuplicate: ($, { choice: picked }) => {
			const duplicate = detailOf($)?.duplicate
			if (picked !== "merge" || duplicate == null) return $.evolve({ duplicate: "dismissed" })
			// the newer ticket goes into the older one, so the conversation reads in order
			const detail = detailOf($)!
			const [from, into] = detail.ticket.createdAt > (AsyncResult.getOrElse($.queries.tickets, () => []).find((t) => t.id === duplicate.id)?.createdAt ?? "") ? [detail.ticket.id, duplicate.id] : [duplicate.id, detail.ticket.id]
			return $.evolve({ duplicate: "merged" }).run(MergeTickets.make({ from, into }).pipe(Command.afterRefetch("3 seconds")))
		},
		OpenedMerge: ($) => $.evolve({ merge: { query: "", target: detailOf($)?.duplicate?.id ?? null, error: null, busy: false } }),
		ClosedMerge: ($) => $.evolve({ merge: null }),
		SearchedMerge: ($, { query }) => $.evolve({ merge: (m) => (m === null ? null : { ...m, query, error: null }) }),
		PickedMergeTarget: ($, { id }) => $.evolve({ merge: (m) => ({ query: m?.query ?? "", target: id.replace(/^#/u, ""), error: null, busy: false }) }),
		SubmittedMerge: ($) => {
			const merge = $.model.merge
			if (merge === null) return $.model
			if (merge.target === null) return $.evolve({ merge: { ...merge, error: "Pick the ticket to merge into." } })
			return $.evolve({ merge: { ...merge, busy: true, error: null } }).run(MergeTickets.make({ from: $.props.id, into: merge.target }).pipe(Command.afterRefetch("3 seconds")))
		},
		SucceededMerge: ($, { from, into }) => {
			const toasted = $.evolve({ merge: null }).send(ToastProvider, showToast({ id: unmergeId($.model.seq, from), title: `Merged #${from} into #${into}`, variant: "success" }))
			// this ticket is closed now: show the one it went into
			return from === $.props.id ? toasted.run(push(ticketRoute(into, $.props.view ?? undefined))) : toasted
		},
		FailedMerge: ($, { reason }) => ($.model.merge === null
			? $.evolve({ duplicate: "pending" }).send(ToastProvider, showToast({ id: `merge-failed:${$.model.seq}`, title: "Couldn’t merge", description: reason, variant: "danger" }))
			: $.evolve({ merge: (m) => (m === null ? null : { ...m, busy: false, error: reason }) })),
	},
	view: (h, model) => {
		const { id, now, view } = h.props
		const result = h.queries.detail
		const tickets = AsyncResult.getOrElse(h.queries.tickets, () => [])
		const viewLabel = view === null ? null : queueViews.find((v) => v.id === view)?.label ?? null
		const subject = AsyncResult.isSuccess(result) ? result.value.ticket.subject : `#${id}`
		const near = neighbours(h.props, tickets)
		const stepper = view !== null && near.index >= 0 && [
			h.span.attrs({ ...sx(styles.afterLabel, styles.hideNarrow), "aria-live": "polite" }).children(`${near.index + 1} of ${near.count}`),
			Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ "aria-label": "Previous ticket", title: "Previous ticket (K)", "aria-keyshortcuts": "K", disabled: near.previous === null ? "" : undefined })
				.on("click", TicketPageMessage.PressedStep({ by: -1 })).children(TemplateIcon(h, "back")),
			Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ "aria-label": "Next ticket", title: "Next ticket (J)", "aria-keyshortcuts": "J", disabled: near.next === null ? "" : undefined })
				.on("click", TicketPageMessage.PressedStep({ by: 1 })).children(TemplateIcon(h, "forward")),
		]
		const ticket = AsyncResult.isSuccess(result) ? result.value.ticket : undefined
		const closed = ticket !== undefined && (ticket.status === "solved" || ticket.mergedInto !== null)
		return h.div.attrs(sx(styles.page)).onMount(TrackWidth({ at: 1000 }).pipe(Mount.map((wide) => TicketPageMessage.Resized({ wide })))).children(
			PageBar(h, {
				trail: [
					{ label: "Queue", href: HelpdeskRoute.print(HelpdeskRoute.Queue()) },
					...(viewLabel === null || view === null ? [] : [{ label: viewLabel, href: HelpdeskRoute.print(viewRoute(view)) }]),
					{ label: `#${id}` },
				],
				actions: [
					...(stepper === false ? [] : stepper),
					ticket !== undefined && ticket.mergedInto === null && Button(h, { size: "sm", style: styles.hideNarrow }).on("click", TicketPageMessage.OpenedMerge()).children("Merge"),
					ticket !== undefined && !closed && Button(h, { size: "sm", tone: "primary" }).attrs({ title: "Solve (E)", "aria-keyshortcuts": "E" }).on("click", TicketPageMessage.ClickedSolve()).children(TemplateIcon(h, "check"), "Solve"),
					!model.wide && Button(h, { size: "sm" }).attrs({ "aria-haspopup": "dialog", "aria-expanded": `${model.sheet}` }).on("click", TicketPageMessage.ToggledSheet({ open: true })).children("Details"),
				],
			}),
			AsyncResult.match(result, {
				onInitial: () => h.div.attrs(sx(styles.loading)).children(Skeleton(h, { label: "Loading ticket", shape: "text", count: 8 })),
				onFailure: () => h.div.attrs(sx(frame.page)).children(Empty(h, {
					heading: "h2", title: "This ticket doesn’t exist", hint: "It may have been deleted, or the link is mistyped.",
					actions: [h.a.attrs({ href: HelpdeskRoute.print(view === null ? HelpdeskRoute.Queue() : viewRoute(view)) }).children("Back to the queue")],
				})),
				onSuccess: ({ value }) => TicketView(h, value, model, h.props, {
					tags: knownTags(tickets, AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.macros : []),
					macros: AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value.macros : [],
					articles: AsyncResult.getOrElse(h.queries.articles, () => []).filter((a) => a.status === "published"),
					tickets,
					subject,
				}),
			}),
		)
	},
})

type H = Html.H<TicketPageMessage>

const TicketView = (h: H, detail: TicketDetail, model: TicketPageModel, props: TicketPageProps, extra: {
	readonly tags: ReadonlyArray<string>
	readonly macros: ReadonlyArray<{ readonly id: string; readonly name: string }>
	readonly articles: ReadonlyArray<{ readonly id: string; readonly title: string; readonly section: string }>
	readonly tickets: ReadonlyArray<Ticket>
	readonly subject: string
}) => {
	const { ticket, requester, posts, suggestion, duplicate } = detail
	const { now } = props
	const today = localDate(now)
	const shown = (key: string) => model.edits.findLast((e) => e.key === key)?.value
	const values = {
		status: (shown("status") as Ticket["status"] | undefined) ?? ticket.status,
		priority: (shown("priority") as Ticket["priority"] | undefined) ?? ticket.priority,
		assignee: shown("assignee") === undefined ? ticket.assignee : (shown("assignee") as string | null),
		group: shown("group") === undefined ? ticket.group : (shown("group") as string | null),
		tags: (shown("tags") as ReadonlyArray<string> | undefined) ?? ticket.tags,
		due: shown("due") === undefined ? ticket.due : (shown("due") as string | null),
	}
	const readOnly = ticket.mergedInto === null ? null : `Merged into #${ticket.mergedInto}`
	const side = TicketSide(h, {
		detail, values, refusals: model.refusals, tags: extra.tags, now, today, readOnly,
		pick: (key, value) => TicketPageMessage.RequestedEdit({ key, value }),
	})
	const replying = model.viewers.filter((v) => v.replying)
	const mine = posts.filter((p) => p.actor.id === me.id).at(-1)
	const after = model.afterSend ?? defaultAfter(model.mode, ticket)
	const note = model.mode === "note"
	const sending = model.sending
	const outcome = model.send
	const head = h.div.attrs(sx(styles.head)).children(
		h.h1.attrs(sx(styles.subject)).children(ticket.subject),
		h.div.attrs(sx(styles.meta)).children(
			StatusMark(h, values.status),
			h.span.children(`${priorityLabel(values.priority)} priority`),
			ChannelMark(h, ticket.channel, { prefix: "via " }),
			h.span.children("From ", h.a.attrs({ href: customerHref(requester.id), ...sx(styles.metaLink) }).children(requester.name), ` · ${since(ticket.createdAt, now)}`),
			ticket.sla !== null && SlaBadge(h, ticket.sla, now, { long: true }),
			ticket.due !== null && ticket.status !== "solved" && h.span.children(dueText(ticket.due, today, now)),
		),
		model.viewers.length > 0 && h.div.attrs({ role: "status", ...sx(styles.viewers) }).children(
			...model.viewers.map((v) => Avatar(h, { key: v.id, id: v.id, name: v.name, size: "xs", decorative: true })),
			h.span.children(`${model.viewers.map((v) => firstName(v.name)).join(" and ")} ${model.viewers.length === 1 ? "is" : "are"} ${replying.length > 0 ? "replying" : "viewing"}`),
		),
	)
	const banners = [
		ticket.mergedInto !== null && h.div.key("merged").attrs({ role: "note", ...sx(styles.banner) }).children(
			h.span.attrs(sx(styles.bannerText)).children(`Merged into #${ticket.mergedInto}. Replies and changes happen there.`),
			h.a.attrs({ href: ticketHref(ticket.mergedInto) }).children(`Open #${ticket.mergedInto}`),
		),
		duplicate !== null && ticket.mergedInto === null && model.duplicate !== "dismissed" && Approval(h, {
			key: `duplicate:${duplicate.id}`,
			props: {
				id: `duplicate:${ticket.id}:${duplicate.id}`,
				title: `This looks like the same question as #${duplicate.id}. Merge them?`,
				fields: [{ label: "Other ticket", value: `#${duplicate.id} ${duplicate.subject}` }, { label: "Why", value: duplicate.reason }],
				digest: `merge:${ticket.id}:${duplicate.id}`,
				actor: { id: "assistant", name: "Support assistant", kind: "agent" },
				tool: "tickets.merge",
				choices: [{ id: "merge", label: "Merge", answered: "Merged", primary: true }, { id: "dismiss", label: "Not the same", answered: "Kept apart", dismiss: true }],
				can: ["answer"],
				state: model.duplicate === "merged" ? { _tag: "Answered", choice: "merge", actor: { id: me.id, name: me.name, kind: "person" }, at: now } : { _tag: "Pending" },
				locale: "en-US",
			},
			onEmit: { Chose: ({ choice: picked }) => TicketPageMessage.ChoseDuplicate({ choice: picked }) },
		}),
	]
	const satisfaction = ticket.satisfaction
	const csat = ticket.status === "solved" && ticket.mergedInto === null && h.section.attrs({ "aria-label": "Satisfaction", ...sx(styles.csat, satisfaction?.rating === "good" && styles.csatGood, satisfaction?.rating === "bad" && styles.csatBad) }).children(
		satisfaction === null
			? h.p.attrs(sx(styles.csatText)).children("Solved. No satisfaction survey was sent for this ticket.")
			: satisfaction.rating === null
				? [h.p.attrs(sx(styles.csatHead)).children("Satisfaction survey sent"), h.p.attrs(sx(styles.csatText)).children(`${firstName(requester.name)} hasn’t rated the help yet. The survey went out ${day(satisfaction.at, now)}.`)]
				: [
					h.p.attrs(sx(styles.csatHead)).children(satisfaction.rating === "good" ? "👍 Rated good" : "👎 Rated bad", h.span.attrs(sx(styles.dot)).children(`· ${day(satisfaction.at, now)}`)),
					satisfaction.comment !== "" && h.blockquote.attrs(sx(styles.quote)).children(`“${satisfaction.comment}”`),
				],
	)
	const offer = suggestion !== null && ticket.mergedInto === null && model.suggestion !== "dismissed" && model.suggestion !== "stale" && h.div.attrs(sx(styles.suggestion)).children(Suggest(h, {
		key: `suggestion:${ticket.id}`,
		props: {
			agentId: `helpdesk-suggested-reply:${ticket.id}`,
			id: `reply:${ticket.id}`,
			layout: "card",
			title: "Suggested reply",
			field: "Reply",
			value: { value: "reply", label: "Use this reply" },
			status: model.suggestion,
			reason: suggestion.reason,
			source: "Support assistant",
			acceptLabel: "Use reply",
			dismissLabel: "Dismiss",
		},
		onEmit: {
			RequestedAccept: () => TicketPageMessage.AnsweredSuggestion({ status: "accepted" }),
			RequestedDismiss: () => TicketPageMessage.AnsweredSuggestion({ status: "dismissed" }),
			RequestedUndo: () => undefined, OpenedWhy: () => undefined, RequestedAction: () => undefined,
		},
		slots: {
			detail: h.div.attrs(sx(styles.suggestion)).children(
				h.div.attrs(sx(styles.draft)).children(Prose(h, suggestion.body)),
				h.ul.attrs({ "aria-label": "Sources", ...sx(styles.sources) }).children(
					h.li.children("Sources"),
					...suggestion.sources.map((s) => h.li.key(s.id).children(h.a.attrs({ href: articleHref(s.id), ...sx(styles.source) }).children(TemplateIcon(h, "doc", 12), s.title))),
				),
			),
		},
	}))
	const reply = ticket.mergedInto === null && h.div.attrs({ "data-ticket-composer": "", ...ownKeys, ...sx(styles.reply, note && styles.replyNote) }).children(h.div.attrs(sx(styles.replyInner)).children(
		h.div.attrs(sx(styles.replyBar)).children(
			SegmentedControl(h, { label: "Reply or note", size: "sm", value: model.mode, options: [{ value: "reply", label: "Reply" }, { value: "note", label: "Internal note" }],
				onPick: (mode) => TicketPageMessage.PickedMode({ mode: mode === "note" ? "note" : "reply" }) }),
			Menu(h, {
				key: "macros",
				props: { label: "Macros", size: "sm", entries: extra.macros.length === 0 ? [{ _tag: "Label", label: "No macros yet" }] : extra.macros.map((m) => ({ _tag: "Item" as const, value: m.id, label: m.name })) },
				onEmit: { Picked: ({ value }) => TicketPageMessage.PickedMacro({ id: value }), Toggled: () => undefined, PickedRadio: () => undefined },
			}),
			h.span.attrs(sx(styles.hideNarrow)).children(Menu(h, {
				key: "articles",
				props: { label: "Link article", size: "sm", entries: extra.articles.length === 0 ? [{ _tag: "Label", label: "No published articles" }] : extra.articles.map((a) => ({ _tag: "Item" as const, value: a.id, label: a.title })) },
				onEmit: { Picked: ({ value }) => TicketPageMessage.PickedArticle({ id: value }), Toggled: () => undefined, PickedRadio: () => undefined },
			})),
			replying.length > 0
				? h.span.attrs({ role: "status", ...sx(styles.replyHint, styles.viewers) }).children(h.span.attrs(sx(styles.pulse)), h.span.attrs(sx(styles.typing)).children(`${replying.map((v) => firstName(v.name)).join(" and ")} ${replying.length === 1 ? "is" : "are"} replying`))
				: note
					? h.span.attrs(sx(styles.replyHint, styles.noteHint)).children("Only your team sees notes. @ to mention.")
					: h.span.attrs(sx(styles.replyHint, styles.hideNarrow)).children(`To ${requester.email}`),
		),
		Composer(h, {
			key: `${ticket.id}:${model.mode}:${model.version}`,
			props: {
				label: note ? `Internal note on #${ticket.id}` : `Reply to ${requester.name}`,
				agentId: `helpdesk-composer:${ticket.id}`,
				placeholder: note ? "Write a note for your team…" : `Reply to ${firstName(requester.name)}…`,
				attachments: true,
				send: "mod+enter",
				initialDraft: model.seed?.mode === model.mode ? model.seed.text : draftOf(props, model.mode),
				outcome,
				...(note ? { mentionables: team.filter((t) => t.id !== me.id).map((t) => ({ id: t.id, name: t.name, kind: "person" as const })) } : {}),
			},
			onEmit: {
				Sent: ({ text, request, files }) => TicketPageMessage.SentComposer({ text, files: files ?? [], ...(request === undefined ? {} : { request }) }),
				Drafted: ({ text }) => TicketPageMessage.DraftedComposer({ text }),
				Attached: () => undefined, RequestedStop: () => undefined, RequestedEditLast: () => undefined, RequestedSchedule: () => undefined, PickedShortcut: () => undefined,
			},
			slots: {
				tools: h.label.attrs(sx(styles.afterLabel)).children(
					h.span.attrs(sx(styles.hideNarrow)).children("Then"),
					Select(h, { style: [frame.control, styles.after] }).attrs({ "aria-label": "Status after sending" }).value(after)
						.on("change", ({ value }) => TicketPageMessage.PickedAfterSend({ value }))
						.children(
							h.option.attrs({ value: "keep" }).children(`Keep ${statusLabel(ticket.status)}`),
							...(["open", "pending", "hold", "solved"] as const).filter((s) => s !== ticket.status).map((s) => h.option.key(s).attrs({ value: s }).children(`Set ${statusLabel(s)}`)),
						),
				),
			},
		}),
	))
	return h.div.attrs(sx(styles.body)).children(
		h.div.attrs(sx(styles.main)).children(
			ConversationViewport(h, {
				key: `viewport:${ticket.id}`,
				props: { label: `Ticket #${ticket.id}: ${ticket.subject}`, latest: sending?.id ?? mine?.id ?? "" },
				slots: { content: h.div.attrs(sx(styles.column)).children(
					head, ...banners,
					Conversation(h, { ticket: ticket.id, posts, requester: firstName(requester.name), sending }),
					offer, csat,
				) },
			}),
			reply,
		),
		model.wide && h.aside.attrs({ "aria-label": "Ticket details", ...sx(styles.aside) }).children(side),
		Sheet(h, {
			key: "details",
			open: !model.wide && model.sheet,
			side: "bottom",
			title: `#${ticket.id} details`,
			onRequestedClose: TicketPageMessage.ToggledSheet({ open: false }),
			children: !model.wide && model.sheet ? [h.div.attrs(sx(styles.sheetBody)).children(side)] : [],
		}),
		MergeDialog(h, model, ticket, extra.tickets, props),
	)
}

const MergeDialog = (h: H, model: TicketPageModel, ticket: Ticket, tickets: ReadonlyArray<Ticket>, props: TicketPageProps) => {
	const merge = model.merge
	const needle = merge?.query.trim().toLowerCase().replace(/^#/u, "") ?? ""
	const candidates = tickets
		.filter((t) => t.id !== ticket.id && t.mergedInto === null)
		.sort((a, b) => Number(b.requester === ticket.requester) - Number(a.requester === ticket.requester) || b.createdAt.localeCompare(a.createdAt))
		.filter((t) => needle === "" ? t.requester === ticket.requester || t.status !== "solved" : `${t.id} ${t.subject}`.toLowerCase().includes(needle))
		.slice(0, 30)
	return Dialog(h, {
		open: merge !== null,
		label: `Merge #${ticket.id}`,
		size: "md",
		onClose: TicketPageMessage.ClosedMerge(),
		children: merge === null ? [] : [h.form.attrs({ novalidate: "", ...sx(styles.mergeBody) }).on("submit", TicketPageMessage.SubmittedMerge(), { preventDefault: true }).children(
			DialogHeader(h, { title: `Merge #${ticket.id} into another ticket`, description: "Its messages move to the ticket you pick, and this one closes. You can undo it." }),
			DialogBody(h, [h.div.attrs(sx(styles.mergeBody)).children(
				Input(h).attrs({ type: "search", "aria-label": "Find a ticket", placeholder: "Find by number or subject…", autocomplete: "off", autofocus: "" })
					.value(merge.query).on("input", ({ value }) => TicketPageMessage.SearchedMerge({ query: value })),
				candidates.length === 0
					? h.p.attrs(sx(styles.hint)).children(needle === "" ? "No other open tickets from this requester. Search for one." : `No ticket matches “${merge.query.trim()}”.`)
					: h.ul.attrs({ role: "listbox", "aria-label": "Tickets", ...sx(styles.mergeList) }).children(candidates.map((t) =>
						h.li.key(t.id).attrs({ role: "presentation" }).children(h.button.attrs({ type: "button", role: "option", "aria-selected": `${merge.target === t.id}`, ...sx(styles.mergeOption, merge.target === t.id && styles.mergeOn) })
							.on("click", TicketPageMessage.PickedMergeTarget({ id: t.id }))
							.children(
								h.span.attrs(sx(styles.mergeId)).children(`#${t.id}`),
								h.span.attrs(sx(styles.mergeText)).children(
									h.span.attrs(sx(styles.mergeSubject)).children(t.subject),
									h.span.attrs(sx(styles.mergeMeta)).children(`${statusLabel(t.status)} · ${t.requester === ticket.requester ? "Same requester" : "Another requester"} · ${day(t.createdAt, props.now)}`),
								),
							)))),
				merge.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(merge.error),
			)]),
			DialogFooter(h, [
				Button(h).attrs({ type: "button" }).on("click", TicketPageMessage.ClosedMerge()).children("Cancel"),
				Button(h, { tone: "primary" }).attrs({ type: "submit", "aria-busy": merge.busy ? "true" : undefined, disabled: merge.target === null || merge.busy ? "" : undefined })
					.children(merge.target === null ? "Merge" : `Merge into #${merge.target}`),
			]),
		)],
	})
}

/** The page with its queries and Commands, over the root's `Helpdesk`. */
export const TicketPage = TicketPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetTicket.layer, ListTickets.layer, GetSettings.layer, ListArticles.layer, UpdateTicket.layer, ChangeTickets.layer, PostToTicket.layer, MergeTickets.layer, WatchPresence.layer)
		.pipe(Layer.provide(HelpdeskLive)),
))

