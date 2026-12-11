import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { ToggleGroup as KitToggleGroup } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { formatKeys } from "./Kbd.ts"
import { type Style, sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight, state } from "./tokens.stylex.ts"

// ToggleGroup: a row of buttons that stay pressed, sharing one value: Bold, Italic and Underline in
// an editor's toolbar, or the columns a report shows. With `multiple` any number can be on; without
// it, at most one, and pressing it again turns it off (Segmented Control is for a pick that's always
// one of the choices).
//
//   ToggleGroup(h, { label: "Text style", multiple: true, value: model.marks,
//     items: [{ value: "bold", label: "Bold", icon: BoldIcon(h), shortcut: "mod+b" }, ...],
//     onChange: (marks) => Msg.ChangedMarks({ marks }) })
//
// The kit's ToggleGroup owns the keys: one Tab stop, the arrow keys move between the buttons in
// reading order, Home and End jump, and Space or Enter presses.

export interface ToggleGroupItem<M> {
	readonly value: string
	/** The button's name; shown unless the item has an icon and the group is `iconOnly`. */
	readonly label: string
	/** A 16px icon before the label, or in its place with `iconOnly`. */
	readonly icon?: View.Content<M> | undefined
	/** Shown in the hint and announced: "mod+b". */
	readonly shortcut?: string | undefined
	readonly disabled?: boolean | undefined
}

const styles = stylex.create({
	root: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xxs,
		padding: space.xxs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		maxInlineSize: "100%",
		flexWrap: "wrap",
	},
	bare: { padding: 0, borderWidth: 0, backgroundColor: "transparent" },
	vertical: { flexDirection: "column", alignItems: "stretch" },
	item: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm,
		flexShrink: 0,
		minInlineSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		margin: 0,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - ${space.xxs})`,
		backgroundColor: {
			default: "transparent",
			":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-pressed=true])": color.selected,
		},
		color: { default: color.muted, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":is([aria-pressed=true])": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		lineHeight: leading.solid,
		whiteSpace: "nowrap",
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": state.disabled },
		transitionProperty: "background-color, color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		WebkitTapHighlightColor: "transparent",
		position: "relative",
		"::after": { content: touchArea.content, position: "absolute", insetInline: 0, insetBlock: -3 },
	},
	iconOnly: { paddingInline: 0 },
	icon: { display: "inline-flex", flexShrink: 0, inlineSize: 16, blockSize: 16 },
	label: { overflow: "hidden", textOverflow: "ellipsis" },
})

export interface ToggleGroupOptions<M> {
	/** Names the group among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** The group's accessible name: "Text style", "Columns". */
	readonly label: string
	readonly items: ReadonlyArray<ToggleGroupItem<M>>
	/** The pressed items' values. The caller keeps them. */
	readonly value: ReadonlyArray<string>
	/** What a press asks for: the values to store and pass back as `value`. */
	readonly onChange: (value: ReadonlyArray<string>) => M
	/** Any number on at once; at most one by default. */
	readonly multiple?: boolean | undefined
	/** Icons alone, each named by its label: an editor's toolbar. */
	readonly iconOnly?: boolean | undefined
	/** No frame around the buttons, for a group inside a toolbar that has one. */
	readonly bare?: boolean | undefined
	readonly orientation?: "horizontal" | "vertical" | undefined
	readonly disabled?: boolean | undefined
	/** StyleX styles applied after the group's own. */
	readonly style?: Style | undefined
}

export const ToggleGroup = <M>(h: Html.H<M>, options: ToggleGroupOptions<M>) =>
	KitToggleGroup(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			value: options.value,
			items: options.items.map((item) => ({ value: item.value, disabled: item.disabled === true })),
			multiple: options.multiple === true,
			orientation: options.orientation ?? "horizontal",
			disabled: options.disabled === true,
		},
		onEmit: ({ value }) => options.onChange(value),
		view: (group) =>
			group.root(h.div).attrs({ "aria-label": options.label, ...sx(styles.root, options.bare && styles.bare, options.orientation === "vertical" && styles.vertical, options.style) }).children(
				options.items.map((item) => {
					const iconOnly = options.iconOnly === true && item.icon !== undefined
					const keys = item.shortcut === undefined ? undefined : formatKeys(item.shortcut)
					return group
						.item({
							element: h.button.key(item.value).attrs({
								type: "button",
								"aria-label": iconOnly ? item.label : undefined,
								title: iconOnly ? (keys === undefined ? item.label : `${item.label} (${keys})`) : keys,
								...sx(styles.item, iconOnly && styles.iconOnly),
							}),
							value: item.value,
						})
						.children(
							item.icon === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(item.icon),
							iconOnly ? null : h.span.attrs(sx(styles.label)).children(item.label),
						)
				}),
			),
	})
