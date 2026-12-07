import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Glyph } from "./domain/Glyph.ts"

// What a tree is, on any host: its rows given flat, which of them show for the open folders, where
// a key moves, and what a press asks for. The browser's view is TreeView.ts, the phone's
// native/TreeView.ts.

export const TreeNode = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the folder it sits in, or null at the top */
	parent: Schema.NullOr(Schema.String),
	label: Schema.String,
	/** a mark before the label; folders and files get a folder and a page by default */
	glyph: Schema.optional(Glyph),
	/** quiet text at the end of the row: a size, a count, a status */
	meta: Schema.optional(Schema.String),
	/** has children not loaded yet: it shows a chevron, and opening it asks for them */
	hasChildren: Schema.optional(Schema.Boolean),
	disabled: Schema.optional(Schema.Boolean),
})
export type TreeNode = typeof TreeNode.Type

export const TreeViewProps = /* @__PURE__ */ Schema.Struct({
	/** What the tree holds, for screen readers: "Files", "Categories". */
	label: Schema.String,
	/** Every row, flat, in order among its siblings. */
	nodes: Schema.Array(TreeNode),
	/** The open folders. The caller keeps them and stores what `RequestedExpanded` asks for. */
	expanded: Schema.Array(Schema.String),
	/** The selected row, or null. The caller keeps it. */
	selected: Schema.NullOr(Schema.String),
	/** Draw no folder and page marks: a tree of plain words. */
	plain: Schema.optional(Schema.Boolean),
})
export type TreeViewProps = typeof TreeViewProps.Type

export const TreeViewEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The open folders asked for: store them and pass them back as `expanded`. */
	RequestedExpanded: { expanded: Schema.Array(Schema.String) },
	/** A row was picked with a click, Enter or Space. */
	RequestedSelect: { id: Schema.String },
})

/** One drawn row: the node, how deep it sits, where it is among its siblings, and its folder state. */
export interface TreeRow {
	readonly node: TreeNode
	readonly level: number
	readonly position: number
	readonly siblings: number
	/** null for a leaf */
	readonly open: boolean | null
	/** open, with children still to come */
	readonly loading: boolean
}

const childrenOf = (nodes: ReadonlyArray<TreeNode>) => {
	const index = new Map<string | null, Array<TreeNode>>()
	for (const node of nodes) {
		const list = index.get(node.parent) ?? []
		list.push(node)
		index.set(node.parent, list)
	}
	return index
}

/** The rows shown for `expanded`, in order: each open folder's children under it. */
export const visibleRows = (nodes: ReadonlyArray<TreeNode>, expanded: ReadonlyArray<string>): ReadonlyArray<TreeRow> => {
	const index = childrenOf(nodes)
	const open = new Set(expanded)
	const out: Array<TreeRow> = []
	const walk = (parent: string | null, level: number, seen: ReadonlySet<string>) => {
		const kids = index.get(parent) ?? []
		kids.forEach((node, i) => {
			// a node listed as its own ancestor would loop forever: draw it once, as a leaf
			if (seen.has(node.id)) return
			const hasKids = (index.get(node.id)?.length ?? 0) > 0
			const folder = hasKids || node.hasChildren === true
			const isOpen = folder && open.has(node.id)
			out.push({ node, level, position: i + 1, siblings: kids.length, open: folder ? isOpen : null, loading: isOpen && !hasKids })
			if (isOpen && hasKids) walk(node.id, level + 1, new Set([...seen, node.id]))
		})
	}
	walk(null, 1, new Set())
	return out
}

/**
 * Where a key moves focus, and what it asks for, from the row `id`. Left and Right are in reading
 * order: a host turns screen arrows into them with `inlineKey` first.
 */
export const treeKey = (
	rows: ReadonlyArray<TreeRow>,
	expanded: ReadonlyArray<string>,
	id: string,
	key: string,
	typed = "",
): { readonly focus?: string; readonly expanded?: ReadonlyArray<string>; readonly select?: string; readonly typed?: string } => {
	const at = rows.findIndex((r) => r.node.id === id)
	const row = rows[at]
	if (row === undefined) return {}
	const enabled = (r: TreeRow | undefined) => r !== undefined && r.node.disabled !== true
	switch (key) {
		case "ArrowDown":
			return { focus: rows.slice(at + 1).find(enabled)?.node.id ?? id }
		case "ArrowUp":
			return { focus: rows.slice(0, at).findLast(enabled)?.node.id ?? id }
		case "Home":
			return { focus: rows.find(enabled)?.node.id ?? id }
		case "End":
			return { focus: rows.findLast(enabled)?.node.id ?? id }
		case "ArrowRight":
			if (row.open === false) return { expanded: [...expanded, id] }
			if (row.open === true && rows[at + 1]?.level === row.level + 1) return { focus: rows[at + 1]!.node.id }
			return {}
		case "ArrowLeft":
			if (row.open === true) return { expanded: expanded.filter((e) => e !== id) }
			return row.node.parent === null ? {} : { focus: row.node.parent }
		case "Enter":
		case " ":
			return row.node.disabled === true ? {} : { select: id }
		case "*": {
			const closed = rows.filter((r) => r.node.parent === row.node.parent && r.open === false).map((r) => r.node.id)
			return closed.length === 0 ? {} : { expanded: [...expanded, ...closed] }
		}
		default: {
			if (key.length !== 1 || key === " ") return {}
			// typeahead: the next row that starts with what's been typed, then with this letter alone
			const after = [...rows.slice(at + 1), ...rows.slice(0, at + 1)].filter(enabled)
			const find = (prefix: string) => after.find((r) => r.node.label.toLowerCase().startsWith(prefix))
			const longer = typed + key.toLowerCase()
			const hit = find(longer) ?? find(key.toLowerCase())
			return hit === undefined ? { typed: "" } : { focus: hit.node.id, typed: find(longer) === undefined ? key.toLowerCase() : longer }
		}
	}
}

/** What a press on a row asks for: select it, and open or close it if it's a folder. */
export const pressRow = (props: TreeViewProps, id: string): ReadonlyArray<typeof TreeViewEvents.Type> => {
	const node = props.nodes.find((n) => n.id === id)
	if (node === undefined || node.disabled === true) return []
	const row = visibleRows(props.nodes, props.expanded).find((r) => r.node.id === id)
	const select = TreeViewEvents.RequestedSelect({ id })
	if (row === undefined || row.open === null) return [select]
	return [select, TreeViewEvents.RequestedExpanded({ expanded: row.open ? props.expanded.filter((e) => e !== id) : [...props.expanded, id] })]
}
