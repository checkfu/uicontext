import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { SegmentedControl } from "../../../SegmentedControl.ts"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../Avatar.ts"
import { Button, buttonStyle } from "../../../Button.ts"
import { Dialog, DialogBody } from "../../../Dialog.ts"
import { fromMarkdown } from "../../../Blocks.ts"
import { BlocksView } from "../../../EditorBlocks.ts"
import { FileName, KindTile } from "../../../FileList.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { Menu } from "../../../Menu.ts"
import { sx, liveRegion } from "../../../Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import {
	type Address,
	type Attachment,
	count,
	displayName,
	InviteResponse,
	isMe,
	type Label,
	MailTag,
	type Message,
	snippetOf,
	type Thread,
	ThreadChange,
} from "../domain/Mail.ts"
import { GetThread } from "../queries/GetThread.ts"
import { ReloadMail } from "../queries/ReloadMail.ts"
import { Mail, MailLive } from "../services/Mail.ts"
import { ReplyMode, ReplySource } from "./drafts.ts"
import { bytes, eventSpan, fullTime, listTime } from "./format.ts"
import { IconButton, LabelChip, MailIcon } from "./parts.ts"
import { printableThread, PrintThread } from "./print.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { formatTime } from "../../../domain/Time.ts"
import { only } from "../../../Emit.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { MarkRead } from "../writes.ts"

// One conversation, as it's read: the subject with its labels and star, then the messages oldest
// first. The newest message and any unread ones are open; earlier ones fold to a line, and a long
// run of them folds to "N earlier messages". Quoted text hides behind a button. Attachments show
// as previews, an invitation as a card to answer, and a mailing list offers Unsubscribe. The
// toolbar's actions are requests the mailbox page carries out, so the list and the reader agree.

export const ThreadViewMessage = UiSchema.TaggedEnum({
	/** the conversation arrived: which messages open by default (null while it hasn't) */
	LoadedThread: { open: Schema.NullOr(Schema.Array(Schema.String)) },
	ClickedMessage: { message: Schema.String },
	ClickedEarlier: {},
	ClickedRetry: {},
	ClickedQuote: { message: Schema.String },
	ClickedRecipients: { message: Schema.String },
	ClickedAttachment: { attachment: Schema.String },
	ClosedPreview: {},
	PickedResponse: { message: Schema.String, response: InviteResponse },
	SucceededRespond: { message: Schema.String },
	FailedRespond: { message: Schema.String },
	ClickedUnsubscribe: {},
	ConfirmedUnsubscribe: {},
	ClosedConfirm: {},
	PickedMore: { value: Schema.String },
	ConfirmedBlock: {},
	ChangedTip: { tip: Schema.NullOr(Schema.String) },
	/** a toolbar button: archive, delete, star, mark unread… the page decides what it means here */
	ClickedAction: { action: Schema.String },
	ClickedReply: { mode: Schema.Literals(["reply", "replyAll", "forward"]), message: Schema.String },
	ClickedRemoveLabel: { label: Schema.String },
	ClickedPrint: {},
})
type ThreadViewMessage = typeof ThreadViewMessage.Type

export const ThreadViewEvents = UiSchema.TaggedEnum({
	RequestedChange: { change: ThreadChange },
	/** archive, delete, snooze, label, unread, spam, inbox, back, next, previous */
	RequestedAction: { action: Schema.String },
	RequestedReply: { mode: ReplyMode, source: ReplySource },
	RequestedBlock: { email: Schema.String, name: Schema.String },
	RequestedUnsubscribe: { list: Schema.String },
})

/** Answers an invitation. */
export class RespondInvite extends Command.Service<RespondInvite>()("email/RespondInvite", {
	args: { message: Schema.String, response: InviteResponse },
	success: ThreadViewMessage,
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ message, response }) =>
		mail.respond(message, response).pipe(Effect.match({
			onSuccess: () => ThreadViewMessage.SucceededRespond({ message }),
			onFailure: () => ThreadViewMessage.FailedRespond({ message }),
		}))))
}

