import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { List } from "../../../src/kit/List.ts"
import { Item, Outcome, Value } from "../../../src/kit/Property.ts"
import { sx } from "../../../src/Sx.ts"
import { color, font, radius, space } from "../../../src/tokens.stylex.ts"
import { backlogFields, editedRows, sampleItems } from "./List.ts"
import { Section } from "../Section.ts"

// Peek: a short backlog where Space on a row, or the eye on a hovered row, opens the issue in a
// side sheet. j and k step through the backlog without closing it, Mod+Enter opens the issue's page,
// and Escape closes it and puts focus back on the row it came from.

const PeekSectionMessage = UiSchema.TaggedEnum({
	RequestedEditBacklog: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedOpenBacklog: { item: Schema.String },
})

const backlog: ReadonlyArray<Item> = sampleItems(8).map((item, i) => ({
	...item,
	values: {
		...item.values,
		customer: i % 2 === 0 ? [["c1", "c2", "c3", "c4"][i % 4]!] : [],
		impact: (i % 3) + 1,
	},
	...(i === 0 ? { note: "Reported by three customers this week" } : {}),
}))
const rows = editedRows(backlog)

const styles = stylex.create({
	frame: {
		height: 336,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	hint: { margin: 0, marginTop: space.md, color: color.muted, fontSize: font.sm },
})

export const PeekSection = Html.component({
	name: "PeekSection",
	model: Schema.Struct({
		edited: Schema.Record(Schema.String, Item),
		outcomes: Schema.Array(Outcome),
		opened: Schema.NullOr(Schema.String),
	}),
	message: PeekSectionMessage,
}).make({
	init: () => ({ edited: {}, outcomes: [], opened: null }),
	update: {
		// this backlog takes every edit at once
		RequestedEditBacklog: ($, { request, item, key, value }) =>
			$.evolve({
				edited: (edited) => {
					const row = edited[item] ?? backlog.find((i) => i.id === item)
					return row === undefined ? edited : { ...edited, [item]: { ...row, values: { ...row.values, [key]: value } } }
				},
				outcomes: (o) => [...o.slice(-20), { _tag: "Accepted" as const, request }],
			}),
		RequestedOpenBacklog: ($, { item }) => $.evolve({ opened: backlog.find((i) => i.id === item)?.prefix ?? item }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Peek",
			children: [
				h.div.attrs(sx(styles.frame)).children(
					List(h, {
						props: {
							label: "Peek backlog",
							agentId: "gallery-peek-backlog",
							records: rows(model.edited),
							fields: backlogFields,
							columns: [
								{ key: "priority", at: "start", compact: true },
								{ key: "status", at: "start", compact: true },
								{ key: "labels" },
								{ key: "estimate" },
								{ key: "assignee", compact: true },
							],
							shortcuts: [{ key: "s", field: "status" }],
							outcomes: model.outcomes,
						},
						onEmit: {
							RequestedEdit: (e) => PeekSectionMessage.RequestedEditBacklog(e),
							RequestedOpen: ({ item }) => PeekSectionMessage.RequestedOpenBacklog({ item }),
							RequestedAction: () => undefined,
							RequestedReorder: () => undefined,
							RequestedCreate: () => undefined,
							RequestedView: () => undefined,
							Selected: () => undefined,
						},
					}),
				),
				h.p
					.attrs({ role: "status", ...sx(styles.hint) })
					.children(
						model.opened === null
							? "Focus a row and press Space, or hover one and press the eye."
							: `Requested: open ${model.opened}`,
					),
			],
		}),
})
