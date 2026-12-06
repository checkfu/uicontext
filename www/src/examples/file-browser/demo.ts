import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FileBrowser, FileItem } from "../../../../src/FileBrowser.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 52rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

export const drive: ReadonlyArray<FileItem> = [
	{ id: "brand", name: "Brand", kind: "folder", parent: null, modified: "2026-02-11" },
	{ id: "finance", name: "Finance", kind: "folder", parent: null, modified: "2026-03-02" },
	{ id: "launch", name: "Spring launch", kind: "folder", parent: null, modified: "2026-03-04" },
	{ id: "q1", name: "Q1 close", kind: "folder", parent: "finance", modified: "2026-03-01" },
	{ id: "f1", name: "Budget 2026.xlsx", kind: "file", parent: "finance", size: 84_211, modified: "2026-01-14" },
	{ id: "f2", name: "Invoice INV-2041.pdf", kind: "file", parent: "finance", size: 212_904, modified: "2026-03-02" },
	{ id: "f3", name: "Invoice INV-2039.pdf", kind: "file", parent: "finance", size: 198_330, modified: "2026-02-27" },
	{ id: "f4", name: "Trial balance.csv", kind: "file", parent: "q1", size: 12_870, modified: "2026-03-01" },
	{ id: "f5", name: "Logo.svg", kind: "file", parent: "brand", size: 3_412, modified: "2025-11-20" },
	{ id: "f6", name: "Type specimen.pdf", kind: "file", parent: "brand", size: 1_842_330, modified: "2026-02-11" },
	{ id: "f7", name: "Hero 2.jpg", kind: "file", parent: "launch", size: 2_412_090, modified: "2026-03-04" },
	{ id: "f8", name: "Hero 10.jpg", kind: "file", parent: "launch", size: 2_870_441, modified: "2026-03-04" },
	{ id: "f9", name: "Launch plan.md", kind: "file", parent: "launch", size: 9_820, modified: "2026-03-03" },
	{ id: "f10", name: "Teaser.mp4", kind: "file", parent: "launch", size: 48_320_112, modified: "2026-03-01" },
	{ id: "f11", name: "Press kit.zip", kind: "file", parent: "launch", size: 31_004_771, modified: "2026-02-26" },
	{ id: "f12", name: "Read me first.txt", kind: "file", parent: null, size: 1_204, modified: "2025-10-02" },
]

const Message = UiSchema.TaggedEnum({
	Opened: { id: Schema.String },
	Renamed: { id: Schema.String, name: Schema.String },
	Moved: { ids: Schema.Array(Schema.String), to: Schema.NullOr(Schema.String) },
	Deleted: { ids: Schema.Array(Schema.String) },
	Created: { parent: Schema.NullOr(Schema.String) },
	Browsed: { folder: Schema.NullOr(Schema.String) },
})

const nameOf = (items: ReadonlyArray<FileItem>, id: string | null) => (id === null ? "Team drive" : items.find((i) => i.id === id)?.name ?? id)

export const TeamDrive = Html.component({
	name: "TeamDrive",
	model: Schema.Struct({ items: Schema.Array(FileItem), folder: Schema.NullOr(Schema.String), said: Schema.String, made: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ items: drive, folder: null, said: "", made: 0 }),
	update: {
		Opened: ($, { id }) => $.evolve({ said: `Opened ${nameOf($.model.items, id)}.` }),
		Renamed: ($, { id, name }) => $.evolve({ items: $.model.items.map((i) => (i.id === id ? { ...i, name } : i)), said: `Renamed to ${name}.` }),
		Moved: ($, { ids, to }) => $.evolve({ items: $.model.items.map((i) => (ids.includes(i.id) ? { ...i, parent: to } : i)), said: `Moved ${ids.length === 1 ? nameOf($.model.items, ids[0]!) : `${ids.length} items`} to ${nameOf($.model.items, to)}.` }),
		Deleted: ($, { ids }) => {
			// a folder takes what's inside it along
			const gone = new Set(ids)
			for (let grew = true; grew;) {
				grew = false
				for (const i of $.model.items) if (!gone.has(i.id) && i.parent !== null && gone.has(i.parent)) gone.add(i.id), grew = true
			}
			return $.evolve({ items: $.model.items.filter((i) => !gone.has(i.id)), folder: $.model.folder !== null && gone.has($.model.folder) ? null : $.model.folder, said: `Deleted ${ids.length === 1 ? nameOf($.model.items, ids[0]!) : `${ids.length} items`}.` })
		},
		Created: ($, { parent }) => {
			const made = $.model.made + 1
			const taken = new Set($.model.items.filter((i) => i.parent === parent).map((i) => i.name))
			let name = "New folder"
			for (let n = 2; taken.has(name); n++) name = `New folder ${n}`
			return $.evolve({ made, items: [...$.model.items, { id: `new${made}`, name, kind: "folder", parent, modified: "2026-03-04" }], said: `Made ${name}.` })
		},
		Browsed: ($, { folder }) => $.evolve({ folder, said: "" }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			FileBrowser(h, {
				key: "drive",
				props: { label: "Team drive", items: model.items, value: model.folder },
				onEmit: {
					RequestedOpen: ({ id }) => Message.Opened({ id }),
					RequestedRename: ({ id, name }) => Message.Renamed({ id, name }),
					RequestedMove: ({ ids, to }) => Message.Moved({ ids, to }),
					RequestedDelete: ({ ids }) => Message.Deleted({ ids }),
					RequestedCreateFolder: ({ parent }) => Message.Created({ parent }),
					RequestedChange: ({ value }) => Message.Browsed({ folder: value }),
				},
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "A team drive", description: "Double-click a folder to go in; the path takes you back. Drag files onto a folder, F2 renames, Shift or Ctrl selects more." }
