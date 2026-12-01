import { Component, Mount, type View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Stream } from "effect"
import { type Style, sx } from "./Sx.ts"
import { color, font, motion, radius, shadow, space } from "./tokens.stylex.ts"

// Dialog: the native <dialog>, shown with showModal() through Effect UI's `.modal(open)`. The
// platform gives the top layer, the ::backdrop, an inert page behind, focus moved in and restored,
// and Escape. The Model owns `open`: Escape (and, where `closedby` is supported, a click on the
// backdrop) arrive as `onClose`, and the Model decides whether to close.
//
//   Dialog(h, { open: model.confirming, label: "Delete issue", onClose: Msg.ClosedConfirm(), children: [...] })

const styles = stylex.create({
	dialog: {
		boxSizing: "border-box",
		maxBlockSize: "min(85dvb, 720px)",
		margin: "auto",
		padding: 0,
		overflow: "auto",
		overscrollBehavior: "contain",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.lg,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: shadow.lg,
		fontSize: font.base,
		// enter and exit, with no script: the platform keeps it rendered while it animates out
		opacity: { default: 0, ":modal": { default: 1, "@starting-style": 0 } },
		scale: { default: 0.97, ":modal": { default: 1, "@starting-style": 0.97 } },
		transitionProperty: "opacity, scale, display, overlay",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
		transitionBehavior: "allow-discrete",
		"::backdrop": {
			backgroundColor: "rgb(0 0 0 / 0.4)",
		},
	},
	sm: { width: "min(92vw, 400px)" },
	md: { width: "min(92vw, 560px)" },
	lg: { width: "min(92vw, 800px)" },
	header: { display: "flex", flexDirection: "column", gap: space.sm, paddingInline: space.xxl, paddingTop: space.xxl },
	title: { margin: 0, fontSize: font.lg, lineHeight: 1.3, fontWeight: 600, letterSpacing: "-0.01em", color: color.fg },
	description: { margin: 0, fontSize: font.sm, lineHeight: 1.5, color: color.muted },
	body: { paddingInline: space.xxl, paddingBlock: space.xl },
	footer: {
		display: "flex",
		flexWrap: "wrap",
		justifyContent: "flex-end",
		gap: space.md,
		paddingInline: space.xxl,
		paddingTop: space.xs,
		paddingBottom: space.xxl,
	},
})

export interface DialogOptions<M, C extends View.Children<M>> {
	readonly open: boolean
	/** sent for Escape and backdrop clicks; the Model closes the dialog, or keeps it open */
	readonly onClose: M
	/** the dialog's accessible name, when it has no DialogTitle */
	readonly label?: string
	/** the ids of the elements that name and describe it, in place of `label` */
	readonly labelledBy?: string
	readonly describedBy?: string
	/** an alertdialog: it interrupts to ask for an answer (a confirmation), rather than holding a task */
	readonly alert?: boolean
	readonly size?: "sm" | "md" | "lg"
	readonly children: C
	readonly style?: Style
}

/**
 * Keeps an Escape meant for a layer inside the dialog, such as a menu's filter or items, from also
 * cancelling the dialog. The browser cancels a modal on the Escape keydown's default action, so a
 * key pressed inside a popover in this dialog has that default prevented; the layer still hears the
 * key and closes. The next Escape, from outside the layer, closes the dialog as usual.
 */
export const KeepLayerEscape = Mount.makeStream("Dialog.KeepLayerEscape", {}, (node: HTMLDialogElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const keydown = (event: KeyboardEvent) => {
					if (event.key !== "Escape" || event.isComposing || !node.open) return
					const target = event.target
					if (!(target instanceof Element) || !node.contains(target)) return
					const layer = target.closest("[popover]")
					if (layer !== null && layer !== node && node.contains(layer)) event.preventDefault()
				}
				// added once the dialog mounts, so it runs after the app's own capture listeners
				document.addEventListener("keydown", keydown, { capture: true })
				return () => document.removeEventListener("keydown", keydown, { capture: true })
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

export const Dialog = <M, C extends View.Children<M>>(h: Html.H<M>, options: DialogOptions<M, C>) =>
	h.dialog
		.modal(options.open)
		.attrs({
			"aria-label": options.label,
			"aria-labelledby": options.labelledBy,
			"aria-describedby": options.describedBy,
			role: options.alert === true ? "alertdialog" : undefined,
			// an alertdialog waits for an answer: a click on the backdrop doesn't dismiss it, Escape still does
			closedby: options.alert === true ? "closerequest" : "any",
			...sx(styles.dialog, styles[options.size ?? "md"], options.style),
		})
		.on("cancel", options.onClose)
		// `close` also follows the Model's own close; only while `open` is still true is it a dismissal
		// (the browser forced the modal shut), so the Model can decide again
		.on("close", () => (options.open ? options.onClose : undefined))
		.onMount(KeepLayerEscape({}).pipe(Mount.map(() => Component.noop)))
		.children(options.children)

/** The dialog's title and an optional description, at the top. */
export const DialogHeader = <M>(
	h: Pick<Html.H<M>, "header" | "h2" | "p">,
	options: {
		readonly title: string
		readonly titleId?: string
		readonly description?: string
		readonly descriptionId?: string
	},
) =>
	h.header
		.attrs(sx(styles.header))
		.children(
			h.h2.attrs({ id: options.titleId, ...sx(styles.title) }).children(options.title),
			options.description !== undefined &&
				h.p.attrs({ id: options.descriptionId, ...sx(styles.description) }).children(options.description),
		)

export const DialogBody = <M, C extends View.Children<M>>(h: Html.H<M>, children: C) =>
	h.div.attrs(sx(styles.body)).children(children)

/** The dialog's actions, right-aligned: secondary first, the primary action last. */
export const DialogFooter = <M, C extends View.Children<M>>(h: Html.H<M>, children: C) =>
	h.footer.attrs(sx(styles.footer)).children(children)
