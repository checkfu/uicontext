import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { ApiEntry, ApiRow, ApiStyleGroup } from "../../scripts/api-reference.ts"
import { api as reference } from "./generated/api.ts"
import { InstallBlock } from "./Install.ts"
import { prose, spans } from "./prose.ts"
import { sx, visuallyHidden } from "../../src/Sx.ts"
import type { Style } from "../../src/Sx.ts"
import { api, scrollRegion, table } from "./table.ts"

// The reference half of a component page: the item's install line, and the API of everything it
// exports, generated from the source (scripts/api-reference.ts). Loaded with the page, in its own
// chunk, so other pages don't carry every item's API.

/** A description, with `RequestedCreate` as code; boxed in a table cell. */
const Prose = <M>(h: Html.H<M>, text: string, boxed = true): View.Content<M> => h.span.children(spans(h, text, !boxed))

/** `wide` widens a column to 30% of the table. */
const Table = <M>(h: Html.H<M>, caption: string, head: ReadonlyArray<string>, rows: ReadonlyArray<View.Content<M>>, wide?: number): View.Content<M> =>
	h.div.attrs(scrollRegion(caption)).children(
		h.table.attrs(sx(table.root)).children(
			h.caption.attrs(sx(visuallyHidden)).children(caption),
			h.thead.attrs(sx(table.head)).children(h.tr.children(head.map((cell, i) => h.th.key(cell).attrs({ scope: "col", ...sx(table.th, i === wide && table.wide) }).children(cell)))),
			h.tbody.children(rows),
		),
	)

// keyed by place too: a union's variants can each name the same field
const Row = <M>(h: Html.H<M>, key: string) => h.tr.key(key).attrs(sx(table.row))

/** A cell that names its column, so a phone can show each row as a labeled card; one empty drops there. */
const Cell = <M>(h: Html.H<M>, label: string, options: { readonly empty?: boolean; readonly style?: Style } = {}) =>
	h.td.attrs({
		"data-label": label,
		...sx(table.td, options.empty === true && table.empty, label === "Default" && table.defaultLabel, options.style),
	})

const None = <M>(h: Html.H<M>) => h.span.attrs(sx(api.none)).children("—")
const Name = <M>(h: Html.H<M>, name: string) => h.code.attrs(sx(api.name)).children(name)
const Type = <M>(h: Html.H<M>, type: string, plain = false) => h.code.attrs(sx(api.type, plain && api.plain)).children(type)
const Flag = <M>(h: Html.H<M>, text: string) => h.span.attrs(sx(api.required)).children(text)

const PropRows = <M>(h: Html.H<M>, rows: ReadonlyArray<ApiRow>, defaults: boolean) =>
	rows.map((row, i) =>
		Row(h, `${row.name}:${i}`).children(
			Cell(h, "Name", { style: table.nowrap }).children(Name(h, row.name), row.required ? Flag(h, "required") : null),
			Cell(h, "Type", { style: table.wide }).children(Type(h, row.type)),
			defaults ? Cell(h, "Default", { empty: row.default === null, style: table.nowrap }).children(row.default === null ? None(h) : Type(h, row.default, true)) : null,
			Cell(h, "Description", { empty: row.description === "" }).children(row.description === "" ? None(h) : Prose(h, row.description)),
		),
	)

