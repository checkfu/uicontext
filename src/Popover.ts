import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import type { Positioning } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { anchoredTo, anchorName, followAnchor, withAttr } from "./Anchor.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, elevation, motion, space, stroke } from "./tokens.stylex.ts"

// Popover: the native `popover="auto"` and CSS anchor positioning. The platform gives the top layer,
// light dismiss (Escape, a click outside, another popover opening) and focus return; the trigger is a
// real button with `popovertarget`. The Model follows the popover through `onOpenChange`.
//
//   PopoverTrigger(h, { target: "share" }).children("Share")
//   Popover(h, { id: "share", open: model.sharing, onOpenChange: (open) => Msg.ChangedShare({ open }), children: [...] })
//
// The trigger names itself as the popover's anchor; a trigger drawn by hand adds `anchorName(id)` from
// Anchor.ts to its styles. Where anchor positioning isn't supported, the kit's Positioning places it.

// a side popover with no room on either side, as on a phone, drops below its trigger
const below = stylex.positionTry({
	top: "anchor(bottom)",
	bottom: "auto",
	insetInlineStart: "anchor(self-start)",
	insetInlineEnd: "auto",
	marginTop: space.xs,
	marginInlineStart: 0,
})

// the corner it really grows from once placed, flipped or not (Anchor.ts marks it)
const placed = {
	":is([data-origin=top-left])": "top left",
	":is([data-origin=top-right])": "top right",
	":is([data-origin=bottom-left])": "bottom left",
	":is([data-origin=bottom-right])": "bottom right",
} as const

const styles = stylex.create({
	popover: {
		boxSizing: "border-box",
		margin: 0,
		padding: space.xs,
		minWidth: 180,
		maxWidth: "min(92vw, 360px)",
		maxHeight: "min(60dvh, 480px)",
		overflow: "auto",
		overscrollBehavior: "contain",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		positionTryFallbacks: "flip-block, flip-inline",
		// grows from its trigger's corner and leaves faster than it came
		opacity: { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } },
		transform: { default: `scale(${motion.pop})`, ":popover-open": { default: "none", "@starting-style": `scale(${motion.pop})` } },
		transitionProperty: "opacity, transform, display, overlay",
		transitionDuration: { default: motion.exit, ":popover-open": motion.enter },
		transitionTimingFunction: motion.easeOut,
		transitionBehavior: "allow-discrete",
	},
	// anchor() insets: StyleX's types don't take two-keyword position-area values yet
	// each placement grows from the corner nearest its trigger. Sides follow the reading direction:
	// `self-start` is the popover's own start, since a top-layer popover's containing block is the
	// page, whose direction may differ from the region it opened in.
	bottomStart: {
		inset: "auto", top: "anchor(bottom)", insetInlineStart: "anchor(self-start)", marginTop: space.xs,
		transformOrigin: { default: "top left", ":dir(rtl)": "top right", ...placed },
	},
	bottomEnd: {
		inset: "auto", top: "anchor(bottom)", insetInlineEnd: "anchor(self-end)", marginTop: space.xs,
		transformOrigin: { default: "top right", ":dir(rtl)": "top left", ...placed },
	},
	topStart: {
		inset: "auto", bottom: "anchor(top)", insetInlineStart: "anchor(self-start)", marginBottom: space.xs,
		transformOrigin: { default: "bottom left", ":dir(rtl)": "bottom right", ...placed },
	},
	topEnd: {
		inset: "auto", bottom: "anchor(top)", insetInlineEnd: "anchor(self-end)", marginBottom: space.xs,
		transformOrigin: { default: "bottom right", ":dir(rtl)": "bottom left", ...placed },
	},
	// beside its trigger, on the reading direction's far side: a submenu
	rightStart: {
		inset: "auto",
		top: "anchor(top)",
		insetInlineStart: "anchor(self-end)",
		marginInlineStart: space.xs,
		transformOrigin: { default: "top left", ":dir(rtl)": "top right", ...placed },
		positionTryFallbacks: `flip-inline, ${below}`,
	},
	// beside its trigger, its bottom edge on the trigger's
	rightEnd: {
		inset: "auto",
		bottom: "anchor(bottom)",
		insetInlineStart: "anchor(self-end)",
		marginInlineStart: space.xs,
		transformOrigin: { default: "bottom left", ":dir(rtl)": "bottom right", ...placed },
		positionTryFallbacks: `flip-inline, ${below}`,
	},
})

