import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { Menu as KitMenu, Menubar as KitMenubar } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { eventOf, itemsOf, type MenuEntry, type MenuEvents, menuPopupStyle, menuRows } from "./Menu.ts"
import { motionStyles } from "./Motion.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"

// Menubar: File, Edit, View along the top of an editor, a design tool or a desktop-style app. Each
// name opens a menu with the same rows as Menu (shortcuts, checkboxes, radio groups, submenus),
// and once one is open, moving to the next name opens its menu at once.
//
//   Menubar(h, { label: "Editor", menus: [{ name: "File", entries: fileEntries }, …],
//     state: model.menubar, onStateChange: (s) => Msg.Menubar({ s }), onSelect: (event, menu) => … })
//
// The kit's Menubar: one name is a Tab stop, Left and Right move along the bar, Enter, Space or
// Down opens a menu, and inside it Left and Right move to the neighbouring menu. Escape closes it
// and puts focus back on its name.

export const MenubarState = /* @__PURE__ */ Schema.Struct({
	/** the menu that's open, by name, or null */
	open: Schema.NullOr(Schema.String),
	/** the submenu open inside it, or null */
	submenu: Schema.NullOr(Schema.String),
})
export type MenubarState = typeof MenubarState.Type

export const menubarClosed: MenubarState = { open: null, submenu: null }

export interface MenubarMenu {
	readonly name: string
	readonly entries: ReadonlyArray<MenuEntry>
	readonly disabled?: boolean | undefined
}

const styles = stylex.create({
	bar: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		padding: space.xxs,
		minInlineSize: 0,
		overflowX: "auto",
		scrollbarWidth: "none",
		borderRadius: corner.control,
	},
	framed: {
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	trigger: {
		flexShrink: 0,
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		minInlineSize: { default: 0, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([data-popup-open])": color.hover,
		},
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "default",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
	disabled: { color: color.faint },
	item: { display: "contents" },
})

export interface MenubarOptions<M> {
	/** Names the menubar among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the bar is for: "Editor". */
	readonly label: string
	/** The bar's menus, in order. */
	readonly menus: ReadonlyArray<MenubarMenu>
	/** Which menu and submenu are open: the app keeps it. */
	readonly state: MenubarState
	/** The state the bar asks for next. */
	readonly onStateChange: (state: MenubarState) => M
	/** An action picked, a checkbox toggled or a radio option chosen, with the menu it was in. */
	readonly onSelect: (event: typeof MenuEvents.Type, menu: string) => M | undefined
	/** A border and a surface around the bar. */
	readonly framed?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly style?: Style | undefined
}

/** A row of menus, such as File, Edit and View, that the arrow keys move through as one control. */
export const Menubar = <M>(h: Html.H<M>, options: MenubarOptions<M>) => {
	const { state } = options
	return KitMenubar(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: { disabled: options.disabled === true },
		view: (menubar) =>
			menubar.root(h.div).attrs({ "aria-label": options.label, ...sx(styles.bar, options.framed && styles.framed, options.style) }).children(
				options.menus.map((m) => {
					const open = state.open === m.name
					const pick = (value: string, checked: boolean | undefined) => {
						const event = eventOf(m.entries, value, checked)
						return event === undefined ? undefined : options.onSelect(event, m.name)
					}
					return KitMenu(h, {
						key: `${options.key ?? "menubar"}-${m.name}`,
						props: { open, items: itemsOf(m.entries), disabled: m.disabled === true },
						onEmit: only({
							RequestedOpen: () => options.onStateChange({ open: m.name, submenu: null }),
							// a menu that closes because the next one opened reports after it: keep the new one
							RequestedClose: () => (state.open === m.name ? options.onStateChange(menubarClosed) : undefined),
							Picked: ({ value, checked }) => pick(value, checked),
						}),
						view: (menu) =>
							h.div.attrs(sx(styles.item)).children(
								menu.trigger({ element: h.button }).attrs(sx(styles.trigger, m.disabled && styles.disabled)).children(m.name),
								menu.positioner(h.div).attrs(sx(menuPopupStyle.positioner)).children(
									menu.popup(h.div).attrs(sx(motionStyles.popup, menuPopupStyle.popup)).children(
										...(open || menu.mounted
											? menuRows(h, menu, m.entries, {
													submenu: open ? state.submenu : null,
													pick,
													openSubmenu: (value) => options.onStateChange({ open: m.name, submenu: value }),
													// a pick in the submenu closes the whole menubar, and stays closed: the stale state here must not open the menu again
													closeSubmenu: (value, closes) =>
														options.onStateChange(closes === "menu" ? menubarClosed : { open: state.open, submenu: state.submenu === value ? null : state.submenu }),
												})
											: []),
									),
								),
							),
					})
				}),
			),
	})
}
