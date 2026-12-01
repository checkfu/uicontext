import { Component, Mount, type View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { type Style, sx } from "./Sx.ts"
import { color, motion, radius, shadow, space } from "./tokens.stylex.ts"

// Popover: the native `popover="auto"` and CSS anchor positioning. The platform gives the top layer,
// light dismiss (Escape, a click outside, another popover opening) and focus return; the trigger is a
// real button with `popovertarget`. The Model follows the popover through `onToggle`.
//
//   PopoverTrigger(h, { target: "share" }).children("Share")
//   Popover(h, { id: "share", open: model.sharing, onToggle: (open) => Msg.ToggledShare({ open }), children: [...] })
//
// Anchor names are per instance, so they're runtime values: the `Anchor` mount writes them through the
// CSSOM, which a strict CSP allows (an inline style attribute it would block). Where anchor
// positioning isn't supported, the same mount places the popover below its trigger by measuring.

const styles = stylex.create({
	popover: {
		boxSizing: "border-box",
		margin: 0,
		padding: space.xs,
		minWidth: 180,
		maxWidth: "min(92vw, 360px)",
		maxHeight: "min(60vh, 480px)",
		overflow: "auto",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.lg,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: shadow.lg,
		positionTryFallbacks: "flip-block, flip-inline",
		opacity: { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } },
		translate: { default: "0 -4px", ":popover-open": { default: "0 0", "@starting-style": "0 -4px" } },
		transitionProperty: "opacity, translate, display, overlay",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		transitionBehavior: "allow-discrete",
	},
	// anchor() insets: StyleX's types don't take two-keyword position-area values yet
	bottomStart: { inset: "auto", top: "anchor(bottom)", left: "anchor(left)", marginTop: space.xs },
	bottomEnd: { inset: "auto", top: "anchor(bottom)", right: "anchor(right)", marginTop: space.xs },
	topStart: { inset: "auto", bottom: "anchor(top)", left: "anchor(left)", marginBottom: space.xs },
	rightStart: { inset: "auto", top: "anchor(top)", left: "anchor(right)", marginLeft: space.xs },
})

export type Placement = "bottom-start" | "bottom-end" | "top-start" | "right-start"
const placements: Record<Placement, Style> = {
	"bottom-start": styles.bottomStart,
	"bottom-end": styles.bottomEnd,
	"top-start": styles.topStart,
	"right-start": styles.rightStart,
}

const anchorName = (id: string) => `--popover-${id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`

/**
 * Ties a popover to its `popovertarget` trigger: anchor names through the CSSOM where CSS anchor
 * positioning is supported, otherwise a measured position each time it opens.
 */
export const Anchor = Mount.makeStream("Popover.Anchor", { args: { id: Schema.String } }, (node: HTMLElement, args) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const trigger = document.querySelector<HTMLElement>(`[popovertarget="${CSS.escape(args.id)}"]`)
				if (trigger === null) return () => {}
				if (CSS.supports("anchor-name: --a")) {
					const name = anchorName(args.id)
					trigger.style.setProperty("anchor-name", name)
					node.style.setProperty("position-anchor", name)
					return () => trigger.style.removeProperty("anchor-name")
				}
				const place = (event: Event) => {
					if ((event as ToggleEvent).newState !== "open") return
					const rect = trigger.getBoundingClientRect()
					node.style.setProperty("position", "fixed")
					node.style.setProperty("inset", "auto")
					node.style.setProperty("top", `${rect.bottom + 4}px`)
					node.style.setProperty("left", `${rect.left}px`)
				}
				node.addEventListener("toggle", place)
				return () => node.removeEventListener("toggle", place)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

/** The button that opens the popover with this id. Style it with `buttonStyle` from Button.ts. */
export const PopoverTrigger = <M>(h: Html.H<M>, options: { readonly target: string; readonly style?: Style }) =>
	h.button.attrs({ type: "button", popovertarget: options.target, ...sx(options.style) })

export interface PopoverOptions<M, C extends View.Children<M>> {
	readonly id: string
	readonly open: boolean
	/** the browser opened or closed it (its trigger, Escape, a click outside); the Model follows */
	readonly onToggle: (open: boolean) => M
	readonly placement?: Placement
	readonly label?: string
	readonly children: C
	readonly style?: Style
}

export const Popover = <M, C extends View.Children<M>>(h: Html.H<M>, options: PopoverOptions<M, C>) =>
	h.div
		.attrs({
			id: options.id,
			role: "dialog",
			"aria-label": options.label,
			...sx(styles.popover, placements[options.placement ?? "bottom-start"], options.style),
		})
		.popover("auto", options.open)
		.on("toggle", ({ open }) => options.onToggle(open))
		.onMount(Anchor({ id: options.id }).pipe(Mount.map(() => Component.noop)))
		.children(options.children)
