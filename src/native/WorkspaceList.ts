import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { only } from "../Emit.ts"
import type { MenuEntry } from "../Menu.core.ts"
import { countLabel, labels } from "../locale/labels.ts"
import { workspaceListLabels } from "../locale/en/workspaceList.ts"
import { actionsOf, displayEntries, displayPicked, foldWorking, nounWords, statusWords, type WorkspaceAction, type WorkspaceDisplay, WorkspaceListEvents, WorkspaceListProps, type WorkspaceRow, type WorkspaceStatus } from "../WorkspaceList.core.ts"
import type { Tone } from "../variants.ts"
import { a11yState } from "./AccessibilityState.ts"
import { EmptyState } from "./EmptyState.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "./ContextMenu.ts"
import { Icon } from "./Icon.ts"
import { Menu } from "./Menu.ts"
import { RowSeparator } from "./Separator.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { LARGE_TEXT, pressFeedback, themed, themeOf, themeSource } from "./Theme.ts"

export { WorkspaceListEvents, WorkspaceListProps } from "../WorkspaceList.core.ts"

const { t } = labels(workspaceListLabels)

// Workspace List on a phone: the same rows and groups as the browser's (../WorkspaceList.ts), as
// cards under group headings. A tap opens a workspace; the round check at a row's end marks it done
// (there's no hover on a phone), and a long press offers Select, Mark done and Archive. With
// `selected` set the list is picking: a row is a checkbox and a tap picks it. With working agents
// folded, a group shows one "3 agents working" row that opens them. The app owns the rows; the
// Display menu (WorkspaceDisplayMenu) sets how they're grouped, ordered and what they show.
//
//   WorkspaceList(h, { key: "list", props: { label: "Workspaces", groups, current, can: ["done", "archive"], display },
//     onEmit: { RequestedOpen: ({ workspace }) => Msg.Opened({ workspace }), RequestedDone: ({ workspace }) => Msg.Done({ workspace }) } })

const Message = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedRow: { workspace: Schema.String },
	PressedDone: { workspace: Schema.String },
	PressedPick: { workspace: Schema.String },
	PressedGroup: { group: Schema.String },
	PressedNew: { group: Schema.String },
	PressedWorking: { group: Schema.String },
	ChangedMenu: { menu: ContextMenuState },
	PickedAction: { value: Schema.String, workspace: Schema.NullOr(Schema.String) },
})

const toneOf = (status: WorkspaceStatus): Tone =>
	status === "waiting" || status === "conflicts" ? "warning"
		: status === "failed" ? "danger"
			: status === "ready" ? "success"
				: status === "running" || status === "setup" || status === "checks" ? "info"
					: "neutral"

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	group: { gap: t.space.xs },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.row, paddingHorizontal: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, flex: 1 },
	count: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	card: { backgroundColor: t.color.panel, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", paddingStart: t.space.lg },
	open: { flex: 1, minWidth: 0, minHeight: t.density.listRow, paddingVertical: t.space.md, justifyContent: "center" },
	stack: { gap: t.space.xxs },
	pressed: { backgroundColor: t.color.pressed },
	current: { backgroundColor: t.color.selected },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	title: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium, flex: 1, minWidth: 0 },
	unreadTitle: { fontWeight: t.weight.semibold },
	dot: { width: t.space.sm + t.space.px, height: t.space.sm + t.space.px, borderRadius: t.corner.pill, backgroundColor: t.color.info },
	age: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	sub: { flexDirection: "row", alignItems: "center", gap: t.space.sm, flexWrap: "wrap" },
	meta: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	change: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	done: { width: t.density.listRow, minHeight: t.density.listRow, alignItems: "center", justifyContent: "center" },
	pick: { width: t.density.chip - t.space.xs, height: t.density.chip - t.space.xs, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	pickOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	picked: { backgroundColor: t.color.selected },
	pickRow: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	pickText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	ring: { width: t.density.chip - t.space.xs, height: t.density.chip - t.space.xs, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
	quiet: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.lg },
	quietText: { ...t.type.meta, color: t.color.muted },
} as const))

const findRow = (groups: WorkspaceListProps["groups"], id: string) => groups.flatMap((g) => g.workspaces).find((w) => w.id === id)

