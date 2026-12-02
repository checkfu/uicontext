import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import type { Actor } from "../../../src/domain/Actor.ts"
import { Inbox, InboxItem } from "../../../src/kit/Inbox.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"
import { statusOptions } from "./List.ts"

// K-INBOX: mentions, an agent waiting on a decision, a closed approval, and a snoozed row. The
// section applies read, done and snooze to its own items, as an app's server would.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const alan: Actor = { id: "alan", name: "Alan Turing", kind: "person" }
const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }
const glyph = (value: string) => statusOptions.find((o) => o.value === value)!.glyph

const items: ReadonlyArray<InboxItem> = [
	{
		id: "n1",
		prefix: "ENG-12",
		title: "Export to CSV drops the last row",
		summary: "Scout needs a decision: ship the fix behind a flag?",
		actor: scout,
		glyph: glyph("doing"),
		href: "#ENG-12",
		at: "2026-11-29T11:40:00Z",
		read: false,
		needsYou: true,
		actions: [
			{ id: "ship", label: "Ship it", tone: "accent" },
			{ id: "hold", label: "Not yet" },
		],
	},
	{
		id: "n2",
		prefix: "ENG-31",
		title: "Notifications arrive twice",
		summary: "Ada mentioned you: “can you take a look?”",
		actor: ada,
		glyph: glyph("todo"),
		href: "#ENG-31",
		at: "2026-11-29T10:05:00Z",
		read: false,
	},
	{
		id: "n3",
		prefix: "ENG-7",
		title: "Sign-in link expires too early",
		summary: "Alan changed the status to In Review",
		actor: alan,
		glyph: glyph("review"),
		href: "#ENG-7",
		at: "2026-11-28T16:20:00Z",
		read: true,
	},
	{
		id: "n4",
		prefix: "ENG-2",
		title: "Bulk move between teams",
		summary: "Scout asked to merge its pull request",
		actor: scout,
		glyph: glyph("done"),
		href: "#ENG-2",
		at: "2026-11-28T09:00:00Z",
		read: true,
		needsYou: true,
		closed: "Merged by Alan since",
	},
	{
		id: "n5",
		prefix: "ENG-40",
		title: "Document the webhook payloads",
		summary: "Assigned to you",
		actor: ada,
		glyph: glyph("backlog"),
		href: "#ENG-40",
		at: "2026-11-27T12:00:00Z",
		read: false,
		snoozedUntil: "2026-11-30T09:00:00Z",
	},
]

const Message = UiSchema.TaggedEnum({
	OpenedRow: { item: Schema.String },
	ReadRows: { items: Schema.Array(Schema.String), read: Schema.Boolean },
	DoneRow: { item: Schema.String },
	SnoozedRow: { item: Schema.String, until: Schema.NullOr(Schema.String) },
	AnsweredRow: { item: Schema.String, action: Schema.String },
	UndidDone: { id: Schema.String },
})

// the row last marked done, and where it was, so Undo puts it back in place
const LastDone = Schema.Struct({ item: InboxItem, index: Schema.Number })

const styles = stylex.create({
	frame: {
		width: "100%",
		maxWidth: 640,
		marginInline: "auto",
		height: 380,
		display: "flex",
		flexDirection: "column",
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
})

export const InboxSection = Html.component({
	name: "InboxSection",
	model: Schema.Struct({
		items: Schema.Array(InboxItem),
		current: Schema.NullOr(Schema.String),
		lastDone: Schema.NullOr(LastDone),
	}),
	message: Message,
}).make({
	init: () => ({ items, current: null, lastDone: null }),
	update: {
		OpenedRow: ($, { item }) =>
			$.evolve({ current: item, items: (all) => all.map((i) => (i.id === item ? { ...i, read: true } : i)) }),
		ReadRows: ($, { items: ids, read }) =>
			$.evolve({ items: (all) => all.map((i) => (ids.includes(i.id) ? { ...i, read } : i)) }),
		// the app answers; the row then says so and greys out
		AnsweredRow: ($, { item, action }) =>
			$.evolve({
				items: (all) =>
					all.map((i) =>
						i.id === item ? { ...i, read: true, closed: `You answered: ${i.actions?.find((a) => a.id === action)?.label ?? action}` } : i,
					),
			}),
		DoneRow: ($, { item }) => {
			const index = $.model.items.findIndex((i) => i.id === item)
			const row = $.model.items[index]
			return row === undefined
				? $.model
				: $.evolve({ items: (all) => all.filter((i) => i.id !== item), lastDone: { item: row, index } })
		},
		UndidDone: ($, { id }) => {
			const last = $.model.lastDone
			return last === null || last.item.id !== id
				? $.model
				: $.evolve({
						items: (all) => [...all.slice(0, last.index), last.item, ...all.slice(last.index)],
						lastDone: null,
						current: id,
					})
		},
		SnoozedRow: ($, { item, until }) =>
			$.evolve({
				items: (all) =>
					all.map((i) => {
						if (i.id !== item) return i
						const { snoozedUntil: _, ...rest } = i
						return until === null ? rest : { ...rest, snoozedUntil: until }
					}),
			}),
	},
	view: (h, model) =>
		Section(h, {
			title: "Inbox",
			children: [
				h.div.attrs(sx(styles.frame)).children(
					Inbox(h, {
						props: {
							label: "Inbox",
							agentId: "gallery-inbox",
							items: model.items,
							current: model.current,
							undo:
								model.lastDone === null
									? null
									: { id: model.lastDone.item.id, text: `Marked done: ${model.lastDone.item.title}` },
							now: "2026-11-29T12:00:00Z",
							snoozeChoices: [
								{ label: "Later today", until: "2026-11-29T17:00:00Z" },
								{ label: "Tomorrow", until: "2026-11-30T09:00:00Z" },
								{ label: "Next week", until: "2026-12-07T09:00:00Z" },
							],
						},
						onEmit: {
							RequestedOpen: ({ item }) => Message.OpenedRow({ item }),
							RequestedRead: (e) => Message.ReadRows(e),
							RequestedDone: ({ item }) => Message.DoneRow({ item }),
							RequestedSnooze: (e) => Message.SnoozedRow(e),
							RequestedAction: (e) => Message.AnsweredRow(e),
							RequestedUndo: ({ id }) => Message.UndidDone({ id }),
						},
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
