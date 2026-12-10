import type { AccountMenuItem, AccountWorkspace } from "./AccountMenu.core.ts"
import type { IconName } from "./icons/paths.ts"

// An app's places, as its frame lists them: the browser's sidebar and the phone's drawer and tab bar
// draw the same links, printed from the same routes.

export interface FrameLink {
	readonly id: string
	readonly label: string
	/** a printed route */
	readonly href: string
	readonly icon?: IconName | undefined
	/** the icon's color, as `dot` takes one (a saved view's) */
	readonly tint?: string | undefined
	/** a colored dot in place of the icon (a channel, a project) */
	readonly dot?: string | undefined
	readonly count?: number | undefined
	/** a short figure in the count's place, such as what was spent: "$12.40" */
	readonly value?: string | undefined
}

export interface FrameSection {
	/** names the section in a person's sidebar layout; its label when left out */
	readonly id?: string | undefined
	/** shown above the links; leave it out for the top group */
	readonly label?: string | undefined
	readonly items: ReadonlyArray<FrameLink>
	/** true: the group sits at the foot of the sidebar, above the account */
	readonly end?: boolean | undefined
	/** rows the sidebar holds while `items` is still empty because it loads, so the groups below don't move */
	readonly loading?: number | undefined
	/**
	 * the person puts its links in their own order: drag one, or Alt+Shift+Up and Down on the web, a
	 * long press and a drag on a phone. The frame's `reorder` hears each move; the app keeps the order
	 */
	readonly reorderable?: boolean | undefined
}

/** A link moved within its section, to sit `before` another link, or last when null. */
export interface FrameMove {
	readonly section: string
	readonly item: string
	readonly before: string | null
}

/** A section's id: its `id`, else its label, else its place. */
export const frameSectionId = (section: FrameSection, index: number) => section.id ?? section.label ?? `section-${index}`

/** `ids` in their order after `item` moves before `before` (last when null). */
export const movedIds = (ids: ReadonlyArray<string>, item: string, before: string | null): ReadonlyArray<string> => {
	if (!ids.includes(item) || item === before) return ids
	const rest = ids.filter((id) => id !== item)
	const at = before === null ? -1 : rest.indexOf(before)
	return at === -1 ? [...rest, item] : [...rest.slice(0, at), item, ...rest.slice(at)]
}

/** Where `item` lands `steps` places along (negative goes up): the link it then sits before. Undefined when it can't move. */
export const stepBefore = (ids: ReadonlyArray<string>, item: string, steps: number): { readonly before: string | null } | undefined => {
	const from = ids.indexOf(item)
	const to = Math.max(0, Math.min(ids.length - 1, from + steps))
	if (from === -1 || to === from) return undefined
	const rest = ids.filter((id) => id !== item)
	return { before: rest[to] ?? null }
}

/**
 * Where a row lifted `dy` points from its place lands among rows `pitch` apart: it passes a neighbour
 * once its edge crosses that neighbour's middle. Undefined while it would land where it was.
 */
export const dragBefore = (ids: ReadonlyArray<string>, item: string, dy: number, pitch: number) =>
	pitch <= 0 ? undefined : stepBefore(ids, item, Math.round(dy / pitch))

/**
 * Who's signed in. With `items` or `signOut` the row opens the account menu: the items (Settings,
 * Help), then Sign out.
 */
export interface FrameAccount<M> {
	readonly name: string
	readonly meta: string
	/** a stable id, for the avatar's color; the name by default */
	readonly id?: string | undefined
	readonly email?: string | undefined
	/** the menu's entries above Sign out; one with an `href` is a link */
	readonly items?: ReadonlyArray<AccountMenuItem> | undefined
	/** what Sign out sends; without it the menu has no Sign out */
	readonly signOut?: M | undefined
	/** what choosing an item sends, links included */
	readonly picked?: ((id: string) => M | undefined) | undefined
	/**
	 * the workspace the person is in. With it the browser's sidebar opens with the workspace menu (its
	 * mark and name, then who is signed in, `workspaces`, `items` and Sign out) in place of the brand,
	 * and the foot keeps no account row; a phone's drawer shows it at the foot
	 */
	readonly workspace?: AccountWorkspace | undefined
	/** workspaces to switch to, the current one among them */
	readonly workspaces?: ReadonlyArray<AccountWorkspace> | undefined
	/** what switching to another workspace sends */
	readonly switched?: ((id: string) => M | undefined) | undefined
}


/** The sidebar's create button: "New issue", the message it sends and the key that does the same. */
export interface FrameCreate<M> {
	readonly label: string
	readonly pressed: M
	/** one key, as `Kbd` writes it: "c" */
	readonly key?: string | undefined
}
