import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { DirectionProvider } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { rollUp, TreeTable, type TreeTableRow } from "../../../../src/TreeTable.ts"
import { color, corner, space, stroke } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

const styles = stylex.create({
	stack: { display: "grid", gap: space.xl, inlineSize: "min(100%, 40rem)" },
	panel: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden" },
})

// a bill of materials eight levels deep with a long part name, a German compound with nowhere to
// break, a part with no cost, one that can't be picked, an assembly still loading, and 5,000 bolts
// under one assembly; then the same in Arabic, right to left
const deep = ["Vehicle", "Chassis", "Front axle", "Hub assembly", "Bearing set", "Seal kit", "Gasket", "O-ring"]
const deepIds = deep.map((_, i) => `d${i}`)

const leaves: ReadonlyArray<TreeTableRow> = [
	...deep.map((name, i) => ({ id: deepIds[i]!, parent: i === 0 ? null : deepIds[i - 1]!, cells: { name, part: `PN-${1000 + i}`, ...(i === deep.length - 1 ? { quantity: 4, cost: 0.38 } : {}) } })),
	{ id: "long", parent: "d1", cells: { name: longTitle, part: "PN-77881-REV-C-ALT", quantity: 1, cost: 1_284_600.5 } },
	{ id: "de", parent: "d1", cells: { name: germanLabel, part: "PN-2", quantity: 2, cost: 12 } },
	{ id: "none", parent: "d1", cells: { name: "x", part: null, quantity: null, cost: null } },
	{ id: "off", parent: "d1", cells: { name: "Discontinued bracket", part: "PN-0", quantity: 0, cost: 0 }, disabled: true },
	{ id: "remote", parent: null, cells: { name: "Supplier kit" }, hasChildren: true },
	{ id: "bolts", parent: null, cells: { name: "Fasteners", part: "PN-5000" } },
	...Array.from({ length: 5000 }, (_, i) => ({ id: `bolt-${i}`, parent: "bolts", cells: { name: `Bolt M8×${20 + (i % 40)} #${String(i + 1).padStart(4, "0")}`, part: `B-${i}`, quantity: 1 + (i % 12), cost: 0.12 + (i % 7) / 100 } })),
]
const rows = rollUp(leaves, ["quantity", "cost"])

const arabic = rollUp([
	{ id: "a", parent: null, cells: { name: "المركبة", part: "ق-١", quantity: null, cost: null } },
	{ id: "a/1", parent: "a", cells: { name: "الهيكل الأمامي مع مجموعة المحور الكاملة", part: "ق-٢", quantity: 2, cost: 1450 } },
	{ id: "a/2", parent: "a", cells: { name: "مسامير", part: "ق-٣", quantity: 120, cost: 36 } },
], ["quantity", "cost"])

const columns = [
	{ key: "name", label: "Part" },
	{ key: "part", label: "Part number", width: "9rem", optional: true },
	{ key: "quantity", label: "Qty", format: "number" as const, width: "5rem" },
	{ key: "cost", label: "Cost", format: "currency" as const, width: "9rem" },
]

const Message = UiSchema.TaggedEnum({
	ChangedExpanded: { which: Schema.String, expanded: Schema.Array(Schema.String) },
	ChangedSelected: { which: Schema.String, selected: Schema.Array(Schema.String) },
	OpenedPart: { id: Schema.String },
})

export const TreeTableWorstCase = Html.component({
	name: "TreeTableWorstCase",
	model: Schema.Struct({ expanded: Schema.Array(Schema.String), selected: Schema.Array(Schema.String), arExpanded: Schema.Array(Schema.String), arSelected: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ expanded: [...deepIds, "remote", "bolts"], selected: ["de"], arExpanded: ["a"], arSelected: [] }),
	update: {
		ChangedExpanded: ($, { which, expanded }) => (which === "ar" ? $.evolve({ arExpanded: expanded }) : $.evolve({ expanded })),
		ChangedSelected: ($, { which, selected }) => (which === "ar" ? $.evolve({ arSelected: selected }) : $.evolve({ selected })),
		OpenedPart: ($) => $.model,
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.stack)).children(
			h.div.attrs(sx(styles.panel)).children(
				TreeTable(h, {
					key: "bom",
					props: { label: "Bill of materials", columns, rows, expanded: model.expanded, selected: model.selected, selection: "multiple", currency: "EUR", locale: "de-DE" },
					onEmit: {
						RequestedExpanded: ({ expanded }) => Message.ChangedExpanded({ which: "bom", expanded }),
						RequestedChange: ({ selected }) => Message.ChangedSelected({ which: "bom", selected }),
						RequestedOpen: ({ id }) => Message.OpenedPart({ id }),
					},
				}),
			),
			DirectionProvider(h, { props: { direction: "rtl" }, view: () => h.div.attrs({ dir: "rtl", lang: "ar", ...sx(styles.panel) }).children(
				TreeTable(h, {
					key: "ar",
					props: { label: "قائمة المواد", columns: [{ key: "name", label: "القطعة" }, { key: "quantity", label: "الكمية", format: "number", width: "5rem" }, { key: "cost", label: "التكلفة", format: "currency", width: "8rem" }], rows: arabic, expanded: model.arExpanded, selected: model.arSelected, currency: "EGP", locale: "ar-EG" },
					onEmit: {
						RequestedExpanded: ({ expanded }) => Message.ChangedExpanded({ which: "ar", expanded }),
						RequestedChange: ({ selected }) => Message.ChangedSelected({ which: "ar", selected }),
						RequestedOpen: ({ id }) => Message.OpenedPart({ id }),
					},
				}),
			) }),
		),
})

export const example = { title: "Worst case" }
