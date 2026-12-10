import type { Html } from "effect/ui/html"
import type { Menu as KitMenu } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import type { Glyph } from "./domain/Glyph.ts"
import { GlyphView } from "./Glyph.ts"
import { motionStyles } from "./Motion.ts"
import { Kbd } from "./Kbd.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, elevation, font, space, stroke } from "./tokens.stylex.ts"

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
// and read a typed digit in the Menu's `RequestedQuery`:
//
//   const value = digitPick(items, ":none", model.query, query)
//   value === undefined ? $.evolve({ query }) : pick(value)

export interface ChoicePickerItem {
	readonly value: string
	readonly label: string
	/** the current choice: a ✓, or a ticked box in a field that holds several */
	readonly checked?: boolean | undefined
	readonly glyph?: Glyph | undefined
}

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
}

/** Each choice's digit: the empty choice is 0, the others count from 1, up to 9. */
export const choiceDigits = (items: ReadonlyArray<ChoicePickerItem>, none: string): ReadonlyMap<string, string> => {
	const digits = new Map<string, string>()
	let next = 1
	for (const item of items) {
		if (item.value === none) digits.set(item.value, "0")
		else {
			if (next <= 9) digits.set(item.value, String(next))
			next += 1
		}
	}
	return digits
}

/**
 * The choice a typed digit picks: a single digit typed into an empty search. Anything else, or a
 * digit no choice has, is a search like any other.
 */
export const digitPick = (items: ReadonlyArray<ChoicePickerItem>, none: string, previous: string, query: string): string | undefined => {
	if (previous !== "" || !/^[0-9]$/u.test(query)) return undefined
	for (const [value, digit] of choiceDigits(items, none)) if (digit === query) return value
	return undefined
}

const styles = stylex.create({
	popup: {
		width: 248,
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
		height: `calc(${density.control} + 4px)`,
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
	// 32px rows; the highlight is a rounded pill inset from the popup's edge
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
	glyph: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: 16, flexShrink: 0 },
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
		lineHeight: 1,
	},
	boxOn: { borderColor: color.accent, backgroundColor: color.accent, color: color.accentFg },
	empty: { padding: space.md, color: color.faint, fontSize: font.sm },
})

/** The popup's look, for the Menu's `popup` part. */
export const choicePickerStyle = { popup: styles.popup } as const

/** The search field and the choices, drawn with a kit Menu's parts. */
export const ChoicePicker = <M>(h: Html.H<M>, menu: KitMenuParts<M>, options: ChoicePickerOptions) => {
	const digits = choiceDigits(options.items, options.none)
	const mark = (glyph: Glyph | undefined) => glyph !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.glyph) }).children(GlyphView(h, glyph))
	const digit = (value: string) => h.span.attrs({ "aria-hidden": "true", ...sx(styles.digit) }).children(digits.get(value) ?? "")
	return [
		h.div.attrs(sx(styles.search)).children(
			menu.input(h.input).attrs({
				placeholder: options.placeholder,
				"aria-label": options.placeholder,
				autocomplete: "off",
				spellcheck: "false",
				...sx(styles.input),
			}),
			options.shortcut !== undefined && Kbd(h, options.shortcut, { size: "sm" }),
		),
		menu.list(h.div).attrs(sx(styles.list)).children(
			...options.items.map((item) =>
				options.multi === true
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