export const WorkspaceList = /* @__PURE__ */ Native.component({
	name: "WorkspaceList",
	props: WorkspaceListProps,
	model: Schema.Struct({ unfolded: Schema.Array(Schema.String), menu: ContextMenuState }),
	message: Message,
	events: WorkspaceListEvents,
	reads: { theme: themeSource },
	restore: false,
}).make({
	init: () => ({ unfolded: [], menu: contextMenuClosed }),
	update: {
		PressedRow: ($, { workspace }) => {
			const row = findRow($.props.groups, workspace)
			return row === undefined ? $.model : $.emit(WorkspaceListEvents.RequestedOpen({ workspace, href: row.href }))
		},
		PressedDone: ($, { workspace }) => (actionsOf($.props).includes("done") ? $.emit(WorkspaceListEvents.RequestedDone({ workspace })) : $.model),
		PressedPick: ($, { workspace }) => ($.props.selected !== undefined && findRow($.props.groups, workspace) !== undefined ? $.emit(WorkspaceListEvents.RequestedPick({ workspace, picked: !$.props.selected.includes(workspace) })) : $.model),
		PressedGroup: ($, { group }) => {
			const found = $.props.groups.find((g) => g.id === group)
			return found === undefined ? $.model : $.emit(WorkspaceListEvents.RequestedToggleGroup({ group, collapsed: found.collapsed !== true }))
		},
		PressedNew: ($, { group }) => $.emit(WorkspaceListEvents.RequestedNew({ group })),
		PressedWorking: ($, { group }) => $.evolve({ unfolded: (u) => (u.includes(group) ? u : [...u, group]) }),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		PickedAction: ($, { value, workspace }) => {
			const closed = $.evolve({ menu: contextMenuClosed })
			if (workspace === null || findRow($.props.groups, workspace) === undefined) return closed
			const can = actionsOf($.props)
			if (value === "select" && can.includes("select")) return closed.emit(WorkspaceListEvents.RequestedPick({ workspace, picked: true }))
			if (value === "done" && can.includes("done")) return closed.emit(WorkspaceListEvents.RequestedDone({ workspace }))
			if (value === "archive" && can.includes("archive")) return closed.emit(WorkspaceListEvents.RequestedArchive({ workspace }))
			return closed
		},
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const words = nounWords(props, (key, vars) => t(h, key, vars))
		const picking = props.selected !== undefined
		// while picking, a row only picks: no done check, no long press
		const can: ReadonlyArray<WorkspaceAction> = picking ? [] : actionsOf({ can: props.can, archivable: props.archivable })
		const facts = props.display?.facts ?? ["activity", "branch", "change", "age", "owner"]
		const shows = (f: (typeof facts)[number]) => facts.includes(f)
		const target = model.menu.target === null ? undefined : findRow(props.groups, model.menu.target)
		const entries: ReadonlyArray<MenuEntry> = [
			...(can.includes("select") ? [{ _tag: "Item" as const, value: "select", label: t(h, "workspaceList.select") }] : []),
			...(can.includes("done") ? [{ _tag: "Item" as const, value: "done", label: t(h, "workspaceList.done") }] : []),
			...(can.includes("archive") ? [{ _tag: "Item" as const, value: "archive", label: t(h, "workspaceList.archive") }] : []),
		]
		const row = (w: WorkspaceRow, last: boolean) => {
			const here = w.id === props.current
			const on = props.selected?.includes(w.id) === true
			// at the largest text sizes the title takes two lines and the time joins the facts under it
			const stacked = theme.textScale >= LARGE_TEXT
			const words = shows("activity") ? w.activity ?? statusWords[w.status] : ""
			const change = shows("change") && (w.additions ?? 0) + (w.deletions ?? 0) > 0 ? `+${w.additions ?? 0} −${w.deletions ?? 0}` : ""
			const said = words !== "" && words !== statusWords[w.status] ? words : shows("branch") ? w.branch : undefined
			// the words the row shows, in its order, then the unread dot's
			const spoken = [
				w.title, shows("age") ? w.age : undefined, w.status !== "idle" ? statusWords[w.status] : undefined, shows("owner") ? w.owner : undefined, said, change || undefined, w.unread === true ? "unread" : undefined,
			].filter((p) => p !== undefined && p !== "").join(", ")
			return h.view.key(w.id).children(
				h.view.style({ ...s.row, ...(here && !picking ? s.current : {}), ...(on ? s.picked : {}) }).children(
					Pressable(h, { onPress: picking ? Message.PressedPick({ workspace: w.id }) : Message.PressedRow({ workspace: w.id }), ...(entries.length > 0 ? { onLongPress: Message.ChangedMenu({ menu: { open: true, target: w.id, submenu: null } }) } : {}), props: { ...pressFeedback(s.pressed) } })
						.style({ ...s.open, ...(picking ? s.pickRow : {}) })
						.prop("role", picking ? "checkbox" : "button")
						.prop("testID", `workspace-${w.id}`)
						.prop("accessibilityLabel", spoken)
						.prop("accessibilityState", picking ? a11yState({ checked: on }) : a11yState({ selected: here }))
						.children(
							picking && h.view.style({ ...s.pick, ...(on ? s.pickOn : {}) }).children(on && Icon(h, "check", { size: 12, color: theme.color.accentFg })),
							h.view.style(picking ? s.pickText : s.stack).children(
								h.view.style(s.top).children(
									h.text.style({ ...s.title, ...(w.unread === true ? s.unreadTitle : {}) }).prop("numberOfLines", stacked ? 2 : 1).children(w.title),
									w.unread === true && h.view.style(s.dot),
									!stacked && shows("age") && w.age !== undefined && h.text.style(s.age).children(w.age),
								),
								h.view.style(s.sub).prop("testID", `workspace-facts-${w.id}`).children(
									stacked && shows("age") && w.age !== undefined && h.text.style(s.age).children(w.age),
									w.status !== "idle" && StatusBadge(h, { tone: toneOf(w.status), label: statusWords[w.status] }),
									shows("owner") && w.owner !== undefined && h.text.style(s.meta).prop("numberOfLines", 1).children(w.owner),
									said !== undefined && h.text.style(s.meta).prop("numberOfLines", 1).children(said),
									change !== "" && h.text.style(s.change).children(change),
								),
							),
						),
					can.includes("done") && Pressable(h, { onPress: Message.PressedDone({ workspace: w.id }), props: { ...pressFeedback(s.pressed) } })
						.style(s.done)
						.prop("role", "button")
						.prop("testID", `workspace-done-${w.id}`)
						.prop("accessibilityLabel", t(h, "workspaceList.doneTitle", { title: w.title }))
						.children(h.view.style(s.ring).children(Icon(h, "check", { size: 12, color: theme.color.muted }))),
				),
				!last && RowSeparator(h, { inset: theme.space.lg }),
			)
		}
		return h.view.style(s.root).prop("accessibilityLabel", props.label).children(
			...props.groups.map((group) => {
				const collapsed = group.collapsed === true
				const all = collapsed ? group.workspaces.filter((w) => w.id === props.current || w.status === "waiting" || w.unread === true) : group.workspaces
				const { rows, folded } = props.display?.foldWorking === true && !model.unfolded.includes(group.id) ? foldWorking(all, props.current) : { rows: all, folded: 0 }
				const agents = countLabel(h, folded, "agent")
				return h.view.key(`group:${group.id}`).style(s.group).children(
					Pressable(h, { onPress: Message.PressedGroup({ group: group.id }), props: {} })
						.style(s.head)
						.prop("role", "button")
						.prop("accessibilityState", a11yState({ expanded: !collapsed }))
						.children(
							h.view.style({ transform: [{ rotate: collapsed ? "180deg" : "-90deg" }] }).children(Icon(h, "back", { size: 12, color: theme.color.faint })),
							h.text.style(s.heading).prop("role", "heading").prop("numberOfLines", 1).children(group.name),
							h.text.style(s.count).children(String(group.workspaces.length)),
						),
					(rows.length > 0 || folded > 0 || group.readOnly !== true) && h.view.style(s.card).children(
						...rows.map((w, i) => row(w, i === rows.length - 1 && folded === 0 && (collapsed || group.readOnly === true))),
						folded > 0 && Pressable(h, { onPress: Message.PressedWorking({ group: group.id }), props: { ...pressFeedback(s.pressed) } })
							.style(s.quiet).prop("role", "button").prop("testID", `workspace-working-${group.id}`)
							.prop("accessibilityLabel", t(h, "workspaceList.showWorking", { agents }))
							.children(Icon(h, "pulse", { size: 14, color: theme.color.info }), h.text.style(s.quietText).children(t(h, "workspaceList.working", { agents }))),
						!collapsed && group.workspaces.length === 0 && EmptyState(h, { title: words.none, density: "compact" }),
						!collapsed && group.readOnly !== true && Pressable(h, { onPress: Message.PressedNew({ group: group.id }), props: { ...pressFeedback(s.pressed) } })
							.style(s.quiet).prop("role", "button").prop("testID", `workspace-new-${group.id}`)
							.children(Icon(h, "plus", { size: 14, color: theme.color.muted }), h.text.style(s.quietText).children(words.start)),
					),
				)
			}),
			ContextMenu(h, {
				key: "actions",
				state: model.menu,
				title: target?.title,
				onStateChange: (menu) => Message.ChangedMenu({ menu }),
				entries,
				onSelect: (event, id) => (event._tag === "RequestedPick" ? Message.PickedAction({ value: event.value, workspace: id }) : undefined),
				view: () => h.view,
			}),
		)
	},
})

export interface WorkspaceDisplayMenuOptions<M> {
	readonly key?: string | undefined
	readonly display: WorkspaceDisplay
	readonly onChange: (display: WorkspaceDisplay) => M
}

/** The Display menu for a Workspace List, as a sheet: grouping, order, folding working agents, archiving finished ones, the facts rows show. */
export const WorkspaceDisplayMenu = <M>(h: Native.H<M>, o: WorkspaceDisplayMenuOptions<M>) =>
	Menu(h, {
		...(o.key === undefined ? {} : { key: o.key }),
		props: {
			label: t(h, "workspaceList.display"), iconOnly: true, icon: "sliders", emphasis: "ghost", size: "sm",
			entries: displayEntries(o.display, (key, vars) => t(h, key, vars)),
		},
		onEmit: only({
			RequestedPickRadio: ({ group, value }) => {
				const next = displayPicked(o.display, { _tag: "RequestedPickRadio", group, value })
				return next === undefined ? undefined : o.onChange(next)
			},
			RequestedToggle: ({ value, checked }) => {
				const next = displayPicked(o.display, { _tag: "RequestedToggle", value, checked })
				return next === undefined ? undefined : o.onChange(next)
			},
		}),
	})
