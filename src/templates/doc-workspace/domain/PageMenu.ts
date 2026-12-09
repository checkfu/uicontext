import type { MenuEntry } from "../../../Menu.core.ts"
import { ancestorsOf, type PageMove, sectionOf, type TreePage } from "../../../domain/PageTree.ts"
import type { ToastInput } from "../../../Toast.core.ts"

// What a long press on a page's link offers on a phone, wherever the link sits (the drawer, a
// mention in a page, a page inside a page): Open, Copy link, Move to, and Move to trash. The
// screens share the entries and what a pick means.

const TOP = "move:top:"

/** Where a page can go: the top of either section, then nearby pages, never inside itself. */
export const pageMoveTargets = (tree: ReadonlyArray<TreePage>, page: string): ReadonlyArray<{ readonly value: string; readonly label: string }> => {
	const byId = new Map(tree.map((p) => [p.id, p]))
	const here = byId.get(page)
	const parent = here?.parent ?? null
	const inside = (p: TreePage) => p.id === page || ancestorsOf(tree, p.id, byId).includes(page)
	const seen = new Set<string>()
	const near = [
		...tree.filter((p) => (p.parent ?? null) === parent && parent !== null),
		...tree.filter((p) => (p.parent ?? null) === null),
	].filter((p) => p.id !== parent && !p.id.startsWith("daily-") && !inside(p) && !seen.has(p.id) && (seen.add(p.id), true))
	const section = sectionOf(tree, page, byId)
	return [
		// the top of the other section, and of its own when it isn't there already
		...(parent === null && section === "workspace" ? [] : [{ value: `${TOP}workspace`, label: "Teamspace" }]),
		...(parent === null && section === "private" ? [] : [{ value: `${TOP}private`, label: "Private" }]),
		...near.slice(0, 12).map((p) => ({ value: `move:${p.id}`, label: `${p.icon === undefined ? "" : `${p.icon} `}${p.title || "Untitled"}` })),
	]
}

/** The actions on a page's link. */
export const pageMenu = (tree: ReadonlyArray<TreePage>, page: string): ReadonlyArray<MenuEntry> => [
	{ _tag: "Item", value: "open", label: "Open" },
	{ _tag: "Item", value: "copy", label: "Copy link" },
	{ _tag: "Submenu", value: "move", label: "Move to", entries: pageMoveTargets(tree, page).map((t) => ({ _tag: "Item" as const, ...t })) },
	{ _tag: "Separator" },
	{ _tag: "Item", value: "trash", label: "Move to trash", tone: "danger" },
]

/** What a pick from `pageMenu` asks for. */
export type PagePick =
	| { readonly _tag: "Open" }
	| { readonly _tag: "Copy" }
	| { readonly _tag: "Move"; readonly move: PageMove }
	| { readonly _tag: "Trash" }

/** A picked value as what it asks for; a move goes to the end of its new place. */
export const pagePick = (page: string, value: string): PagePick | undefined => {
	if (value === "open") return { _tag: "Open" }
	if (value === "copy") return { _tag: "Copy" }
	if (value === "trash") return { _tag: "Trash" }
	if (value.startsWith(TOP)) return { _tag: "Move", move: { page, parent: null, section: value.slice(TOP.length) === "private" ? "private" : "workspace", before: null } }
	if (value.startsWith("move:")) return { _tag: "Move", move: { page, parent: value.slice("move:".length), section: "workspace", before: null } }
	return undefined
}

/** The toast after a pick from `pageMenu` lands; `to` is the new parent or top-level section. */
export const pickedToast = (tree: ReadonlyArray<TreePage>, page: string, done: { readonly _tag: "Copied"; readonly copied: boolean } | { readonly _tag: "Moved"; readonly to: string } | { readonly _tag: "Trashed" }): ToastInput => {
	switch (done._tag) {
		case "Copied": return done.copied ? { id: "link-copied", title: "Link copied", variant: "success" } : { id: "link-copied", title: "Couldn’t copy the link" }
		case "Moved": {
			const where = done.to === "workspace" ? "Teamspace" : done.to === "private" ? "Private" : tree.find((p) => p.id === done.to)?.title || "Untitled"
			return { id: `moved:${page}`, title: `Moved to ${where}`, variant: "success" }
		}
		case "Trashed": return { id: `trashed:${page}`, title: "Moved to trash", variant: "success" }
	}
}
