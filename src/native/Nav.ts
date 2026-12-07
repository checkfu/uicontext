import { Link } from "@effect/ui-native/kit/Link"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "../domain/Format.ts"
import { labels } from "../locale/labels.ts"
import { navLabels } from "../locale/en/nav.ts"
import { currentAncestors, findItem, linkOf, NavEvents, type NavItem, NavProps, type NavSection, type Row, rowsOf } from "../Nav.core.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon, PathIcon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, themeSource } from "./Theme.ts"

const { t } = labels(navLabels)

// The sidebar on a phone, for a drawer: sections of a tree of items, each a row a finger can hit.
// A row with an `href` is a link the Router follows; one without reports `RequestedOpen`. The chevron
// opens and closes an item, a section's title folds it, and a long press on a row lists its actions
// in a sheet. It takes the browser's props and reports the same events, but moves: a phone drags to
// scroll.
//
//   Nav(h, { props: { label: "Workspace", sections, current: "eng" },
//     onEmit: { RequestedAction: ({ id, action }) => Msg.RequestedItemAction({ id, action }) } })

const NavModel = Schema.Struct({
	/** items the person opened, and closed, over the app's `expanded` and the current item's parents */
	expanded: Schema.Array(Schema.String),
	shut: Schema.Array(Schema.String),
	/** sections folded by their title */
	closed: Schema.Array(Schema.String),
	/** the item whose actions show in a sheet */
	actions: Schema.NullOr(Schema.String),
})
type NavModel = typeof NavModel.Type

const NavMessage = UiSchema.TaggedEnum({
	ToggledItem: { id: Schema.String },
	PressedItem: { id: Schema.String },
	ToggledSection: { section: Schema.String },
	PressedAdd: { section: Schema.String },
	LongPressedItem: { id: Schema.String },
	ClosedActions: {},
	PickedAction: { id: Schema.String, action: Schema.String },
})

const openItems = (props: NavProps, model: NavModel): ReadonlyArray<string> =>
	[...new Set([...(props.expanded ?? []), ...currentAncestors(props), ...model.expanded])].filter((id) => !model.shut.includes(id))

const styles = themed((t) => ({
	root: { gap: t.space.md },
	section: { gap: t.space.xxs },
	head: { flexDirection: "row", alignItems: "center", minHeight: t.density.control },
	title: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.control, paddingHorizontal: t.space.md },
	titleText: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.faint },
	add: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	row: { flexDirection: "row", alignItems: "center", minHeight: t.density.row, borderRadius: t.corner.control },
	current: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	chevron: { width: 32, height: t.density.row, alignItems: "center", justifyContent: "center" },
	spacer: { width: 32 },
	body: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingEnd: t.space.md },
	label: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	labelCurrent: { fontWeight: t.weight.semibold },
	muted: { opacity: 0.55 },
	dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: t.color.accent },
	badge: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.sm, borderRadius: t.corner.tag, backgroundColor: t.color.hover, overflow: "hidden" },
	count: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	note: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	action: { flexDirection: "row", alignItems: "center", minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control, marginHorizontal: -t.space.md },
	actionText: { flex: 1, gap: t.space.xxs },
	actionLabel: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg },
	danger: { color: t.color.danger },
	why: { ...t.type.meta, color: t.color.muted },
	disabled: { opacity: 0.5 },
} as const))

const RIGHT = "M9 6l6 6-6 6"
const DOWN = "M6 9l6 6 6-6"

