import { Component, Mount, type Renderer } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Effect, Schema, Stream } from "effect"
import type { Menu as KitMenu } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import type { Glyph } from "./domain/Glyph.ts"
import { type ChoicePickerItem, choiceDigits } from "./ChoicePicker.core.ts"
import { GlyphView } from "./Glyph.ts"
import { motionStyles } from "./Motion.ts"
import { Kbd } from "./Kbd.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, leading, space, stroke, weight } from "./tokens.stylex.ts"

// ChoicePicker: the popup a field's key or chip opens: Status, Priority, Assignee, Labels. A search
// field across the top, with the field's key in a box at its end; then the choices, 32px each with a
// rounded highlight inset from the edge. The current choice carries a ✓, and each one its digit on the
// right: an empty choice ("No priority") is 0, the rest count from 1, and typing a digit into the
// empty search picks that choice at once. A field that holds several (labels) draws a box per choice.
//
// It draws inside a kit Menu's popup; the list, the record board and the detail panel each open it
// on their own trigger and pass the Menu's parts:
//
//   menu.popup(h.div).attrs(sx(choicePickerStyle.popup)).children(
//     ...ChoicePicker(h, menu, { label: "Status", placeholder: "Set status…", shortcut: "s", items, none: ":none" }),
//   )
//
// A field with `create` ("New label") offers one more row while the search names no choice: the
// name as typed, to add as a new one. Add it with `newChoiceItem` and look for `NEW_CHOICE` in picks:
//
//   const items = [...choices, ...newChoiceItem(field, model.query)]
//   value === NEW_CHOICE ? $.emit(Events.RequestedNewChoice({ key, label: model.query.trim(), items })) : pick(value)
//
// and read a typed digit in the Menu's `RequestedQuery`:
//
//   const value = digitPick(items, ":none", model.query, query)
//   value === undefined ? $.evolve({ query }) : pick(value)
//
// The button that opened the menu gets focus back when the menu closes, however a caller draws its
// buttons: a caller that draws one menu for several buttons makes only the open one the Menu's trigger
// and draws it plain again as the menu closes, so the Menu alone finds no trigger to return to.
//
// The Menu moves focus into the search itself once it is open. An update that opens the menu by a key
// can focus the search in its own commit instead, so the letters typed next reach it (PageKeys'
// `focusOpened`): give `ref` and run it from that update.
//
//   const Search = Html.ref("Page.pickerSearch", "input")
//   ...ChoicePicker(h, menu, { label: "Status", ref: Search, ... })
//   OpenedStatus: ($) => $.evolve({ open: "status" }).run(focusOpened(Search))

export { type ChoicePickerItem, choiceDigits, digitPick, NEW_CHOICE, newChoiceItem } from "./ChoicePicker.core.ts"

type KitMenuParts<M> = Parameters<Parameters<typeof KitMenu<M>>[1]["view"]>[0]

export interface ChoicePickerOptions {
	/** the field's name, for the search field's accessible name: "Status" */
	readonly label: string
	/** the search field's placeholder: "Set status…" */
	readonly placeholder: string
	/** the field's key, in a box at the end of the search field: "s" */
	readonly shortcut?: string | undefined
	readonly items: ReadonlyArray<ChoicePickerItem>
	/** the value of the empty choice ("No priority"), numbered 0 */
	readonly none: string
	/** a box per choice, ticked or not, and picks leave the popup open */
	readonly multi?: boolean | undefined
	/** shown when the search matches nothing: "No matches" */
	readonly empty: string
	/** a ref on the search field, for the update that opens the menu to focus it (`HtmlCommand.focus`) */
	readonly ref?: Renderer.Ref<HTMLInputElement> | undefined
}

const styles = stylex.create({
	popup: {
		width: 246,
		overflow: "hidden",
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
	},
	search: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		paddingInlineEnd: space.md,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	input: {
		boxSizing: "border-box",
		flexGrow: 1,
		minWidth: 0,
		height: density.field,
		paddingInline: space.lg,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	list: { maxHeight: 296, overflowY: "auto", overscrollBehavior: "contain", padding: space.xs },
	// 28px rows; the highlight is a rounded pill inset from the popup's edge
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: density.control,
		paddingInline: space.sm,
		borderRadius: corner.control,
		fontSize: font.sm,
		cursor: "default",
		outline: { default: "none", ":focus": "2px solid transparent" },
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
	},
	glyph: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: 14, flexShrink: 0 },
	text: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	check: { width: 14, flexShrink: 0, textAlign: "center", color: color.fg, fontSize: font.sm },
	digit: { width: 12, flexShrink: 0, textAlign: "end", color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	// a choice in a field that holds several: a box, filled when the record has it
	box: {
		boxSizing: "border-box",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 14,
		height: 14,
		flexShrink: 0,
		borderRadius: `calc(${corner.control} - 4px)`,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		color: "transparent",
		fontSize: font.xxs,
		lineHeight: leading.solid,
	},
	boxOn: { borderColor: color.accent, backgroundColor: color.accent, color: color.accentFg },
	empty: { padding: space.md, color: color.faint, fontSize: font.sm },
	plus: { width: 16, flexShrink: 0, textAlign: "center", color: color.muted },
	lead: { flexShrink: 0, color: color.muted },
	name: { fontWeight: weight.medium },
})

