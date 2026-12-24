import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button, type ButtonOptions, emphasisOf } from "./Button.ts"
import { joinedStyle } from "./joined.ts"
import { only } from "./Emit.ts"
import { Menu, type MenuAction, type MenuLabel, type MenuSeparator } from "./Menu.ts"
import { type Style, sx } from "./Sx.ts"

// ButtonGroup: buttons joined in one row, for actions that belong together: zoom out and in, back and
// forward. The group picks the look and hands it to each button, so they match and square off where
// they meet, in either reading direction:
//
//   ButtonGroup(h, { label: "Zoom", buttons: [
//     (look) => Button(h, look).on("click", Msg.ZoomedOut()).children("Out"),
//     (look) => Button(h, look).on("click", Msg.ZoomedIn()).children("In"),
//   ] })
//
// SplitButton: a main action, and a menu of alternatives in the narrow half beside it. Each half is
// its own Tab stop, and the menu half has a name of its own, since a chevron says nothing.
//
//   SplitButton(h, { label: "Publish", onPress: Msg.Published(), menuLabel: "More ways to publish",
//     entries: [{ _tag: "Item", value: "schedule", label: "Schedule…" }], onSelect: (value) => Msg.PickedPublish({ value }) })

const styles = stylex.create({
	// a stacking context of its own, so a focused button rises over its neighbours and nothing else
	group: { display: "inline-flex", maxInlineSize: "100%", minInlineSize: 0, isolation: "isolate" },
})

export interface ButtonGroupOptions<M> extends Pick<ButtonOptions, "size" | "tone" | "emphasis"> {
	/** The group's accessible name: "Zoom", "History". */
	readonly label: string
	/** Each button, given the options to draw it with: `(look) => Button(h, look)`. Add to them with a spread, such as `iconOnly`. */
	readonly buttons: ReadonlyArray<(look: ButtonOptions) => View.Content<M>>
	/** StyleX styles applied after the group's own. */
	readonly style?: Style | undefined
}

export const ButtonGroup = <M>(h: Html.H<M>, options: ButtonGroupOptions<M>) => {
	const look = { size: options.size, tone: options.tone, emphasis: emphasisOf(options) }
	return h.div.attrs({ role: "group", "aria-label": options.label, ...sx(styles.group, options.style) }).children(
		...options.buttons.map((button, index) => button({ ...look, style: joinedStyle(index, options.buttons.length, look) })),
	)
}

export interface SplitButtonOptions<M> extends Pick<ButtonOptions, "tone" | "emphasis" | "style"> {
	/** Names it among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** The main action, which also names the pair. */
	readonly label: string
	/** What pressing the main action asks for. Leave it out in a form, where it submits. */
	readonly onPress?: M | undefined
	/** The menu half's accessible name: "More ways to publish". */
	readonly menuLabel: string
	/** The alternatives, with labels and separators between them. */
	readonly entries: ReadonlyArray<typeof MenuAction.Type | typeof MenuSeparator.Type | typeof MenuLabel.Type>
	/** The alternative picked, by its value. */
	readonly onSelect: (value: string) => M
	readonly size?: "sm" | "md" | undefined
	/** Neither half can be pressed. */
	readonly disabled?: boolean | undefined
}

export const SplitButton = <M>(h: Html.H<M>, options: SplitButtonOptions<M>) => {
	const { label, size, tone, emphasis, style, onPress } = options
	const disabled = options.disabled === true
	return ButtonGroup(h, {
		label, size, tone, emphasis, style,
		buttons: [
			(look) => {
				const main = Button(h, { ...look, type: onPress === undefined ? "submit" : "button" }).disabled(disabled)
				return (onPress === undefined ? main : main.on("click", onPress)).children(label)
			},
			() => Menu(h, {
				...(options.key === undefined ? {} : { key: options.key }),
				props: {
					label: options.menuLabel, entries: options.entries, iconOnly: true, icon: "chevron", align: "end", size, disabled,
					split: { tone: tone ?? "neutral", emphasis: emphasisOf(options) },
				},
				onEmit: only({ RequestedPick: ({ value }) => options.onSelect(value) }),
			}),
		],
	})
}