export const Nav = Native.component({
	name: "Nav",
	props: NavProps,
	model: NavModel,
	message: NavMessage,
	events: NavEvents,
	reads: { theme: themeSource },
}).make({
	init: ($) => ({ expanded: [], shut: [], closed: $.props.closed ?? [], actions: null }),
	update: {
		ToggledItem: ($, { id }) => {
			const found = findItem($.props, id)
			if (found === undefined) return $.model
			const open = openItems($.props, $.model).includes(id)
			const link = linkOf(found.item)
			return open
				? $.evolve({ shut: (shut) => [...shut, id], expanded: (ids) => ids.filter((x) => x !== id) }).emit(NavEvents.RequestedCollapse({ id, link }))
				: $.evolve({ expanded: (ids) => [...ids, id], shut: (shut) => shut.filter((x) => x !== id) }).emit(NavEvents.RequestedExpand({ id, link }))
		},
		PressedItem: ($, { id }) => {
			const found = findItem($.props, id)
			return found === undefined ? $.model : $.emit(NavEvents.RequestedOpen({ id, link: linkOf(found.item) }))
		},
		ToggledSection: ($, { section }) =>
			$.evolve({ closed: (closed) => (closed.includes(section) ? closed.filter((x) => x !== section) : [...closed, section]) }),
		PressedAdd: ($, { section }) => $.emit(NavEvents.RequestedAdd({ section })),
		LongPressedItem: ($, { id }) => ((findItem($.props, id)?.item.actions?.length ?? 0) > 0 ? $.evolve({ actions: () => id }) : $.model),
		ClosedActions: ($) => $.evolve({ actions: () => null }),
		PickedAction: ($, { id, action }) => {
			const found = findItem($.props, id)
			const picked = found?.item.actions?.find((a) => a.id === action)
			if (found === undefined || picked === undefined || picked.disabled !== undefined) return $.model
			return $.evolve({ actions: () => null }).emit(NavEvents.RequestedAction({ id, action, link: linkOf(found.item) }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const open = openItems(props, model)

		const row = ({ item, level, expandable, expanded }: Row) => {
			// `current` names a placement, or a link: then every placement of it is current
			const here = props.current !== undefined && props.current !== null && (props.current === item.id || props.current === item.link)
			const said = [
				item.label,
				item.count === undefined ? "" : `, ${formatNumber(item.count)}${item.countLabel === undefined ? "" : ` ${item.countLabel}`}`,
				item.attention === true ? t(h, "nav.needsYou") : "",
				item.badge === undefined ? "" : `, ${item.badge}`,
			].join("")
			const hasActions = (item.actions?.length ?? 0) > 0
			const content = [
				item.glyph !== undefined && GlyphView(h, item.glyph, 18),
				h.text.style({ ...s.label, ...(here ? s.labelCurrent : {}) }).prop("numberOfLines", 1).children(item.label),
				item.loading === true && h.text.style(s.count).children(t(h, "nav.loading")),
				item.attention === true && h.view.style(s.dot),
				item.badge !== undefined && h.text.style(s.badge).children(item.badge),
				item.count !== undefined && h.text.style(s.count).children(formatNumber(item.count)),
			]
			const press = {
				...(hasActions ? { onLongPress: NavMessage.LongPressedItem({ id: item.id }) } : {}),
				props: { pressedStyle: s.pressed },
			}
			const style = { ...s.body, ...(item.muted === true ? s.muted : {}) }
			const state = { selected: here, ...(expandable ? { expanded } : {}) }
			const hint = hasActions ? t(h, "nav.actionsForLabel", { label: item.label }) : undefined
			// a link the Router follows, or a row that reports RequestedOpen
			const body =
				item.href !== undefined
					? Link(h, { href: item.href, ...press })
							.style(style)
							.prop("role", "link")
							.prop("accessibilityLabel", said)
							.prop("accessibilityHint", hint)
							.prop("accessibilityState", state)
							.children(...content)
					: Pressable(h, { onPress: NavMessage.PressedItem({ id: item.id }), ...press })
							.style(style)
							.prop("role", "button")
							.prop("accessibilityLabel", said)
							.prop("accessibilityHint", hint)
							.prop("accessibilityState", state)
							.children(...content)
			return h.view
				.key(item.id)
				.style({ ...s.row, ...(here ? s.current : {}), paddingStart: (level - 1) * theme.space.lg })
				.children(
					expandable
						? Pressable(h, { onPress: NavMessage.ToggledItem({ id: item.id }), props: { pressedStyle: s.pressed, hitSlop: 4 } })
								.style(s.chevron)
								.prop("role", "button")
								.prop("accessibilityLabel", item.label)
								.prop("accessibilityState", { expanded })
								.children(PathIcon(h, expanded ? DOWN : RIGHT, { size: 14, color: theme.color.faint }))
						: h.view.style(s.spacer),
					body,
				)
		}

		const section = (sec: NavSection) => {
			const folded = model.closed.includes(sec.id)
			const rows = folded ? [] : rowsOf(sec, open)
			return h.view
				.key(sec.id)
				.style(s.section)
				.children(
					sec.title !== undefined &&
						h.view.style(s.head).children(
							Pressable(h, { onPress: NavMessage.ToggledSection({ section: sec.id }), props: { pressedStyle: s.pressed } })
								.style(s.title)
								.prop("role", "button")
								.prop("accessibilityLabel", sec.title)
								.prop("accessibilityState", { expanded: !folded })
								.children(
									h.text.style(s.titleText).prop("role", "heading").children(sec.title),
									PathIcon(h, folded ? RIGHT : DOWN, { size: 12, color: theme.color.faint }),
								),
							sec.add !== undefined &&
								Pressable(h, { onPress: NavMessage.PressedAdd({ section: sec.id }), props: { pressedStyle: s.pressed, hitSlop: 4 } })
									.style(s.add)
									.prop("role", "button")
									.prop("accessibilityLabel", sec.add)
									.children(Icon(h, "plus", { size: 16, color: theme.color.muted })),
						),
					!folded && sec.items.length === 0 && sec.empty !== undefined && h.text.style(s.note).children(sec.empty),
					rows.map(row),
				)
		}

		const acting = model.actions === null ? undefined : findItem(props, model.actions)?.item
		return h.view
			.style(s.root)
			.prop("role", "navigation")
			.prop("accessibilityLabel", props.label)
			.children(
				props.sections.map(section),
				Sheet(h, {
					key: "actions",
					open: acting !== undefined,
					title: acting?.label ?? "",
					onOpenChange: (opened) => (opened ? undefined : NavMessage.ClosedActions()),
					children: (acting?.actions ?? []).map((action) =>
						Pressable(h, action.disabled === undefined ? { onPress: NavMessage.PickedAction({ id: (acting as NavItem).id, action: action.id }), props: { pressedStyle: s.pressed } } : {})
							.key(action.id)
							.style({ ...s.action, ...(action.disabled === undefined ? {} : s.disabled) })
							.prop("role", "menuitem")
							.prop("accessibilityLabel", action.label)
							.prop("accessibilityHint", action.disabled)
							.prop("accessibilityState", { disabled: action.disabled !== undefined })
							.children(
								h.view.style(s.actionText).children(
									h.text.style({ ...s.actionLabel, ...(action.consequential === true ? s.danger : {}) }).children(action.label),
									action.disabled !== undefined && h.text.style(s.why).children(action.disabled),
								),
							),
					),
				}),
			)
	},
})
