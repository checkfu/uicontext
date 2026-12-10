import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../Button.ts"
import { Prose } from "../../../../Prose.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { ScheduleDialog } from "../../components/ScheduleDialog.ts"
import { Conversation, MessagesTag, ScheduledTag, WorkspaceTag } from "../../domain/Chat.ts"
import { fromLocalInput, timeProblem, toLocalInput, whenLabel } from "../../domain/Schedule.ts"
import { GetScheduled } from "../../queries/GetScheduled.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { conversationHref } from "../../routes.ts"
import { Chat, ChatLive } from "../../services/Chat.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { RowMenu } from "../../../shared/RowMenu.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/scheduled`: the reader's messages waiting to send, soonest first. Each can be edited (its text
// and time), sent now, or cancelled. A cancel can be undone while the note shows.

export const ScheduledPageMessage = UiSchema.TaggedEnum({
	ClickedEdit: { id: Schema.String },
	UpdatedEditBody: { value: Schema.String },
	UpdatedEditWhen: { value: Schema.String },
	ClickedSaveEdit: {},
	ClosedEdit: {},
	ClickedSendNow: { id: Schema.String },
	ClickedCancelMessage: { id: Schema.String },
	ClickedUndoCancel: {},
	SettledScheduledWrite: { id: Schema.String },
	FailedScheduledWrite: { id: Schema.String, reason: Schema.String },
	ClickedRetry: {},
})

export class RescheduleMessage extends Command.Service<RescheduleMessage>()("team-chat/RescheduleMessage", {
	args: { id: Schema.String, body: Schema.String, at: Schema.String }, success: ScheduledPageMessage, invalidates: () => [ScheduledTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (change) => chat.reschedule(change).pipe(Effect.match({
		onSuccess: () => ScheduledPageMessage.SettledScheduledWrite({ id: change.id }),
		onFailure: ({ reason }) => ScheduledPageMessage.FailedScheduledWrite({ id: change.id, reason }),
	}))))
}

export class SendScheduledNow extends Command.Service<SendScheduledNow>()("team-chat/SendScheduledNow", {
	args: { id: Schema.String, at: Schema.String }, success: ScheduledPageMessage, invalidates: () => [ScheduledTag, MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (send) => chat.sendScheduled(send).pipe(Effect.match({
		onSuccess: () => ScheduledPageMessage.SettledScheduledWrite({ id: send.id }),
		onFailure: ({ reason }) => ScheduledPageMessage.FailedScheduledWrite({ id: send.id, reason }),
	}))))
}

export class CancelScheduled extends Command.Service<CancelScheduled>()("team-chat/CancelScheduled", {
	args: { id: Schema.String }, invalidates: () => [ScheduledTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ id }) => chat.cancelScheduled(id)))
}

/** Puts a cancelled message back, as it was. */
export class RestoreScheduled extends Command.Service<RestoreScheduled>()("team-chat/RestoreScheduled", {
	args: { id: Schema.String, conversation: Schema.String, parent: Schema.NullOr(Schema.String), body: Schema.String, at: Schema.String },
	invalidates: () => [ScheduledTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (message) => Effect.ignore(chat.schedule(message))))
}

const Waiting = Schema.Struct({ id: Schema.String, conversation: Schema.String, parent: Schema.NullOr(Schema.String), body: Schema.String, at: Schema.String })

const ScheduledPageModel = Schema.Struct({
	editing: Schema.NullOr(Schema.Struct({ id: Schema.String, body: Schema.String, when: Schema.String, tried: Schema.Boolean })),
	/** sent or cancelled here, hidden until the list catches up */
	gone: Schema.Array(Schema.String),
	/** the last cancel, for Undo */
	cancelled: Schema.NullOr(Waiting),
	error: Schema.NullOr(Schema.String),
})

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, minHeight: density.header, boxSizing: "border-box", paddingInline: space.xl, paddingBlock: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	count: { color: color.faint, fontSize: font.meta, fontVariantNumeric: "tabular-nums" },
	list: { display: "flex", flexDirection: "column", gap: 1, margin: 0, paddingInline: space.md, paddingBlock: space.sm, listStyle: "none" },
	item: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: space.sm, paddingInline: space.md, paddingBlock: space.md,
		borderRadius: corner.control, backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } }, transitionProperty: "background-color", transitionDuration: { default: motion.hover, "@media (hover: hover) and (pointer: fine)": { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease,
	},
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.muted },
	where: { color: color.fg, fontWeight: weight.semibold, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	when: { display: "inline-flex", alignItems: "center", gap: space.xs, paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.selected, color: color.fg, fontVariantNumeric: "tabular-nums" },
	body: { gridColumnStart: "1", gridColumnEnd: "-1", fontSize: font.sm, minWidth: 0, overflowWrap: "anywhere" },
	// on a phone the actions go under the message, so the where and when keep one line
	actions: {
		display: "flex", gap: space.xs, alignItems: "center", flexShrink: 0,
		gridColumnStart: { default: null, "@container (max-width: 639px)": "1" }, gridColumnEnd: { default: null, "@container (max-width: 639px)": "-1" },
		gridRowStart: { default: null, "@container (max-width: 639px)": "3" },
	},
	note: { display: "flex", alignItems: "center", gap: space.md, margin: space.lg, padding: space.md, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm },
	error: { margin: 0, paddingInline: space.xl, paddingBlock: space.sm, color: color.danger, fontSize: font.sm },
	empty: { padding: space.xl },
})

const labelOf = (c: Conversation | undefined, id: string) => c === undefined ? id : c.kind === "public" || c.kind === "private" ? `#${c.name}` : c.name

