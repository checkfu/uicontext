import { Schema } from "effect"

// A workspace's pages as a tree, with no host: the records, and the moves and trails worked out as
// plain functions. Each host draws the tree its own way.

export const PageSection = /* @__PURE__ */ Schema.Literals(["workspace", "private"])
export type PageSection = typeof PageSection.Type

export const TreePage = /* @__PURE__ */ Schema.Struct({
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

export const parentOf = (page: TreePage) => page.parent ?? null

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
	readonly icon?: string | undefined
	readonly href?: string | undefined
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
