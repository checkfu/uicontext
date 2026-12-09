import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import type { SuggestProps } from "../../Suggest.core.ts"
import { formatCount } from "../../domain/Format.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { columnLabel, columnOf, FillColumn, fillColumnLabel, fillColumns, type FillProposal, ListFill, ListItem } from "./domain/ChannelTools.ts"
import { ApplyFill, DiscardFill, FillList, OpenFill, ReadFill, SkipFill } from "./queries/ChannelAi.ts"

// Fill a list column with AI, for the browser and the phone: pick the column, and the AI reads what
// people said and proposes a value per item, each with the message it rests on. The reader applies
// one, skips one, or applies them all; each apply sets that one column of that one item. A fill left
// open comes back with the list. The hosts draw it: ./components/ListFill.ts and ./native/ListFill.ts.

export const ListFillMessage = UiSchema.TaggedEnum({
	/** the browser's menu: a column picked asks at once */
	PickedColumn: { value: Schema.String },
	/** the phone's sheet: pick a column, then ask */
	ChangedColumn: { value: Schema.String },
	PressedFill: {},
	Opened: { fill: Schema.NullOr(ListFill) },
	Asked: { fill: ListFill },
	Read: { fill: ListFill },
	Refused: { reason: Schema.String },
	PressedApply: { item: Schema.String },
	PressedApplyAll: {},
	PressedSkip: { item: Schema.String },
	Settled: { fill: ListFill, applied: Schema.Boolean },
	PressedDiscard: {},
	Discarded: {},
	/** a phone's sheet opened or put away */
	ToggledSheet: { open: Schema.Boolean },
})
export type ListFillMessage = typeof ListFillMessage.Type

export const ListFillEvents = UiSchema.TaggedEnum({
	/** proposals went on the list: show the saved one */
	ChangedList: {},
})

const ListFillDefinition = Component.define({
	name: "ListFill",
	props: Schema.Struct({
		conversation: Schema.String,
		/** the list's items as it shows them: titles, and the values a proposal replaces */
		items: Schema.Array(ListItem),
		/** who can own an item */
		people: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
	}),
	model: Schema.Struct({
		column: FillColumn,
		fill: Schema.NullOr(ListFill),
		/** an ask, an apply, a skip or a discard is on its way */
		busy: Schema.Boolean,
		problem: Schema.NullOr(Schema.String),
		/** on a phone: the sheet is open */
		open: Schema.Boolean,
	}),
	message: ListFillMessage,
	events: ListFillEvents,
	reads: { locale: localeSource, theme: themeSource },
})

const read = (id: string) => ReadFill.make({ id }).pipe(Command.match({
	onSuccess: (fill) => ListFillMessage.Read({ fill }),
	onFailure: ({ reason }) => ListFillMessage.Refused({ reason }),
}))
const settled = (applied: boolean) => Command.match({
	onSuccess: (fill: ListFill) => ListFillMessage.Settled({ fill, applied }),
	onFailure: ({ reason }: { readonly reason: string }) => ListFillMessage.Refused({ reason }),
})
const columnFrom = (value: string) => fillColumns.find((c) => c === value)
/** A fill still to settle: reading, or proposals waiting. */
export const fillOpen = (fill: ListFill | null) => fill !== null && (fill.status === "reading" || fill.status === "ready")