export const ScheduledPageNoDeps = Html.component({
	name: "ScheduledPage",
	props: Schema.Struct({ now: Schema.String, conversations: Schema.Array(Conversation) }),
	model: ScheduledPageModel,
	message: ScheduledPageMessage,
	reads: { locale: localeSource },
	queries: { scheduled: { query: GetScheduled, args: () => ({}) } },
	restore: (model) => ({ ...model, editing: null, error: null }),
}).make({
	init: () => ({ editing: null, gone: [], cancelled: null, error: null }),
	update: {
		ClickedEdit: ($, { id }) => {
			const found = AsyncResult.getOrElse($.queries.scheduled, () => []).find((x) => x.id === id)
			return found === undefined ? $.model : $.evolve({ editing: { id, body: found.body, when: toLocalInput(found.at), tried: false }, error: null })
		},
		UpdatedEditBody: ($, { value }) => $.evolve({ editing: (e) => (e === null ? null : { ...e, body: value }) }),
		UpdatedEditWhen: ($, { value }) => $.evolve({ editing: (e) => (e === null ? null : { ...e, when: value }) }),
		ClosedEdit: ($) => $.evolve({ editing: null }),
		ClickedSaveEdit: ($) => {
			const e = $.model.editing
			if (e === null) return $.model
			const at = fromLocalInput(e.when)
			if (timeProblem(at, $.props.now) !== null || e.body.trim() === "") return $.evolve({ editing: { ...e, tried: true } })
			return $.evolve({ editing: null }).run(RescheduleMessage.make({ id: e.id, body: e.body, at: at! }))
		},
		ClickedSendNow: ($, { id }) => $.evolve({ gone: (all) => [...all, id], error: null }).run(SendScheduledNow.make({ id, at: $.props.now })),
		ClickedCancelMessage: ($, { id }) => {
			const found = AsyncResult.getOrElse($.queries.scheduled, () => []).find((x) => x.id === id)
			return found === undefined ? $.model : $.evolve({ gone: (all) => [...all, id], cancelled: found }).run(CancelScheduled.make({ id }))
		},
		ClickedUndoCancel: ($) => {
			const back = $.model.cancelled
			return back === null ? $.model : $.evolve({ cancelled: null, gone: (all) => all.filter((x) => x !== back.id) }).run(RestoreScheduled.make(back))
		},
		SettledScheduledWrite: ($) => $.model,
		FailedScheduledWrite: ($, { id, reason }) => $.evolve({ gone: (all) => all.filter((x) => x !== id), error: reason }),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const result = h.queries.scheduled
		const now = h.props.now
		const all = AsyncResult.getOrElse(result, () => []).filter((x) => !model.gone.includes(x.id))
		const editing = model.editing
		const editAt = editing === null ? null : fromLocalInput(editing.when)
		const problem = editing === null || !editing.tried ? null : editing.body.trim() === "" ? "Write something, or cancel the message instead." : timeProblem(editAt, now)
		return h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.head)).children(
				h.h1.attrs(sx(styles.title)).children("Scheduled"),
				AsyncResult.isSuccess(result) && h.span.attrs(sx(styles.count)).children(all.length === 0 ? "" : `${all.length} waiting to send`),
			),
			model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
			h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.note) }).children(
				model.cancelled !== null ? ["Message cancelled.",
				Button(h, { size: "sm", emphasis: "outline" }).on("click", ScheduledPageMessage.ClickedUndoCancel()).children("Undo")] : null,
			),
			QueryView(h, result, {
				label: "Loading scheduled messages",
				fill: true,
				loading: () => h.div.attrs(sx(styles.empty)).children(SkeletonList(h, { label: "Loading scheduled messages", shape: "rows", count: 3 })),
				isEmpty: () => all.length === 0,
				empty: () => h.div.attrs(sx(styles.empty)).children(EmptyState(h, { headingLevel: 2, art: "drafts", title: "Nothing scheduled", hint: "Write a message, then use the arrow beside Send to pick a time." })),
				copy: { Unreachable: "Couldn’t load your scheduled messages." },
				retry: ScheduledPageMessage.ClickedRetry(),
				ready: () => h.ul.attrs({ "aria-label": "Scheduled messages", ...sx(styles.list) }).children(...all.map((x) => {
					const c = h.props.conversations.find((c) => c.id === x.conversation)
					const where = labelOf(c, x.conversation)
					return h.li.key(x.id).attrs(sx(styles.item)).children(
						h.div.attrs(sx(styles.meta)).children(
							h.a.attrs({ href: conversationHref(x.conversation), ...sx(styles.where) }).children(x.parent === null ? where : `Thread in ${where}`),
							h.span.attrs({ title: formatTime(x.at, { locale: localeOf(h, undefined) ?? "en-US" }, { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }), ...sx(styles.when) }).children(whenLabel(x.at, now, localeOf(h, undefined) ?? "en-US")),
						),
						h.div.attrs(sx(styles.actions)).children(
							Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Edit the message to ${where}` }).on("click", ScheduledPageMessage.ClickedEdit({ id: x.id })).children("Edit"),
							Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Send the message to ${where} now` }).on("click", ScheduledPageMessage.ClickedSendNow({ id: x.id })).children("Send now"),
							RowMenu(h, { key: `menu-${x.id}`, label: `More for the message to ${where}`, items: [{ value: "cancel", label: "Don’t send", tone: "danger" }], picked: () => ScheduledPageMessage.ClickedCancelMessage({ id: x.id }) }),
						),
						h.div.attrs(sx(styles.body)).children(Prose(h, x.body)),
					)
				})),
			}),
			ScheduleDialog(h, {
				key: "edit-scheduled",
				open: editing !== null,
				title: "Edit scheduled message",
				description: "Change what it says or when it goes out.",
				body: editing?.body ?? "",
				when: editing?.when ?? "",
				min: toLocalInput(now),
				error: problem,
				confirm: "Save",
				onBody: (value) => ScheduledPageMessage.UpdatedEditBody({ value }),
				onWhen: (value) => ScheduledPageMessage.UpdatedEditWhen({ value }),
				onConfirm: ScheduledPageMessage.ClickedSaveEdit(),
				onClose: ScheduledPageMessage.ClosedEdit(),
			}),
		)
	},
})

export const ScheduledPage = ScheduledPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetScheduled.layer, RescheduleMessage.layer, SendScheduledNow.layer, CancelScheduled.layer, RestoreScheduled.layer).pipe(Layer.provide(ChatLive)),
))