/** Leaves a mailing list. */
export class Unsubscribe extends Command.Service<Unsubscribe>()("email/Unsubscribe", {
	args: { thread: Schema.String },
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ thread }) => Effect.ignore(mail.unsubscribe(thread))))
}

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, containerType: "inline-size", backgroundColor: color.panel },
	bar: { display: "flex", alignItems: "center", gap: space.xxs, flexShrink: 0, minHeight: `calc(${density.header} - 4px)`, paddingInline: { default: space.lg, [narrow]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, overflowX: "auto", scrollbarWidth: "none" },
	sep: { width: 1, height: 18, marginInline: space.xs, backgroundColor: color.line, flexShrink: 0 },
	// the way back shows when the list doesn't (see MailPage)
	back: { display: { default: "none", "@container mailbox (max-width: 680px)": "inline-flex" } },
	spacer: { flexGrow: 1 },
	position: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", paddingInline: space.sm,
		display: { default: "inline", [narrow]: "none" } },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "grid", gap: space.md, maxWidth: 820, marginInline: "auto", paddingBlock: { default: space.xl, [narrow]: space.lg }, paddingInline: { default: space.xxl, [narrow]: space.lg }, boxSizing: "border-box" },
	head: { display: "grid", gap: space.sm, paddingBottom: space.md },
	subjectRow: { display: "flex", alignItems: "start", gap: space.md },
	subject: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: { default: font.xl, [narrow]: font.lg }, lineHeight: 1.3, fontWeight: weight.semibold, letterSpacing: "-0.015em", overflowWrap: "anywhere", textWrap: "pretty" },
	labels: { display: "flex", flexWrap: "wrap", gap: space.xs, alignItems: "center" },
	list: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm, fontSize: font.sm, color: color.muted },
	link: { padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: "inherit", fontWeight: weight.medium, textDecoration: "underline",
		textUnderlineOffset: 3, textDecorationColor: color.lineStrong, cursor: "pointer", borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	card: { borderRadius: corner.card, backgroundColor: color.panel, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, minWidth: 0 },
	cardOpen: { boxShadow: `${elevation.card}, inset 0 0 0 ${stroke.hairline} ${color.line}` },
	folded: { display: "grid", gridTemplateColumns: "28px minmax(0, max-content) minmax(0, 1fr) auto", alignItems: "center", gap: space.md, width: "100%",
		minHeight: 44, paddingInline: space.lg, borderWidth: 0, borderRadius: corner.card, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg, fontFamily: "inherit", fontSize: font.sm, textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
	foldedName: { maxWidth: "14rem", fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	foldedText: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	time: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	earlier: { display: "flex", alignItems: "center", gap: space.md, width: "100%", minHeight: 36, paddingInline: space.lg, borderWidth: 0, backgroundColor: "transparent",
		color: color.muted, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer", borderRadius: corner.control,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	earlierLine: { flexGrow: 1, height: 1, backgroundColor: color.line },
	earlierCount: { display: "inline-grid", placeItems: "center", minWidth: 28, height: 28, paddingInline: space.sm, borderRadius: corner.pill,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, color: color.fg, fontVariantNumeric: "tabular-nums" },
	message: { display: "grid", gap: space.lg, padding: { default: space.xl, [narrow]: space.lg } },
	from: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", alignItems: "start", gap: space.md },
	fromText: { display: "grid", gap: 2, minWidth: 0 },
	fromHead: { display: "flex", alignItems: "baseline", gap: space.sm, minWidth: 0, flexWrap: "wrap", border: "none", padding: 0, backgroundColor: "transparent",
		fontFamily: "inherit", color: color.fg, textAlign: "start", cursor: "pointer", borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	// a very long name stops at two lines
	name: { fontWeight: weight.semibold, fontSize: font.base, overflowWrap: "anywhere", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" },
	// on a narrow reader these two move into More
	roomy: { display: { default: "inline-flex", "@container (max-width: 400px)": "none" } },
	email: { color: color.faint, fontSize: font.xs, overflowWrap: "anywhere", display: { default: "inline", [narrow]: "none" } },
	to: { justifySelf: "start", display: "inline-flex", alignItems: "center", gap: space.xxs, fontSize: font.xs, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, padding: 0, borderWidth: 0, backgroundColor: "transparent", fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%", borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	toText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	details: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.md, rowGap: space.xs, margin: 0, padding: space.md, borderRadius: corner.control,
		backgroundColor: color.raised, fontSize: font.xs, maxHeight: "16rem", overflowY: "auto", overscrollBehavior: "contain" },
	dt: { color: color.faint },
	dd: { margin: 0, overflowWrap: "anywhere", color: color.fg },
	tools: { display: "flex", alignItems: "center", gap: space.xxs },
	text: { minWidth: 0, maxWidth: "68ch", overflowWrap: "anywhere", fontSize: font.base, lineHeight: 1.6 },
	quoteToggle: { justifySelf: "start", display: "inline-grid", placeItems: "center", width: 32, height: 20, padding: 0, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, color: color.muted, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	quote: { margin: 0, paddingInlineStart: space.lg, borderInlineStartWidth: 2, borderInlineStartStyle: "solid", borderInlineStartColor: color.lineStrong,
		color: color.muted, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: font.sm, lineHeight: 1.55, maxWidth: "68ch" },
	files: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr))", gap: space.md },
	file: { display: "grid", gridTemplateRows: "88px auto", padding: 0, overflow: "hidden", borderWidth: 0, borderRadius: corner.control, backgroundColor: color.panel,
		boxShadow: { default: `inset 0 0 0 ${stroke.hairline} ${color.line}`, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}` } }, color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 1,
		transitionProperty: "box-shadow, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.ease, transform: { default: "none", ":active": `scale(${motion.press})` } },
	thumb: { width: "100%", height: 88, objectFit: "cover", display: "block", backgroundColor: color.raised },
	tile: { display: "grid", placeItems: "center", height: 88, backgroundColor: color.raised },
	fileMeta: { display: "grid", gap: 2, padding: space.md, minWidth: 0, fontSize: font.xs },
	fileSize: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	invite: { display: "grid", gap: space.md, padding: space.lg, borderRadius: corner.control, backgroundColor: color.raised, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, maxWidth: 520 },
	inviteHead: { display: "flex", gap: space.md, alignItems: "start" },
	inviteDate: { display: "grid", placeItems: "center", flexShrink: 0, width: 44, height: 48, borderRadius: corner.control, backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, lineHeight: 1.1, textAlign: "center" },
	inviteMonth: { fontSize: 10, fontWeight: weight.semibold, textTransform: "uppercase", color: color.danger, letterSpacing: "0.04em" },
	inviteDay: { fontSize: font.lg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	inviteText: { display: "grid", gap: space.xs, minWidth: 0 },
	inviteTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	inviteLine: { display: "flex", alignItems: "center", gap: space.sm, margin: 0, color: color.muted, fontSize: font.sm, overflowWrap: "anywhere" },
	answers: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm },
	going: { fontSize: font.sm, color: color.muted, marginInlineEnd: space.xs },
	replies: { display: "flex", flexWrap: "wrap", gap: space.sm, paddingTop: space.sm },
	preview: { display: "grid", gap: space.md, justifyItems: "center" },
	previewImage: { maxWidth: "100%", maxHeight: "min(70dvh, 640px)", borderRadius: `calc(${corner.card} - 4px)`, objectFit: "contain", backgroundColor: color.raised },
	previewTile: { display: "grid", placeItems: "center", gap: space.md, width: "100%", minHeight: 220, borderRadius: `calc(${corner.card} - 4px)`, backgroundColor: color.raised,
		color: color.muted, fontSize: font.sm, textAlign: "center", padding: space.xl, boxSizing: "border-box" },
	pad: { padding: space.xxl },
})

const ThreadViewModel = Schema.Struct({
	/**
	 * what was unread when the conversation opened, kept open: opening marks it read, and the
	 * messages mustn't fold under the reader as that lands
	 */
	opened: Schema.NullOr(Schema.Array(Schema.String)),
	/** messages opened or closed against the default (newest and unread open) */
	toggled: Schema.Array(Schema.String),
	earlier: Schema.Boolean,
	quotes: Schema.Array(Schema.String),
	recipients: Schema.Array(Schema.String),
	preview: Schema.NullOr(Schema.String),
	responses: Schema.Record(Schema.String, InviteResponse),
	confirm: Schema.NullOr(Schema.Union([Schema.TaggedStruct("Unsubscribe", { list: Schema.String }), Schema.TaggedStruct("Block", { email: Schema.String, name: Schema.String })])),
	unsubscribed: Schema.Boolean,
	tip: Schema.NullOr(Schema.String),
})
type ThreadViewModel = typeof ThreadViewModel.Type

const ThreadViewProps = Schema.Struct({
	id: Schema.String,
	now: Schema.String,
	/** the mailbox it's read in: trash and spam offer "Move to Inbox" */
	box: Schema.String,
	labels: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, color: Schema.String })),
	/** the list's view of it, with changes not yet saved: star, labels, where it is */
	starred: Schema.Boolean,
	tags: Schema.Array(Schema.String),
	inInbox: Schema.Boolean,
	/** "3 of 24" in the list; null when it isn't in the list */
	position: Schema.NullOr(Schema.Struct({ index: Schema.Number, total: Schema.Number })),
	/** the back link, to the list */
	back: Schema.String,
})
type ThreadViewProps = typeof ThreadViewProps.Type

const openByDefault = (thread: Thread, m: Message, index: number, opened: ReadonlyArray<string> | null) =>
	index === thread.messages.length - 1 || (opened === null ? m.unread : opened.includes(m.id))

export const ThreadViewNoDeps = Html.component({
	name: "ThreadView",
	props: ThreadViewProps,
	model: ThreadViewModel,
	message: ThreadViewMessage,
	events: ThreadViewEvents,
	reads: { locale: localeSource },
	queries: {
		thread: {
			query: GetThread,
			args: ({ props }) => ({ id: props.id }),
			onChange: (result) => ThreadViewMessage.LoadedThread({ open: AsyncResult.isSuccess(result) ? result.value.messages.filter((m) => m.unread).map((m) => m.id) : null }),
		},
	},
	restore: (model) => ({ ...model, preview: null, confirm: null, tip: null }),
}).make({
	init: ($) => $.set({ opened: null, toggled: [], earlier: false, quotes: [], recipients: [], preview: null, responses: {}, confirm: null, unsubscribed: false, tip: null })
		.run(MarkRead.make({ id: $.props.id })),
	update: {
		LoadedThread: ($, { open }) => ($.model.opened !== null || open === null ? $.model : $.evolve({ opened: open })),
		ClickedMessage: ($, { message }) => $.evolve({ toggled: (t) => (t.includes(message) ? t.filter((x) => x !== message) : [...t, message]) }),
		ClickedEarlier: ($) => $.evolve({ earlier: true }),
		ClickedRetry: ($) => $.run(ReloadMail.make()),
		ClickedQuote: ($, { message }) => $.evolve({ quotes: (q) => (q.includes(message) ? q.filter((x) => x !== message) : [...q, message]) }),
		ClickedRecipients: ($, { message }) => $.evolve({ recipients: (r) => (r.includes(message) ? r.filter((x) => x !== message) : [...r, message]) }),
		ClickedAttachment: ($, { attachment }) => $.evolve({ preview: attachment }),
		ClosedPreview: ($) => $.evolve({ preview: null }),
		PickedResponse: ($, { message, response }) =>
			$.evolve({ responses: (r) => ({ ...r, [message]: response }) }).run(RespondInvite.make({ message, response })),
		SucceededRespond: ($) => $.model,
		FailedRespond: ($, { message }) => $.evolve({ responses: (r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== message)) }),
		ClickedUnsubscribe: ($) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			return thread?.list === null || thread === null ? $.model : $.evolve({ confirm: { _tag: "Unsubscribe", list: thread.list.name } })
		},
		ConfirmedUnsubscribe: ($) => {
			const confirm = $.model.confirm
			if (confirm?._tag !== "Unsubscribe") return $.model
			return $.evolve({ confirm: null, unsubscribed: true }).run(Unsubscribe.make({ thread: $.props.id })).emit(ThreadViewEvents.RequestedUnsubscribe({ list: confirm.list }))
		},
		ClosedConfirm: ($) => $.evolve({ confirm: null }),
		PickedMore: ($, { value }) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			if (value === "print") return thread === null ? $.model : $.run(PrintThread.make({ html: printableThread(thread, $.props.now, localeOf($, undefined) ?? "en-US") }))
			if (value === "unsubscribe") return thread?.list === null || thread === null ? $.model : $.evolve({ confirm: { _tag: "Unsubscribe", list: thread.list.name } })
			if (value.startsWith("block:")) {
				const sender = thread?.messages.map((m) => m.from).find((a) => a.email === value.slice(6))
				return sender === undefined ? $.model : $.evolve({ confirm: { _tag: "Block", email: sender.email, name: displayName(sender) } })
			}
			return $.emit(ThreadViewEvents.RequestedAction({ action: value }))
		},
		ConfirmedBlock: ($) => {
			const confirm = $.model.confirm
			if (confirm?._tag !== "Block") return $.model
			return $.evolve({ confirm: null }).emit(ThreadViewEvents.RequestedBlock({ email: confirm.email, name: confirm.name }))
		},
		ChangedTip: ($, { tip }) => $.evolve({ tip }),
		ClickedAction: ($, { action }) => (action === "star"
			? $.emit(ThreadViewEvents.RequestedChange({ change: { _tag: "Star", on: !$.props.starred } }))
			: $.emit(ThreadViewEvents.RequestedAction({ action }))),
		ClickedReply: ($, { mode, message }) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			const m = thread?.messages.find((x) => x.id === message)
			if (thread === null || m === undefined) return $.model
			return $.emit(ThreadViewEvents.RequestedReply({ mode, source: { thread: thread.id, subject: thread.subject, from: m.from, to: m.to, cc: m.cc, at: m.at, body: m.body } }))
		},
		ClickedRemoveLabel: ($, { label }) => $.emit(ThreadViewEvents.RequestedChange({ change: { _tag: "Label", label, on: false } })),
		ClickedPrint: ($) => {
			const thread = AsyncResult.getOrElse($.queries.thread, () => null)
			return thread === null ? $.model : $.run(PrintThread.make({ html: printableThread(thread, $.props.now, localeOf($, undefined) ?? "en-US") }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const tipped = (key: string, icon: Parameters<typeof IconButton>[1]["icon"], label: string, action: string, shortcut?: string, extra: { pressed?: boolean; filled?: boolean; style?: typeof styles.roomy } = {}) =>
			IconButton(h, { key, icon, label, tip: model.tip, onTip: (tip) => ThreadViewMessage.ChangedTip({ tip }), onPress: ThreadViewMessage.ClickedAction({ action }),
				...(shortcut === undefined ? {} : { shortcut }), ...extra })
		const away = props.box === "trash" || props.box === "spam"
		const toolbar = h.div.attrs({ role: "toolbar", "aria-label": "Conversation actions", "aria-orientation": "horizontal", ...sx(styles.bar) }).children(
			h.a.attrs({ href: props.back, "aria-label": "Back to the list", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true }), styles.back) }).children(MailIcon(h, "back", 18)),
			away
				? tipped("inbox", "inbox", props.box === "spam" ? "Not spam" : "Move to Inbox", "inbox")
				: props.inInbox ? tipped("archive", "archive", "Archive", "archive", "e") : tipped("inbox", "inbox", "Move to Inbox", "inbox"),
			props.box !== "trash" && tipped("delete", "trash", "Delete", "delete", "#"),
			!away && tipped("snooze", "snooze", "Snooze", "snooze", "b"),
			tipped("unread", "unread", "Mark as unread", "unread", "U", { style: styles.roomy }),
			!away && tipped("label", "label", "Label", "label", "l", { style: styles.roomy }),
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.sep) }),
			tipped("star", "star", props.starred ? "Remove star" : "Star", "star", "s", { pressed: props.starred, filled: true }),
			AsyncResult.isSuccess(h.queries.thread) && Menu(h, {
				key: "more",
				props: {
					label: "More actions", iconOnly: true, emphasis: "ghost", size: "sm",
					entries: [
						{ _tag: "Item", value: "unread", label: "Mark as unread" },
						...(away ? [] : [{ _tag: "Item" as const, value: "label", label: "Label…" }]),
						{ _tag: "Separator" },
						{ _tag: "Item", value: "print", label: "Print" },
						...(props.box === "spam" ? [] : [{ _tag: "Item" as const, value: "spam", label: "Report spam" }]),
						...(h.queries.thread.value.list !== null && !h.queries.thread.value.list.unsubscribed && !model.unsubscribed ? [{ _tag: "Item" as const, value: "unsubscribe", label: `Unsubscribe from ${h.queries.thread.value.list.name}` }] : []),
						...senders(h.queries.thread.value).slice(0, 3).map((a) => ({ _tag: "Item" as const, value: `block:${a.email}`, label: `Block ${displayName(a)}` })),
					],
				},
				onEmit: only({ RequestedPick: ({ value }) => ThreadViewMessage.PickedMore({ value }) }),
			}),
			h.span.attrs(sx(styles.spacer)),
			h.span.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.position) }).children(props.position !== null ? `${props.position.index + 1} of ${formatNumber(props.position.total, localeOf(h, undefined) ?? "en-US")}` : null),
			props.position !== null && tipped("previous", "up", "Newer", "previous", "k"),
			props.position !== null && tipped("next", "down", "Older", "next", "j"),
		)
		const missing = AsyncResult.isFailure(h.queries.thread) && Option.exists(AsyncResult.error(h.queries.thread), (e) => e._tag === "MailNotFound")
		const content = missing
			? EmptyState(h, { headingLevel: 2, title: "This conversation isn’t here", hint: "It may have been deleted forever, or the link is mistyped.",
				actions: [h.a.attrs({ href: props.back }).children("Back to the list")] })
			: QueryView(h, h.queries.thread, {
				label: "Loading the conversation",
				loading: () => h.div.attrs(sx(styles.pad)).children(SkeletonList(h, { label: "Loading the conversation", shape: "text", count: 8 })),
				copy: { Unreachable: "Couldn’t load this conversation." },
				retry: ThreadViewMessage.ClickedRetry(),
				ready: (thread) => Conversation(h, thread, model, props),
			})
		return h.section.attrs({ "aria-label": "Conversation", "data-reader": "", ...sx(styles.root) }).children(toolbar, h.div.attrs({ "data-reader-scroll": "", ...sx(styles.scroll) }).children(content))
	},
})

const senders = (thread: Thread) => {
	const seen = new Set<string>()
	return thread.messages.map((m) => m.from).filter((a) => !isMe(a) && !seen.has(a.email) && (seen.add(a.email), true))
}

const plural = (n: number, word: string, locale: string) => count(n, word, `${word}s`, locale)
const readerLocale = (h: Html.H<ThreadViewMessage>) => localeOf(h, undefined) ?? "en-US"
const recipientLine = (m: Message, locale: string) => {
	const all = [...m.to, ...m.cc]
	const names = all.slice(0, 3).map(displayName)
	const rest = all.length - names.length
	return `to ${names.join(", ")}${rest > 0 ? ` and ${plural(rest, "other", locale)}` : ""}`
}

const Conversation = (h: Html.H<ThreadViewMessage>, thread: Thread, model: ThreadViewModel, props: ThreadViewProps) => {
	const labelById = new Map<string, Label>(props.labels.map((l) => [l.id, l]))
	const n = thread.messages.length
	const open = (m: Message, i: number) => openByDefault(thread, m, i, model.opened) !== model.toggled.includes(m.id)
	// a long run folds: the first message, then "N earlier", then the last two and any open ones
	const hidden = new Set<number>()
	if (n >= 5 && !model.earlier) for (let i = 1; i < n - 2; i++) if (!open(thread.messages[i]!, i)) hidden.add(i)
	const folds = hidden.size >= 2
	const last = thread.messages[n - 1]!
	// one bar stands for the folded run, where it starts
	const items = thread.messages.map((m, i) => folds && hidden.has(i)
		? (hidden.has(i - 1) ? null : h.button.key(`earlier-${i}`).attrs({ type: "button", "aria-label": `Show ${plural(hidden.size, "earlier message", readerLocale(h))}`, ...sx(styles.earlier) })
			.on("click", ThreadViewMessage.ClickedEarlier()).children(
				h.span.attrs(sx(styles.earlierLine)),
				h.span.attrs(sx(styles.earlierCount)).children(String(hidden.size)),
				h.span.attrs(sx(styles.earlierLine)),
			))
		: open(m, i) ? OpenMessage(h, m, thread, model, props, i === n - 1) : FoldedMessage(h, m, props.now))
	const list = thread.list
	const preview = model.preview === null ? undefined : thread.messages.flatMap((m) => m.attachments).find((a) => a.id === model.preview)
	const confirm = model.confirm
	return h.div.attrs(sx(styles.body)).children(
		h.header.attrs(sx(styles.head)).children(
			h.div.attrs(sx(styles.subjectRow)).children(h.h2.attrs({ id: `subject-${thread.id}`, ...sx(styles.subject) }).children(thread.subject.trim() === "" ? "(no subject)" : thread.subject)),
			props.tags.length > 0 && h.div.attrs({ role: "list", "aria-label": "Labels", ...sx(styles.labels) }).children(props.tags.map((id) => {
				const label = labelById.get(id)
				return label === undefined ? null : h.span.key(id).attrs({ role: "listitem" }).children(LabelChip(h, label, ThreadViewMessage.ClickedRemoveLabel({ label: id })))
			})),
			list !== null && h.p.attrs(sx(styles.list)).children(
				MailIcon(h, "unsubscribe", 14),
				list.unsubscribed || model.unsubscribed
					? `You’ve unsubscribed from ${list.name}. It can take a few days for the mail to stop.`
					: [`You get this because you’re subscribed to ${list.name}.`, h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", ThreadViewMessage.ClickedUnsubscribe()).children("Unsubscribe")],
			),
		),
		items,
		h.div.attrs(sx(styles.replies)).children(
			Button(h, { size: "md" }).attrs({ "aria-keyshortcuts": "r" }).on("click", ThreadViewMessage.ClickedReply({ mode: "reply", message: last.id })).children(MailIcon(h, "reply"), "Reply"),
			[...last.to, ...last.cc].filter((a) => !isMe(a)).length + (isMe(last.from) ? 0 : 1) > 1
				&& Button(h, { size: "md" }).attrs({ "aria-keyshortcuts": "a" }).on("click", ThreadViewMessage.ClickedReply({ mode: "replyAll", message: last.id })).children(MailIcon(h, "replyAll"), "Reply all"),
			Button(h, { size: "md" }).attrs({ "aria-keyshortcuts": "f" }).on("click", ThreadViewMessage.ClickedReply({ mode: "forward", message: last.id })).children(MailIcon(h, "forward"), "Forward"),
		),
		Dialog(h, {
			key: "preview", open: preview !== undefined, title: preview?.name ?? "Attachment", description: preview === undefined ? undefined : bytes(preview.size, readerLocale(h)), size: "lg", onOpenChange: () => ThreadViewMessage.ClosedPreview(),
			children: preview === undefined ? [] : [
				DialogBody(h, [h.div.attrs(sx(styles.preview)).children(
					preview.preview !== undefined && preview.type.startsWith("image/")
						? h.img.attrs({ src: preview.preview, alt: preview.name, ...sx(styles.previewImage) })
						: h.div.attrs(sx(styles.previewTile)).children(KindTile(h, preview.name), h.span.children("There’s no preview for this kind of file.")),
				)]),
			],
			footer: [
				Button(h).on("click", ThreadViewMessage.ClosedPreview()).children("Close"),
				preview?.preview !== undefined && h.a.attrs({ href: preview.preview, download: preview.name, ...sx(...buttonStyle({ tone: "primary" })) }).children(MailIcon(h, "download"), "Download"),
			],
		}),
		Dialog(h, {
			key: "confirm", alert: true, open: confirm !== null, size: "sm", onOpenChange: () => ThreadViewMessage.ClosedConfirm(),
			...(confirm?._tag === "Block"
				? {
						title: `Block ${confirm.name}?`,
						description: `Mail from ${confirm.email} will go to Spam, starting with what’s here. You can undo this.`,
						footer: [
							Button(h).on("click", ThreadViewMessage.ClosedConfirm()).children("Cancel"),
							Button(h, { tone: "danger" }).on("click", ThreadViewMessage.ConfirmedBlock()).children("Block"),
						],
					}
				: {
						title: confirm === null ? "Unsubscribe" : `Unsubscribe from ${confirm.list}?`,
						description: "You’ll stop getting its mail. What’s already here stays.",
						footer: [
							Button(h).on("click", ThreadViewMessage.ClosedConfirm()).children("Cancel"),
							Button(h, { tone: "primary" }).on("click", ThreadViewMessage.ConfirmedUnsubscribe()).children("Unsubscribe"),
						],
					}),
			children: [],
		}),
	)
}

const FoldedMessage = (h: Html.H<ThreadViewMessage>, m: Message, now: string) =>
	h.div.key(m.id).attrs(sx(styles.card)).children(h.button.attrs({ type: "button", "aria-expanded": "false", "aria-label": `${displayName(m.from)}, ${listTime(m.at, now, readerLocale(h))}: ${snippetOf(m.body).slice(0, 80)}`, ...sx(styles.folded) })
		.on("click", ThreadViewMessage.ClickedMessage({ message: m.id })).children(
			Avatar(h, { id: m.from.email, name: m.from.name || m.from.email, size: "sm", decorative: true }),
			h.span.attrs(sx(styles.foldedName)).children(displayName(m.from)),
			h.span.attrs(sx(styles.foldedText)).children(snippetOf(m.body) || (m.attachments.length > 0 ? count(m.attachments.length, "attachment", "attachments", readerLocale(h)) : "")),
			h.time.attrs({ datetime: m.at, ...sx(styles.time) }).children(listTime(m.at, now, readerLocale(h))),
		))

const blocksOf = (m: Message) => {
	let n = 0
	return fromMarkdown(m.body, () => `${m.id}-b${n++}`)
}

const OpenMessage = (h: Html.H<ThreadViewMessage>, m: Message, thread: Thread, model: ThreadViewModel, props: ThreadViewProps, newest: boolean) => {
	const showAll = model.recipients.includes(m.id)
	const response = model.responses[m.id] ?? m.invite?.response ?? null
	const people = (list: ReadonlyArray<Address>) => list.map((a) => (a.name.trim() === "" ? a.email : `${a.name} <${a.email}>`)).join(", ")
	return h.article.key(m.id).attrs({ "aria-label": `From ${displayName(m.from)}, ${fullTime(m.at, props.now, readerLocale(h))}`, ...sx(styles.card, styles.cardOpen) }).children(h.div.attrs(sx(styles.message)).children(
		h.div.attrs(sx(styles.from)).children(
			Avatar(h, { id: m.from.email, name: m.from.name || m.from.email, size: "md", decorative: true }),
			h.div.attrs(sx(styles.fromText)).children(
				// the sender's line folds the message, unless it's the newest
				newest
					? h.div.attrs(sx(styles.fromHead)).children(h.span.attrs(sx(styles.name)).children(m.from.name || m.from.email), m.from.name !== "" && h.span.attrs(sx(styles.email)).children(m.from.email))
					: h.button.attrs({ type: "button", "aria-expanded": "true", ...sx(styles.fromHead) }).on("click", ThreadViewMessage.ClickedMessage({ message: m.id })).children(
						h.span.attrs(sx(styles.name)).children(m.from.name || m.from.email), m.from.name !== "" && h.span.attrs(sx(styles.email)).children(m.from.email)),
				h.button.attrs({ type: "button", "aria-expanded": `${showAll}`, "aria-label": `${recipientLine(m, readerLocale(h))}. ${showAll ? "Hide" : "Show"} details`, ...sx(styles.to) })
					.on("click", ThreadViewMessage.ClickedRecipients({ message: m.id })).children(h.span.attrs(sx(styles.toText)).children(recipientLine(m, readerLocale(h))), MailIcon(h, showAll ? "up" : "down", 12)),
			),
			h.div.attrs(sx(styles.tools)).children(
				h.time.attrs({ datetime: m.at, title: fullTime(m.at, props.now, readerLocale(h)), ...sx(styles.time) }).children(listTime(m.at, props.now, readerLocale(h))),
				IconButton(h, { key: `reply-${m.id}`, icon: "reply", label: "Reply", tip: model.tip, onTip: (tip) => ThreadViewMessage.ChangedTip({ tip }),
					onPress: ThreadViewMessage.ClickedReply({ mode: "reply", message: m.id }) }),
			),
		),
		showAll && h.dl.attrs(sx(styles.details)).children(
			h.dt.attrs(sx(styles.dt)).children("From"), h.dd.attrs(sx(styles.dd)).children(people([m.from])),
			h.dt.attrs(sx(styles.dt)).children(`To (${m.to.length})`), h.dd.attrs(sx(styles.dd)).children(people(m.to)),
			m.cc.length > 0 && [h.dt.attrs(sx(styles.dt)).children(`Cc (${m.cc.length})`), h.dd.attrs(sx(styles.dd)).children(people(m.cc))],
			h.dt.attrs(sx(styles.dt)).children("Date"), h.dd.attrs(sx(styles.dd)).children(fullTime(m.at, props.now, readerLocale(h))),
		),
		m.invite !== null && Invitation(h, m, response),
		m.body.trim() !== "" && h.div.attrs(sx(styles.text)).children(BlocksView(h, { blocks: blocksOf(m), density: "compact" })),
		m.quoted !== null && [
			h.button.attrs({ type: "button", "aria-expanded": `${model.quotes.includes(m.id)}`, "aria-label": model.quotes.includes(m.id) ? "Hide quoted text" : "Show quoted text", ...sx(styles.quoteToggle) })
				.on("click", ThreadViewMessage.ClickedQuote({ message: m.id })).children(MailIcon(h, "more", 16)),
			model.quotes.includes(m.id) && h.blockquote.attrs(sx(styles.quote)).children(m.quoted),
		],
		m.attachments.length > 0 && h.div.attrs({ role: "list", "aria-label": count(m.attachments.length, "attachment", "attachments", readerLocale(h)), ...sx(styles.files) }).children(m.attachments.map((a) => AttachmentCard(h, a))),
	))
}

const AttachmentCard = (h: Html.H<ThreadViewMessage>, a: Attachment) =>
	h.div.key(a.id).attrs({ role: "listitem" }).children(h.button.attrs({ type: "button", "aria-label": `${a.name}, ${bytes(a.size, readerLocale(h))}. Preview`, ...sx(styles.file) })
		.on("click", ThreadViewMessage.ClickedAttachment({ attachment: a.id })).children(
			a.preview !== undefined && a.type.startsWith("image/")
				? h.img.attrs({ src: a.preview, alt: "", loading: "lazy", ...sx(styles.thumb) })
				: h.span.attrs(sx(styles.tile)).children(KindTile(h, a.name)),
			h.span.attrs(sx(styles.fileMeta)).children(FileName(h, a.name), h.span.attrs(sx(styles.fileSize)).children(bytes(a.size, readerLocale(h)))),
		))

const Invitation = (h: Html.H<ThreadViewMessage>, m: Message, response: InviteResponse | null) => {
	const invite = m.invite!
	const start = new Date(invite.start)
	const answers: ReadonlyArray<{ readonly value: InviteResponse; readonly label: string }> = [{ value: "yes", label: "Yes" }, { value: "maybe", label: "Maybe" }, { value: "no", label: "No" }]
	return h.section.attrs({ "aria-label": `Invitation: ${invite.title}`, ...sx(styles.invite) }).children(
		h.div.attrs(sx(styles.inviteHead)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.inviteDate) }).children(
				h.span.attrs(sx(styles.inviteMonth)).children(formatTime(start, { locale: localeOf(h, undefined) ?? "en-US" }, { month: "short" })),
				h.span.attrs(sx(styles.inviteDay)).children(formatTime(start, { locale: localeOf(h, undefined) ?? "en-US" }, { day: "numeric" })),
			),
			h.div.attrs(sx(styles.inviteText)).children(
				h.h3.attrs(sx(styles.inviteTitle)).children(invite.title),
				h.p.attrs(sx(styles.inviteLine)).children(MailIcon(h, "calendar", 14), eventSpan(invite.start, invite.end, readerLocale(h))),
				invite.location !== null && h.p.attrs(sx(styles.inviteLine)).children(MailIcon(h, "pin", 14), invite.location),
				h.p.attrs(sx(styles.inviteLine)).children(MailIcon(h, "people", 14), `${displayName(invite.organizer)} is organizing · ${count(invite.guests, "guest", "guests", readerLocale(h))}`),
			),
		),
		h.div.attrs(sx(styles.answers)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.going) }).children("Going?"),
			SegmentedControl(h, {
				key: `going-${m.id}`,
				label: "Going?",
				size: "sm",
				value: response,
				options: answers,
				onChange: (value) => ThreadViewMessage.PickedResponse({ message: m.id, response: answers.find((x) => x.value === value)?.value ?? "maybe" }),
			}),
		),
	)
}

/** The conversation with its query, Commands and the service they share with the page. */
export const ThreadView = ThreadViewNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetThread.layer, RespondInvite.layer, Unsubscribe.layer, MarkRead.layer).pipe(Layer.provide(MailLive)),
))
