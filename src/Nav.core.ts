import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { directionSource } from "./direction/key.ts"
import { Glyph } from "./domain/Glyph.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The sidebar's navigation with no host: its sections and items, the events it reports, and the tree
// its rows walk. The browser's Nav and the phone's draw it.

export const NavAction = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** destructive (delete, leave): agents name the item, and a person confirms */
	consequential: Schema.optional(Schema.Boolean),
	/** why it can't be done now: shown, and the action is skipped */
	disabled: Schema.optional(Schema.String),
})
export type NavAction = typeof NavAction.Type

export const NavItem = /* @__PURE__ */ Schema.Struct({
	/** this placement's id, unique in the whole navigation */
	id: Schema.String,
	label: Schema.String,
	/** what it stands for, when the same thing is placed more than once (a favorite of a page in the tree); events carry it */
	link: Schema.optional(Schema.String),
	/** a real link; without one, activating the item reports RequestedOpen */
	href: Schema.optional(Schema.String),
	/** the item it nests under, in the same section */
	parent: Schema.optional(Schema.String),
	glyph: Schema.optional(Glyph),
	/** a number to show: unread, open issues */
	count: Schema.optional(Schema.Number),
	/** what the count counts, for screen readers: "unread" */
	countLabel: Schema.optional(Schema.String),
	/** something here needs the person: a dot */
	attention: Schema.optional(Schema.Boolean),
	/** a short tag: "Guest", "Off", "★" */
	badge: Schema.optional(Schema.String),
	/** it has children that aren't loaded yet */
	hasChildren: Schema.optional(Schema.Boolean),
	/** its children are loading */
	loading: Schema.optional(Schema.Boolean),
	/** archived, hidden or paused: dimmed */
	muted: Schema.optional(Schema.Boolean),
	actions: Schema.optional(Schema.Array(NavAction)),
	/** it can be dragged onto an item that `accepts`, or a section */
	movable: Schema.optional(Schema.Boolean),
	/** it takes moved items as children */
	accepts: Schema.optional(Schema.Boolean),
})
export type NavItem = typeof NavItem.Type

export const NavSection = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** without a title, the section is just its items (the top links) */
	title: Schema.optional(Schema.String),
	items: Schema.Array(NavItem),
	/** the add button beside the title: "New page" */
	add: Schema.optional(Schema.String),
	/** shown when it has no items */
	empty: Schema.optional(Schema.String),
	/** moved items may be dropped on the title, to the section's top level */
	accepts: Schema.optional(Schema.Boolean),
	/** its movable items may be put in order among their siblings, by drag or Alt+Up/Down */
	reorderable: Schema.optional(Schema.Boolean),
})
export type NavSection = typeof NavSection.Type

export const NavProps = /* @__PURE__ */ Schema.Struct({
	/** the navigation's accessible name: "Workspace" */
	label: Schema.String,
	/** the sidebar's sections, each a titled tree of items */
	sections: Schema.Array(NavSection),
	/** the item for the page shown now */
	current: Schema.optional(Schema.NullOr(Schema.String)),
	/** items open at first (the current item's parents always are) */
	expanded: Schema.optional(Schema.Array(Schema.String)),
	/** sections closed at first */
	closed: Schema.optional(Schema.Array(Schema.String)),
	/** this navigation's id for agents, unique on the page */
	agentId: Schema.optional(Schema.String),
})
export type NavProps = typeof NavProps.Type