/** Which side of its trigger the popover opens on. Sides follow the reading direction: "right" opens on the left in right-to-left text. */
export type PopoverSide = "bottom" | "top" | "right"
/** Which of the trigger's edges the popover lines up with: its start or its end. */
export type PopoverAlign = "start" | "end"
/** @deprecated Use `side` and `align`: "bottom-end" is `side: "bottom", align: "end"`. */
export type Placement = `${PopoverSide}-${PopoverAlign}`

const fallbacks: Record<Placement, { readonly side: Positioning.Side; readonly align: "start" | "end"; readonly sideOffset: number }> = {
	"bottom-start": { side: "bottom", align: "start", sideOffset: 4 },
	"bottom-end": { side: "bottom", align: "end", sideOffset: 4 },
	"top-start": { side: "top", align: "start", sideOffset: 4 },
	"top-end": { side: "top", align: "end", sideOffset: 4 },
	"right-start": { side: "inline-end", align: "start", sideOffset: 4 },
	"right-end": { side: "inline-end", align: "end", sideOffset: 4 },
}

const placements: Record<Placement, Style> = {
	"bottom-start": styles.bottomStart,
	"bottom-end": styles.bottomEnd,
	"top-start": styles.topStart,
	"top-end": styles.topEnd,
	"right-start": styles.rightStart,
	"right-end": styles.rightEnd,
}

/** Where it sits: `side` and `align`, else the deprecated `placement`, else below and lined up with the start. */
const placementOf = (options: { readonly side?: PopoverSide | undefined; readonly align?: PopoverAlign | undefined; readonly placement?: Placement | undefined }): Placement =>
	options.side === undefined && options.align === undefined && options.placement !== undefined
		? options.placement
		: `${options.side ?? "bottom"}-${options.align ?? "start"}`

/** The button that opens the popover with this id. Style it with `buttonStyle` from Button.ts. */
export const PopoverTrigger = <M>(
	h: Html.H<M>,
	options: {
		/** The id of the popover it opens and closes. */
		readonly target: string
		/** StyleX styles for the button: one style, or a list such as `buttonStyle()` */
		readonly style?: Style | undefined
	},
) =>
	h.button.attrs({ type: "button", popovertarget: options.target, ...sx(anchorName(options.target), options.style) })

export interface PopoverOptions<M, C extends View.Input<M, unknown>> {
	/** The popover's id, which its PopoverTrigger names as `target`. */
	readonly id: string
	/** Whether it shows. The caller keeps it and follows `onOpenChange`. */
	readonly open: boolean
	/** the browser opened or closed it (its trigger, Escape, a click outside); the Model follows */
	readonly onOpenChange: (open: boolean) => M
	/** The side of its trigger it opens on; `bottom` by default. */
	readonly side?: PopoverSide | undefined
	/** The trigger's edge it lines up with; `start` by default. */
	readonly align?: PopoverAlign | undefined
	/** @deprecated Use `side` and `align`: "bottom-end" is `side: "bottom", align: "end"`. */
	readonly placement?: Placement | undefined
	/** The popover's accessible name, when its content has no heading. */
	readonly label?: string | undefined
	/**
	 * For a popover no trigger opens (a menu item asks for it): a selector for the element it sits
	 * against, which carries `anchorName(id)` from Anchor.ts in its styles
	 */
	readonly anchor?: string | undefined
	/** What the popover holds. */
	readonly children: C
	/** StyleX styles applied after the popover's own. */
	readonly style?: Style | undefined
}

export const Popover = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: PopoverOptions<M, C>) => {
	const placement = placementOf(options)
	return h.div
		.attrs({
			id: options.id,
			role: "dialog",
			"aria-label": options.label,
			...sx(styles.popover, placements[placement], anchoredTo(options.id), options.style),
		})
		.popover("auto", options.open)
		.on("toggle", ({ open }) => options.onOpenChange(open))
		.onMount(followAnchor(options.anchor ?? withAttr("popovertarget", options.id), fallbacks[placement]))
		.children(options.children)
}
