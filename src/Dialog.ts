import { Component, Mount, type View } from "effect/ui"
import { type Html, HtmlKeyboard } from "effect/ui/html"
import { AlertDialog as AlertDialogRoot, type AlertDialogParts, Dialog as DialogRoot } from "effect/ui/kit"
import { Effect, Stream } from "effect"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { safeArea } from "./safeArea.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { dialogLabels } from "./locale/en/dialog.ts"

const { t } = labels(dialogLabels)

// Dialog: a modal window over the page, in the top layer. Focus moves in, stays inside and goes back
// to where it was; the page behind is dimmed, takes no presses and is hidden from screen readers; and
// Escape or a press on the dimmed page asks to close. Popups drawn above it, such as menus opened
// from inside it and toasts, stay usable while it's open. The Model owns `open`: a request to open
// or close arrives as `onOpenChange`, and the Model decides. Every overlay takes the same options:
// `open`, `onOpenChange`, `title`, and optionally `trigger` and `footer`.
//
//   Dialog(h, {
//     open: model.confirming,
//     onOpenChange: () => Msg.ClosedConfirm(),
//     title: "Delete issue?",
//     children: DialogBody(h, [...]),
//     footer: [Button(h).on("click", Msg.ClosedConfirm()).children("Cancel"), ...],
//   })

const styles = stylex.create({
	anchor: { display: "contents" },
	backdrop: {
		position: "fixed",
		// an app's frame names itself --app-frame (frame.root in the templates): an overlay covers that
		// box, so an app shown inside a page keeps its overlays inside it, and never past the screen's
		// edges when the frame runs past them. With no frame, the whole screen.
		insetBlockStart: { default: 0, "@supports (anchor-scope: all)": "max(0px, anchor(--app-frame top, 0px))" },
		insetBlockEnd: { default: 0, "@supports (anchor-scope: all)": "max(0px, anchor(--app-frame bottom, 0px))" },
		insetInlineStart: { default: 0, "@supports (anchor-scope: all)": "max(0px, anchor(--app-frame self-start, 0px))" },
		insetInlineEnd: { default: 0, "@supports (anchor-scope: all)": "max(0px, anchor(--app-frame self-end, 0px))" },
		backgroundColor: "rgb(0 0 0 / 0.4)",
		opacity: { default: 1, ":is([data-starting-style], [data-ending-style])": 0 },
		transitionProperty: "opacity",
		transitionDuration: { default: motion.enter, ":is([data-ending-style]:not([data-instant]))": motion.exit, ":is([data-instant])": "0s" },
		transitionTimingFunction: motion.easeOut,
	},
	// centers the window; presses beside it fall through to the backdrop. On a phone the window sits
	// at the bottom, full width, where a thumb reaches its actions.
	viewport: {
		position: "fixed",
		insetBlockStart: { default: 0, "@supports (anchor-scope: all)": "max(0px, anchor(--app-frame top, 0px))" },
		insetBlockEnd: { default: 0, "@supports (anchor-scope: all)": "max(0px, anchor(--app-frame bottom, 0px))" },
		insetInlineStart: { default: 0, "@supports (anchor-scope: all)": "max(0px, anchor(--app-frame self-start, 0px))" },
		insetInlineEnd: { default: 0, "@supports (anchor-scope: all)": "max(0px, anchor(--app-frame self-end, 0px))" },
		display: "grid",
		// one definite cell, so the window's height can be a share of the frame's
		gridTemplateRows: "minmax(0, 1fr)",
		gridTemplateColumns: "minmax(0, 1fr)",
		placeItems: { default: "center", "@media (max-width: 639px)": "end stretch" },
		padding: { default: space.lg, "@media (max-width: 639px)": 0 },
		pointerEvents: "none",
	},
	dialog: {
		boxSizing: "border-box",
		maxBlockSize: "min(85%, 720px)",
		overflow: "auto",
		overscrollBehavior: "contain",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: { default: corner.modal, "@media (max-width: 639px)": `calc(${corner.modal} + 4px) calc(${corner.modal} + 4px) 0 0` },
		paddingBlockEnd: { default: 0, "@media (max-width: 639px)": safeArea.bottom },
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.modal,
		fontSize: font.base,
		pointerEvents: "auto",
		outline: "none",
		// enter and exit: the window stays shown until these finish. It grows in place, centered, and
		// leaves faster than it came; on a phone it rises from the edge like a sheet.
		opacity: { default: 1, ":is([data-starting-style], [data-ending-style])": 0 },
		transform: {
			default: "none",
			":is([data-starting-style], [data-ending-style])": {
				default: `scale(${motion.pop})`,
				"@media (max-width: 639px)": `translateY(calc(${motion.shift} * 6))`,
			},
		},
		transitionProperty: "opacity, transform",
		// opened or closed from the keyboard, it shows and leaves at once (data-instant)
		transitionDuration: { default: motion.enter, ":is([data-ending-style]:not([data-instant]))": motion.exit, ":is([data-instant])": "0s" },
		transitionTimingFunction: { default: motion.easeOut, "@media (max-width: 639px)": motion.easeDrawer },
	},
	sm: { width: { default: "min(100%, 400px)", "@media (max-width: 639px)": "100%" } },
	md: { width: { default: "min(100%, 560px)", "@media (max-width: 639px)": "100%" } },
	lg: { width: { default: "min(100%, 800px)", "@media (max-width: 639px)": "100%" } },
	header: { display: "flex", flexDirection: "column", gap: space.sm, paddingInline: space.xxl, paddingTop: space.xxl },
	title: { margin: 0, fontSize: font.lg, lineHeight: 1.3, fontWeight: weight.semibold, letterSpacing: "-0.01em", overflowWrap: "anywhere", color: color.fg },
	description: { margin: 0, fontSize: font.sm, lineHeight: 1.5, color: color.muted, overflowWrap: "anywhere" },
	body: { paddingInline: space.xxl, paddingBlock: space.xl },
	instant: { transitionProperty: "none" },
	form: { display: "contents" },
	preview: {
		boxSizing: "border-box",
		maxInlineSize: "100%",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.modal,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		fontSize: font.base,
		textAlign: "start",
	},
	hidden: {
		position: "absolute",
		inlineSize: 1,
		blockSize: 1,
		margin: -1,
		padding: 0,
		overflow: "hidden",
		clipPath: "inset(50%)",
		whiteSpace: "nowrap",
		borderWidth: 0,
	},
	footer: {
		display: "flex",
		flexWrap: "wrap",
		justifyContent: "flex-end",
		gap: space.md,
		paddingInline: space.xxl,
		paddingTop: space.xs,
		paddingBottom: space.xxl,
	},
	// with no body between them, the actions keep the body's distance from the title
	footerAlone: { paddingTop: space.xl },
})

