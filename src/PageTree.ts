import { Command, Component, Mount, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Can } from "./domain/Permission.ts"
import { Menu, type MenuEntry } from "./Menu.ts"
import { sx } from "./Sx.ts"
import { showToast, ToastProvider } from "./Toast.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"
import { pageRow } from "./pageTree.stylex.ts"
import { direction, inlineKey } from "./Direction.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { pageTreeLabels } from "./locale/en/pageTree.ts"
import { dragSort, dragSortAttrs } from "./DragSort.ts"

const { t } = labels(pageTreeLabels)

// PageTree: the pages of a workspace as a tree in the sidebar, in sections: Favorites (pages the
// person starred, with their subpages), Workspace (pages everyone shares) and Private (the person's
// own). Pages nest under pages. Each row opens its page; its chevron shows the subpages; hovering it
// shows "…" (favorite, duplicate, rename, move to, copy link, delete) and "+" (a page inside).
//
// Drag a page onto a row: its top edge puts it before that page, its bottom edge after, its middle
// inside, with a line or a highlight showing where it lands. Each section is one WAI-ARIA tree and one
// Tab stop: Up and Down move, Home and End jump, Right opens or moves in, Left closes or moves out,
// Enter opens the page, F2 renames it in place, Shift+F10 opens its menu, typing jumps to a title,
// and Alt+Up, Alt+Down, Alt+Right and Alt+Left move it among its siblings, into the page above, or
// out of its parent.
//
// The app owns the pages: every change is a request (`RequestedMove`, `RequestedRename`, …), and
// `movePage` applies a move to a list of pages the way the tree shows it. `trailOf` gives the
// Breadcrumbs for a page from the same pages, so the two always agree.

export const PageSection = Schema.Literals(["workspace", "private"])
export type PageSection = typeof PageSection.Type

export const TreePage = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** an emoji */
	icon: Schema.optional(Schema.String),
	/** the page it sits in; null or missing at the top of its section */
	parent: Schema.optional(Schema.NullOr(Schema.String)),
	/** where a top-level page lives; a subpage lives where its parent does */
	section: Schema.optional(PageSection),
	/** a real link; without one, opening reports RequestedOpen */
	href: Schema.optional(Schema.String),
	/** it has subpages that aren't loaded yet: opening it reports Expanded */
	hasChildren: Schema.optional(Schema.Boolean),
})
export type TreePage = typeof TreePage.Type

export const PageTreeProps = Schema.Struct({
	/** the tree's accessible name: "Pages" */
	label: Schema.String,
	/** in order: siblings show in the order they come here */
	pages: Schema.Array(TreePage),
	/** the starred pages, in order */
	favorites: Schema.optional(Schema.Array(Schema.String)),
	/** the page shown now: its row is marked, and its parents are open */
	current: Schema.optional(Schema.NullOr(Schema.String)),
	/** pages open at first */
	expanded: Schema.optional(Schema.Array(Schema.String)),
	/** create, rename, move, delete; all by default */
	can: Schema.optional(Can(["create", "rename", "move", "delete"])),
	/** this tree's id for agents, unique on the page; `page-tree:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/**
	 * after each move, a toast saying where the page went, with id `moved:<page>`: give it Undo through
	 * the Toaster's `action`, and ask for the `reverseMove` you kept. Mod+Z on a row undoes too.
	 */
	undoToast: Schema.optional(Schema.Boolean),
	/** the sections' headings, where the app names them otherwise: `{ workspace: "Teamspaces" }` */
	sectionLabels: Schema.optional(Schema.Struct({ favorites: Schema.optional(Schema.String), workspace: Schema.optional(Schema.String), private: Schema.optional(Schema.String) })),
})
export type PageTreeProps = typeof PageTreeProps.Type

// --- the tree, as plain functions ---------------------------------------------------------------------

const parentOf = (page: TreePage) => page.parent ?? null

/** The subpages of each page (null: the top level), in order. */
export const childrenIndex = (pages: ReadonlyArray<TreePage>) => {
	const ids = new Set(pages.map((p) => p.id))
	const index = new Map<string | null, Array<TreePage>>()
	for (const page of pages) {
		const parent = parentOf(page) !== null && ids.has(parentOf(page)!) ? parentOf(page) : null
		const siblings = index.get(parent)
		if (siblings === undefined) index.set(parent, [page])
		else siblings.push(page)
	}
	return index
}

/** Every page below `id`, at any depth. */
export const descendantsOf = (index: ReadonlyMap<string | null, ReadonlyArray<TreePage>>, id: string): ReadonlySet<string> => {
	const out = new Set<string>()
	const stack = [id]
	while (stack.length > 0) {
		for (const child of index.get(stack.pop()!) ?? []) {
			if (out.has(child.id)) continue
			out.add(child.id)
			stack.push(child.id)
		}
	}
	return out
}

/** The pages above `id`, nearest first. */
export const ancestorsOf = (
	pages: ReadonlyArray<TreePage>,
	id: string,
	byId: ReadonlyMap<string, TreePage> = new Map(pages.map((p) => [p.id, p])),
): ReadonlyArray<string> => {
	const chain: Array<string> = []
	let at = byId.get(id)
	while (at !== undefined) {
		const parent = parentOf(at)
		if (parent === null || chain.includes(parent) || !byId.has(parent)) break
		chain.push(parent)
		at = byId.get(parent)
	}
	return chain
}

/** Where a page lives: its top-level page's section. */
export const sectionOf = (
	pages: ReadonlyArray<TreePage>,
	id: string,
	byId: ReadonlyMap<string, TreePage> = new Map(pages.map((p) => [p.id, p])),
): PageSection => {
	const root = ancestorsOf(pages, id, byId).at(-1) ?? id
	return byId.get(root)?.section ?? "workspace"
}

/** One step of a page's trail, as Breadcrumbs takes it. */
export interface Crumb {
	readonly id: string
	readonly label: string
	readonly icon?: string
	readonly href?: string
}

/** The trail from the top of the tree to a page, for Breadcrumbs. */
export const trailOf = (pages: ReadonlyArray<TreePage>, id: string): ReadonlyArray<Crumb> => {
	const byId = new Map(pages.map((p) => [p.id, p]))
	return [...ancestorsOf(pages, id).toReversed(), id].flatMap((pageId) => {
		const page = byId.get(pageId)
		if (page === undefined) return []
		const crumb: { id: string; label: string; icon?: string; href?: string } = { id: page.id, label: page.title || "Untitled" }
		if (page.icon !== undefined) crumb.icon = page.icon
		if (page.href !== undefined) crumb.href = page.href
		return [crumb]
	})
}

