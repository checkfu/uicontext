import { Link } from "@effect/ui-native/kit/Link"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "../domain/Format.ts"
import { labels } from "../locale/labels.ts"
import { navLabels } from "../locale/en/nav.ts"
import { actionRequest, findItem, type NavItem, NavLogic, NavMessage, type NavSection, openItems, type Row, rowsOf } from "../Nav.core.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon, PathIcon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels(navLabels)

// The sidebar on a phone, for a drawer: sections of a tree of items, each a row a finger can hit.
// A row with an `href` is a link the Router follows; one without reports `RequestedOpen`. The chevron
// opens and closes an item, a section's title folds it, and a long press on a row lists its actions
// in a sheet. It takes the browser's props and reports the same events, but moves: a phone drags to
// scroll.
//
//   Nav(h, { props: { label: "Workspace", sections, current: "eng" },
//     onEmit: { RequestedAction: ({ id, action }) => Msg.RequestedItemAction({ id, action }) } })

// a phone adds the item whose actions show in a sheet, and the long press that opens it
const PhoneModel = Schema.Struct({ actions: Schema.NullOr(Schema.String) })

const PhoneMessage = UiSchema.TaggedEnum({
	LongPressedItem: { id: Schema.String },
	ClosedActions: {},
})

const styles = themed((t) => ({
	root: { gap: t.space.md },
	section: { gap: t.space.xxs },
	head: { flexDirection: "row", alignItems: "center", minHeight: t.density.control },
	title: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.control, paddingHorizontal: t.space.md },
	titleText: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.faint },
	add: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	row: { flexDirection: "row", alignItems: "center", minHeight: t.density.navRow, borderRadius: t.corner.control },
	current: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	chevron: { width: 32, height: t.density.navRow, alignItems: "center", justifyContent: "center" },
	spacer: { width: 32 },
	body: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.navRow, paddingEnd: t.space.md },
	label: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	labelCurrent: { fontWeight: t.weight.semibold },
	muted: { opacity: 0.55 },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.accent },
	badge: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.sm, borderRadius: t.corner.tag, backgroundColor: t.color.hover, overflow: "hidden" },
	count: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	note: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	action: { flexDirection: "row", alignItems: "center", minHeight: t.density.navRow, paddingHorizontal: t.space.md, borderRadius: t.corner.control, marginHorizontal: -t.space.md },
	actionText: { flex: 1, gap: t.space.xxs },
	actionLabel: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg },
	danger: { color: t.color.danger },
	why: { ...t.type.meta, color: t.color.muted },
	disabled: { opacity: t.state.disabled },
} as const))

const RIGHT = "M9 6l6 6-6 6"
const DOWN = "M6 9l6 6 6-6"

export const Nav = Native.component(NavLogic, { message: PhoneMessage, model: PhoneModel }).make({
	init: () => ({ actions: null }),
	update: {
		LongPressedItem: ($, { id }) => ((findItem($.props, id)?.item.actions?.length ?? 0) > 0 ? $.evolve({ actions: () => id }) : $.model),
		ClosedActions: ($) => $.evolve({ actions: () => null }),
		// after the shared rules: a picked action closes the sheet
		PickedAction: ($, { id, action }) => (actionRequest($.props, id, action) === undefined ? $.model : $.evolve({ actions: () => null })),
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
				...(hasActions ? { onLongPress: PhoneMessage.LongPressedItem({ id: item.id }) } : {}),
				props: { ...pressFeedback(s.pressed) },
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
					: Pressable(h, { onPress: NavMessage.ActivatedItem({ id: item.id }), ...press })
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
						? Pressable(h, { onPress: NavMessage.ToggledItem({ id: item.id }), props: { ...pressFeedback(s.pressed), hitSlop: 4 } })
								.style(s.chevron)
								.prop("role", "button")
								.prop("accessibilityLabel", item.label)
								.prop("accessibilityState", a11yState({ expanded }))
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
							Pressable(h, { onPress: NavMessage.ClickedSection({ section: sec.id }), props: { ...pressFeedback(s.pressed) } })
								.style(s.title)
								.prop("role", "button")
								.prop("accessibilityLabel", sec.title)
								.prop("accessibilityState", a11yState({ expanded: !folded }))
								.children(
									h.text.style(s.titleText).prop("role", "heading").children(sec.title),
									PathIcon(h, folded ? RIGHT : DOWN, { size: 12, color: theme.color.faint }),
								),
							sec.add !== undefined &&
								Pressable(h, { onPress: NavMessage.ClickedSectionAdd({ section: sec.id }), props: { ...pressFeedback(s.pressed), hitSlop: 4 } })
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
					onOpenChange: (opened) => (opened ? undefined : PhoneMessage.ClosedActions()),
					children: (acting?.actions ?? []).map((action) =>
						Pressable(h, action.disabled === undefined ? { onPress: NavMessage.PickedAction({ id: (acting as NavItem).id, action: action.id }), props: { ...pressFeedback(s.pressed) } } : {})
							.key(action.id)
							.style({ ...s.action, ...(action.disabled === undefined ? {} : s.disabled) })
							.prop("role", "menuitem")
							.prop("accessibilityLabel", action.label)
							.prop("accessibilityHint", action.disabled)
							.prop("accessibilityState", a11yState({ disabled: action.disabled !== undefined }))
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
