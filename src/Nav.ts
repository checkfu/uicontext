import { Component, Mount, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { Menu, Tooltip, TooltipProvider } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "./touch.stylex.ts"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Glyph, GlyphView } from "./Glyph.ts"
import { sx } from "./Sx.ts"
import { motionStyles } from "./Motion.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { direction, inlineKey } from "./Direction.ts"
import { formatNumber } from "./domain/Format.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { navLabels } from "./locale/en/nav.ts"
import { dragSort, dragSortAttrs } from "./DragSort.ts"

const { t } = labels(navLabels)

// Sidebar: the sidebar's navigation. Sections ("Favorites", "Teams", "Channels"), each with a title
// that collapses it and an optional add button, holding a tree of items: teams and sub-teams, pages
// and subpages, folders, bots, channels. Items are real links, with counts, an attention dot, a
// badge, actions in a menu, and drag to move.
//
// One thing may be placed in several spots (a page in Favorites and in its teamspace): each
// placement is an item with its own `id`, and `link` names the thing. Events carry both, so the app
// loads children for the thing while the tree keeps each placement's own open state.
//
// Each section's items are one WAI-ARIA navigation tree, so a section is one Tab stop:
//   - Up and Down move, Home and End jump, typing a letter jumps to the next item starting with it;
//   - Right opens an item or moves to its first child, Left closes it or moves to its parent;
//   - Enter follows the link (the browser's own), Shift+F10 or the Menu key opens its actions;
//   - Alt+Up and Alt+Down move a movable item among its siblings (in a `reorderable` section), Alt+Right
//     moves it into the item above, and Alt+Left moves it out of its parent.
// A drag does the same: in a `reorderable` section, a drop on a row's top or bottom edge places the
// item before or after it, and a drop on its middle (an item that `accepts`) moves it inside.
// Children may load lazily: an item with `hasChildren` and no children yet reports `RequestedExpand`, and
// shows `loading` until the app adds them. The app owns the data and every change: actions and drops
// are requests (`RequestedAction`, `RequestedMove`), and a refused move simply leaves the tree as it
// was, with the app's notice.

export const NavAction = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** destructive (delete, leave): agents name the item, and a person confirms */
	consequential: Schema.optional(Schema.Boolean),
	/** why it can't be done now: shown, and the action is skipped */
	disabled: Schema.optional(Schema.String),
})
export type NavAction = typeof NavAction.Type