/** A move the tree asks for: into `parent` (null: the top of `section`), before `before` (null: last). */
export interface PageMove {
	readonly page: string
	readonly parent: string | null
	readonly section: PageSection
	readonly before: string | null
}

/**
 * The move that puts a page back where it is now: its parent (or the top of its section) and the
 * sibling it sits before. Work it out before applying `move`, keep it, and ask for it to undo.
 */
export const reverseMove = (pages: ReadonlyArray<TreePage>, page: string): PageMove => {
	const found = pages.find((p) => p.id === page)
	const parent = found === undefined ? null : parentOf(found)
	const section = sectionOf(pages, page)
	const siblings = pages.filter((p) => parentOf(p) === parent && (parent !== null || (p.section ?? "workspace") === section))
	const at = siblings.findIndex((p) => p.id === page)
	return { page, parent, section, before: siblings[at + 1]?.id ?? null }
}

/** Why a move can't happen, or undefined when it can. */
export const moveProblem = (pages: ReadonlyArray<TreePage>, move: PageMove): string | undefined => {
	if (!pages.some((p) => p.id === move.page)) return `No page ${move.page}.`
	if (move.parent !== null) {
		if (!pages.some((p) => p.id === move.parent)) return `No page ${move.parent}.`
		if (move.parent === move.page || ancestorsOf(pages, move.parent).includes(move.page)) return "A page can't go inside itself."
	}
	if (move.before !== null) {
		const before = pages.find((p) => p.id === move.before)
		if (before === undefined) return `No page ${move.before}.`
		if (move.before === move.page) return "A page can't go before itself."
		if (parentOf(before) !== move.parent) return `${before.title} isn't there.`
	}
	return undefined
}

/**
 * The pages after a move: the page takes its new parent (and section, at the top level) and its
 * place among its new siblings. Its subpages go with it. A move with a problem changes nothing.
 */
export const movePage = (pages: ReadonlyArray<TreePage>, move: PageMove): ReadonlyArray<TreePage> => {
	if (moveProblem(pages, move) !== undefined) return pages
	const page = pages.find((p) => p.id === move.page)!
	const { parent: _p, section: _s, ...rest } = page
	const moved: TreePage = {
		...rest,
		...(move.parent === null ? { section: move.section } : { parent: move.parent }),
	}
	const others = pages.filter((p) => p.id !== move.page)
	let at: number
	if (move.before !== null) at = others.findIndex((p) => p.id === move.before)
	else {
		// after the last of its new siblings, or at the end
		const siblings = others.filter(
			(p) => parentOf(p) === move.parent && (move.parent !== null || (p.section ?? "workspace") === move.section),
		)
		const last = siblings.at(-1)
		at = last === undefined ? others.length : others.indexOf(last) + 1
	}
	return [...others.slice(0, at), moved, ...others.slice(at)]
}

export type DropPlace = "before" | "inside" | "after"

/** Where a drop at `y` on a row `height` tall lands: its top quarter before, its bottom quarter after, the middle inside. */
export const dropPlace = (y: number, height: number): DropPlace => (y < height * 0.28 ? "before" : y > height * 0.72 ? "after" : "inside")

/** The move a drop of `page` on `target` at `place` asks for. */
export const dropMove = (pages: ReadonlyArray<TreePage>, page: string, target: string, place: DropPlace): PageMove => {
	const section = sectionOf(pages, target)
	if (place === "inside") return { page, parent: target, section, before: null }
	const at = pages.find((p) => p.id === target)
	const parent = at === undefined ? null : parentOf(at)
	if (place === "before") return { page, parent, section, before: target }
	const siblings = (childrenIndex(pages).get(parent) ?? []).filter(
		(p) => p.id !== page && (parent !== null || (p.section ?? "workspace") === section),
	)
	const next = siblings[siblings.findIndex((p) => p.id === target) + 1]
	return { page, parent, section, before: next?.id ?? null }
}

// --- rows ---------------------------------------------------------------------------------------------

type SectionId = "favorites" | PageSection

interface Row {
	/** this placement: a page can be a favorite and in its section */
	readonly key: string
	readonly page: TreePage
	readonly section: SectionId
	readonly level: number
	readonly expandable: boolean
	readonly expanded: boolean
	readonly parentKey: string | null
}

const defaultTitles = { favorites: "pageTree.favorites", workspace: "pageTree.workspace", private: "pageTree.private" } as const
/** A section's heading: the app's name for it, or the default in the reader's language. */
const sectionTitle = (props: PageTreeProps, section: SectionId, from: object) => props.sectionLabels?.[section] ?? t(from, defaultTitles[section])

/** The rows of a section, in order: the open pages' subpages after them. */
const rowsOf = (props: PageTreeProps, section: SectionId, open: ReadonlySet<string>): ReadonlyArray<Row> => {
	const index = childrenIndex(props.pages)
	const byId = new Map(props.pages.map((p) => [p.id, p]))
	const roots =
		section === "favorites"
			? (props.favorites ?? []).flatMap((id) => {
					const page = byId.get(id)
					return page === undefined ? [] : [page]
				})
			: (index.get(null) ?? []).filter((p) => (p.section ?? "workspace") === section)
	const rows: Array<Row> = []
	const walk = (pages: ReadonlyArray<TreePage>, level: number, parentKey: string | null) => {
		for (const page of pages) {
			const key = parentKey === null ? `${section}:${page.id}` : `${parentKey}/${page.id}`
			const kids = index.get(page.id) ?? []
			const expandable = kids.length > 0 || page.hasChildren === true
			const expanded = expandable && open.has(key)
			rows.push({ key, page, section, level, expandable, expanded, parentKey })
			if (expanded && level < 12) walk(kids, level + 1, key)
		}
	}
	walk(roots, 1, null)
	return rows
}

const sectionsOf = (props: PageTreeProps): ReadonlyArray<SectionId> => [
	...((props.favorites ?? []).length > 0 ? (["favorites"] as const) : []),
	"workspace",
	...(props.pages.some((p) => parentOf(p) === null && p.section === "private") || may(props, "create") ? (["private"] as const) : []),
]

const may = (props: PageTreeProps, action: "create" | "rename" | "move" | "delete") =>
	props.can === undefined || props.can.includes(action)

