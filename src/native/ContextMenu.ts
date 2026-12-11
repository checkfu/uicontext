import { Pressable, type PressableElement } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { type ContextMenuState, eventOf, type MenuEntry, type MenuEvents, type MenuSubmenu } from "../Menu.core.ts"
import { commandMenuLabels } from "../locale/en/commandMenu.ts"
import { labels } from "../locale/labels.ts"
import { Icon } from "./Icon.ts"
import { menuRows } from "./Menu.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

const back = labels(commandMenuLabels).t

export { contextMenuClosed, ContextMenuState } from "../Menu.core.ts"

// ContextMenu on a phone: a long press on a row, file or card opens its actions in a sheet from the
// bottom. It takes the browser's entries and state; the caller keeps `state`, so a test or an agent
// can open it on a given row. A picked action is the caller's to close, by setting `state` closed in
// the same update; checkbox and radio picks leave it open, as in the browser.
//
//   ContextMenu(h, {
//     state: model.menu, title: file.name,
//     onStateChange: (menu) => Msg.ChangedMenu({ menu }),
//     entries: entriesFor(model.menu.target),
//     onSelect: (event, target) => Msg.PickedFileAction({ event, file: target }),
//     view: (area) => files.map((f) => area(h.view, f.id).children(h.text.children(f.name))),
//   })

/** Makes an element an area a long press opens the menu from, with the id `state.target` will hold. */
export type ContextMenuArea = <B extends PressableElement<any>>(element: B, id?: string) => B

export interface ContextMenuOptions<M, R = never> {
	/** Names the menu among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	readonly state: ContextMenuState
	readonly onStateChange: (state: ContextMenuState) => M
	/** The entries, as Menu takes them: usually built for `state.target`. */
	readonly entries: ReadonlyArray<MenuEntry>
	/** An action picked, a checkbox toggled or a radio option chosen, with the area it was for. */
	readonly onSelect: (event: typeof MenuEvents.Type, target: string | null) => M | undefined
	/** A long press does nothing. */
	readonly disabled?: boolean | undefined
	/** the sheet's heading: what the actions are for, such as the row's name; none by default */
	readonly title?: string | undefined
	/**
	 * Draws the screen. `area(element, id)` makes an element open this menu on a long press, and the
	 * id comes back as `state.target`; leave the id out for a single area.
	 */
	readonly view: (area: ContextMenuArea) => Native.NoTextInput<M, R>
	/**
	 * the view fills the screen, as a list that scrolls does: without it a screen's scroll inside the
	 * menu has no height, and the screen draws blank
	 */
	readonly fill?: boolean | undefined
}

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, marginHorizontal: -t.space.md, borderRadius: t.corner.control },
	pressed: { backgroundColor: t.color.hover },
	back: { ...t.type.control, fontSize: t.font.lg, color: t.color.muted },
	open: { backgroundColor: t.color.selected },
	fill: { flex: 1 },
} as const))

export const ContextMenu = <M, R = never>(h: Native.H<M>, options: ContextMenuOptions<M, R>) => {
	const { state } = options
	const t = themeOf(h)
	const s = styles(t)
	const area: ContextMenuArea = (element, id) => {
		const target = id ?? null
		const pressable = Pressable(h, {
			element,
			...(options.disabled === true ? {} : { onLongPress: options.onStateChange({ open: true, target, submenu: null }) }),
		})
		// the row the menu belongs to stays marked while it's open
		return state.open && state.target === target ? pressable.style(s.open) : pressable
	}
	const submenu = state.submenu === null ? undefined : options.entries.find((e): e is typeof MenuSubmenu.Type => e._tag === "Submenu" && e.value === state.submenu)
	const pick = (value: string, checked: boolean | undefined) => {
		const event = eventOf(options.entries, value, checked)
		return event === undefined ? undefined : options.onSelect(event, state.target)
	}
	const sheet = Sheet(h, {
		key: options.key ?? "context-menu",
		open: state.open,
		title: submenu?.label ?? options.title ?? "",
		onOpenChange: (open) => (open ? undefined : options.onStateChange({ ...state, open: false, submenu: null })),
		children: [
			submenu !== undefined &&
				Pressable(h, { onPress: options.onStateChange({ ...state, submenu: null }), props: { ...pressFeedback(s.pressed) } })
					.style(s.row)
					.prop("role", "button")
					.prop("accessibilityLabel", options.title ?? back(h, "commandMenu.back"))
					.children(Icon(h, "back", { size: 16, color: t.color.muted }), h.text.style(s.back).children(options.title ?? back(h, "commandMenu.back"))),
			menuRows(h, submenu?._tag === "Submenu" ? submenu.entries : options.entries, {
				pick,
				openSubmenu: (value) => options.onStateChange({ ...state, submenu: value }),
			}),
		],
	})
	return h.view.style(options.fill === true ? s.fill : {}).children(options.view(area), sheet)
}
