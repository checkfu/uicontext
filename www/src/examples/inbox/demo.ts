import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Inbox, InboxItem } from "../../../../src/Inbox.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner } from "../../../../src/tokens.stylex.ts"
import { now, requests, snoozeChoices } from "./requests.ts"

const styles = stylex.create({
	frame: {
		display: "flex",
		flexDirection: "column",
		inlineSize: "min(100%, 40rem)",
		blockSize: 440,
		overflow: "hidden",
		borderRadius: corner.card,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
})

/** The last change, kept with the row it took away, so Undo can put it back where it was. */
const Undo = Schema.Struct({ id: Schema.String, text: Schema.String, item: InboxItem, index: Schema.Number })

const Message = UiSchema.TaggedEnum({
	OpenedRequest: { item: Schema.String },
	ReadRequests: { items: Schema.Array(Schema.String), read: Schema.Boolean },
	DoneRequest: { item: Schema.String },
	SnoozedRequest: { item: Schema.String, until: Schema.NullOr(Schema.String) },
	AnsweredRequest: { item: Schema.String, action: Schema.String },
	UndidChange: { id: Schema.String },
	CompletedUndoWindow: { id: Schema.String },
})

// the undo bar stays for six seconds, then the change is final
const WaitBeforeClosingUndo = Command.make("Example.WaitBeforeClosingUndo", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sleep("6 seconds").pipe(Effect.as(Message.CompletedUndoWindow({ id }))),
)

export const TriageInbox = Html.component({
	name: "TriageInbox",
	model: Schema.Struct({
		items: Schema.Array(InboxItem),
		current: Schema.NullOr(Schema.String),
		undo: Schema.NullOr(Undo),
		changes: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({ items: requests, current: null, undo: null, changes: 0 }),
	update: {
		OpenedRequest: ($, { item }) =>
			$.evolve({ current: item, items: (all) => all.map((i) => (i.id === item ? { ...i, read: true } : i)) }),
		ReadRequests: ($, { items: ids, read }) =>
			$.evolve({ items: (all) => all.map((i) => (ids.includes(i.id) ? { ...i, read } : i)) }),
		// done leaves the list at once; Undo puts it back in its place
		DoneRequest: ($, { item }) => {
			const index = $.model.items.findIndex((i) => i.id === item)
			const found = $.model.items[index]
			if (found === undefined) return $.model
			const id = `change-${$.model.changes + 1}`
			return $.evolve({
				items: (all) => all.filter((i) => i.id !== item),
				undo: { id, text: `Done: ${found.title}`, item: found, index },
				changes: (n) => n + 1,
			}).run(WaitBeforeClosingUndo.make({ id }))
		},
		SnoozedRequest: ($, { item, until }) =>
			$.evolve({
				items: (all) =>
					all.map((i) => {
						if (i.id !== item) return i
						const { snoozedUntil: _, ...rest } = i
						return until === null ? rest : { ...rest, snoozedUntil: until }
					}),
			}),
		// the app records the answer; the row says so and greys out
		AnsweredRequest: ($, { item, action }) =>
			$.evolve({
				items: (all) =>
					all.map((i) =>
						i.id === item
							? { ...i, read: true, closed: `You answered: ${i.actions?.find((a) => a.id === action)?.label ?? action}` }
							: i,
					),
			}),
		UndidChange: ($, { id }) => {
			const undo = $.model.undo
			if (undo === null || undo.id !== id) return $.model
			return $.evolve({
				items: (all) => [...all.slice(0, undo.index), undo.item, ...all.slice(undo.index)],
				undo: null,
			})
		},
		CompletedUndoWindow: ($, { id }) => ($.model.undo?.id === id ? $.evolve({ undo: null }) : $.model),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			Inbox(h, {
				props: {
					label: "Inbox",
					agentId: "inbox-triage",
					preview: "two-lines",
					items: model.items,
					current: model.current,
					now,
					timeZone: "UTC",
					snoozeChoices,
					arrange: true,
					undo: model.undo === null ? null : { id: model.undo.id, text: model.undo.text },
				},
				onEmit: {
					RequestedOpen: ({ item }) => Message.OpenedRequest({ item }),
					RequestedRead: (e) => Message.ReadRequests(e),
					RequestedDone: ({ item }) => Message.DoneRequest({ item }),
					RequestedSnooze: (e) => Message.SnoozedRequest(e),
					RequestedAction: (e) => Message.AnsweredRequest(e),
					RequestedUndo: ({ id }) => Message.UndidChange({ id }),
				},
			}),
		),
})

export const example = {
	title: "Triage",
	description:
		"Arrows or j and k move, Enter opens, e marks done, u toggles read, s snoozes and z undoes. Agents waiting on you carry their answers on the row. Display puts the oldest or the unread on top.",
}