// --- the component ------------------------------------------------------------------------------------

const PageTreeModel = Schema.Struct({
	/** placements the person opened, and closed (over `expanded` and the current page's parents) */
	expanded: Schema.Array(Schema.String),
	shut: Schema.Array(Schema.String),
	/** sections closed */
	closed: Schema.Array(Schema.String),
	focus: Schema.NullOr(Schema.String),
	renaming: Schema.NullOr(Schema.Struct({ key: Schema.String, draft: Schema.String })),
	drop: Schema.NullOr(Schema.Struct({ key: Schema.String, place: Schema.Literals(["before", "inside", "after"]) })),
	typed: Schema.String,
	/** the page moved by keyboard: focus follows it */
	following: Schema.NullOr(Schema.String),
	/** the page being dragged, so a row it can't go into shows no drop place */
	dragging: Schema.NullOr(Schema.String),
	/** the moves that put pages back, newest last, for Mod+Z */
	undo: Schema.optional(Schema.Array(Schema.Struct({ page: Schema.String, parent: Schema.NullOr(Schema.String), section: PageSection, before: Schema.NullOr(Schema.String) }))),
	/** what the last move or undo did, read out */
	said: Schema.optional(Schema.String),
})
type PageTreeModel = typeof PageTreeModel.Type

export const PageTreeMessage = UiSchema.TaggedEnum({
	ClickedSection: { section: Schema.String },
	ClickedSectionAdd: { section: PageSection },
	ClickedRow: { key: Schema.String },
	ClickedChevron: { key: Schema.String },
	ClickedAddInside: { key: Schema.String },
	FocusedRow: { key: Schema.String },
	PressedRowKey: { key: Schema.String, press: Schema.String },
	PickedRowAction: { key: Schema.String, action: Schema.String },
	UpdatedRename: { value: Schema.String },
	PressedRenameKey: { press: Schema.String },
	BlurredRename: {},
	StartedDrag: { page: Schema.String },
	DraggedOver: { key: Schema.String, y: Schema.Number, height: Schema.Number },
	/** a drag rested on a closed page's middle: open it */
	CompletedHoverWait: { key: Schema.String },
	LeftDrop: { key: Schema.String },
	DroppedOnRow: { key: Schema.String, page: Schema.String, y: Schema.Number, height: Schema.Number },
	DroppedOnSection: { section: PageSection, page: Schema.String },
	EndedDrag: {},
	/** an agent opens a page */
	OpenedPage: { page: Schema.String },
	/** an agent moves a page */
	MovedPage: { page: Schema.String, parent: Schema.NullOr(Schema.String), section: PageSection, before: Schema.NullOr(Schema.String) },
})

export const PageTreeEvents = UiSchema.TaggedEnum({
	/** a page without a link was opened */
	RequestedOpen: { page: Schema.String },
	/** a new page: inside `parent`, or at the top of `section` */
	RequestedCreate: { parent: Schema.NullOr(Schema.String), section: PageSection },
	/** give this page a new title */
	RequestedRename: { page: Schema.String, title: Schema.String },
	/** into `parent` (null: the top of `section`), before `before` (null: last); `movePage` applies it */
	RequestedMove: { page: Schema.String, parent: Schema.NullOr(Schema.String), section: PageSection, before: Schema.NullOr(Schema.String) },
	/** add the page to favorites, or take it out */
	RequestedFavorite: { page: Schema.String, favorite: Schema.Boolean },
	/** make a copy of this page beside it */
	RequestedDuplicate: { page: Schema.String },
	/** move it to the trash */
	RequestedDelete: { page: Schema.String },
	/** copy a link to this page */
	RequestedCopyLink: { page: Schema.String },
	/** opened: load its subpages if they aren't there yet */
	RequestedExpand: { page: Schema.String },
})

const pageOfKey = (key: string) => key.slice(key.lastIndexOf("/") + 1).replace(/^[a-z]+:/u, "")
const sectionOfKey = (key: string) => key.slice(0, key.indexOf(":")) as SectionId

/** The open placements: the app's `expanded` and the current page's parents, then the person's own. */
const openKeys = (props: PageTreeProps, model: PageTreeModel): ReadonlySet<string> => {
	const pages = [...(props.expanded ?? []), ...(props.current === undefined || props.current === null ? [] : ancestorsOf(props.pages, props.current))]
	const open = new Set<string>(model.expanded)
	// a page id opens its placement in its own section, all the way down
	for (const id of pages) {
		const chain = [...ancestorsOf(props.pages, id).toReversed(), id]
		const section = sectionOf(props.pages, id)
		chain.forEach((_, i) => open.add(`${section}:${chain.slice(0, i + 1).join("/")}`))
	}
	for (const key of model.shut) open.delete(key)
	return open
}

const visibleRows = (props: PageTreeProps, model: PageTreeModel, section: SectionId) =>
	model.closed.includes(section) ? [] : rowsOf(props, section, openKeys(props, model))

const allRows = (props: PageTreeProps, model: PageTreeModel) => sectionsOf(props).flatMap((s) => visibleRows(props, model, s))

const opened = (model: PageTreeModel, key: string) => ({
	expanded: [...model.expanded.filter((k) => k !== key), key],
	shut: model.shut.filter((k) => k !== key),
})
const shutting = (model: PageTreeModel, key: string) => ({
	expanded: model.expanded.filter((k) => k !== key),
	shut: [...model.shut.filter((k) => k !== key), key],
})

const Row = Html.ref("PageTree.row", "div")
const RenameInput = Html.ref("PageTree.rename", "input")
const silent = () => Component.noop
const focusRow = (key: string) => HtmlCommand.focus(Row.at(key), silent)

/** Opens a row's menu as a press on its "…" would, from the row's keys. */
const OpenRowMenu = Command.make("PageTree.OpenRowMenu", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sync(() => {
		const trigger = document.getElementById(id)?.querySelector<HTMLElement>("button")
		// the menu gives focus back to its button, which is out of the Tab order: send it on to the row
		if (trigger !== null && trigger !== undefined && trigger.dataset["rowFocus"] === undefined) {
			trigger.dataset["rowFocus"] = ""
			trigger.addEventListener("focus", (event) => {
				if (event.relatedTarget instanceof Element && event.relatedTarget.closest("[role=menu]") !== null) {
					trigger.closest<HTMLElement>("[role=treeitem]")?.focus()
				}
			})
		}
		trigger?.focus()
		trigger?.click()
		return Component.noop
	}),
)

