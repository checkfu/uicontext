import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../Glyph.ts"
import { Prose } from "../../../../Prose.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { Menu } from "../../../../Menu.ts"
import { sx } from "../../../../Sx.ts"
import { tint } from "../../../../tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { MessagesTag, SavedTag, WorkspaceTag } from "../../domain/Chat.ts"
import { reminderChoices, whenPhrase } from "../../domain/Schedule.ts"
import { GetSaved } from "../../queries/GetSaved.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { messageHref } from "../../routes.ts"
import { Chat, ChatLive } from "../../services/Chat.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/saved`: messages the reader saved for later. Each can get a reminder (in 20 minutes, tomorrow
// morning…), be marked done, or be unsaved. A reminder whose time has come is marked Due and sorts to
// the top. "In progress" and "Done" split the list.

export const SavedPageMessage = UiSchema.TaggedEnum({
	ClickedFilter: { filter: Schema.Literals(["open", "done"]) },
	PickedReminderMenu: { message: Schema.String, value: Schema.String },
	ClickedDone: { message: Schema.String, done: Schema.Boolean },
	ClickedUnsave: { message: Schema.String },
	ClickedRetry: {},
})

export class SetReminder extends Command.Service<SetReminder>()("team-chat/SetReminder", {
	args: { message: Schema.String, at: Schema.NullOr(Schema.String) }, invalidates: () => [SavedTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (reminder) => chat.remind(reminder)))
}

export class CompleteSaved extends Command.Service<CompleteSaved>()("team-chat/CompleteSaved", {
	args: { message: Schema.String, done: Schema.Boolean }, invalidates: () => [SavedTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (done) => chat.completeSaved(done)))
}

export class Unsave extends Command.Service<Unsave>()("team-chat/Unsave", {
	args: { message: Schema.String }, invalidates: () => [SavedTag, MessagesTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ message }) => chat.save({ message, on: false })))
}

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: density.header, boxSizing: "border-box", paddingInline: space.xl, paddingBlock: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	list: { display: "flex", flexDirection: "column", gap: 1, margin: 0, paddingInline: space.md, paddingBlock: space.sm, listStyle: "none" },
	item: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", gap: space.md, alignItems: "start", paddingInline: space.md, paddingBlock: space.md, borderRadius: corner.control, backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } }, transitionProperty: "background-color", transitionDuration: { default: motion.hover, "@media (hover: hover) and (pointer: fine)": { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease },
	check: { inlineSize: 18, blockSize: 18, marginBlockStart: space.xxs, accentColor: color.accent, cursor: "pointer" },
	main: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0 },
	meta: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.muted },
	author: { display: "inline-flex", alignItems: "center", gap: space.xs, color: color.fg, fontWeight: weight.semibold },
	where: { color: color.muted, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	reminder: { display: "inline-flex", alignItems: "center", paddingInline: space.sm, borderRadius: corner.pill, backgroundColor: color.selected, color: color.fg, fontVariantNumeric: "tabular-nums" },
	due: { backgroundColor: tint.dangerSoft, color: color.danger, fontWeight: weight.semibold },
	body: { fontSize: font.sm, overflowWrap: "anywhere" },
	doneBody: { color: color.muted, textDecorationLine: "line-through" },
	empty: { padding: space.xl },
})