export interface DialogOptions<M, C extends View.Input<M, any>, F extends View.Children<M> = []> {
	/** names the dialog among others in the same view, so it keeps its state when siblings come and go */
	readonly key?: string | undefined
	/** whether the dialog shows; the caller keeps it */
	readonly open: boolean
	/**
	 * a request to open (from `trigger`) or close (Escape, a press on the dimmed page): the Model
	 * decides. Without a trigger it only asks to close.
	 */
	readonly onOpenChange: (open: boolean) => M | undefined
	/** the heading, which names the dialog; its ids are generated */
	readonly title: string
	/** shows the title to screen readers only, for a dialog whose content speaks for itself (a search) */
	readonly hideTitle?: boolean | undefined
	/** a sentence under the title, read as the dialog's description */
	readonly description?: string | undefined
	/** the button that opens it: apply `dialog.trigger` to a button builder, so focus comes back to it */
	readonly trigger?: ((dialog: AlertDialogParts) => View.Input<M>) | undefined
	/** an alertdialog: it interrupts to ask for an answer (a confirmation), rather than holding a task */
	readonly alert?: boolean | undefined
	/** The dialog's width; `md` by default. */
	readonly size?: "sm" | "md" | "lg" | undefined
	/** the body, usually DialogBody */
	readonly children: C
	/** actions at the bottom, right-aligned: secondary first, the primary action last */
	readonly footer?: F | undefined
	/**
	 * makes the body and footer one form: a submit button, Enter in a field or Cmd/Ctrl+Enter anywhere
	 * sends this. The form skips the browser's own validation, so the Model shows the errors.
	 */
	readonly onSubmit?: M | undefined
	/** StyleX styles applied after the dialog's own. */
	readonly style?: Style | undefined
	/**
	 * Opens and closes at once, without fading or growing: for a dialog people open many times a day
	 * from the keyboard, such as a command menu.
	 */
	readonly instant?: boolean | undefined
}