/** Focuses a moved row once it's drawn in its new place. */
const FollowFocus = Mount.make("PageTree.FollowFocus", { args: { want: Schema.Boolean } }, (node: HTMLElement, { want }, changes) => {
	const follow = (on: boolean) => {
		if (!on) return
		const active = node.ownerDocument.activeElement
		if (active === null || active === node.ownerDocument.body || node.closest("[data-page-tree]")?.contains(active) === true) {
			if (active !== node) node.focus()
		}
	}
	return Effect.sync(() => follow(want)).pipe(
		Effect.andThen(Stream.runForEach(changes, (next) => Effect.sync(() => follow(next.want)))),
		Effect.as(Component.noop),
	)
})

/**
 * A page dragged by pointer. Rows are drop targets keyed by row key ("section:path"); a section's
 * title is one keyed by the section alone.
 */
const PageDrag = dragSort("PageTree.Drag", (event) => {
	switch (event.phase) {
		case "start":
			return PageTreeMessage.StartedDrag({ page: event.item })
		case "cancel":
			return PageTreeMessage.EndedDrag()
		case "drop":
			return undefined
		case "over":
			return event.into.includes(":") ? PageTreeMessage.DraggedOver({ key: event.into, y: event.y, height: event.height }) : undefined
		case "leave":
			return PageTreeMessage.LeftDrop({ key: event.into })
		case "dropOn":
			return event.into.includes(":")
				? PageTreeMessage.DroppedOnRow({ key: event.into, page: event.item, y: event.y, height: event.height })
				: PageTreeMessage.DroppedOnSection({ section: event.into as PageSection, page: event.item })
	}
})

/** How long a drag rests on a closed page before it opens to show its subpages. */
export const WaitBeforeExpand = Command.make("PageTree.WaitBeforeExpand", { args: { key: Schema.String } }, ({ key }) =>
	Effect.sleep("600 millis").pipe(Effect.as(PageTreeMessage.CompletedHoverWait({ key }))),
)

const PageTreeAgent = Agent.contract({
	component: "PageTree",
	message: PageTreeMessage,
	id: (props: PageTreeProps) => props.agentId ?? `page-tree:${props.label}`,
	label: (_model: PageTreeModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			current: Schema.NullOr(Schema.String),
			rows: Schema.Array(Schema.Struct({ page: Schema.String, title: Schema.String, section: Schema.String, level: Schema.Number, open: Schema.optional(Schema.Boolean) })),
		}),
		from: (model, props) => ({
			current: props.current ?? null,
			rows: allRows(props, model)
				.slice(0, 40)
				.map((row) => ({
					page: row.page.id,
					title: row.page.title,
					section: row.section,
					level: row.level,
					...(row.expandable ? { open: row.expanded } : {}),
				})),
		}),
	},
	choices: (_model, props) =>
		props.pages.map((page) => ({ value: page.id, label: trailOf(props.pages, page.id).map((c) => c.label).join(" › ") })),
	actions: {
		OpenedPage: {
			description: "Open a page by its id (see page_query for every page)",
			check: (_model, props, m: { readonly page: string }) => (props.pages.some((p) => p.id === m.page) ? undefined : `No page ${m.page}.`),
		},
		MovedPage: {
			description: "Move a page into another (parent: its id) or to the top of a section (parent: null), before a sibling (before: its id) or last (null)",
			enabled: (_model, props) => may(props, "move"),
			check: (_model, props, m: PageMove) => moveProblem(props.pages, m),
		},
	},
})

