import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { ApiEntry, ApiRow, ApiStyleGroup } from "../../scripts/api-reference.ts"
import { api } from "./generated/api.ts"
import { InstallBlock } from "./Install.ts"

// The reference half of a component page: how to install the item, then the API of everything it
// exports, generated from the source (scripts/api-reference.ts). Loaded with the page, in its own
// chunk, so other pages don't carry every item's API.

/** Inline code in a description: `RequestedCreate` becomes <code>. */
const Prose = <M>(h: Html.H<M>, text: string): View.Content<M> =>
	h.span.children(text.split(/(`[^`]+`)/u).map((part) => (part.startsWith("`") && part.endsWith("`") ? h.code.children(part.slice(1, -1)) : part)))

const Table = <M>(h: Html.H<M>, caption: string, head: ReadonlyArray<string>, rows: ReadonlyArray<View.Content<M>>, kind = "props"): View.Content<M> =>
	h.div.attr("class", "table-scroll").children(
		h.table.attr("class", `api-table api-table--${kind}`).children(
			h.caption.attr("class", "visually-hidden").children(caption),
			h.thead.children(h.tr.children(head.map((cell) => h.th.key(cell).attr("scope", "col").children(cell)))),
			h.tbody.children(rows),
		),
	)

/** A cell that names its column, so a phone can show each row as a labeled card. */
const Cell = <M>(h: Html.H<M>, label: string) => h.td.attr("data-label", label)

const PropRows = <M>(h: Html.H<M>, rows: ReadonlyArray<ApiRow>, defaults: boolean) =>
	rows.map((row) =>
		h.tr.key(row.name).children(
			Cell(h, "Name").children(h.code.attr("class", "api-name").children(row.name), row.required ? h.span.attr("class", "api-required").children("required") : null),
			Cell(h, "Type").children(h.code.attr("class", "type-chip").children(row.type)),
			defaults ? Cell(h, "Default").attrs({ "data-empty": row.default === null ? "" : undefined }).children(row.default === null ? h.span.attr("class", "api-none").children("—") : h.code.attr("class", "type-chip type-chip--plain").children(row.default)) : null,
			Cell(h, "Description").attrs({ "data-empty": row.description === "" ? "" : undefined }).children(row.description === "" ? h.span.attr("class", "api-none").children("—") : Prose(h, row.description)),
		),
	)

const Entry = <M>(h: Html.H<M>, entry: ApiEntry, single: boolean): View.Content<M> => {
	// A Default column with nothing in it is noise: show it only when some prop has a default.
	const defaults = entry.props.some((row) => row.default !== null)
	return h.div.key(entry.name).attr("class", "api-entry").children(
		single ? null : h.h3.attrs({ id: `api-${entry.name.toLowerCase()}` }).children(entry.name, h.span.attr("class", "api-kind").children(entry.kind === "component" ? "Component" : entry.kind === "type" ? "Type" : "View function")),
		...(entry.props.length === 0 ? [] : [
			h.h4.children(entry.kind === "component" ? "Props" : entry.kind === "type" ? "Fields" : "Options"),
			Table(h, `${entry.name} ${entry.kind === "component" ? "props" : entry.kind === "type" ? "fields" : "options"}`, defaults ? ["Name", "Type", "Default", "Description"] : ["Name", "Type", "Description"], PropRows(h, entry.props, defaults), defaults ? "props" : "props api-table--no-default"),
		]),
		...(entry.events.length === 0 ? [] : [
			h.h4.children("Events"),
			Table(h, `${entry.name} events`, ["Event", "Payload", "Description"], entry.events.map((row) =>
				h.tr.key(row.name).children(
					Cell(h, "Event").children(h.code.attr("class", "api-name").children(row.name)),
					Cell(h, "Payload").children(h.code.attr("class", "type-chip").children(row.type)),
					Cell(h, "Description").attrs({ "data-empty": row.description === "" ? "" : undefined }).children(row.description === "" ? h.span.attr("class", "api-none").children("—") : Prose(h, row.description)),
				)), "events"),
		]),
		...(entry.slots.length === 0 ? [] : [
			h.h4.children("Slots"),
			h.p.attr("class", "api-slots").children(entry.slots.map((slot, i) => h.span.key(slot).children(i === 0 ? "" : ", ", h.code.children(slot)))),
		]),
		...(entry.agent.length === 0 ? [] : [
			h.h4.children("Agent actions"),
			Table(h, `What agents can do with ${entry.name}`, ["Action", "Description"], entry.agent.map((action) =>
				h.tr.key(action.name).children(
					Cell(h, "Action").children(h.code.attr("class", "api-name").children(action.name), action.consequential ? h.span.attr("class", "api-required").children("asks first") : null),
					Cell(h, "Description").attrs({ "data-empty": action.description === "" ? "" : undefined }).children(action.description === "" ? h.span.attr("class", "api-none").children("—") : Prose(h, action.description)),
				)), "actions"),
		]),
	)
}

/** The var groups a caller may theme around the piece, each with its vars and defaults. */
const Styling = <M>(h: Html.H<M>, groups: ReadonlyArray<ApiStyleGroup>): View.Content<M> =>
	h.div.attr("class", "api-entry").children(
		h.h3.attrs({ id: "api-styling" }).children("Styling"),
		groups.map((group) =>
			h.div.key(group.name).children(
				h.h4.children(h.code.children(group.name)),
				group.description === "" ? null : h.p.children(Prose(h, group.description)),
				Table(h, `${group.name} variables`, ["Variable", "Default", "Description"], group.vars.map((v) =>
					h.tr.key(v.name).children(
						Cell(h, "Variable").children(h.code.attr("class", "api-name").children(v.name)),
						Cell(h, "Default").children(h.code.attr("class", "type-chip type-chip--plain").children(v.default)),
						Cell(h, "Description").attrs({ "data-empty": v.description === "" ? "" : undefined }).children(v.description === "" ? h.span.attr("class", "api-none").children("—") : Prose(h, v.description)),
					))),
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
		const item = Object.hasOwn(api, slug) ? api[slug] : undefined
		if (part === "install") {
			return h.section.attrs({ id: "installation", class: "doc-section" }).children(
				h.h2.children("Installation"),
				InstallBlock(h, { key: slug, props: { item: slug, files: item?.files ?? [], dependencies: item?.dependencies ?? [] } }),
			)
		}
		// the page asks for this part only when the item has an API to list (`documented`)
		const entries = item?.entries ?? []
		return h.section.attrs({ id: "api", class: "doc-section" }).children(
			h.h2.children("API reference"),
			entries.map((entry) => Entry(h, entry, entries.length === 1)),
			item !== undefined && item.styling.length > 0 && Styling(h, item.styling),
		)
	},
})