export const SavedPageNoDeps = Html.component({
	name: "SavedPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({
		filter: Schema.Literals(["open", "done"]),
		/** what the reader changed here, shown before the list catches up */
		done: Schema.Array(Schema.Struct({ message: Schema.String, done: Schema.Boolean })),
		reminders: Schema.Array(Schema.Struct({ message: Schema.String, at: Schema.NullOr(Schema.String) })),
		unsaved: Schema.Array(Schema.String),
	}),
	message: SavedPageMessage,
	reads: { locale: localeSource },
	queries: { saved: { query: GetSaved, args: () => ({}) } },
}).make({
	init: () => ({ filter: "open" as const, done: [], reminders: [], unsaved: [] }),
	update: {
		ClickedFilter: ($, { filter }) => $.evolve({ filter }),
		PickedReminderMenu: ($, { message, value }) => {
			const at = value === "none" ? null : value
			return $.evolve({ reminders: (all) => [...all.filter((r) => r.message !== message), { message, at }] }).run(SetReminder.make({ message, at }))
		},
		ClickedDone: ($, { message, done }) => $.evolve({ done: (all) => [...all.filter((d) => d.message !== message), { message, done }] }).run(CompleteSaved.make({ message, done })),
		ClickedUnsave: ($, { message }) => $.evolve({ unsaved: (all) => [...all, message] }).run(Unsave.make({ message })),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const result = h.queries.saved
		const now = h.props.now
		const items = AsyncResult.getOrElse(result, () => [])
			.filter((x) => !model.unsaved.includes(x.message.id))
			.map((x) => {
				const done = model.done.find((d) => d.message === x.message.id)
				const reminder = model.reminders.find((r) => r.message === x.message.id)
				return { ...x, done: done?.done ?? x.done, remindAt: reminder === undefined ? x.remindAt : reminder.at }
			})
		const isDue = (at: string | null) => at !== null && Date.parse(at) <= Date.parse(now)
		const open = items.filter((x) => !x.done).toSorted((a, b) => Number(isDue(b.remindAt)) - Number(isDue(a.remindAt)))
		const done = items.filter((x) => x.done)
		const shown = model.filter === "open" ? open : done
		return h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.head)).children(
				h.h1.attrs(sx(styles.title)).children("Saved"),
				SegmentedControl(h, {
					label: "Show",
					size: "sm",
					value: model.filter,
					options: [{ value: "open", label: "In progress", count: open.length }, { value: "done", label: "Done", count: done.length }],
					onChange: (filter) => SavedPageMessage.ClickedFilter({ filter: filter === "done" ? "done" : "open" }),
				}),
			),
			QueryView(h, result, {
				label: "Loading saved messages",
				fill: true,
				loading: () => h.div.attrs(sx(styles.empty)).children(SkeletonList(h, { label: "Loading saved messages", shape: "rows", count: 3 })),
				isEmpty: () => shown.length === 0,
				empty: () => h.div.attrs(sx(styles.empty)).children(EmptyState(h, model.filter === "open"
					? { headingLevel: 2, title: "Nothing saved", hint: "Hover a message and choose Save for later. It waits here, with a reminder if you want one." }
					: { headingLevel: 2, title: "Nothing done yet", hint: "Tick a saved message when you’ve dealt with it." })),
				copy: { Unreachable: "Couldn’t load your saved messages." },
				retry: SavedPageMessage.ClickedRetry(),
				ready: () => h.ul.attrs({ "aria-label": model.filter === "open" ? "Saved messages" : "Done", ...sx(styles.list) }).children(...shown.map((x) => {
					const href = messageHref(x.conversation, x.message.id, x.parent ?? undefined)
					return h.li.key(x.message.id).attrs(sx(styles.item)).children(
						h.input.attrs({ type: "checkbox", "aria-label": x.done ? "Mark as not done" : "Mark as done", ...sx(styles.check) })
							.checked(x.done)
							.on("change", ({ checked }) => SavedPageMessage.ClickedDone({ message: x.message.id, done: checked })),
						h.div.attrs(sx(styles.main)).children(
							h.div.attrs(sx(styles.meta)).children(
								h.span.attrs(sx(styles.author)).children(Avatar(h, { id: x.message.actor.id, name: x.message.actor.name, agent: x.message.actor.kind !== "person" }, 18), x.message.actor.name),
								h.a.attrs({ href, ...sx(styles.where) }).children(x.parent === null ? x.where : `Thread in ${x.where}`),
								h.span.children(since(x.message.at, now, localeOf(h, undefined) ?? "en-US")),
								x.remindAt !== null && !x.done && h.span.attrs(sx(styles.reminder, isDue(x.remindAt) && styles.due)).children(isDue(x.remindAt) ? "Due" : `Remind ${whenPhrase(x.remindAt, now, localeOf(h, undefined) ?? "en-US")}`),
							),
							h.div.attrs(sx(styles.body, x.done && styles.doneBody)).children(Prose(h, x.message.body || x.message.card?.title || "")),
						),
						Menu(h, {
							key: `menu-${x.message.id}`,
							props: {
								label: "Saved message options",
								iconOnly: true,
								emphasis: "ghost",
								align: "end",
								entries: [
									{ _tag: "Label", label: "Remind me" },
									...reminderChoices(now, localeOf(h, undefined) ?? "en-US").map((c) => ({ _tag: "Item" as const, value: c.id, label: c.label })),
									...(x.remindAt === null ? [] : [{ _tag: "Item" as const, value: "none", label: "Remove the reminder" }]),
									{ _tag: "Separator" },
									{ _tag: "Item", value: "unsave", label: "Remove from saved", tone: "danger" },
								],
							},
							onEmit: only({
								RequestedPick: ({ value }) => value === "unsave" ? SavedPageMessage.ClickedUnsave({ message: x.message.id }) : SavedPageMessage.PickedReminderMenu({ message: x.message.id, value }),
							}),
						}),
					)
				})),
			}),
		)
	},
})

export const SavedPage = SavedPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetSaved.layer, SetReminder.layer, CompleteSaved.layer, Unsave.layer).pipe(Layer.provide(ChatLive)),
))