export const NavItem = Schema.Struct({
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

export const NavSection = Schema.Struct({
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

export const NavProps = Schema.Struct({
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

const NavModel = Schema.Struct({
	/** items the person opened, and closed: over the app's `expanded` and the current item's parents */
	expanded: Schema.Array(Schema.String),
	shut: Schema.Array(Schema.String),
	closed: Schema.Array(Schema.String),
	focus: Schema.NullOr(Schema.String),
	/** the item whose actions menu is open, or was last: focus goes back to its row as the menu closes */
	menu: Schema.NullOr(Schema.String),
	menuOpen: Schema.Boolean,
	/** it was opened from its row's keys (Shift+F10, the Menu key): the menu starts on its first action */
	menuByKey: Schema.Boolean,
	/** the section whose add button shows its tooltip */
	addTip: Schema.NullOr(Schema.String),
	typed: Schema.String,
	/** where a drag would drop now, for the indicator */
	drop: Schema.NullOr(Schema.Struct({ id: Schema.String, place: Schema.Literals(["before", "after", "into"]) })),
	/** the item moved by keyboard: focus follows it to its new place */
	following: Schema.NullOr(Schema.String),
})
type NavModel = typeof NavModel.Type

export const NavMessage = UiSchema.TaggedEnum({
	ClickedSection: { section: Schema.String },
	ClickedSectionAdd: { section: Schema.String },
	PressedRowKey: { id: Schema.String, key: Schema.String },
	FocusedRow: { id: Schema.String },
	ToggledItem: { id: Schema.String },
	ActivatedItem: { id: Schema.String },
	RequestedOpenActions: { id: Schema.String },
	RequestedCloseActions: {},
	PickedAction: { id: Schema.String, action: Schema.String },
	ClickedItemAction: { id: Schema.String, action: Schema.String },
	RequestedOpenAddTip: { section: Schema.String },
	RequestedCloseAddTip: { section: Schema.String },
	/**
	 * `into` an item, or null for the section's top level; `before`, in a reorderable section: the
	 * sibling it goes before there, or null for last
	 */
	MovedItem: {
		id: Schema.String,
		into: Schema.NullOr(Schema.String),
		before: Schema.optional(Schema.NullOr(Schema.String)),
	},
	DraggedOver: { id: Schema.String, y: Schema.Number, height: Schema.Number },
	LeftDrop: { id: Schema.String },
	DroppedOnItem: { id: Schema.String, dragged: Schema.String, y: Schema.Number, height: Schema.Number },
	EndedDrag: {},
})

// Every event about an item names the placement (`id`) and what it stands for (`link`: the item's
// `link`, or its id when it has none).
export const NavEvents = UiSchema.TaggedEnum({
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

const linkOf = (item: NavItem) => item.link ?? item.id

// --- the tree ----------------------------------------------------------------------------------------

interface Row {
	readonly item: NavItem
	readonly section: NavSection
	readonly level: number
	readonly expandable: boolean
	readonly expanded: boolean
	readonly parent: string | null
}

const childrenOf = (section: NavSection) => {
	const ids = new Set(section.items.map((i) => i.id))
	const byParent = new Map<string | null, Array<NavItem>>()
	for (const item of section.items) {
		const parent = item.parent !== undefined && ids.has(item.parent) ? item.parent : null
		byParent.set(parent, [...(byParent.get(parent) ?? []), item])
	}
	return byParent
}

/** The rows a section shows, in order: the open items' children after them. */
const rowsOf = (section: NavSection, expanded: ReadonlyArray<string>): ReadonlyArray<Row> => {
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

const findItem = (props: NavProps, id: string) => {
	for (const section of props.sections) {
		const item = section.items.find((i) => i.id === id)
		if (item !== undefined) return { item, section }
	}
	return undefined
}

const ancestorsOf = (props: NavProps, id: string | null | undefined): ReadonlyArray<string> => {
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
const isCurrent = (props: NavProps, item: NavItem) =>
	props.current !== undefined && props.current !== null && (props.current === item.id || props.current === item.link)

const currentAncestors = (props: NavProps): ReadonlyArray<string> =>
	props.current === undefined || props.current === null
		? []
		: props.sections.flatMap((section) =>
				section.items.flatMap((item) => (isCurrent(props, item) ? ancestorsOf(props, item.id) : [])),
			)

/** The open items: the app's `expanded` and the current item's parents, as they are now, then the person's own opening and closing. */
const openItems = (props: NavProps, model: NavModel): ReadonlyArray<string> =>
	[...new Set([...(props.expanded ?? []), ...currentAncestors(props), ...model.expanded])].filter(
		(id) => !model.shut.includes(id),
	)

// --- moves -------------------------------------------------------------------------------------------

/** The items under `parent` (null: the top level) in a section, in order. */
const siblingsOf = (section: NavSection, parent: string | null) => childrenOf(section).get(parent) ?? []

/** Where an item sits: its section, and its parent (null at the top level). */
const placeOf = (props: NavProps, id: string) => {
	const found = findItem(props, id)
	if (found === undefined) return undefined
	const parent = found.item.parent !== undefined && found.section.items.some((i) => i.id === found.item.parent)
	return { ...found, parent: parent ? found.item.parent! : null }
}

/**
 * Why a move can't happen, or undefined when it can. `before` places it among the new siblings (a
 * reorderable section only); without it, it goes inside `into` wherever the app puts it.
 */
const moveProblem = (
	props: NavProps,
	id: string,
	into: string | null,
	before: string | null | undefined,
): string | undefined => {
	const from = placeOf(props, id)
	if (from?.item.movable !== true) return `${id} can't be moved.`
	if (into === id || (into !== null && ancestorsOf(props, into).includes(id))) return "An item can't move into itself."
	const target = into === null ? undefined : findItem(props, into)
	if (into !== null && target === undefined) return `No item ${into}.`
	const section = target?.section ?? from.section
	const sameParent = into === from.parent && section.id === from.section.id
	if (before !== undefined) {
		if (section.reorderable !== true) return "Its items can't be put in order."
		if (before === id) return "An item can't go before itself."
		if (before !== null && !siblingsOf(section, into).some((i) => i.id === before)) {
			return `${before} isn't in ${into ?? "the top level"}.`
		}
	}
	if (sameParent) return before === undefined ? "It's already there." : undefined
	if (into === null) return section.accepts === true ? undefined : "Its section doesn't take items."
	return target?.item.accepts === true ? undefined : `${into} doesn't take items.`
}

/** True when the move would leave the item where it is. */
const movesNothing = (props: NavProps, id: string, into: string | null, before: string | null | undefined) => {
	const from = placeOf(props, id)
	if (from === undefined || before === undefined || into !== from.parent) return false
	const siblings = siblingsOf(from.section, into).map((i) => i.id)
	const after = siblings[siblings.indexOf(id) + 1] ?? null
	return before === id || before === after
}

/** The sibling after `id` once `moving` is taken out: what "after id" means as a `before`. */
const nextSibling = (section: NavSection, parent: string | null, id: string, moving: string) => {
	const siblings = siblingsOf(section, parent).filter((i) => i.id !== moving)
	return siblings[siblings.findIndex((i) => i.id === id) + 1]?.id ?? null
}

type DropPlace = "before" | "after" | "into"

/** Where a drop at `y` on a row of `height` goes: its edges are before and after (reorderable sections), its middle inside. */
const dropPlace = (props: NavProps, target: string, y: number, height: number): DropPlace | null => {
	const found = findItem(props, target)
	if (found === undefined) return null
	const between = found.section.reorderable === true
	const into = found.item.accepts === true
	if (between && into) return y < height * 0.25 ? "before" : y > height * 0.75 ? "after" : "into"
	if (between) return y < height / 2 ? "before" : "after"
	return into ? "into" : null
}

/** The move a drop of `dragged` at `place` on `target` asks for. */
const dropMove = (props: NavProps, dragged: string, target: string, place: DropPlace) => {
	if (place === "into") return { into: target, before: undefined }
	const at = placeOf(props, target)!
	return {
		into: at.parent,
		before: place === "before" ? target : nextSibling(at.section, at.parent, target, dragged),
	}
}

const visibleRows = (props: NavProps, model: NavModel, section: NavSection) =>
	model.closed.includes(section.id) ? [] : rowsOf(section, openItems(props, model))

/** The person opens an item: it's open, whatever the app passed. */
const open_ = (model: NavModel, id: string) => ({
	expanded: [...model.expanded.filter((x) => x !== id), id],
	shut: model.shut.filter((x) => x !== id),
})
/** The person closes an item: it stays closed, even if the app lists it in `expanded`. */
const close = (model: NavModel, id: string) => ({
	expanded: model.expanded.filter((x) => x !== id),
	shut: [...model.shut.filter((x) => x !== id), id],
})

const Link = Html.ref("Nav.link", "a")
const Plain = Html.ref("Nav.plain", "div")

const silent = () => Component.noop

const focusRow = (item: NavItem) =>
	item.href === undefined ? HtmlCommand.focus(Plain.at(item.id), silent) : HtmlCommand.focus(Link.at(item.id), silent)

/** Focuses the row being followed when it mounts in its new place (after a keyboard move). */
const follow = (node: HTMLElement, want: boolean) => {
	if (!want) return
	const active = node.ownerDocument.activeElement
	// only while the person is in the navigation: focus that went elsewhere stays there
	if (active === null || active === node.ownerDocument.body || node.closest("nav")?.contains(active) === true) {
		if (active !== node) node.focus({ preventScroll: false })
	}
}

const FollowFocus = Mount.make(
	"Nav.FollowFocus",
	{ args: { want: Schema.Boolean } },
	(node: HTMLElement, { want }, changes) =>
		Effect.sync(() => follow(node, want)).pipe(
			Effect.andThen(Stream.runForEach(changes, (next) => Effect.sync(() => follow(node, next.want)))),
			Effect.as(Component.noop),
		),
)

const enabledActions = (item: NavItem) => (item.actions ?? []).filter((a) => a.disabled === undefined)

// --- agents ------------------------------------------------------------------------------------------

const SNAPSHOT_ROWS = 30

/** One row as agents read it. */
interface SnapshotItem {
	readonly id: string
	readonly label: string
	readonly level: number
	count?: number
	open?: boolean
	actions?: ReadonlyArray<string>
}

const NavAgent = Agent.contract({
	component: "Nav",
	message: NavMessage,
	id: (props: NavProps) => props.agentId ?? `nav:${props.label}`,
	label: (_model: NavModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			current: Schema.NullOr(Schema.String),
			sections: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					title: Schema.NullOr(Schema.String),
					closed: Schema.Boolean,
					items: Schema.Array(
						Schema.Struct({
							id: Schema.String,
							label: Schema.String,
							level: Schema.Number,
							count: Schema.optional(Schema.Number),
							open: Schema.optional(Schema.Boolean),
							actions: Schema.optional(Schema.Array(Schema.String)),
						}),
					),
				}),
			),
			more: Schema.Number,
		}),
		from: (model, props) => {
			let budget = SNAPSHOT_ROWS
			let more = 0
			const sections = props.sections.map((section) => {
				const rows = visibleRows(props, model, section)
				const shown = rows.slice(0, Math.max(0, budget))
				budget -= shown.length
				more += rows.length - shown.length
				return {
					id: section.id,
					title: section.title ?? null,
					closed: model.closed.includes(section.id),
					items: shown.map((row) => {
						const entry: SnapshotItem = { id: row.item.id, label: row.item.label, level: row.level }
						if (row.item.count !== undefined) entry.count = row.item.count
						if (row.expandable) entry.open = row.expanded
						const actions = enabledActions(row.item).map((a) => a.id)
						if (actions.length > 0) entry.actions = actions
						return entry
					}),
				}
			})
			return { current: props.current ?? null, sections, more }
		},
	},
	choices: (_model, props) =>
		props.sections.flatMap((section) =>
			section.items.map((item) => ({
				value: item.id,
				label: [
					section.title,
					...ancestorsOf(props, item.id)
						.toReversed()
						.map((id) => findItem(props, id)?.item.label),
					item.label,
				]
					.filter((part) => part !== undefined)
					.join(" › "),
			})),
		),
	actions: {
		ActivatedItem: {
			description: "Open an item by its id (see page_query for every item)",
			check: (_model, props, m: { readonly id: string }) =>
				findItem(props, m.id) === undefined ? `No item ${m.id}.` : undefined,
		},
		ToggledItem: {
			description: "Open or close an item's children",
			check: (model, props, m: { readonly id: string }) => {
				const found = findItem(props, m.id)
				if (found === undefined) return `No item ${m.id}.`
				return rowsOf(found.section, [...openItems(props, model), m.id]).some((r) => r.item.id === m.id && r.expandable)
					? undefined
					: `${found.item.label} has no children.`
			},
		},
		ClickedSection: {
			description: "Open or close a section",
			check: (_model, props, m: { readonly section: string }) =>
				props.sections.some((s) => s.id === m.section && s.title !== undefined)
					? undefined
					: `No section ${m.section}.`,
		},
		ClickedSectionAdd: {
			description: "Add to a section (its add button)",
			check: (_model, props, m: { readonly section: string }) =>
				props.sections.some((s) => s.id === m.section && s.add !== undefined)
					? undefined
					: `Section ${m.section} has no add button.`,
		},
		ClickedItemAction: {
			description: "Run one of an item's actions, by item id and action id",
			check: (_model, props, m: { readonly id: string; readonly action: string }) => {
				const action = findItem(props, m.id)?.item.actions?.find((a) => a.id === m.action)
				if (action === undefined) return `${m.id} has no action ${m.action}.`
				return action.disabled
			},
			consequential: (_model, props, m: { readonly id: string; readonly action: string }) =>
				findItem(props, m.id)?.item.actions?.find((a) => a.id === m.action)?.consequential === true,
			targetOf: (_model, props, m: { readonly id: string; readonly action: string }) => {
				const item = findItem(props, m.id)?.item
				return item === undefined ? null : { id: item.id, label: item.label }
			},
		},
		MovedItem: {
			description:
				"Move an item into another (into: its id) or to its section's top level (into: null). In a reorderable section, before: the sibling it goes before there, or null for last",
			check: (
				_model,
				props,
				m: { readonly id: string; readonly into: string | null; readonly before?: string | null | undefined },
			) => moveProblem(props, m.id, m.into, m.before),
		},
	},
})

// --- styles ------------------------------------------------------------------------------------------


const styles = stylex.create({
	nav: { display: "flex", flexDirection: "column", gap: space.lg },
	section: { display: "flex", flexDirection: "column", gap: space.px },
	header: { position: "relative", display: "flex", alignItems: "center", gap: space.xs },
	heading: { margin: 0, flexGrow: 1, minWidth: 0, fontSize: "inherit", fontWeight: "inherit" },
	title: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		width: "100%",
		height: { default: 24, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: "transparent",
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	// the section's caret: quiet until the heading is hovered or focused, always shown while closed
	caret: {
		display: "inline-block",
		fontSize: font.base,
		lineHeight: 1,
		// turns at once: trees open and close from the keyboard many times a day
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		// "›" mirrors itself in right-to-left text, so it turns the other way to point down
		rotate: { default: "90deg", ":dir(rtl)": "-90deg" },
		opacity: { default: 0, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, [stylex.when.ancestor(":focus-within")]: 1 },
	},
	caretClosed: { rotate: "0deg", opacity: 1 },
	tree: { display: "flex", flexDirection: "column", gap: space.px, margin: 0, padding: 0, listStyle: "none" },
	group: { display: "flex", flexDirection: "column", gap: space.px, margin: 0, padding: 0, listStyle: "none" },
	li: { position: "relative", display: "flex", flexDirection: "column" },
	row: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		// a fingertip needs 40px; a mouse gets the denser row
		height: { default: `calc(${density.row} - 8px)`, "@media (pointer: coarse)": density.row },
		paddingInlineEnd: space.md,
		borderRadius: corner.control,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		fontSize: font.base,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		userSelect: "none",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	current: { color: color.fg, fontWeight: 500, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	// dimmed by a quieter ink, not opacity, so the name still reads at 4.5:1
	muted: { color: color.faint },
	dropping: { backgroundColor: color.selected, outline: `1px dashed ${color.accent}` },
	// where a drop lands: a line above or below the row, or the row itself for inside
	// a finger resting on a row picks it up rather than opening the link's preview
	rowMovable: { WebkitTouchCallout: "none", userSelect: "none" },
	dropBefore: { boxShadow: `inset 0 2px 0 0 ${color.accent}` },
	dropAfter: { boxShadow: `inset 0 -2px 0 0 ${color.accent}` },
	withMore: { paddingInlineEnd: 32 },
	l1: { paddingInlineStart: space.md },
	l2: { paddingInlineStart: 28 },
	l3: { paddingInlineStart: 48 },
	l4: { paddingInlineStart: 68 },
	l5: { paddingInlineStart: 88 },
	chevron: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 16,
		height: 16,
		marginInlineStart: -4,
		borderRadius: `calc(${corner.control} - 2px)`,
		color: color.faint,
		fontSize: font.base,
		lineHeight: 1,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
	},
	chevronOpen: { rotate: "90deg" },
	chevronSpace: { display: "inline-block", flexShrink: 0, width: 16, marginInlineStart: -4 },
	label: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" },
	dot: { flexShrink: 0, width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.accent },
	badge: {
		fontVariantNumeric: "tabular-nums",
		flexShrink: 0,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.faint,
		fontSize: font.xs,
		fontWeight: 500,
		lineHeight: "18px",
	},
	count: { flexShrink: 0, minWidth: 16, textAlign: "end", color: color.faint, fontSize: font.xs, fontWeight: 500, fontVariantNumeric: "tabular-nums" },
	sr: {
		position: "absolute",
		width: 1,
		height: 1,
		margin: -1,
		padding: 0,
		overflow: "hidden",
		clipPath: "inset(50%)",
		whiteSpace: "nowrap",
		borderWidth: 0,
	},
	// the row's "…" and the section's "+": quiet until the row is hovered (people with a keyboard use
	// Shift+F10 on the row; the add button is in the Tab order)
	icon: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 22,
		height: 22,
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.base,
		lineHeight: 1,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	more: {
		position: "absolute",
		top: 3,
		insetInlineEnd: space.xs,
		// shown on a row's hover, and always on a touch screen, which has no hover to show it
		opacity: { default: 0, "@media (pointer: coarse)": 1, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, [stylex.when.siblingBefore(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 } },
	},
	moreOpen: { opacity: 1 },
	add: {
		opacity: { default: 0, "@media (pointer: coarse)": 1, ":focus-visible": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 } },
		// a finger gets 44px around the small "+"
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	loading: { height: 28, display: "flex", alignItems: "center", color: color.faint, fontSize: font.sm },
	empty: { paddingInline: space.md, paddingBlock: space.xs, color: color.faint, fontSize: font.sm },
	menu: {
		boxSizing: "border-box",
		margin: 0,
		minWidth: 180,
		padding: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	menuItem: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		width: "100%",
		height: density.control,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	menuItemDanger: { color: color.danger },
	menuItemDisabled: { color: color.faint, cursor: "not-allowed" },
	// a disabled action shows why under its label
	menuItemWithReason: {
		flexDirection: "column",
		alignItems: "flex-start",
		justifyContent: "center",
		gap: space.px,
		height: "auto",
		minHeight: density.control,
		paddingBlock: space.xs,
	},
	menuReason: { fontSize: font.xs, color: color.faint },
	// the browser's popover box, reset: the popup inside carries the look
	positioner: {
		margin: 0,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		overflow: "visible",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	contents: { display: "contents" },
	tip: {
		paddingInline: space.sm,
		paddingBlock: space.xxs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.tag,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.card,
		fontSize: font.xs,
		whiteSpace: "nowrap",
		pointerEvents: "none",
	},
})

const levels = [styles.l1, styles.l2, styles.l3, styles.l4, styles.l5] as const
const dropStyles = { before: styles.dropBefore, after: styles.dropAfter, into: styles.dropping } as const
/** An item dragged by pointer onto a row (by item id) or a section's title (""), or put back. */
const ItemDrag = dragSort("Nav.Drag", (event) => {
	switch (event.phase) {
		case "start":
		case "drop":
			return undefined
		case "cancel":
			return NavMessage.EndedDrag()
		case "over":
			return event.into === "" ? undefined : NavMessage.DraggedOver({ id: event.into, y: event.y, height: event.height })
		case "leave":
			return NavMessage.LeftDrop({ id: event.into })
		case "dropOn":
			return event.into === ""
				? NavMessage.MovedItem({ id: event.item, into: null })
				: NavMessage.DroppedOnItem({ id: event.into, dragged: event.item, y: event.y, height: event.height })
	}
})

// --- the component -----------------------------------------------------------------------------------

export const Nav = Html.component({
	name: "Nav",
	props: NavProps,
	model: NavModel,
	message: NavMessage,
	reads: { locale: localeSource, direction },
	events: NavEvents,
}).make({
	init: ($) => ({
		expanded: [],
		shut: [],
		closed: [...($.props.closed ?? [])],
		focus: null,
		menu: null,
		menuOpen: false,
		menuByKey: false,
		addTip: null,
		typed: "",
		drop: null,
		following: null,
	}),
	subscriptions: ($) => [NavAgent($)],
	update: {
		ClickedSection: ($, { section }) =>
			$.evolve({
				closed: (closed) => (closed.includes(section) ? closed.filter((s) => s !== section) : [...closed, section]),
			}),
		ClickedSectionAdd: ($, { section }) => $.emit(NavEvents.RequestedAdd({ section })),
		FocusedRow: ($, { id }) =>
			$.model.focus === id && ($.model.following === null || $.model.following === id)
				? $.model
				: $.evolve({ focus: id, following: $.model.following === id ? id : null }),
		ToggledItem: ($, { id }) => {
			const found = findItem($.props, id)
			if (found === undefined) return $.model
			const link = linkOf(found.item)
			const open = openItems($.props, $.model).includes(id)
			return open
				? $.evolve(close($.model, id)).emit(NavEvents.RequestedCollapse({ id, link }))
				: $.evolve(open_($.model, id)).emit(NavEvents.RequestedExpand({ id, link }))
		},
		ActivatedItem: ($, { id }) => {
			const found = findItem($.props, id)
			return found === undefined
				? $.model
				: $.evolve({ focus: id, following: null }).emit(NavEvents.RequestedOpen({ id, link: linkOf(found.item) }))
		},
		PressedRowKey: ($, { id, key }) => {
			const found = findItem($.props, id)
			if (found === undefined) return $.model
			const link = linkOf(found.item)
			const rows = visibleRows($.props, $.model, found.section)
			const index = rows.findIndex((r) => r.item.id === id)
			const row = rows[index]
			if (row === undefined) return $.model
			const moveTo = (target: Row | undefined) =>
				target === undefined
					? $.evolve({ typed: "" })
					: $.evolve({ focus: target.item.id, typed: "" }).run(focusRow(target.item))
			switch (inlineKey(key, $.reads.direction)) {
				case "ArrowDown":
					return moveTo(rows[index + 1])
				case "ArrowUp":
					return moveTo(rows[index - 1])
				case "Home":
					return moveTo(rows[0])
				case "End":
					return moveTo(rows.at(-1))
				case "ArrowRight":
					if (row.expandable && !row.expanded) {
						return $.evolve({ ...open_($.model, id), typed: "" }).emit(NavEvents.RequestedExpand({ id, link }))
					}
					return row.expanded ? moveTo(rows[index + 1]?.parent === id ? rows[index + 1] : undefined) : $.model
				case "ArrowLeft":
					if (row.expanded) {
						return $.evolve({ ...close($.model, id), typed: "" }).emit(NavEvents.RequestedCollapse({ id, link }))
					}
					return moveTo(rows.find((r) => r.item.id === row.parent))
				case "Enter":
					return $.emit(NavEvents.RequestedOpen({ id, link }))
				case "Alt+ArrowUp":
				case "Alt+ArrowDown":
				case "Alt+ArrowLeft":
				case "Alt+ArrowRight": {
					// moving by keyboard: the same request a drop makes, and focus follows the item
					const at = placeOf($.props, id)!
					const reorderable = at.section.reorderable === true
					const siblings = siblingsOf(at.section, at.parent)
					const index = siblings.findIndex((i) => i.id === id)
					let move: { readonly into: string | null; readonly before: string | null | undefined } | undefined
					if (key === "Alt+ArrowUp" && reorderable && index > 0) {
						move = { into: at.parent, before: siblings[index - 1]!.id }
					} else if (key === "Alt+ArrowDown" && reorderable && index < siblings.length - 1) {
						move = { into: at.parent, before: siblings[index + 2]?.id ?? null }
					} else if (key === "Alt+ArrowRight" && index > 0) {
						// into the item above, last
						move = { into: siblings[index - 1]!.id, before: reorderable ? null : undefined }
					} else if (key === "Alt+ArrowLeft" && at.parent !== null) {
						// out of its parent, just after it
						const parent = placeOf($.props, at.parent)!
						move = {
							into: parent.parent,
							before: reorderable ? nextSibling(at.section, parent.parent, at.parent, id) : undefined,
						}
					}
					if (move === undefined || moveProblem($.props, id, move.into, move.before) !== undefined) {
						return $.evolve({ typed: "" })
					}
					const opened = move.into !== null && move.into !== at.parent ? open_($.model, move.into) : {}
					return $.evolve({ ...opened, focus: id, following: id, typed: "" }).emit(
						NavEvents.RequestedMove({ id, link, into: move.into, section: at.section.id, before: move.before }),
					)
				}
				case "ContextMenu":
				case "F10": {
					// the menu opens against the row's "…" button, on its first action
					return enabledActions(row.item).length === 0 ? $.model : $.evolve({ menu: id, menuOpen: true, menuByKey: true, typed: "" })
				}
				default: {
					if (key.length !== 1) return $.model
					// typeahead: the next item starting with what was typed, from the one after this
					const after = [...rows.slice(index + 1), ...rows.slice(0, index + 1)]
					const find = (prefix: string) => after.find((r) => r.item.label.toLowerCase().startsWith(prefix))
					const extended = $.model.typed + key.toLowerCase()
					const typed = find(extended) === undefined ? key.toLowerCase() : extended
					const hit = typed === extended && $.model.typed !== "" ? find(extended) : find(typed)
					return hit === undefined
						? $.evolve({ typed: "" })
						: $.evolve({ focus: hit.item.id, typed }).run(focusRow(hit.item))
				}
			}
		},
		RequestedOpenActions: ($, { id }) =>
			(findItem($.props, id)?.item.actions ?? []).length === 0 || ($.model.menuOpen && $.model.menu === id)
				? $.model
				: $.evolve({ menu: id, menuOpen: true, menuByKey: false }),
		RequestedCloseActions: ($) => ($.model.menuOpen ? $.evolve({ menuOpen: false, menuByKey: false }) : $.model),
		// from the menu, which gives focus back to the row as it closes
		PickedAction: ($, { id, action }) => {
			const item = findItem($.props, id)?.item
			const chosen = item?.actions?.find((a) => a.id === action)
			if (item === undefined || chosen === undefined || chosen.disabled !== undefined) return $.model
			return $.evolve({ menuOpen: false, menuByKey: false }).emit(
				NavEvents.RequestedAction({ id, action, link: linkOf(item) }),
			)
		},
		ClickedItemAction: ($, { id, action }) => {
			const item = findItem($.props, id)?.item
			const chosen = item?.actions?.find((a) => a.id === action)
			if (item === undefined || chosen === undefined || chosen.disabled !== undefined) return $.model
			return $.evolve({ menuOpen: false, menuByKey: false })
				.emit(NavEvents.RequestedAction({ id, action, link: linkOf(item) }))
				.run(focusRow(item))
		},
		RequestedOpenAddTip: ($, { section }) => ($.model.addTip === section ? $.model : $.evolve({ addTip: section })),
		RequestedCloseAddTip: ($, { section }) => ($.model.addTip === section ? $.evolve({ addTip: null }) : $.model),
		MovedItem: ($, { id, into, before }) => {
			const found = findItem($.props, id)
			if (found === undefined || moveProblem($.props, id, into, before) !== undefined) return $.model
			if (movesNothing($.props, id, into, before)) return $.model
			return $.emit(
				NavEvents.RequestedMove({ id, link: linkOf(found.item), into, section: found.section.id, before }),
			)
		},
		DraggedOver: ($, { id, y, height }) => {
			const place = dropPlace($.props, id, y, height)
			const drop = place === null ? null : { id, place }
			return $.model.drop?.id === drop?.id && $.model.drop?.place === drop?.place ? $.model : $.evolve({ drop })
		},
		LeftDrop: ($, { id }) => ($.model.drop?.id === id ? $.evolve({ drop: null }) : $.model),
		EndedDrag: ($) => ($.model.drop === null ? $.model : $.evolve({ drop: null })),
		DroppedOnItem: ($, { id, dragged, y, height }) => {
			const place = dropPlace($.props, id, y, height)
			const cleared = $.evolve({ drop: null })
			const found = findItem($.props, dragged)
			if (place === null || found === undefined || dragged === id) return cleared
			const { into, before } = dropMove($.props, dragged, id, place)
			if (moveProblem($.props, dragged, into, before) !== undefined || movesNothing($.props, dragged, into, before)) {
				return cleared
			}
			return cleared.emit(
				NavEvents.RequestedMove({ id: dragged, link: linkOf(found.item), into, section: found.section.id, before }),
			)
		},
	},
	view: (h, model) => {
		const props = h.props
		const moreId = (id: string) => h.id("more", id)
		const allItems = props.sections.flatMap((s) => s.items)
		const itemOfTrigger = new Map(allItems.map((i) => [moreId(i.id), i.id]))
		const menuItem = model.menu === null ? undefined : findItem(props, model.menu)?.item
		const menuOpen = model.menuOpen && menuItem !== undefined
		const menuActions = menuOpen ? (menuItem.actions ?? []) : []
		return Menu(h, {
			props: {
				open: menuOpen,
				triggerId: menuItem === undefined ? null : moreId(menuItem.id),
				items: menuActions.map((a) => ({ value: a.id, label: a.label, disabled: a.disabled !== undefined })),
				// opened from the row's keys, which the menu can't see: it starts on the first action
				...(model.menuByKey ? { openMethod: "keyboard" as const, openReason: "trigger-press" as const } : {}),
				// not modal: the rest of the page stays usable, and a press outside closes it
				modal: false,
				side: "bottom",
				align: "start",
				sideOffset: 0,
			},
			onEmit: only({
				RequestedOpen: ({ triggerId }) => {
					const id = triggerId === null ? undefined : itemOfTrigger.get(triggerId)
					return id === undefined ? undefined : NavMessage.RequestedOpenActions({ id })
				},
				RequestedClose: () => NavMessage.RequestedCloseActions(),
				Picked: ({ value }) =>
					menuItem === undefined ? undefined : NavMessage.PickedAction({ id: menuItem.id, action: value }),
			}),
			view: (menu) => {
				const itemRow = (
					row: Row,
					tabStop: string | null,
					rows: ReadonlyArray<Row>,
				): View.Content<typeof NavMessage.Type> => {
					const { item } = row
					const current = isCurrent(props, item)
					const actions = item.actions ?? []
					const countText =
						item.count === undefined
							? undefined
							: `, ${item.count}${item.countLabel === undefined ? "" : ` ${item.countLabel}`}`
					const content = [
						row.expandable
							? h.span
									.attrs({ "aria-hidden": "true", ...sx(styles.chevron, row.expanded && styles.chevronOpen) })
									.on("click", NavMessage.ToggledItem({ id: item.id }), { preventDefault: true })
									.children("›")
							: h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevronSpace) }),
						item.glyph !== undefined &&
							GlyphView(h, item.glyph).attr("aria-hidden", item.glyph._tag === "Text" ? "true" : undefined),
						h.span.attrs(sx(styles.label)).children(item.label),
						item.attention === true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
						item.attention && h.span.attrs(sx(styles.sr)).children(t(h, "nav.needsYou")),
						item.badge !== undefined && h.span.attrs(sx(styles.badge)).children(item.badge),
						item.count !== undefined &&
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.count) }).children(formatNumber(item.count)),
						countText !== undefined && h.span.attrs(sx(styles.sr)).children(countText),
					]
					const attrs = {
						role: "treeitem",
						tabindex: tabStop === item.id ? "0" : "-1",
						"aria-level": String(row.level),
						"aria-expanded": row.expandable ? `${row.expanded}` : undefined,
						"aria-current": current ? "page" : undefined,
						"aria-keyshortcuts":
							[
								actions.length > 0 ? "Shift+F10" : undefined,
								item.movable === true ? "Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight" : undefined,
							]
								.filter((k) => k !== undefined)
								.join(" ") || undefined,
						"aria-describedby": item.movable === true ? h.id("move-hint", row.section.id) : undefined,
						"aria-busy": item.loading === true ? "true" : undefined,
						...sx(
							styles.row,
							levels[Math.min(row.level, levels.length) - 1],
							current && styles.current,
							item.muted && styles.muted,
							actions.length > 0 && styles.withMore,
							model.drop?.id === item.id && dropStyles[model.drop.place],
							item.movable === true && styles.rowMovable,
							stylex.defaultMarker(),
						),
						...(item.movable === true ? dragSortAttrs.item(item.id) : {}),
						// a drop target when it takes items inside, or when its siblings can be put in order around it
						...(item.accepts === true || row.section.reorderable === true ? dragSortAttrs.into(item.id) : {}),
					} satisfies Html.Attributes
					const onKey = (press: {
						readonly key: string
						readonly shift: boolean
						readonly ctrl: boolean
						readonly meta: boolean
						readonly alt: boolean
					}) => {
						const { key, shift } = press
						// Alt+arrows move a movable item
						if (press.alt && !press.ctrl && !press.meta && !shift && item.movable === true && key.startsWith("Arrow")) {
							return NavMessage.PressedRowKey({ id: item.id, key: `Alt+${key}` })
						}
						// other shortcuts with a modifier belong to the app (Mod+K) or the browser
						if (press.ctrl || press.meta || press.alt) return undefined
						if (key === "F10" && !shift) return undefined
						if (key === "Enter" && item.href !== undefined) return undefined
						if (key === " " || key === "Tab" || key === "Escape") return undefined
						return NavMessage.PressedRowKey({ id: item.id, key })
					}
					const base =
						item.href === undefined
							? h.div
									.ref(Plain.at(item.id))
									.attrs(attrs)
									.on("click", NavMessage.ActivatedItem({ id: item.id }))
							: h.a.ref(Link.at(item.id)).attrs({ ...attrs, href: item.href })
					const target = base
					const childRows = rows.filter((r) => r.parent === item.id)
					return h.li
						.key(item.id)
						.attrs({ role: "none", ...sx(styles.li) })
						.children(
							// focus comes back to the row when its actions menu closes
							(model.menu === item.id ? menu.finalFocus(target) : target)
								.onMount(FollowFocus({ want: model.following === item.id }))
								.on("focus", NavMessage.FocusedRow({ id: item.id }))
								.on("keydown", onKey, { preventDefault: true })
								.children(...content),
							actions.length > 0 &&
								menu
									.trigger({ element: h.button.attr("id", moreId(item.id)) })
									.attrs({
										tabindex: "-1",
										// a tree holds only its items: the row's Shift+F10 opens this same menu for the
										// keyboard and screen readers, so the button is for the pointer alone
										"aria-hidden": "true",
										"aria-label": t(h, "nav.actionsForLabel", { label: item.label }),
										...sx(styles.icon, styles.more, menuOpen && model.menu === item.id && styles.moreOpen),
									})
									.children("…"),
							row.expanded &&
								h.ul
									.attrs({ role: "group", "aria-busy": item.loading === true ? "true" : undefined, ...sx(styles.group) })
									.children(
										...childRows.map((child) => itemRow(child, tabStop, rows)),
										item.loading === true &&
											childRows.length === 0 &&
											h.li
												.attrs({ role: "none", ...sx(styles.loading, levels[Math.min(row.level + 1, levels.length) - 1]) })
												.children(t(h, "nav.loading")),
									),
						)
				}

				const nav = h.nav.attrs({ "aria-label": props.label, ...sx(styles.nav) })
				// one tooltip group: after the first add button's tip, the next ones show at once
				return TooltipProvider(h, { props: {}, view: () => (props.sections.some((s) => s.items.some((i) => i.movable === true)) ? nav.onMount(ItemDrag({})) : nav).children(
					...props.sections.map((section) => {
						const closed = model.closed.includes(section.id)
						const rows = visibleRows(props, model, section)
						const titleId = h.id("title", section.id)
						const treeId = h.id("tree", section.id)
						// one Tab stop per tree: the focused row, else the current item, else the first
						const tabStop =
							rows.find((r) => r.item.id === model.focus)?.item.id ??
							rows.find((r) => r.item.id === props.current)?.item.id ??
							rows[0]?.item.id ??
							null
						const title =
							section.title !== undefined &&
							h.div.attrs(sx(styles.header)).children(
								h.h2.attrs(sx(styles.heading)).children(
									h.button
										.attrs({
											type: "button",
											id: titleId,
											...(section.accepts === true ? dragSortAttrs.into("") : {}),
											"aria-expanded": `${!closed}`,
											"aria-controls": closed || section.items.length === 0 ? undefined : treeId,
											...sx(styles.title),
										})
										.on("click", NavMessage.ClickedSection({ section: section.id }))
										.children(
											h.span.children(section.title),
											h.span
												.attrs({ "aria-hidden": "true", ...sx(styles.caret, closed && styles.caretClosed) })
												.children("›"),
										),
								),
								section.add !== undefined &&
									Tooltip(h, {
										key: section.id,
										props: { open: model.addTip === section.id, side: "top", sideOffset: 4 },
										onEmit: {
											RequestedOpen: () => NavMessage.RequestedOpenAddTip({ section: section.id }),
											RequestedClose: () => NavMessage.RequestedCloseAddTip({ section: section.id }),
										},
										// the button's name is its label; the tooltip shows it on hover and keyboard focus
										view: (tooltip) =>
											h.span.attrs(sx(styles.contents)).children(
												tooltip
													.trigger(h.button)
													.attrs({ type: "button", "aria-label": section.add, ...sx(styles.icon, styles.add) })
													.on("click", NavMessage.ClickedSectionAdd({ section: section.id }))
													.children("+"),
												tooltip
													.positioner(h.div)
													.attrs(sx(styles.positioner))
													.children(tooltip.popup(h.div).attrs(sx(styles.tip)).children(section.add)),
											),
									}),
							)
						const topRows = rows.filter((r) => r.level === 1)
						const movable = section.items.some((i) => i.movable === true)
						return h.div
							.key(section.id)
							.attrs(sx(styles.section, stylex.defaultMarker()))
							.children(
								title,
								!closed &&
									(section.items.length === 0
										? section.empty !== undefined && h.p.attrs(sx(styles.empty)).children(section.empty)
										: h.ul
												.attrs({
													id: treeId,
													role: "tree",
													"aria-labelledby": section.title === undefined ? undefined : titleId,
													"aria-label": section.title === undefined ? props.label : undefined,
													...sx(styles.tree),
												})
												.children(...topRows.map((row) => itemRow(row, tabStop, rows)))),
								movable &&
									h.span
										.attrs({ id: h.id("move-hint", section.id), hidden: "", ...sx(styles.sr) })
										.children(
											section.reorderable === true ? t(h, "nav.altUpOrAlt") : t(h, "nav.altRightMovesIt"),
										),
							)
					}),
					// one menu for every row: it opens against the "…" button of the row it's for
					menu
						.positioner(h.div)
						.attrs(sx(styles.positioner))
						.children(
							menu
								.popup(h.div)
								// named by its trigger: "Actions for …"
								.attrs(sx(motionStyles.popup, styles.menu))
								.children(
									...menuActions.map((action) => {
										const reasonId = h.id("reason", action.id)
										const labelId = h.id("action", action.id)
										return menu
											.item({ element: h.div, value: action.id })
											.attrs({
												"aria-labelledby": action.disabled === undefined ? undefined : labelId,
												"aria-describedby": action.disabled === undefined ? undefined : reasonId,
												...sx(
													styles.menuItem,
													action.consequential && styles.menuItemDanger,
													action.disabled !== undefined && styles.menuItemDisabled,
													action.disabled !== undefined && styles.menuItemWithReason,
												),
											})
											.children(
												action.disabled === undefined
													? action.label
													: h.span.attrs({ id: labelId }).children(action.label),
												// why it can't be done now: visible, and read as the item's description
												action.disabled !== undefined &&
													h.span.attrs({ id: reasonId, ...sx(styles.menuReason) }).children(action.disabled),
											)
									}),
								),
						),
				) })
			},
		})
	},
})