/**
 * Escape pressed in a popup opened inside the dialog (a menu, a combobox, a popover) belongs to that
 * popup: it closes it, and the dialog stays open. The dialog asks to close only on an Escape nothing
 * took, so this marks one aimed at a nested popup as taken before the dialog hears it.
 *
 * It also marks a dialog the keyboard opened or closed (a shortcut, Escape) with `data-instant`, so
 * it shows and leaves at once, as the command menu does; one opened by a click or tap animates.
 */
const KeepLayerEscape = Mount.makeStream("Dialog.KeepLayerEscape", {}, (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let keyed = false
				const keydown = (event: KeyboardEvent) => {
					keyed = true
					if (event.key !== "Escape" || event.isComposing) return
					const target = event.target
					if (!(target instanceof Element) || !node.contains(target)) return
					const dialog = node.querySelector("[data-dialog-portal]")
					const layer = target.closest("[popover]")
					if (dialog !== null && layer !== null && layer !== dialog && dialog.contains(layer) && layer.matches(":popover-open")) {
						event.preventDefault()
					}
				}
				const pointerdown = () => {
					keyed = false
				}
				// as the window and backdrop start to enter or leave, before they paint
				const mark = (el: Element) => {
					if (!el.matches("[data-starting-style], [data-ending-style]")) return
					if (keyed) el.setAttribute("data-instant", "")
					else el.removeAttribute("data-instant")
				}
				const observer = new MutationObserver((records) => {
					for (const record of records) {
						if (record.type === "attributes" && record.target instanceof Element) mark(record.target)
						for (const added of record.addedNodes) {
							if (!(added instanceof Element)) continue
							mark(added)
							for (const el of added.querySelectorAll("[data-starting-style]")) mark(el)
						}
					}
				})
				observer.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-starting-style", "data-ending-style"] })
				const doc = node.ownerDocument
				doc.addEventListener("keydown", keydown, { capture: true })
				doc.addEventListener("pointerdown", pointerdown, { capture: true })
				return () => {
					observer.disconnect()
					doc.removeEventListener("keydown", keydown, { capture: true })
					doc.removeEventListener("pointerdown", pointerdown, { capture: true })
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

export const Dialog = <M, C extends View.Input<M, any>, F extends View.Children<M> = []>(
	h: Html.H<M>,
	options: DialogOptions<M, C, F>,
) => {
	const key = options.key
	const header = (dialog: AlertDialogParts) =>
		h.header
			.attrs(sx(styles.header, options.hideTitle && styles.hidden))
			.children(
				dialog.title(h.h2).attrs(sx(styles.title)).children(options.title),
				options.description !== undefined && dialog.description(h.p).attrs(sx(styles.description)).children(options.description),
			)
	const bodyless = Array.isArray(options.children) && options.children.length === 0
	const footer = options.footer !== undefined && h.footer.attrs(sx(styles.footer, bodyless && styles.footerAlone)).children(options.footer)
	const submit = options.onSubmit
	// the dialog sits in the top layer; in the page it leaves only a box-less wrapper
	const view = (dialog: AlertDialogParts) => {
		const popup = dialog
			.popup(h.div)
			// on a phone it's a bottom sheet: toasts rise above it
			.attrs({
				"data-toast-avoid": "",
				...sx(styles.dialog, styles[options.size ?? "md"], options.instant && styles.instant, options.style),
			})
		return h.div.attrs(sx(styles.anchor)).onMount(KeepLayerEscape({}).pipe(Mount.map(() => Component.noop))).children(
			options.trigger?.(dialog),
			dialog.portal(h.div)?.children(
				dialog.backdrop(h.div)?.attrs(sx(styles.backdrop, options.instant && styles.instant)),
				dialog
					.viewport(h.div)
					.attrs(sx(styles.viewport))
					.children(
						submit === undefined
							? popup.children(header(dialog), options.children, footer)
							: popup.children(
									h.form
										.attrs({ novalidate: "", ...sx(styles.form) })
										.on("submit", submit, { preventDefault: true })
										.on("keydown", HtmlKeyboard.shortcuts([{ key: "Enter", mod: true, whileTyping: true, message: submit }]), {
											preventDefault: true,
										})
										.children(header(dialog), options.children, footer),
								),
					),
			),
		)
	}
	const onEmit = {
		RequestedOpen: () => options.onOpenChange(true),
		RequestedClose: () => options.onOpenChange(false),
		Settled: () => undefined,
	}
	// kept in the page while closed, hidden, as a closed <dialog> is. An alertdialog waits for an
	// answer: a press on the page doesn't dismiss it, Escape still does
	const props = { open: options.open, keepMounted: true }
	return options.alert === true
		? AlertDialogRoot(h, { ...(key === undefined ? {} : { key }), props, onEmit, view })
		: DialogRoot(h, { ...(key === undefined ? {} : { key }), props, onEmit, view })
}

/** The dialog as it looks open, drawn in place and inert: for docs and still pictures. */
export const DialogPreview = <M, C extends View.Input<M, any>, F extends View.Children<M> = []>(
	h: Html.H<M>,
	options: Pick<DialogOptions<M, C, F>, "title" | "description" | "children" | "footer" | "size" | "style">,
) =>
	h.div.attrs({ inert: "", ...sx(styles.preview, styles[options.size ?? "md"], options.style) }).children(
		h.header
			.attrs(sx(styles.header))
			.children(
				h.h2.attrs(sx(styles.title)).children(options.title),
				options.description !== undefined && h.p.attrs(sx(styles.description)).children(options.description),
			),
		options.children,
		options.footer !== undefined &&
			h.footer
				.attrs(sx(styles.footer, Array.isArray(options.children) && options.children.length === 0 && styles.footerAlone))
				.children(options.footer),
	)

/** The dialog's content, padded to line up with its title and footer. */
export const DialogBody = <M, C extends View.Children<M>>(h: Html.H<M>, children: C) =>
	h.div.attrs(sx(styles.body)).children(children)

/**
 * The person confirms a destructive action in a native modal <dialog>. It names exactly what goes.
 * Escape and Cancel send `onCancel`; the confirm button sends `onConfirm`.
 */
export const ConfirmDialog = <M>(
	h: Html.H<M>,
	options: {
		/** Whether the dialog shows. The caller keeps it. */
		readonly open: boolean
		/** The question, naming what goes: "Delete Website?". */
		readonly title: string
		/** What happens, and whether it can be undone. */
		readonly description: string
		/** The confirm button's text, a verb: "Delete project". */
		readonly confirmLabel: string
		/** Sent on Escape and on Cancel. */
		readonly onCancel: M
		/** Sent by the confirm button. */
		readonly onConfirm: M
		/** keeps the confirm button disabled, as until a name is typed */
		readonly confirmDisabled?: boolean
		/** More content between the description and the buttons, such as a field to type the name. */
		readonly body?: View.Children<M, never>
		/** names the confirmation among dialogs in the same view, "confirm" by default; its title may change */
		readonly key?: string
	},
) =>
	Dialog(h, {
		key: options.key ?? "confirm",
		open: options.open,
		title: options.title,
		description: options.description,
		onOpenChange: () => options.onCancel,
		size: "sm",
		children: [
			...(options.body ?? []),
		],
		footer: [
			Button(h, {}).on("click", options.onCancel).children(t(h, "dialog.cancel")),
			Button(h, { tone: "danger" })
				.disabled(options.confirmDisabled === true)
				.on("click", options.onConfirm)
				.children(options.confirmLabel),
		],
	})