// Every event about an item names the placement (`id`) and what it stands for (`link`: the item's
// `link`, or its id when it has none).
export const NavEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** an item without a link was activated, or an agent opened one */
	RequestedOpen: { id: Schema.String, link: Schema.String },
	/** an action from an item's menu was chosen: the app does it */
	RequestedAction: { id: Schema.String, action: Schema.String, link: Schema.String },
	/** a section's add button was pressed: the app creates an item there */
	RequestedAdd: { section: Schema.String },
	/**
	 * `into` an item (or null: the section's top level). `before` is set only in a reorderable section:
	 * the sibling (an item id) it goes before, or null for last. Without it, the app picks the place.
	 */
	RequestedMove: {
		id: Schema.String,
		link: Schema.String,
		into: Schema.NullOr(Schema.String),
		section: Schema.String,
		before: Schema.optional(Schema.NullOr(Schema.String)),
	},
	/** opened: load its children (for `link`) if they aren't there yet */
	RequestedExpand: { id: Schema.String, link: Schema.String },
	/** an item was closed */
	RequestedCollapse: { id: Schema.String, link: Schema.String },
})

export const linkOf = (item: NavItem) => item.link ?? item.id

// --- the tree ----------------------------------------------------------------------------------------

export interface Row {
	readonly item: NavItem
	readonly section: NavSection
	readonly level: number
	readonly expandable: boolean
	readonly expanded: boolean
	readonly parent: string | null
}

export const childrenOf = (section: NavSection) => {
	const ids = new Set(section.items.map((i) => i.id))
	const byParent = new Map<string | null, Array<NavItem>>()
	for (const item of section.items) {
		const parent = item.parent !== undefined && ids.has(item.parent) ? item.parent : null
		byParent.set(parent, [...(byParent.get(parent) ?? []), item])
	}
	return byParent
}

/** The rows a section shows, in order: the open items' children after them. */
export const rowsOf = (section: NavSection, expanded: ReadonlyArray<string>): ReadonlyArray<Row> => {
	const byParent = childrenOf(section)
	const rows: Array<Row> = []
	const walk = (parent: string | null, level: number) => {
		for (const item of byParent.get(parent) ?? []) {
			const hasKids = (byParent.get(item.id)?.length ?? 0) > 0
			const expandable = hasKids || item.hasChildren === true
			const open = expandable && expanded.includes(item.id)
			rows.push({ item, section, level, expandable, expanded: open, parent })
			if (open) walk(item.id, level + 1)
		}
	}
	walk(null, 1)
	return rows
}

export const findItem = (props: NavProps, id: string) => {
	for (const section of props.sections) {
		const item = section.items.find((i) => i.id === id)
		if (item !== undefined) return { item, section }
	}
	return undefined
}

export const ancestorsOf = (props: NavProps, id: string | null | undefined): ReadonlyArray<string> => {
	const found = id === null || id === undefined ? undefined : findItem(props, id)
	if (found === undefined) return []
	const chain: Array<string> = []
	let parent = found.item.parent
	while (parent !== undefined && !chain.includes(parent)) {
		chain.push(parent)
		parent = found.section.items.find((i) => i.id === parent)?.parent
	}
	return chain
}

/** `current` names a placement, or a link: then every placement of it is current. */
export const isCurrent = (props: NavProps, item: NavItem) =>
	props.current !== undefined && props.current !== null && (props.current === item.id || props.current === item.link)

export const currentAncestors = (props: NavProps): ReadonlyArray<string> =>
	props.current === undefined || props.current === null
		? []
		: props.sections.flatMap((section) =>
				section.items.flatMap((item) => (isCurrent(props, item) ? ancestorsOf(props, item.id) : [])),
			)

// --- the rules both hosts follow ----------------------------------------------------------------------

/** What the person opened and closed: each host's model holds these. */
export interface NavOpened {
	readonly expanded: ReadonlyArray<string>
	readonly shut: ReadonlyArray<string>
}

/** The open items: the app's `expanded` and the current item's parents, with the person's changes. */
export const openItems = (props: NavProps, model: NavOpened): ReadonlyArray<string> =>
	[...new Set([...(props.expanded ?? []), ...currentAncestors(props), ...model.expanded])].filter((id) => !model.shut.includes(id))

