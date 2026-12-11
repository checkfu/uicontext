import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Toolbar } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle } from "./Button.ts"
import { formatKeys } from "./Kbd.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, space, stroke, weight } from "./tokens.stylex.ts"

// ActionToolbar: a row of buttons that act on what's in front of you: an editor's formatting, a
// table's actions on the selected rows, a file preview's zoom and download. Buttons sit in groups
// with a line between them; a spacer pushes the rest to the far end. A button can be a toggle that
// stays pressed (Bold), show only its icon (its name and shortcut become its tooltip), or be
// dangerous (Delete).
//
//   ActionToolbar(h, { label: "Formatting", items: [{ value: "bold", label: "Bold", icon, pressed: true, shortcut: "mod+b" }, …],
//     onPress: (value) => Msg.Pressed({ value }) })
//
// It's the kit's Toolbar: one Tab stop for the whole row, the arrow keys move between buttons (Left
// and Right swap in a right-to-left page), Home and End jump to the ends.

export type ActionToolbarItem<M = never> =
	| {
			readonly kind?: "button" | undefined
			readonly value: string
			readonly label: string
			readonly icon?: View.Content<M> | undefined
			/** only the icon shows; the label is its accessible name and tooltip */
			readonly iconOnly?: boolean | undefined
			/** a toggle: pressed or not; leave it out for a plain button */
			readonly pressed?: boolean | undefined
			readonly disabled?: boolean | undefined
			/** "mod+b": shown in the tooltip and read with the name */
			readonly shortcut?: string | undefined
			readonly tone?: "danger" | undefined
	  }
	| { readonly kind: "separator" }
	| { readonly kind: "spacer" }
	/** words that aren't a control: "3 selected" */
	| { readonly kind: "text"; readonly text: string }

type ButtonItem<M> = Extract<ActionToolbarItem<M>, { readonly value: string }>

const styles = stylex.create({
	root: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		minInlineSize: 0,
		padding: space.xxs,
		flexWrap: "wrap",
	},
	framed: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	vertical: { flexDirection: "column", flexWrap: "nowrap", alignItems: "stretch", inlineSize: "max-content" },
	separator: { flexShrink: 0, alignSelf: "stretch", inlineSize: stroke.hairline, marginBlock: space.xs, marginInline: space.xs, backgroundColor: color.line },
	separatorVertical: { inlineSize: "auto", blockSize: stroke.hairline, marginBlock: space.xs, marginInline: space.xs },
	spacer: { flexGrow: 1 },
	text: { flexShrink: 0, paddingInline: space.md, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	button: { flexShrink: 0, gap: space.sm },
	pressed: { backgroundColor: color.selected, color: color.fg },
	danger: { color: { default: color.danger, ":disabled": null } },
	icon: { display: "inline-flex", flexShrink: 0 },
})

export interface ActionToolbarOptions<M> {
	/** Names the toolbar among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the buttons act on: "Formatting", "Selected rows". */
	readonly label: string
	readonly items: ReadonlyArray<ActionToolbarItem<M>>
	readonly onPress: (value: string, pressed: boolean | undefined) => M
	readonly orientation?: "horizontal" | "vertical" | undefined
	/** A border and a fill, for a toolbar that floats or sits on its own. */
	readonly framed?: boolean | undefined
	readonly disabled?: boolean | undefined
	readonly style?: Style | undefined
}

/** Words for a button's tooltip: "Bold (⌘B)". */
export const toolbarTitle = (item: { readonly label: string; readonly shortcut?: string | undefined }) =>
	item.shortcut === undefined ? item.label : `${item.label} (${formatKeys(item.shortcut)})`

/** A row of buttons in groups, with one Tab stop. */
export const ActionToolbar = <M>(h: Html.H<M>, options: ActionToolbarOptions<M>) => {
	const buttons = options.items.filter((item): item is ButtonItem<M> => item.kind === undefined || item.kind === "button")
	const vertical = options.orientation === "vertical"
	return Toolbar(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			items: buttons.map((item) => ({ value: item.value, disabled: item.disabled === true })),
			orientation: options.orientation ?? "horizontal",
			disabled: options.disabled === true,
		},
		view: (toolbar) =>
			toolbar.root(h.div.attrs({ "aria-label": options.label, ...sx(styles.root, options.framed && styles.framed, vertical && styles.vertical, options.style) })).children(
				options.items.map((item, i) => {
					if (item.kind === "separator") return toolbar.separator(h.div.key(`sep-${i}`).attrs(sx(styles.separator, vertical && styles.separatorVertical)))
					if (item.kind === "spacer") return h.div.key(`spacer-${i}`).attrs({ "aria-hidden": "true", ...sx(styles.spacer) })
					if (item.kind === "text") return h.span.key(`text-${i}`).attrs(sx(styles.text)).children(item.text)
					const iconOnly = item.iconOnly === true && item.icon !== undefined
					return toolbar
						.button({ element: h.button.key(item.value), value: item.value })
						.attrs({
							type: "button",
							"aria-pressed": item.pressed === undefined ? undefined : item.pressed ? "true" : "false",
							"aria-label": iconOnly ? item.label : undefined,
							"aria-keyshortcuts": item.shortcut === undefined ? undefined : ariaKeys(item.shortcut),
							title: iconOnly || item.shortcut !== undefined ? toolbarTitle(item) : undefined,
							...sx(...buttonStyle({ emphasis: "ghost", iconOnly, size: "sm" }), styles.button, item.pressed && styles.pressed, item.tone === "danger" && styles.danger),
						})
						.on("click", options.onPress(item.value, item.pressed === undefined ? undefined : !item.pressed))
						.children(item.icon === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(item.icon), iconOnly ? null : item.label)
				}),
			),
	})
}

/** "mod+shift+k" as aria-keyshortcuts wants it: "Meta+Shift+K Control+Shift+K". */
export const ariaKeys = (shortcut: string) => {
	const parts = shortcut.toLowerCase().split("+")
	const named: Readonly<Record<string, string>> = { shift: "Shift", alt: "Alt", ctrl: "Control", meta: "Meta", enter: "Enter", escape: "Escape", delete: "Delete", backspace: "Backspace" }
	const word = (part: string) => named[part] ?? (part.length === 1 ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1))
	const write = (mod: string) => parts.map((part) => (part === "mod" ? mod : word(part))).join("+")
	return parts.includes("mod") ? `${write("Meta")} ${write("Control")}` : write("")
}