/**
 * Enter on a search that names no choice adds it: the menu highlights its first match as the search
 * changes, before the new-choice row is drawn, so with nothing highlighted Enter presses that row.
 */
const EnterAddsChoice = /* @__PURE__ */ Mount.makeStream("ChoicePicker.EnterAddsChoice", {}, (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const keydown = (event: KeyboardEvent) => {
					if (event.key !== "Enter" || event.defaultPrevented || event.isComposing || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
					const popup = node.parentElement
					if (popup === null || popup.querySelector("[data-menu-item][data-highlighted]") !== null) return
					const row = popup.querySelector<HTMLElement>("[data-new-choice]")
					if (row === null) return
					event.preventDefault()
					row.click()
				}
				node.addEventListener("keydown", keydown)
				return () => node.removeEventListener("keydown", keydown)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

/** Puts the Menu's `finalFocus` mark on the menu's active trigger, and on no other element. */
const markOpener = (list: HTMLElement, open: boolean) => {
	if (!open) return
	const popup = list.closest<HTMLElement>("[data-menu-popup]")
	if (popup === null || popup.id === "") return
	const doc = popup.ownerDocument
	const id = CSS.escape(popup.id)
	const trigger = doc.querySelector<HTMLElement>(`[data-menu-trigger="${id}"][data-menu-active]`)
	if (trigger === null) return
	for (const other of doc.querySelectorAll(`[data-final-focus="${id}"]`)) {
		if (other !== trigger) other.removeAttribute("data-final-focus")
	}
	trigger.setAttribute("data-final-focus", popup.id)
}

/**
 * The button that opened the menu gets focus back when the menu closes. A caller that draws one menu
 * for several buttons makes only the open one the Menu's trigger, so the render that closes the menu
 * draws that button plain and the Menu finds no trigger to return to: focus falls to the page. The
 * Menu returns focus to its `finalFocus` mark before its trigger, so as the menu opens the mark goes
 * on the trigger, and it stays on that button through the closing render.
 */
const OpenerTakesFocusBack = /* @__PURE__ */ Mount.make(
	"ChoicePicker.OpenerTakesFocusBack",
	{ args: { open: Schema.Boolean } },
	(node: HTMLElement, { open }, changes) =>
		Effect.sync(() => markOpener(node, open)).pipe(
			Effect.andThen(Stream.runForEach(changes, ({ open }) => Effect.sync(() => markOpener(node, open)))),
			Effect.as(Component.noop),
		),
)

/** The popup's look, for the Menu's `popup` part. */
export const choicePickerStyle = { popup: styles.popup } as const

/** The search field and the choices, drawn with a kit Menu's parts. */
export const ChoicePicker = <M>(h: Html.H<M>, menu: KitMenuParts<M>, options: ChoicePickerOptions) => {
	const digits = choiceDigits(options.items, options.none)
	const mark = (glyph: Glyph | undefined) => glyph !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.glyph) }).children(GlyphView(h, glyph, 14))
	const digit = (value: string) => h.span.attrs({ "aria-hidden": "true", ...sx(styles.digit) }).children(digits.get(value) ?? "")
	return [
		h.div.attrs(sx(styles.search)).onMount(EnterAddsChoice({})).children(
			(options.ref === undefined ? menu.input(h.input) : menu.input(h.input).ref(options.ref)).attrs({
				placeholder: options.placeholder,
				"aria-label": options.placeholder,
				autocomplete: "off",
				spellcheck: "false",
				...sx(styles.input),
			}),
			options.shortcut !== undefined && Kbd(h, options.shortcut, { size: "sm" }),
		),
		menu.list(h.div).attrs(sx(styles.list)).onMount(OpenerTakesFocusBack({ open: menu.open })).children(
			...options.items.map((item) =>
				item.create !== undefined
					? menu
							.item({ element: h.div, value: item.value })
							.attrs({ "data-new-choice": "", ...sx(motionStyles.highlightFade, styles.item) })
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.plus) }).children("+"),
								h.span.attrs(sx(styles.lead)).children(item.create),
								h.span.attrs(sx(styles.text, styles.name)).children(item.label),
							)
					: options.multi === true
					? menu
							.checkboxItem({ element: h.div, value: item.value })
							.attrs(sx(motionStyles.highlightFade, styles.item))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.box, item.checked === true && styles.boxOn) }).children("✓"),
								mark(item.glyph),
								h.span.attrs(sx(styles.text)).children(item.label),
								digit(item.value),
							)
					: menu
							.item({ element: h.div, value: item.value })
							.attrs({ "aria-current": item.checked === true ? "true" : undefined, ...sx(motionStyles.highlightFade, styles.item) })
							.children(
								mark(item.glyph),
								h.span.attrs(sx(styles.text)).children(item.label),
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.check) }).children(item.checked === true ? "✓" : ""),
								digit(item.value),
							),
			),
			menu.empty(h.div)?.attrs(sx(styles.empty)).children(options.empty),
		),
	]
}