const Entry = <M>(h: Html.H<M>, entry: ApiEntry, single: boolean): View.Content<M> => {
	// A Default column with nothing in it is noise: show it only when some prop has a default.
	const defaults = entry.props.some((row) => row.default !== null)
	return h.div.key(entry.name).attrs(sx(api.entry)).children(
		single ? null : h.h3.attrs({ id: `api-${entry.name.toLowerCase()}`, ...sx(api.title) }).children(entry.name, h.span.attrs(sx(api.kind)).children(entry.kind === "component" ? "Component" : entry.kind === "type" ? "Type" : "View function")),
		...(entry.props.length === 0 ? [] : [
			h.h4.attrs(sx(api.subtitle)).children(entry.kind === "component" ? "Props" : entry.kind === "type" ? "Fields" : "Options"),
			Table(h, `${entry.name} ${entry.kind === "component" ? "props" : entry.kind === "type" ? "fields" : "options"}`, defaults ? ["Name", "Type", "Default", "Description"] : ["Name", "Type", "Description"], PropRows(h, entry.props, defaults), 1),
		]),
		...(entry.events.length === 0 ? [] : [
			h.h4.attrs(sx(api.subtitle)).children("Events"),
			Table(h, `${entry.name} events`, ["Event", "Payload", "Description"], entry.events.map((row, i) =>
				Row(h, `${row.name}:${i}`).children(
					Cell(h, "Event", { style: table.nowrap }).children(Name(h, row.name)),
					Cell(h, "Payload").children(Type(h, row.type)),
					Cell(h, "Description", { empty: row.description === "" }).children(row.description === "" ? None(h) : Prose(h, row.description)),
				))),
		]),
		...(entry.slots.length === 0 ? [] : [
			h.h4.attrs(sx(api.subtitle)).children("Slots"),
			h.p.children(entry.slots.map((slot, i) => h.span.key(slot).children(i === 0 ? "" : ", ", h.code.attrs(sx(api.slot)).children(slot)))),
		]),
		...(entry.agent.length === 0 ? [] : [
			h.h4.attrs(sx(api.subtitle)).children("Agent actions"),
			Table(h, `What agents can do with ${entry.name}`, ["Action", "Description"], entry.agent.map((action, i) =>
				Row(h, `${action.name}:${i}`).children(
					Cell(h, "Action", { style: [table.nowrap, table.wide] }).children(Name(h, action.name), action.consequential ? Flag(h, "asks first") : null),
					Cell(h, "Description", { empty: action.description === "" }).children(action.description === "" ? None(h) : Prose(h, action.description)),
				))),
		]),
	)
}

/** The var groups a caller may theme around the piece, each with its vars and defaults. */
const Styling = <M>(h: Html.H<M>, groups: ReadonlyArray<ApiStyleGroup>): View.Content<M> =>
	h.div.attrs(sx(api.entry)).children(
		h.h3.attrs({ id: "api-styling", ...sx(api.title) }).children("Styling"),
		groups.map((group) =>
			h.div.key(group.name).children(
				h.h4.children(h.code.children(group.name)),
				group.description === "" ? null : h.p.children(Prose(h, group.description, false)),
				Table(h, `${group.name} variables`, ["Variable", "Default", "Description"], group.vars.map((v, i) =>
					Row(h, `${v.name}:${i}`).children(
						Cell(h, "Variable", { style: table.nowrap }).children(Name(h, v.name)),
						Cell(h, "Default", { style: table.wide }).children(Type(h, v.default, true)),
						Cell(h, "Description", { empty: v.description === "", style: table.nowrap }).children(v.description === "" ? None(h) : Prose(h, v.description)),
					)), 1),
			)),
	)

export const ComponentReference = Html.component({
	name: "ComponentReference",
	props: Schema.Struct({
		slug: Schema.String,
		/** the page's Installation section, or its API reference */
		part: Schema.Literals(["install", "api"]),
	}),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => {
		const { slug, part } = h.props
		const item = Object.hasOwn(reference, slug) ? reference[slug] : undefined
		if (part === "install") return InstallBlock(h, { key: slug, props: { item: slug } })
		// the page asks for this part only when the item has an API to list (`documented`)
		const entries = item?.entries ?? []
		return h.section.attrs({ id: "api", ...sx(prose.section) }).children(
			h.h2.attrs(sx(prose.sectionTitle)).children("API reference"),
			entries.map((entry) => Entry(h, entry, entries.length === 1)),
			item !== undefined && item.styling.length > 0 && Styling(h, item.styling),
		)
	},
})

