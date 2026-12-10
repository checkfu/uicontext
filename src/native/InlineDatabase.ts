import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { formatNumber } from "../domain/Format.ts"
import { type DatabaseLayout, InlineDatabaseLogic, InlineDatabaseMessage, createEntries, may } from "../InlineDatabase.core.ts"
import { labels } from "../locale/labels.ts"
import { inlineDatabaseLabels } from "../locale/en/inlineDatabase.ts"
import { Button } from "./Button.ts"
import { Menu } from "./Menu.ts"
import { only } from "../Emit.ts"
import { Icon, type IconName } from "./Icon.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState, tabRole } from "./AccessibilityState.ts"

export { InlineDatabaseEvents, InlineDatabaseProps } from "../InlineDatabase.core.ts"

const { t } = labels(inlineDatabaseLabels)

// An inline database on a phone: the browser's frame (../InlineDatabase.core.ts) as a card in the
// page. The title renames on a press; the saved views sit in one row of tabs that scrolls sideways;
// the app draws the records in the `view` slot, a few rows as a preview, and Open shows the whole
// collection on a screen of its own.
//
//   InlineDatabase(h, {
//     key: block.id,
//     props: { block: block.id, title: "Launch tasks", views, view: model.view, count: tasks.length },
//     onEmit: { RequestedView: ({ view }) => Msg.PickedView({ view }), RequestedOpen: () => Msg.Opened(), ... },
//     slots: { view: preview },
//   })

const layoutIcon: Record<DatabaseLayout, IconName> = { table: "grid", board: "board", gallery: "files", list: "issues", calendar: "calendar", timeline: "timeline", chart: "chart", form: "note" }

const styles = themed((t) => ({
	frame: {
		gap: t.space.sm,
		paddingVertical: t.space.md,
		paddingHorizontal: t.space.md,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	header: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control },
	title: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, borderRadius: t.corner.control },
	titlePressed: { opacity: t.state.pressed },
	titleText: { ...t.type.cardTitle, fontSize: t.font.lg, color: t.color.fg, flexShrink: 1 },
	count: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted, fontVariant: ["tabular-nums"] },
	linked: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted },
	spacer: { flex: 1 },
	rename: { flex: 1 },
	tabs: { marginHorizontal: -t.space.md, flexGrow: 0 },
	tabsContent: { flexDirection: "row", gap: t.space.xs, paddingHorizontal: t.space.md },
	tab: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.xs,
		height: t.density.control,
		paddingHorizontal: t.space.md,
		borderRadius: t.corner.pill,
		borderCurve: "continuous",
	},
	tabOn: { backgroundColor: t.color.selected },
	tabPressed: { backgroundColor: t.color.hover },
	tabText: { ...t.type.control, fontWeight: t.weight.regular, color: t.color.muted },
	tabTextOn: { fontWeight: t.weight.semibold, color: t.color.fg },
	body: { gap: t.space.xs },
	busy: { opacity: 0.5 },
	loading: { gap: t.space.sm, paddingVertical: t.space.xs },
	bar: { height: 14, borderRadius: t.corner.tag, backgroundColor: t.color.selected },
	empty: { alignItems: "flex-start", gap: t.space.sm, paddingVertical: t.space.md },
	emptyText: { ...t.type.body, color: t.color.muted },
} as const))

