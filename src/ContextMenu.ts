import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { ContextMenu as KitContextMenu } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import type { ContextMenuState } from "./Menu.core.ts"
import { eventOf, itemsOf, type MenuEntry, type MenuEvents, menuPopupStyle, menuRows } from "./Menu.ts"
import { motionStyles } from "./Motion.ts"
import { type Style, sx } from "./Sx.ts"
import { color, stroke } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"

// ContextMenu: the menu a right click opens over rows, files, cards and canvas objects, at the
// pointer; on a touch screen a long press opens it under the finger, and the Menu key or Shift+F10
// opens it from the keyboard. It takes the same entries as Menu: actions with shortcuts, checkbox
// and radio items, labels, separators and submenus.
//
// One menu can serve many areas: mark each with `area(builder, id)`, and the id of the one that
// opened it comes back as `state.target`, so the entries can be the ones for that row.
//
//   ContextMenu(h, {
//     state: model.menu,
//     onStateChange: (menu) => Msg.ChangedMenu({ menu }),
//     entries: entriesFor(model.menu.target),
//     onSelect: (event, target) => Msg.PickedFileAction({ event, file: target }),
//     view: (area) => h.ul.children(files.map((f) => area(h.li, f.id).children(f.name))),
//   })
//
// The caller keeps `state`, so a test or an agent can open it on a given row.

export { contextMenuClosed, ContextMenuState } from "./Menu.core.ts"

const styles = stylex.create({
	// the area itself: a right click shouldn't select its text first on macOS, and the long press
	// that opens the menu on a phone shouldn't open the browser's callout
	area: { WebkitTouchCallout: "none", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: -2 },
	contents: { display: "contents" },
	// the row the menu belongs to stays marked while it's open
	open: { backgroundColor: color.hover },
})

/** Makes a `div` builder an area that opens the menu, with the id `state.target` will hold. */
export type ContextMenuArea = <B extends View.PartTarget<"div">>(builder: B, id?: string, style?: Style) => ReturnType<B["attr"]>

export interface ContextMenuOptions<M, C extends View.Content<M>> {
	/** Names the menu among others in the same view; needed for more than one. */
	readonly key?: string
	/** Whether it's open, for which area, and which submenu: the app keeps it. */
	readonly state: ContextMenuState
	/** The state the menu asks for next. */
	readonly onStateChange: (state: ContextMenuState) => M
	/** The entries, as Menu takes them: usually built for `state.target`. */
	readonly entries: ReadonlyArray<MenuEntry>
	/** An action picked, a checkbox toggled or a radio option chosen, with the area it was for. */
	readonly onSelect: (event: typeof MenuEvents.Type, target: string | null) => M | undefined
	/** The browser's own menu shows instead: a text field, a read-only view. */
	readonly disabled?: boolean
	/**
	 * Draws the page. `area(builder, id)` makes an element open this menu, and the id comes back as
	 * `state.target`; leave the id out for a single area.
	 */
	readonly view: (area: ContextMenuArea) => C
}

/** A right-click menu over the areas `view` marks. */
export const ContextMenu = <M, C extends View.Content<M>>(h: Html.H<M>, options: ContextMenuOptions<M, C>) => {
	const { state } = options
	return KitContextMenu(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { open: state.open, items: itemsOf(options.entries), disabled: options.disabled === true },
		onEmit: only({
			RequestedOpen: ({ triggerId }) => options.onStateChange({ open: true, target: triggerId, submenu: null }),
			RequestedClose: () => options.onStateChange({ ...state, open: false, submenu: null }),
			Picked: ({ value, checked }) => {
				const event = eventOf(options.entries, value, checked)
				return event === undefined ? undefined : options.onSelect(event, state.target)
			},
		}),
		view: (contextMenu) => {
			const area: ContextMenuArea = (builder, id, style) =>
				// the id goes on first: the kit reads it to name the area in `RequestedOpen`
				contextMenu.trigger((id === undefined ? builder : builder.attr("id", id)) as typeof builder).attrs(sx(styles.area, state.open && state.target === (id ?? null) && styles.open, style))
			// the kit's context menu is a Menu without a button: its rows draw as Menu's do
			const parts = contextMenu as unknown as Parameters<typeof menuRows<M>>[1]
			return h.div.attrs(sx(styles.contents)).children(
				options.view(area),
				contextMenu.positioner(h.div).attrs(sx(menuPopupStyle.positioner)).children(
					contextMenu.popup(h.div).attrs(sx(motionStyles.popup, menuPopupStyle.popup)).children(
						...(contextMenu.mounted || state.open
							? menuRows(h, parts, options.entries, {
									submenu: state.submenu,
									// picks in a submenu come from its own menu
									pick: (value, checked) => {
										const event = eventOf(options.entries, value, checked)
										return event === undefined ? undefined : options.onSelect(event, state.target)
									},
									openSubmenu: (value) => options.onStateChange({ ...state, submenu: value }),
									closeSubmenu: (value) => options.onStateChange({ ...state, submenu: state.submenu === value ? null : state.submenu }),
								})
							: []),
					),
				),
			)
		},
	})
}