/** The fill with no view; the browser and the phone finish it with their own. */
export const ListFillLogic = ListFillDefinition.logic({
	init: ($) => $.set({ column: "status", fill: null, busy: false, problem: null, open: false })
		.run(OpenFill.make({ conversation: $.props.conversation }).pipe(Command.match({ onSuccess: (fill) => ListFillMessage.Opened({ fill }), onFailure: () => ListFillMessage.Opened({ fill: null }) }))),
	update: ($, message) => {
		const ask = (column: FillColumn) => $.evolve({ column, fill: null, busy: true, problem: null, open: true })
			.run(FillList.make({ conversation: $.props.conversation, column }).pipe(Command.match({ onSuccess: (fill) => ListFillMessage.Asked({ fill }), onFailure: ({ reason }) => ListFillMessage.Refused({ reason }) })))
		const fill = $.model.fill
		switch (message._tag) {
			case "PickedColumn": {
				const column = columnFrom(message.value)
				return column === undefined || $.model.busy ? $.model : ask(column)
			}
			case "ChangedColumn": {
				const column = columnFrom(message.value)
				return column === undefined || fillOpen(fill) ? $.model : $.evolve({ column, fill: null, problem: null })
			}
			case "PressedFill": return $.model.busy || fillOpen(fill) ? $.model : ask($.model.column)
			case "Opened": return message.fill === null || fill !== null ? $.model
				: $.evolve({ fill: message.fill, column: message.fill.column }).run(read(message.fill.id))
			case "Asked": return $.evolve({ fill: message.fill, busy: false }).run(read(message.fill.id))
			case "Read": {
				// a look at a fill the reader has since left changes nothing
				if (fill?.id !== message.fill.id) return $.model
				const next = $.evolve({ fill: message.fill })
				return message.fill.status === "reading" ? next.run(read(message.fill.id)) : next
			}
			case "Refused": return $.evolve({ busy: false, problem: message.reason })
			case "PressedApply": case "PressedSkip": {
				if (fill === null || fill.status !== "ready" || $.model.busy || !fill.proposals.some((p) => p.item === message.item && p.status === "pending")) return $.model
				const command = message._tag === "PressedApply" ? ApplyFill.make({ id: fill.id, items: [message.item] }).pipe(settled(true)) : SkipFill.make({ id: fill.id, item: message.item }).pipe(settled(false))
				return $.evolve({ busy: true, problem: null }).run(command)
			}
			case "PressedApplyAll": return fill === null || fill.status !== "ready" || $.model.busy ? $.model
				: $.evolve({ busy: true, problem: null }).run(ApplyFill.make({ id: fill.id, items: null }).pipe(settled(true)))
			case "Settled": {
				const next = $.evolve({ fill: message.fill, busy: false })
				return message.applied ? next.emit(ListFillEvents.ChangedList()) : next
			}
			case "PressedDiscard": return fill === null ? $.evolve({ problem: null }) : $.model.busy ? $.model
				: $.evolve({ busy: true, problem: null }).run(DiscardFill.make({ id: fill.id }).pipe(Command.match({ onSuccess: () => ListFillMessage.Discarded(), onFailure: ({ reason }) => ListFillMessage.Refused({ reason }) })))
			case "Discarded": return $.evolve({ fill: null, busy: false, open: false })
			// a fill that's done closes with its sheet; one still waiting stays to come back to
			case "ToggledSheet": return message.open ? $.evolve({ open: true }) : $.evolve({ open: false, problem: null, fill: fillOpen(fill) ? fill : null })
		}
	},
})

/** What the kit's suggestion chip shows for one proposal. */
export const proposalProps = (column: FillColumn, proposal: FillProposal, nameOf: (id: string) => string | null): SuggestProps => {
	const cite = proposal.cites[0]
	return {
		id: proposal.item,
		field: fillColumnLabel[column],
		value: { value: proposal.value, label: columnLabel(column, proposal.value, nameOf) },
		status: proposal.status === "applied" ? "accepted" : proposal.status === "skipped" ? "dismissed" : "pending",
		...(cite === undefined ? {} : { reason: `${cite.who}: “${cite.text}”` }),
		source: "AI",
		acceptLabel: "Apply",
		dismissLabel: "Skip",
	}
}

/** One proposal's row: the item, its value now, and the value proposed. */
export const proposalRow = (column: FillColumn, proposal: FillProposal, items: ReadonlyArray<ListItem>, nameOf: (id: string) => string | null) => {
	const item = items.find((i) => i.id === proposal.item)
	return { title: item?.title ?? "Removed item", now: columnLabel(column, item === undefined ? null : columnOf(item, column), nameOf) }
}

/** What the fill says over its rows: reading, how many wait, or that there's nothing to change. */
export const fillSummary = (fill: ListFill) => {
	const label = fillColumnLabel[fill.column].toLowerCase()
	if (fill.status === "reading") return `Reading ${fill.read === 0 ? "the conversation" : formatCount(fill.read, "message")} for ${label}…`
	const waiting = fill.proposals.filter((p) => p.status === "pending").length
	if (fill.proposals.length === 0) return `Nothing people said changes the ${label} of any item.`
	if (waiting === 0) return "All settled."
	return waiting === fill.proposals.length ? `${formatCount(waiting, "change")} proposed. Only you see this until you apply.` : `${waiting} of ${formatCount(fill.proposals.length, "change")} left.`
}

export const listFillLayers = [FillList.layer, ReadFill.layer, OpenFill.layer, ApplyFill.layer, SkipFill.layer, DiscardFill.layer] as const