/** A collection inside a page: its title, its views as tabs, the records the app draws, Open and New. */
export const InlineDatabase = Native.component(InlineDatabaseLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const loading = props.loading === true
		const tabs = props.views.length > 1 &&
			h.scroll
				.horizontal()
				.style(s.tabs)
				.contentContainerStyle(s.tabsContent)
				.prop("role", "tablist")
				.prop("accessibilityLabel", t(h, "inlineDatabase.titleViews", { title: props.title }))
				.children(
					...props.views.map((v) => {
						const on = v.id === props.view
						return Pressable(h, { onPress: InlineDatabaseMessage.ClickedView({ view: v.id }), props: { ...pressFeedback(s.tabPressed) } })
							.key(v.id)
							.style({ ...s.tab, ...(on ? s.tabOn : {}) })
							.prop("role", tabRole(themeOf(h).os))
							.prop("accessibilityLabel", v.label)
							.prop("accessibilityState", a11yState({ selected: on }))
							.prop("testID", `database-view-${v.id}`)
							.children(
								Icon(h, layoutIcon[v.layout], { size: 14, color: on ? theme.color.fg : theme.color.muted }),
								h.text.style({ ...s.tabText, ...(on ? s.tabTextOn : {}) }).prop("numberOfLines", 1).children(v.label),
							)
					}),
				)
		// a linked view's arrow: the records are another database's
		const linkedMark = props.linked !== undefined && h.text.style(s.linked).prop("importantForAccessibility", "no").children("↗")
		const create = (label: string) =>
			Button(h, { label, size: "sm", emphasis: "ghost", icon: Icon(h, "plus", 14), onPress: InlineDatabaseMessage.ClickedCreate() })

		return h.view.style(s.frame).prop("testID", `database-${props.block}`).children(
			h.view.style(s.header).children(
				model.renaming
					? h.view.style(s.rename).children(TextField(h, {
						label: t(h, "inlineDatabase.databaseName"),
						value: model.draft,
						size: "sm",
						returnKey: "done",
						onChange: (value) => InlineDatabaseMessage.UpdatedTitleDraft({ value }),
						onSubmit: InlineDatabaseMessage.PressedTitleKey({ key: "Enter" }),
					}))
					: may(props, "edit")
						? Pressable(h, { onPress: InlineDatabaseMessage.ClickedTitle(), props: { ...pressFeedback(s.titlePressed) } })
							.style(s.title)
							.prop("role", "button")
							.prop("accessibilityLabel", props.linked === undefined ? props.title : `${props.title}, ${t(h, "inlineDatabase.linkedTo", { source: props.linked })}`)
							.prop("accessibilityHint", t(h, "inlineDatabase.rename"))
							.children(linkedMark, h.text.style(s.titleText).prop("role", "heading").prop("numberOfLines", 1).children(props.title))
						: h.view.style(s.title).prop("accessibilityLabel", props.linked === undefined ? undefined : `${props.title}, ${t(h, "inlineDatabase.linkedTo", { source: props.linked })}`).children(linkedMark, h.text.style(s.titleText).prop("role", "heading").prop("numberOfLines", 1).children(props.title)),
				!model.renaming && props.count !== undefined && h.text.style(s.count).children(formatNumber(props.count)),
				h.view.style(s.spacer),
				model.renaming
					? Button(h, { label: t(h, "inlineDatabase.done"), size: "sm", emphasis: "ghost", onPress: InlineDatabaseMessage.BlurredTitle() })
					: props.openable !== false && Button(h, {
						label: t(h, "inlineDatabase.openTitleAsA", { title: props.title }),
						iconOnly: true,
						size: "sm",
						emphasis: "ghost",
						icon: Icon(h, "forward", 16),
						onPress: InlineDatabaseMessage.ClickedOpen(),
					}),
			),
			tabs,
			h.view
				.style({ ...s.body, ...(loading ? s.busy : {}) })
				.prop("accessibilityState", loading ? { busy: true } : undefined)
				.children(
					loading
						? h.view.style(s.loading).prop("accessibilityLabel", t(h, "inlineDatabase.loadingTitle", { title: props.title })).children(
							h.view.style({ ...s.bar, width: "80%" }),
							h.view.style({ ...s.bar, width: "60%" }),
							h.view.style({ ...s.bar, width: "70%" }),
						)
						: props.count === 0 && props.empty !== undefined
							? h.view.style(s.empty).children(h.text.style(s.emptyText).children(props.empty))
							: h.slots.view,
				),
			may(props, "create") && h.view.style({ flexDirection: "row", alignItems: "center", gap: theme.space.xs }).children(
				create(props.create ?? t(h, "inlineDatabase.new")),
				// more ways to add one: a row template, or a row the AI writes
				(props.createOptions ?? []).length > 0 && Menu(h, {
					key: "create-options",
					props: {
						label: t(h, "inlineDatabase.moreWaysToAdd"),
						// the options, then what New starts from
						entries: createEntries({ createOptions: props.createOptions, startFrom: props.startFrom }, { startFrom: t(h, "inlineDatabase.startFrom"), blank: t(h, "inlineDatabase.blank") }),
						iconOnly: true,
						icon: "chevron",
						emphasis: "ghost",
						size: "sm",
					},
					onEmit: only({
						RequestedPick: ({ value }) => InlineDatabaseMessage.PickedCreateOption({ option: value }),
						RequestedPickRadio: ({ value }) => InlineDatabaseMessage.PickedStartFrom({ value }),
					}),
				}),
			),
		)
	},
})
