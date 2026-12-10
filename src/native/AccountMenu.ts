import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { AccountMenuLogic, AccountMenuMessage, markOf, SIGN_OUT, WORKSPACE, workspacesOf } from "../AccountMenu.core.ts"
import { type MenuEntry, radioValue } from "../Menu.core.ts"
import { labels } from "../locale/labels.ts"
import { accountMenuLabels } from "../locale/en/accountMenu.ts"
import { Avatar } from "./Avatar.ts"
import { PathIcon } from "./Icon.ts"
import { menuRows } from "./Menu.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { AccountMenuEvents, AccountMenuItem, AccountMenuProps, AccountWorkspace } from "../AccountMenu.core.ts"

const { t } = labels(accountMenuLabels)

// The account menu on a phone: a row with the person (or the workspace) that opens a sheet from the
// bottom, where a thumb reaches it: who is signed in, the workspaces to switch between, the app's
// items, and Sign out last. It takes the browser's props and emits the same events; an item's `href`
// comes back as RequestedItem for the app to follow.

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.sm, borderRadius: t.corner.control, borderCurve: "continuous" },
	pressed: { backgroundColor: t.color.hover },
	mark: { width: 28, height: 28, borderRadius: t.corner.tag, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: t.color.accent },
	markText: { fontSize: t.font.sm, fontWeight: t.weight.semibold, color: t.color.accentFg },
	text: { flex: 1, minWidth: 0 },
	name: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.faint },
} as const))

export const AccountMenu = Native.component(AccountMenuLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		// the current workspace first, when there are others to switch to
		const workspaces = (props.workspaces ?? []).length > 0 ? workspacesOf(props) : []
		const items = props.items ?? []
		const label = props.workspace?.name ?? props.person.name
		const entries: ReadonlyArray<MenuEntry> = [
			...(workspaces.length > 0
				? [{ _tag: "Radio" as const, group: "workspace", label: t(h, "accountMenu.workspaces"), value: props.workspace?.id ?? "", options: workspaces.map((w) => ({ value: w.id, label: w.name, ...(w.detail === undefined ? {} : { description: w.detail }) })) }]
				: []),
			...(workspaces.length > 0 && items.length > 0 ? [{ _tag: "Separator" as const }] : []),
			...items.flatMap((i, at) => [
				// a line where the items' group changes
				...(at > 0 && i.group !== items[at - 1]!.group ? [{ _tag: "Separator" as const }] : []),
				{ _tag: "Item" as const, value: i.id, label: i.label },
			]),

			...(props.signOut === false ? [] : [
				...(workspaces.length + items.length > 0 ? [{ _tag: "Separator" as const }] : []),
				{ _tag: "Item" as const, value: SIGN_OUT, label: t(h, "accountMenu.signOut") },
			]),
		]
		return h.view.children(
			Pressable(h, { onPress: AccountMenuMessage.RequestedOpenMenu(), props: { ...pressFeedback(s.pressed) } })
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, "accountMenu.valueAccountMenu", { value: label }))
				.prop("accessibilityState", a11yState({ expanded: model.open }))
				.children(
					props.workspace === undefined
						? Avatar(h, { id: props.person.id, name: props.person.name, size: "md", decorative: true })
						: h.view.style(s.mark).prop("importantForAccessibility", "no-hide-descendants").children(h.text.style(s.markText).children(markOf(props.workspace))),
					h.view.style(s.text).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(label),
						props.meta !== undefined && h.text.style(s.meta).prop("numberOfLines", 1).children(props.meta),
					),
					PathIcon(h, "M8 9l4-4 4 4M8 15l4 4 4-4", { size: 16, color: theme.color.faint }),
				),
			Sheet(h, {
				key: "account",
				open: model.open,
				title: props.person.name,
				...(props.person.email === undefined ? {} : { description: props.person.email }),
				onOpenChange: (open) => (open ? undefined : AccountMenuMessage.RequestedCloseMenu()),
				children: menuRows(h, entries, {
					// a workspace's row comes back as the radio's value: its id in the "workspace" group
					pick: (value) => AccountMenuMessage.PickedMenuEntry({ value: value.startsWith(radioValue("workspace", "")) ? WORKSPACE + value.slice(radioValue("workspace", "").length) : value }),
					openSubmenu: () => AccountMenuMessage.RequestedCloseMenu(),
				}),
			}),
		)
	},
})