/** The person opens an item. */
export const opening = (model: NavOpened, id: string) => ({
	expanded: [...model.expanded.filter((x) => x !== id), id],
	shut: model.shut.filter((x) => x !== id),
})

/** The person closes an item: it stays closed, even if the app lists it in `expanded`. */
export const closing = (model: NavOpened, id: string) => ({
	expanded: model.expanded.filter((x) => x !== id),
	shut: [...model.shut.filter((x) => x !== id), id],
})

/** An item opened or closed: the model's change and what the app hears, or undefined for no such item. */
export const toggling = (props: NavProps, model: NavOpened, id: string) => {
	const found = findItem(props, id)
	if (found === undefined) return undefined
	const link = linkOf(found.item)
	return openItems(props, model).includes(id)
		? { change: closing(model, id), event: NavEvents.RequestedCollapse({ id, link }) }
		: { change: opening(model, id), event: NavEvents.RequestedExpand({ id, link }) }
}

/** A section folded or unfolded by its title. */
export const foldingSection = (closed: ReadonlyArray<string>, section: string) =>
	closed.includes(section) ? closed.filter((x) => x !== section) : [...closed, section]

/** An item opened: the request, or undefined for no such item. */
export const openRequest = (props: NavProps, id: string) => {
	const found = findItem(props, id)
	return found === undefined ? undefined : NavEvents.RequestedOpen({ id, link: linkOf(found.item) })
}

/** One of an item's actions: the request, or undefined when there's no such action or it's off. */
export const actionRequest = (props: NavProps, id: string, action: string) => {
	const item = findItem(props, id)?.item
	const chosen = item?.actions?.find((a) => a.id === action)
	return item === undefined || chosen === undefined || chosen.disabled !== undefined ? undefined : NavEvents.RequestedAction({ id, action, link: linkOf(item) })
}

// --- the component with no view -----------------------------------------------------------------------

/** What a person does to the nav on any host; each host adds its own gestures. */
export const NavMessageFields = {
	ClickedSection: { section: Schema.String },
	ClickedSectionAdd: { section: Schema.String },
	ToggledItem: { id: Schema.String },
	ActivatedItem: { id: Schema.String },
	PickedAction: { id: Schema.String, action: Schema.String },
}

export const NavMessage = /* @__PURE__ */ UiSchema.TaggedEnum(NavMessageFields)

const NavDefinition = /* @__PURE__ */ Component.define({
	name: "Nav",
	props: NavProps,
	model: Schema.Struct({
		/** items the person opened, and closed: over the app's `expanded` and the current item's parents */
		expanded: Schema.Array(Schema.String),
		shut: Schema.Array(Schema.String),
		/** sections folded by their title */
		closed: Schema.Array(Schema.String),
	}),
	message: NavMessage,
	events: NavEvents,
	// arrow keys follow the reading direction; native reads the theme its provider shares
	reads: { locale: localeSource, direction: directionSource, theme: themeSource },
})

/** The nav with no view: `Html.component(NavLogic)` and `Native.component(NavLogic)` draw it. */
export const NavLogic = NavDefinition.logic({
	init: ($) => ({ expanded: [], shut: [], closed: [...($.props.closed ?? [])] }),
	update: {
		ClickedSection: ($, { section }) => $.evolve({ closed: (closed) => foldingSection(closed, section) }),
		ClickedSectionAdd: ($, { section }) => $.emit(NavEvents.RequestedAdd({ section })),
		ToggledItem: ($, { id }) => {
			const toggled = toggling($.props, $.model, id)
			return toggled === undefined ? $.model : $.evolve(toggled.change).emit(toggled.event)
		},
		ActivatedItem: ($, { id }) => {
			const request = openRequest($.props, id)
			return request === undefined ? $.model : $.emit(request)
		},
		PickedAction: ($, { id, action }) => {
			const request = actionRequest($.props, id, action)
			return request === undefined ? $.model : $.emit(request)
		},
	},
})