const styles = stylex.create({
	tree: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	live: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	section: { display: "flex", flexDirection: "column", gap: space.px, minWidth: 0 },
	head: { position: "relative", display: "flex", alignItems: "center", gap: space.xs, minHeight: 26 },
	heading: { margin: 0, flexGrow: 1, minWidth: 0, fontSize: "inherit", fontWeight: "inherit" },
	title: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		width: "100%",
		height: { default: 26, "@media (pointer: coarse)": density.row },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: "transparent",
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.muted } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	caret: {
		display: "inline-block",
		lineHeight: 1,
		// "›" mirrors itself in right-to-left text, so it turns the other way to point down
		rotate: { default: "90deg", ":dir(rtl)": "-90deg" },
		opacity: { default: 0, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, [stylex.when.ancestor(":focus-within")]: 1 },
		// turns at once: trees open and close from the keyboard many times a day
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	caretClosed: { rotate: "0deg", opacity: 1 },
	list: { display: "flex", flexDirection: "column", gap: space.px, margin: 0, padding: 0, listStyle: "none" },
	li: { position: "relative", display: "flex", flexDirection: "column", minWidth: 0 },
	// a finger resting on a row picks it up rather than opening the link's preview
	rowMovable: { WebkitTouchCallout: "none", userSelect: "none" },
	row: {
		position: "relative",
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: { default: `calc(${density.row} - 6px)`, "@media (pointer: coarse)": density.row },
		paddingInlineEnd: space.xs,
		borderRadius: corner.control,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		// the size of the sidebar's other links, so the tree doesn't read louder than Search and Inbox
		fontSize: font.sm,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		userSelect: "none",
		// no fade: the highlight keeps up with the arrow keys
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	current: { color: color.fg, fontWeight: 500, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	// where a drop lands: a line before or after the row (from its indent), or the row itself for inside
	dropBefore: { boxShadow: `inset 0 2px 0 0 ${color.info}` },
	dropAfter: { boxShadow: `inset 0 -2px 0 0 ${color.info}` },
	dropInside: { backgroundColor: `color-mix(in srgb, ${color.info} 14%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color.info} 60%, transparent)` },
	chevron: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: { default: 20, "@media (pointer: coarse)": 28 },
		height: { default: 20, "@media (pointer: coarse)": 28 },
		borderRadius: `calc(${corner.control} - 2px)`,
		color: color.faint,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		// turns at once: trees open and close from the keyboard many times a day
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	chevronOpen: { rotate: "90deg" },
	chevronIcon: { width: 12, height: 12 },
	icon: { display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, width: 20, fontSize: 15, lineHeight: 1 },
	glyph: { width: 15, height: 15, color: color.faint },
	label: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", color: "inherit", textDecoration: "none" },
	untitled: { color: color.faint },
	rename: {
		flexGrow: 1,
		minWidth: 0,
		height: 24,
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: color.panel,
		boxShadow: `0 0 0 ${stroke.hairline} ${color.focusRing}`,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" },
		outline: "none",
	},
	// "…" and "+": quiet until the row is hovered or has focus
	// over the end of the title, on the row's own color, so the title has the whole width until then
	// over the title's end on hover; on touch, where they always show, beside the title so they never cover it
	actions: {
		position: { default: "absolute", "@media (hover: none)": "static" },
		insetInlineEnd: 3,
		insetBlock: 0,
		display: "flex",
		alignItems: "center",
		flexShrink: 0,
		gap: 1,
		paddingInlineStart: { default: space.md, "@media (hover: none)": 0 },
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundImage: { default: `linear-gradient(to right, transparent, ${color.hover} ${space.md})`, "@media (hover: none)": "none" },
		// its own row hovered, not the section around it, which would show every row's at once
		opacity: { default: 0, [stylex.when.ancestor(":hover", pageRow)]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, ":focus-within": 1, ":has([data-popup-open])": 1, "@media (hover: none)": 1 },
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	add: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	addIcon: { width: 13, height: 13 },
	sectionAdd: { opacity: { default: 0, ":focus-visible": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, "@media (hover: none)": 1 } },
	empty: { paddingInline: space.md, paddingBlock: space.xs, color: color.faint, fontSize: font.sm },
	contents: { display: "contents" },
})

const values = stylex.create({ indent: (padding: string) => ({ paddingInlineStart: padding }) })

const indent = (level: number) => values.indent(`${4 + (level - 1) * 14}px`)

const PageGlyph = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.25", "stroke-linejoin": "round", ...sx(iconStroke.w125, styles.glyph) })
		.children(h.path.attr("d", "M4.5 1.75h4.25l3 3v9.5h-7.25zM8.5 1.75v3.25h3.25M6.5 8.5h3.5M6.5 11h3.5"))

const Plus = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", ...sx(iconStroke.w160, styles.addIcon) })
		.children(h.path.attr("d", "M8 3.5v9M3.5 8h9"))

/** The menu of a page's row. */
export const pageMenuEntries = (
	props: PageTreeProps,
	page: TreePage,
	index: ReadonlyMap<string | null, ReadonlyArray<TreePage>> = childrenIndex(props.pages),
	byId: ReadonlyMap<string, TreePage> = new Map(props.pages.map((p) => [p.id, p])),
	from: object = {},
): ReadonlyArray<MenuEntry> => {
	const favorite = (props.favorites ?? []).includes(page.id)
	const below = descendantsOf(index, page.id)
	const tops = (index.get(null) ?? []).filter((p) => p.id !== page.id && !below.has(p.id))
	const top = parentOf(page) === null
	const section = sectionOf(props.pages, page.id, byId)
	const out: Array<MenuEntry> = [
		{ _tag: "Item", value: favorite ? "unfavorite" : "favorite", label: t(from, favorite ? "pageTree.removeFromFavorites" : "pageTree.addToFavorites") },
		{ _tag: "Separator" },
	]
	if (may(props, "create")) out.push({ _tag: "Item", value: "duplicate", label: t(from, "pageTree.duplicate") })
	if (may(props, "rename")) out.push({ _tag: "Item", value: "rename", label: t(from, "pageTree.rename"), shortcut: "f2" })
	if (may(props, "move")) {
		const entries: Array<Extract<MenuEntry, { readonly _tag: "Submenu" }>["entries"][number]> = [
			{ _tag: "Item", value: "move:@workspace", label: sectionTitle(props, "workspace", from), disabled: top && section === "workspace" },
			{ _tag: "Item", value: "move:@private", label: sectionTitle(props, "private", from), disabled: top && section === "private" },
		]
		if (tops.length > 0) entries.push({ _tag: "Separator" }, { _tag: "Label", label: t(from, "pageTree.insideAPage") })
		for (const p of tops.slice(0, 12)) {
			entries.push({ _tag: "Item", value: `move:${p.id}`, label: `${p.icon ?? "📄"} ${p.title || t(from, "pageTree.untitled")}`, disabled: parentOf(page) === p.id })
		}
		out.push({ _tag: "Submenu", value: "move", label: t(from, "pageTree.moveTo"), entries })
	}
	out.push({ _tag: "Item", value: "copy-link", label: t(from, "pageTree.copyLink") })
	if (may(props, "delete")) out.push({ _tag: "Separator" }, { _tag: "Item", value: "delete", label: t(from, "pageTree.moveToTrash"), tone: "danger" })
	return out
}

export const PageTree = Html.component({
	name: "PageTree",
	props: PageTreeProps,
	model: PageTreeModel,
	message: PageTreeMessage,
	events: PageTreeEvents,
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true }, direction },
	restore: (model) => ({ ...model, drop: null, dragging: null, renaming: null }),
}).make({
	init: () => ({ expanded: [], shut: [], closed: [], focus: null, renaming: null, drop: null, typed: "", following: null, dragging: null }),
	subscriptions: ($) => [PageTreeAgent($)],
	update: ($, message) => {
		const props = $.props
		const rowOf = (key: string) => allRows(props, $.model).find((r) => r.key === key)
		const open = (page: TreePage) =>
			page.href === undefined ? $.emit(PageTreeEvents.RequestedOpen({ page: page.id })) : $.model
		const requestMove = (move: PageMove, follow: string | null, undoing = false) => {
			if (!may(props, "move") || moveProblem(props.pages, move) !== undefined) return $.evolve({ drop: null, dragging: null, ...(undoing ? { undo: ($.model.undo ?? []).slice(0, -1) } : {}) })
			const before = props.pages.find((p) => p.id === move.page)
			const same =
				before !== undefined &&
				parentOf(before) === move.parent &&
				(move.parent !== null || sectionOf(props.pages, move.page) === move.section) &&
				movePage(props.pages, move).every((p, i) => p.id === props.pages[i]?.id)
			// already there (the toast's Undo, say): an undo still leaves the stack
			if (same) return $.evolve({ drop: null, dragging: null, ...(undoing ? { undo: ($.model.undo ?? []).slice(0, -1) } : {}) })
			const into = move.parent === null ? null : `${move.section}:${[...ancestorsOf(props.pages, move.parent).toReversed(), move.parent].join("/")}`
			const name = (id: string | null) => (id === null ? undefined : props.pages.find((p) => p.id === id)?.title || t($, "pageTree.untitled"))
			const where = move.parent === null ? sectionTitle(props, move.section, $) : t($, "pageTree.quoted", { title: name(move.parent) ?? "" })
			const said = t($, undoing ? "pageTree.movedBack" : "pageTree.moved", { page: t($, "pageTree.quoted", { title: name(move.page) ?? "" }), where })
			const undo = undoing ? ($.model.undo ?? []).slice(0, -1) : [...($.model.undo ?? []), reverseMove(props.pages, move.page)].slice(-30)
			const step = $.evolve({
				drop: null,
				dragging: null,
				following: follow,
				undo,
				said,
				...(into === null ? {} : opened($.model, into)),
			}).emit(PageTreeEvents.RequestedMove(move))
			return props.undoToast !== true || undoing
				? step
				: step.send(ToastProvider, showToast({ id: `moved:${move.page}`, title: said }))
		}
		switch (message._tag) {
			case "ClickedSection":
				return $.evolve({ closed: (c) => (c.includes(message.section) ? c.filter((s) => s !== message.section) : [...c, message.section]) })
			case "ClickedSectionAdd":
				return may(props, "create") ? $.emit(PageTreeEvents.RequestedCreate({ parent: null, section: message.section })) : $.model
			case "ClickedRow": {
				const row = rowOf(message.key)
				return row === undefined ? $.model : open(row.page)
			}
			case "ClickedChevron": {
				const row = rowOf(message.key)
				if (row === undefined) return $.model
				return row.expanded
					? $.evolve(shutting($.model, row.key))
					: $.evolve(opened($.model, row.key)).emit(PageTreeEvents.RequestedExpand({ page: row.page.id }))
			}
			case "ClickedAddInside": {
				const row = rowOf(message.key)
				if (row === undefined || !may(props, "create")) return $.model
				return $.evolve(opened($.model, row.key)).emit(
					PageTreeEvents.RequestedCreate({ parent: row.page.id, section: sectionOf(props.pages, row.page.id) }),
				)
			}
			case "FocusedRow":
				return $.model.focus === message.key && ($.model.following === null || $.model.following === pageOfKey(message.key))
					? $.model
					: $.evolve({ focus: message.key, following: null })
			case "PressedRowKey": {
				const row = rowOf(message.key)
				if (row === undefined) return $.model
				const rows = visibleRows(props, $.model, row.section)
				const index = rows.findIndex((r) => r.key === row.key)
				const moveTo = (target: Row | undefined) =>
					target === undefined ? $.evolve({ typed: "" }) : $.evolve({ focus: target.key, typed: "" }).run(focusRow(target.key))
				const page = row.page
				const parent = parentOf(page)
				const section = sectionOf(props.pages, page.id)
				const siblings = (childrenIndex(props.pages).get(parent) ?? []).filter(
					(p) => parent !== null || (p.section ?? "workspace") === section,
				)
				const at = siblings.findIndex((p) => p.id === page.id)
				switch (inlineKey(message.press, $.reads.direction)) {
					case "ArrowDown":
						return moveTo(rows[index + 1])
					case "ArrowUp":
						return moveTo(rows[index - 1])
					case "Home":
						return moveTo(rows[0])
					case "End":
						return moveTo(rows.at(-1))
					case "ArrowRight":
						if (row.expandable && !row.expanded) return $.evolve({ ...opened($.model, row.key), typed: "" }).emit(PageTreeEvents.RequestedExpand({ page: page.id }))
						return row.expanded ? moveTo(rows[index + 1]?.parentKey === row.key ? rows[index + 1] : undefined) : $.model
					case "ArrowLeft":
						if (row.expanded) return $.evolve({ ...shutting($.model, row.key), typed: "" })
						return moveTo(rows.find((r) => r.key === row.parentKey))
					case "Enter":
						return open(page)
					case "F2":
						return may(props, "rename")
							? $.evolve({ renaming: { key: row.key, draft: page.title } }).run(HtmlCommand.select(RenameInput, silent))
							: $.model
					// puts back the last page moved here
					case "Mod+Z": {
						const last = ($.model.undo ?? []).at(-1)
						return last === undefined ? $.model : requestMove(last, last.page, true)
					}
					case "Shift+F10":
					case "ContextMenu":
						return $.run(OpenRowMenu.make({ id: `page-menu-${row.key}` }))
					case "Alt+ArrowUp":
						return row.section === "favorites" || at <= 0
							? $.model
							: requestMove({ page: page.id, parent, section, before: siblings[at - 1]!.id }, page.id)
					case "Alt+ArrowDown":
						return row.section === "favorites" || at < 0 || at >= siblings.length - 1
							? $.model
							: requestMove({ page: page.id, parent, section, before: siblings[at + 2]?.id ?? null }, page.id)
					case "Alt+ArrowRight":
						return row.section === "favorites" || at <= 0
							? $.model
							: requestMove({ page: page.id, parent: siblings[at - 1]!.id, section, before: null }, page.id)
					case "Alt+ArrowLeft": {
						if (row.section === "favorites" || parent === null) return $.model
						const up = props.pages.find((p) => p.id === parent)
						if (up === undefined) return $.model
						const outer = parentOf(up)
						const around = (childrenIndex(props.pages).get(outer) ?? []).filter((p) => outer !== null || (p.section ?? "workspace") === section)
						const next = around[around.findIndex((p) => p.id === parent) + 1]
						return requestMove({ page: page.id, parent: outer, section, before: next?.id ?? null }, page.id)
					}
					default: {
						if (message.press.length !== 1) return $.model
						// typeahead: the next row whose title starts with what was typed
						const after = [...rows.slice(index + 1), ...rows.slice(0, index + 1)]
						const find = (prefix: string) => after.find((r) => r.page.title.toLowerCase().startsWith(prefix))
						const extended = $.model.typed + message.press.toLowerCase()
						const hit = find(extended) ?? find(message.press.toLowerCase())
						return hit === undefined
							? $.evolve({ typed: "" })
							: $.evolve({ focus: hit.key, typed: find(extended) === undefined ? message.press.toLowerCase() : extended }).run(focusRow(hit.key))
					}
				}
			}
			case "PickedRowAction": {
				const row = rowOf(message.key)
				if (row === undefined) return $.model
				const page = row.page
				const action = message.action
				if (action === "favorite" || action === "unfavorite") return $.emit(PageTreeEvents.RequestedFavorite({ page: page.id, favorite: action === "favorite" }))
				if (action === "duplicate") return $.emit(PageTreeEvents.RequestedDuplicate({ page: page.id }))
				if (action === "rename") return $.evolve({ renaming: { key: row.key, draft: page.title } }).run(HtmlCommand.select(RenameInput, silent))
				if (action === "copy-link") return $.emit(PageTreeEvents.RequestedCopyLink({ page: page.id }))
				if (action === "delete") return $.emit(PageTreeEvents.RequestedDelete({ page: page.id }))
				if (action.startsWith("move:")) {
					const to = action.slice("move:".length)
					const move: PageMove =
						to === "@workspace" || to === "@private"
							? { page: page.id, parent: null, section: to === "@workspace" ? "workspace" : "private", before: null }
							: { page: page.id, parent: to, section: sectionOf(props.pages, to), before: null }
					return requestMove(move, null)
				}
				return $.model
			}
			case "UpdatedRename":
				return $.model.renaming === null ? $.model : $.evolve({ renaming: { ...$.model.renaming, draft: message.value } })
			case "PressedRenameKey":
			case "BlurredRename": {
				const renaming = $.model.renaming
				if (renaming === null) return $.model
				if (message._tag === "PressedRenameKey" && message.press !== "Enter" && message.press !== "Escape") return $.model
				const back = message._tag === "PressedRenameKey" ? focusRow(renaming.key) : null
				const page = props.pages.find((p) => p.id === pageOfKey(renaming.key))
				const title = renaming.draft.trim()
				// an empty title is refused: the page keeps the one it had
				const cancelled = (message._tag === "PressedRenameKey" && message.press === "Escape") || title === ""
				const step = $.evolve({ renaming: null })
				const done = back === null ? step : step.run(back)
				return cancelled || page === undefined || title === page.title
					? done
					: done.emit(PageTreeEvents.RequestedRename({ page: page.id, title }))
			}
			case "StartedDrag":
				return $.evolve({ dragging: message.page })
			case "DraggedOver": {
				const target = pageOfKey(message.key)
				const dragging = $.model.dragging
				const place = sectionOfKey(message.key) === "favorites" ? null : dropPlace(message.y, message.height)
				// a page can't land on itself or inside itself: no line and no highlight there
				const refused =
					dragging !== null &&
					place !== null &&
					(target === dragging || moveProblem(props.pages, dropMove(props.pages, dragging, target, place)) !== undefined)
				const drop = place === null || refused ? null : { key: message.key, place }
				if ($.model.drop?.key === drop?.key && $.model.drop?.place === drop?.place) return $.model
				const row = drop?.place === "inside" ? rowOf(message.key) : undefined
				const step = $.evolve({ drop })
				return row !== undefined && row.expandable && !row.expanded ? step.run(WaitBeforeExpand.make({ key: row.key })) : step
			}
			case "CompletedHoverWait": {
				const row = $.model.drop?.key === message.key && $.model.drop.place === "inside" ? rowOf(message.key) : undefined
				return row === undefined || row.expanded
					? $.model
					: $.evolve(opened($.model, row.key)).emit(PageTreeEvents.RequestedExpand({ page: row.page.id }))
			}
			case "LeftDrop":
				return $.model.drop?.key === message.key ? $.evolve({ drop: null }) : $.model
			case "EndedDrag":
				return $.model.drop === null && $.model.dragging === null ? $.model : $.evolve({ drop: null, dragging: null })
			case "DroppedOnRow": {
				const target = pageOfKey(message.key)
				if (sectionOfKey(message.key) === "favorites" || target === message.page) return $.evolve({ drop: null, dragging: null })
				return requestMove(dropMove(props.pages, message.page, target, dropPlace(message.y, message.height)), null)
			}
			case "DroppedOnSection":
				return requestMove({ page: message.page, parent: null, section: message.section, before: null }, null)
			case "OpenedPage": {
				const page = props.pages.find((p) => p.id === message.page)
				return page === undefined ? $.model : $.emit(PageTreeEvents.RequestedOpen({ page: page.id }))
			}
			case "MovedPage":
				return requestMove(message, null)
		}
	},
	view: (h, model) => {
		const props = h.props
		const sections = sectionsOf(props)
		// built once per render: a tree of thousands of pages stays linear
		const index = childrenIndex(props.pages)
		const byId = new Map(props.pages.map((p) => [p.id, p]))
		const rowView = (row: Row, rows: ReadonlyMap<string | null, ReadonlyArray<Row>>, tabStop: string | null): View.Content<typeof PageTreeMessage.Type> => {
			const { page } = row
			const current = props.current === page.id
			const renaming = model.renaming?.key === row.key
			const movable = row.section !== "favorites" && may(props, "move")
			const drop = model.drop?.key === row.key ? model.drop.place : null
			const children = rows.get(row.key) ?? []
			const label = page.title === "" ? t(h, "pageTree.untitled") : page.title
			const menuId = `page-menu-${row.key}`
			const base = h.div
				.ref(Row.at(row.key))
				.attrs({
					role: "treeitem",
					tabindex: tabStop === row.key ? "0" : "-1",
					"aria-level": String(row.level),
					"aria-expanded": row.expandable ? `${row.expanded}` : undefined,
					"aria-current": current ? "page" : undefined,
					"aria-label": label,
					"aria-keyshortcuts": movable ? "F2 Shift+F10 Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight Control+Z Meta+Z" : "F2 Shift+F10",
					"data-page": page.id,
					...sx(
						styles.row,
						current && styles.current,
						drop === "before" && styles.dropBefore,
						drop === "after" && styles.dropAfter,
						drop === "inside" && styles.dropInside,
						pageRow,
						indent(row.level),
						movable && !renaming && styles.rowMovable,
					),
					...(movable && !renaming ? dragSortAttrs.item(page.id) : {}),
					...(row.section !== "favorites" ? dragSortAttrs.into(row.key) : {}),
				})
				.on("click", PageTreeMessage.ClickedRow({ key: row.key }))
			const target = base
			const onKey = (press: { readonly key: string; readonly shift: boolean; readonly ctrl: boolean; readonly meta: boolean; readonly alt: boolean }) => {
				if (renaming) return undefined
				const { key, shift, alt, ctrl, meta } = press
				if (alt && !ctrl && !meta && !shift && key.startsWith("Arrow")) return PageTreeMessage.PressedRowKey({ key: row.key, press: `Alt+${key}` })
				if (shift && key === "F10") return PageTreeMessage.PressedRowKey({ key: row.key, press: "Shift+F10" })
				if ((ctrl || meta) && !alt && !shift && key.toLowerCase() === "z") return PageTreeMessage.PressedRowKey({ key: row.key, press: "Mod+Z" })
				if (ctrl || meta || alt) return undefined
				if (key === " " || key === "Tab" || key === "Escape" || (shift && key.length > 1)) return undefined
				if (key === "Enter" && page.href !== undefined) return undefined
				return PageTreeMessage.PressedRowKey({ key: row.key, press: key })
			}
			return h.li
				.key(row.key)
				.attrs({ role: "none", ...sx(styles.li) })
				.children(
					target
						.onMount(FollowFocus({ want: model.following === page.id && row.section !== "favorites" }))
						.on("focus", PageTreeMessage.FocusedRow({ key: row.key }))
						.on("keydown", onKey, { preventDefault: true })
						.children(
							row.expandable
								? h.span
										.attrs({ "aria-hidden": "true", ...sx(styles.chevron, row.expanded && styles.chevronOpen) })
										.on("click", PageTreeMessage.ClickedChevron({ key: row.key }), { preventDefault: true })
										.children(
											h.svg
												.attrs({ viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w170, styles.chevronIcon) })
												.children(h.path.attr("d", "M6 3.5 10.5 8 6 12.5")),
										)
								: h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron) }),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(page.icon ?? PageGlyph(h)),
							renaming
								? h.input
										.ref(RenameInput)
										.attrs({ type: "text", "aria-label": t(h, "pageTree.pageTitle"), ...sx(styles.rename) })
										.value(model.renaming?.draft ?? "")
										.on("input", ({ value }) => PageTreeMessage.UpdatedRename({ value }))
										.on("keydown", ({ key }) => (key === "Enter" || key === "Escape" ? PageTreeMessage.PressedRenameKey({ press: key }) : undefined), {
											preventDefault: true,
										})
										.on("blur", PageTreeMessage.BlurredRename())
								: page.href === undefined
									? h.span.attrs(sx(styles.label, page.title === "" && styles.untitled)).children(label)
									: h.a
											.attrs({ href: page.href, tabindex: "-1", draggable: "false", ...sx(styles.label, page.title === "" && styles.untitled) })
											.children(label),
							!renaming &&
								h.span.attrs(sx(styles.actions)).children(
									h.span.attrs({ id: menuId, ...sx(styles.contents) }).children(
										Menu(h, {
											key: row.key,
											// the row opens it with Shift+F10, so the tree stays one Tab stop
											props: { label: t(h, "pageTree.actionsForLabel", { label }), entries: pageMenuEntries(props, page, index, byId, h), iconOnly: true, icon: "⋯", emphasis: "ghost", size: "xs", tabbable: false },
											onEmit: only({
												RequestedPick: ({ value }) => PageTreeMessage.PickedRowAction({ key: row.key, action: value }),
											}),
										}),
									),
									may(props, "create") &&
										h.button
											.attrs({ type: "button", tabindex: "-1", "aria-label": t(h, "pageTree.addAPageInside", { label }), title: t(h, "pageTree.addAPageInside2"), ...sx(styles.add) })
											.on("click", PageTreeMessage.ClickedAddInside({ key: row.key }), { preventDefault: true })
											.children(Plus(h)),
								),
						),
					row.expanded &&
						h.ul.attrs({ role: "group", ...sx(styles.list) }).children(
							...children.map((child) => rowView(child, rows, tabStop)),
							children.length === 0 &&
								h.li
									.attrs({ role: "none", ...sx(styles.empty, indent(row.level + 1)) })
									.children(page.hasChildren === true ? t(h, "pageTree.loading") : t(h, "pageTree.noPagesInside")),
						),
				)
		}
		const tree = h.div.attrs({ "data-page-tree": "", ...sx(styles.tree) })
		return (may(props, "move") ? tree.onMount(PageDrag({})) : tree).children(
			h.div.attrs({ "aria-live": "polite", ...sx(styles.live) }).children(model.said ?? ""),
			...sections.map((section) => {
				const closed = model.closed.includes(section)
				const rows = visibleRows(props, model, section)
				const titleId = h.id("title", section)
				const treeId = h.id("tree", section)
				const tabStop =
					rows.find((r) => r.key === model.focus)?.key ?? rows.find((r) => r.page.id === props.current)?.key ?? rows[0]?.key ?? null
				const byParent = new Map<string | null, Array<Row>>()
				for (const r of rows) {
					const list = byParent.get(r.parentKey)
					if (list === undefined) byParent.set(r.parentKey, [r])
					else list.push(r)
				}
				const tops = byParent.get(null) ?? []
				const title = h.button
					.attrs({
						type: "button",
						id: titleId,
						"aria-expanded": `${!closed}`,
						"aria-controls": closed || rows.length === 0 ? undefined : treeId,
						...(section === "favorites" ? {} : dragSortAttrs.into(section)),
						...sx(styles.title),
					})
					.on("click", PageTreeMessage.ClickedSection({ section }))
					.children(
						h.span.children(sectionTitle(props, section, h)),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.caret, closed && styles.caretClosed) }).children("›"),
					)
				return h.div
					.key(section)
					.attrs(sx(styles.section, stylex.defaultMarker()))
					.children(
						h.div.attrs(sx(styles.head)).children(
							h.h2.attrs(sx(styles.heading)).children(
								title,
							),
							section !== "favorites" &&
								may(props, "create") &&
								h.button
									.attrs({ type: "button", "aria-label": t(h, "pageTree.newPageInSectiontitle", { sectionTitle: sectionTitle(props, section, h) }), title: t(h, "pageTree.newPage"), ...sx(styles.add, styles.sectionAdd) })
									.on("click", PageTreeMessage.ClickedSectionAdd({ section }))
									.children(Plus(h)),
						),
						!closed &&
							(rows.length === 0
								? h.p.attrs(sx(styles.empty)).children(section === "private" ? t(h, "pageTree.pagesOnlyYouCan") : t(h, "pageTree.noPagesYet"))
								: h.ul
										.attrs({ id: treeId, role: "tree", "aria-labelledby": titleId, ...sx(styles.list) })
										.children(...tops.map((row) => rowView(row, byParent, tabStop)))),
					)
			}),
		)
	},
})
