import * as stylex from "@stylexjs/stylex"
import type { Menu, MenuEvents, MenuProps } from "effect/ui/kit"
import type { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { Property, Value } from "../domain/Record.ts"
import { choicesOf, isEmpty, picksMany, Pill, ValueView } from "../Property.ts"
import { GlyphView } from "../Glyph.ts"
import { countLabel, labels } from "../Locale.ts"
import { tableLabels } from "../locale/en/table.ts"
import { motionStyles } from "../Motion.ts"
import { color, corner, density, elevation, font, space, stroke, weight } from "../tokens.stylex.ts"
import { sx } from "../Sx.ts"
import { only } from "../Emit.ts"
import { DataGridMessage } from "./Message.ts"

const { t } = labels(tableLabels)

// The Data Grid's cell menu: the picker a choices, people, rating or relation field opens in, or
// that a shortcut opens on the focused row for several rows. DataGrid.ts's view gives `Menu` what
// this works out and places the box this draws inside its viewport. The menu's styles are here too.

/** The value of the menu's entry that clears a choice, which a pick turns back into an empty value. */
export const NONE = ":none"

const styles = stylex.create({
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: { default: "none", ":focus": "2px solid transparent" } },
	menu: {
		width: 240,
		overflow: "hidden",
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
	},
	menuInput: {
		boxSizing: "border-box",
		width: "100%",
		height: density.field,
		paddingInline: space.lg,
		borderWidth: 0,
		borderBottomWidth: stroke.control,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	menuList: { maxHeight: 280, overflowY: "auto", overscrollBehavior: "contain", padding: space.xs },
	menuItem: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: density.control,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontSize: font.sm,
		cursor: "default",
		outline: { default: "none", ":focus": "2px solid transparent" },
		// no fade: the highlight keeps up with the arrow keys
		backgroundColor: {
			default: "transparent",
			":is([data-highlighted])": color.hover,
		},
	},
	menuItemText: { flexGrow: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	menuCheck: { width: 14, color: color.muted, fontSize: font.sm },
	menuEmpty: { padding: space.md, color: color.faint, fontSize: font.sm },
	menuHead: { paddingInline: space.lg, paddingTop: space.md, color: color.muted, fontSize: font.xs, fontWeight: weight.medium },
	menuMark: { width: 14, color: color.faint, fontSize: font.xs, textAlign: "center" },
})

/**
 * The cell menu over an open cell: what `Menu` is told of it, and the box it draws. Its items are
 * worked out here from what the cell shows: the "none" entry when the field has one, and which
 * choices are checked.
 */
export const cellMenu = (h: Html.H<DataGridMessage>, options: {
	/** whether the menu is open, which it only is on a field */
	readonly open: boolean
	/** the field whose choices it shows */
	readonly property: Property | undefined
	/** what the cell shows, which its choices are checked against */
	readonly value: Value
	/** what was typed in the menu, which narrows its choices */
	readonly query: string
	/** a key opened it, so the menu lights its first choice */
	readonly byKey: boolean
	/** how many rows a pick writes to */
	readonly targets: number
	/** the id of the element the menu opens under: the open cell's trigger */
	readonly triggerId: string
	/** the locale numbers and dates are formatted in; the browser's by default */
	readonly locale: string | undefined
}) => {
	const {
		property: editingProperty,
		value: editingValue,
		query,
		byKey,
		targets: targetCount,
		triggerId: editorTriggerId,
		locale,
	} = options
	const menuOpen = options.open && editingProperty !== undefined
	const menuOptions = menuOpen ? choicesOf(editingProperty) : []
	const multi = menuOpen && picksMany(editingProperty)
	const rating = editingProperty?.kind === "rating"
	const isChosen = (choice: string) =>
		Array.isArray(editingValue)
			? editingValue.includes(choice)
			: rating
				? String(typeof editingValue === "number" ? editingValue : 0) === choice
				: editingValue === choice
	const menuItems: ReadonlyArray<{ readonly value: string; readonly label: string; readonly checked?: boolean }> = [
		...(menuOpen && !multi && !rating && editingProperty.empty !== undefined && !isEmpty(editingValue)
			? [{ value: NONE, label: editingProperty.empty ?? t(h, "table.noLabel", { label: editingProperty.label.toLowerCase() }) }]
			: []),
		...menuOptions.map((o) => ({ value: o.value, label: o.label, checked: isChosen(o.value) })),
	]
	return {
		/** what Menu is told of the menu, and the messages its events become */
		menu: {
			props: {
				open: menuOpen,
				triggerId: menuOpen ? editorTriggerId : null,
				items: menuItems,
				query,
				// opened by the pointer, it lights nothing until words are typed
				autoHighlight: byKey ? "always" : true,
				// opened by a key, the menu lights its first choice, so Enter, Enter picks it; the grid opens
				// it from its own keys and clicks, never from a menu trigger, so it can't see how itself
				...(byKey ? { openMethod: "keyboard" as const } : {}),
				side: "bottom",
				align: "start",
				sideOffset: 0,
			} satisfies MenuProps,
			onEmit: only<MenuEvents, DataGridMessage>({
				// the open cell is the menu's trigger: pressing it again (a double-click's second press)
				// keeps the menu open; Escape, a press outside and a pick still shut it
				RequestedClose: ({ reason }) => (reason === "trigger-press" ? undefined : DataGridMessage.RequestedCloseEditor()),
				RequestedQuery: ({ query }) => DataGridMessage.RequestedEditorQuery({ query }),
				Picked: ({ value, checked }) => DataGridMessage.PickedEditorOption({ value, checked }),
			}),
		},
		/** the menu's box, placed by the grid's view inside its viewport, under its rows */
		popup: (menu: Component.Headless.Parts<typeof Menu>) =>
			menu
				.positioner(h.div)
				.attrs(sx(styles.positioner))
				.children(
					menu
						.popup(h.div)
						.attrs(sx(motionStyles.popup, styles.menu))
						.children(
							targetCount > 1 &&
								h.div
									.attrs(sx(styles.menuHead))
									.children(`${editingProperty?.label ?? ""} · ${countLabel(h, targetCount, "row", locale)}`),
							menu.input(h.input).attrs({
								placeholder:
									editingProperty === undefined ? "" : (editingProperty.kind === "relation" ? t(h, "table.searchValue", { value: (editingProperty.relation?.target ?? editingProperty.label) }) : `${editingProperty.label}…`),
								"aria-label":
									editingProperty === undefined ? t(h, "table.filter") : t(h, "table.filterLabel", { label: editingProperty.label.toLowerCase() }),
								...sx(styles.menuInput),
							}),
							menu
								.list(h.div)
								.attrs(sx(styles.menuList))
								.children(
									...menuItems.map((mi) => {
										const option = menuOptions.find((o) => o.value === mi.value)
										const body =
											rating && mi.value !== NONE && mi.value !== "0" && editingProperty !== undefined
												? [
														h.span
															.attrs(sx(styles.menuItemText))
															.children(
																ValueView(h, { property: editingProperty, value: Number(mi.value) }),
															),
													]
												: option?.tone !== undefined
													? [h.span.attrs(sx(styles.menuItemText)).children(Pill(h, option))]
													: [
															option?.glyph !== undefined && GlyphView(h, option.glyph),
															editingProperty?.kind === "relation" &&
																h.span.attrs({ "aria-hidden": "true", ...sx(styles.menuMark) }).children("↗"),
															h.span.attrs(sx(styles.menuItemText)).children(mi.label),
														]
										return multi
											? menu
													.checkboxItem({ element: h.div, value: mi.value })
													.attrs(sx(styles.menuItem))
													.children(
														h.span.attrs(sx(styles.menuCheck)).children(
															menu
																.checkboxItemIndicator({
																	element: h.span,
																	value: mi.value,
																	keepMounted: false,
																})
																?.children("✓"),
														),
														...body,
													)
											: menu
													.item({ element: h.div, value: mi.value })
													.attrs({ "aria-label": mi.label, ...sx(styles.menuItem) })
													.children(
														...body,
														mi.checked && h.span.attrs(sx(styles.menuCheck)).children("✓"),
													)
									}),
									menu.empty(h.div)?.attrs(sx(styles.menuEmpty)).children(t(h, "table.noMatches")),
								),
						),
				)
	}
}
