import { Component, Mount, type View } from "effect/ui"
import { type Html, HtmlKeyboard } from "effect/ui/html"
import { AlertDialog as AlertDialogRoot, type AlertDialogParts, Dialog as DialogRoot } from "effect/ui/kit"
import { Effect, Stream } from "effect"
import * as stylex from "@stylexjs/stylex"
import { Button, ButtonLabel } from "./Button.ts"
import { expandMark, shrinkMark } from "./icons/paths.ts"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, typography, weight } from "./tokens.stylex.ts"
import { safeArea } from "./safeArea.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { dialogLabels } from "./locale/en/dialog.ts"
import { formatKeys } from "./Kbd.ts"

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
		backgroundColor: color.scrim,
		opacity: { default: 1, ":is([data-starting-style], [data-ending-style])": 0 },
		transitionProperty: "opacity",
		transitionDuration: { default: motion.enter, ":is([data-ending-style]:not([data-instant]))": motion.exit, ":is([data-ending-style][data-instant])": "0s" },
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
		// it always fades and grows in; closed from the keyboard, it leaves at once (data-instant)
		transitionDuration: { default: motion.enter, ":is([data-ending-style]:not([data-instant]))": motion.exit, ":is([data-ending-style][data-instant])": "0s" },
		transitionTimingFunction: { default: motion.easeOut, "@media (max-width: 639px)": motion.easeDrawer },
	},
	sm: { width: { default: "min(100%, 400px)", "@media (max-width: 639px)": "100%" } },
	md: { width: { default: "min(100%, 560px)", "@media (max-width: 639px)": "100%" } },
	lg: { width: { default: "min(100%, 800px)", "@media (max-width: 639px)": "100%" } },
	header: { display: "flex", flexDirection: "column", gap: space.sm, paddingInline: space.xxl, paddingTop: space.xxl },
	headline: { display: "flex", alignItems: "flex-start", gap: space.sm },
	grow: { flex: 1, minWidth: 0 },
	expand: { marginBlock: `calc(${space.xs} * -1)`, marginInlineEnd: `calc(${space.sm} * -1)`, display: { default: null, "@media (max-width: 639px)": "none" } },
	// the page less its margin; the body grows into the room
	expanded: {
		width: { default: "min(100%, 1040px)", "@media (max-width: 639px)": "100%" },
		blockSize: { default: "100%", "@media (max-width: 639px)": null },
		maxBlockSize: { default: "100%", "@media (max-width: 639px)": "min(85%, 720px)" },
		display: "flex",
		flexDirection: "column",
	},
	// the actions stay at the foot of the page
	expandedFooter: { marginBlockStart: "auto" },
	expandedForm: { display: "flex", flexDirection: "column", flex: 1, minBlockSize: 0 },
	title: { margin: 0, fontSize: font.lg, lineHeight: leading.label, fontFamily: typography.sectionFamily, fontWeight: typography.sectionWeight, letterSpacing: typography.sectionTracking, overflowWrap: "anywhere", color: color.fg },
	description: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted, overflowWrap: "anywhere" },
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
	// a create dialog: wide and high on the page, where the eye already is; a sheet on a phone
	composer: {
		width: { default: "min(100%, 800px)", "@media (max-width: 639px)": "100%" },
		alignSelf: { default: "start", "@media (max-width: 639px)": "end" },
		marginBlockStart: { default: "15svh", "@media (max-width: 639px)": 0 },
	},
	compose: { display: "flex", flexDirection: "column", gap: space.sm, padding: space.xl },
	// no box and no label: the placeholder says what goes here, the caret shows where you are
	composeTitle: {
		borderWidth: 0,
		outline: "none",
		padding: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		// font.xl is 18px: past the size that makes iOS zoom in
		fontSize: font.xl,
		fontWeight: weight.medium,
		lineHeight: leading.title,
		"::placeholder": { color: color.faint },
	},
	composeEditor: { minBlockSize: "4lh", fontSize: font.prose },
	composeText: {
		borderWidth: 0,
		outline: "none",
		padding: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.prose, "@media (pointer: coarse)": "1rem" },
		lineHeight: leading.body,
		resize: "none",
		fieldSizing: "content",
		minBlockSize: "4lh",
		maxBlockSize: "16lh",
		"::placeholder": { color: color.faint },
	},
	composeFoot: { display: "flex", alignItems: "flex-end", gap: space.sm, paddingBlockStart: space.md },
	composeChips: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, flex: 1, minInlineSize: 0 },
	composeError: { margin: 0, fontSize: font.sm, color: color.danger },
})

export interface DialogOptions<M, C extends View.Input<M, any>, F extends View.Input<M, unknown> = []> {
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
	/** "composer": a create dialog's look, wide and high on the page with no visible header (`CreateDialog` uses it) */
	readonly variant?: "composer" | undefined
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
	/** holds `onSubmit` back, so Enter and Mod+Enter do nothing, as until a required name is typed */
	readonly submitDisabled?: boolean | undefined
	/** sent by Mod+Shift+Enter: make it and keep the dialog open for the next one */
	readonly onSubmitAndStay?: M | undefined
	/** fills the page: room for a long draft. Shown with a button in the header when `onExpandedChange` is set */
	readonly expanded?: boolean | undefined
	/** the header's Expand button was pressed: the caller keeps `expanded`. A phone's sheet is full already */
	readonly onExpandedChange?: ((expanded: boolean) => M) | undefined
	/** StyleX styles applied after the dialog's own. */
	readonly style?: Style | undefined
	/**
	 * Opens and closes at once, without fading or growing: for a dialog people open many times a day
	 * from the keyboard, such as a command menu.
	 */
	readonly instant?: boolean | undefined
}

/**
 * Escape in a kit popup inside the dialog (a menu's filter, a select's list) is that popup's: it
 * closes the popup and the dialog stays open. Those popups are manual popovers that close themselves
 * from their own key handlers, and an Escape typed in a menu's filter reaches the page uncancelled
 * after the menu has already closed, so the dialog would take it too. This cancels it on the way up,
 * before the dialog hears it. A popover that joined the dismissal stack (an auto popover) is left to
 * the stack.
 */
const keepPopupEscape = (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const keydown = (event: KeyboardEvent) => {
					if (event.key !== "Escape" || event.isComposing || !(event.target instanceof Element)) return
					const dialog = node.querySelector("[data-dialog-portal]")
					const popup = event.target.closest('[popover="manual"]')
					// a dialog opened from this one takes its own Escape
					if (dialog !== null && popup !== null && popup !== dialog && dialog.contains(popup) && !popup.hasAttribute("data-dialog-portal")) event.preventDefault()
				}
				node.addEventListener("keydown", keydown)
				return () => node.removeEventListener("keydown", keydown)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	)

/**
 * Marks a dialog the keyboard closed (Escape, a shortcut) with `data-instant`, so it leaves at once;
 * every dialog still fades and grows in, however it opened. Escape in a popup inside the dialog is
 * that popup's: see `keepPopupEscape`.
 */
const markInstant = (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let keyed = false
				const keydown = () => {
					keyed = true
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
	)

/** The dialog's own mount: `markInstant` and `keepPopupEscape`, for as long as it's on the page. */
const DialogFrame = /* @__PURE__ */ Mount.makeStream("Dialog.Frame", {}, (node: HTMLElement) =>
	Stream.merge(markInstant(node), keepPopupEscape(node)))

export const Dialog = <M, C extends View.Input<M, any>, F extends View.Input<M, unknown> = []>(
	h: Html.H<M>,
	options: DialogOptions<M, C, F>,
) => {
	const key = options.key
	const onExpand = options.onExpandedChange
	const expanded = onExpand !== undefined && options.expanded === true
	const header = (dialog: AlertDialogParts) =>
		h.header
			.attrs(sx(styles.header, (options.hideTitle === true || options.variant === "composer") && visuallyHidden))
			.children(
				onExpand === undefined
					? dialog.title(h.h2).attrs(sx(styles.title)).children(options.title)
					: h.div.attrs(sx(styles.headline)).children(
							dialog.title(h.h2).attrs(sx(styles.title, styles.grow)).children(options.title),
							Button(h, { size: "sm", emphasis: "ghost", iconOnly: true, style: styles.expand })
								.attr("aria-label", t(h, expanded ? "dialog.shrink" : "dialog.expand"))
								.attr("title", t(h, expanded ? "dialog.shrink" : "dialog.expand"))
								.attr("aria-pressed", `${expanded}`)
								.on("click", onExpand(!expanded))
								.children(
									h.svg
										.attrs({ width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.65", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
										.children(h.path.attr("d", expanded ? shrinkMark : expandMark)),
								),
						),
				options.description !== undefined && dialog.description(h.p).attrs(sx(styles.description)).children(options.description),
			)
	const bodyless = Array.isArray(options.children) && options.children.length === 0
	const footer = options.footer !== undefined && h.footer.attrs(sx(styles.footer, bodyless && styles.footerAlone, expanded && styles.expandedFooter)).children(options.footer)
	const submit = options.onSubmit
	// the dialog sits in the top layer; in the page it leaves only a box-less wrapper
	const view = (dialog: AlertDialogParts) => {
		const popup = dialog
			.popup(h.div)
			// on a phone it's a bottom sheet: toasts rise above it
			.attrs({
				"data-toast-avoid": "",
				...sx(styles.dialog, styles[options.size ?? "md"], options.variant === "composer" && styles.composer, expanded && styles.expanded, options.instant && styles.instant, options.style),
			})
		return h.div.attrs(sx(styles.anchor)).onMount(DialogFrame({}).pipe(Mount.map(() => Component.noop))).children(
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
										.attrs({ novalidate: "", ...sx(styles.form, expanded && styles.expandedForm) })
										.on("submit", () => (options.submitDisabled === true ? undefined : submit), { preventDefault: true })
										.on("keydown", HtmlKeyboard.shortcuts(options.submitDisabled === true ? [] : [
											// the first row that matches wins: Shift picks staying open
											...(options.onSubmitAndStay === undefined ? [] : [{ key: "Enter", mod: true, shift: true, whileTyping: true, message: options.onSubmitAndStay }]),
											{ key: "Enter", mod: true, whileTyping: true, message: submit },
										]), {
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

export interface CreateDialogOptions<M> {
	/** names the dialog among others in the same view */
	readonly key?: string | undefined
	/** whether it shows; the caller keeps it */
	readonly open: boolean
	/** a request to open or close: the Model decides. Closing with words in it is the caller's to keep as a draft */
	readonly onOpenChange: (open: boolean) => M | undefined
	/** what it makes, for screen readers: "New issue". Nothing shows it */
	readonly label: string
	/** the new thing's name, as typed */
	readonly title: string
	/** what goes in the name: "Issue title" */
	readonly titlePlaceholder: string
	readonly onTitle: (title: string) => M
	/** the longer text, as typed; leave it out for a name alone */
	readonly description?: string | undefined
	/** "Add description…" by default */
	readonly descriptionPlaceholder?: string | undefined
	readonly onDescription?: ((description: string) => M) | undefined
	/**
	 * an editor in place of the description box, for @-mentions and links: `CommentEditor` with
	 * `bare: true` sits borderless at body size. Mod+Enter in it reaches the dialog, so leave its
	 * `RequestedPost` out.
	 */
	readonly editor?: View.Input<M, any> | undefined
	/** one row of property chips under the text: `PropertyPickers` with `look: "chips"` */
	readonly chips?: View.Input<M, any> | undefined
	/** anything more, under the chips: the fuller form, for an app that wants it */
	readonly more?: View.Input<M, any> | undefined
	/** the primary button: "Create issue" */
	readonly submitLabel: string
	/** while it saves: "Creating…" */
	readonly busyLabel?: string | undefined
	readonly busy?: boolean | undefined
	/** sent by the button and by Mod+Enter, once there's a title */
	readonly onSubmit: M
	/** sent by Mod+Shift+Enter: make it, clear the draft and stay open for the next; the button's tooltip says so */
	readonly onSubmitAndStay?: M | undefined
	/** why the last save failed, in a sentence */
	readonly error?: string | null | undefined
	readonly trigger?: ((dialog: AlertDialogParts) => View.Input<M>) | undefined
}

/**
 * A create dialog as a composer: no visible heading or labels, a borderless name and description,
 * one row of property chips, and the primary button at the bottom right, live once there's a name.
 * No Cancel: Escape or a press outside closes it. On a phone it's a sheet from the bottom.
 *
 *   CreateDialog(h, {
 *     open: model.draft !== null, onOpenChange: (open) => Msg.ToggledNew({ open }), label: "New issue",
 *     title: draft.title, titlePlaceholder: "Issue title", onTitle: (title) => Msg.TypedTitle({ title }),
 *     description: draft.description, onDescription: (text) => Msg.TypedDescription({ text }),
 *     chips: PropertyPickers(h, { look: "chips", ... }),
 *     submitLabel: "Create issue", busyLabel: "Creating…", busy: draft.saving, onSubmit: Msg.Submitted(),
 *   })
 */
export const CreateDialog = <M>(h: Html.H<M>, options: CreateDialogOptions<M>) => {
	const busy = options.busy === true
	const ready = options.title.trim() !== "" && !busy
	const onDescription = options.onDescription
	return Dialog(h, {
		key: options.key,
		open: options.open,
		onOpenChange: options.onOpenChange,
		title: options.label,
		variant: "composer",
		trigger: options.trigger,
		// Enter in the name, Mod+Enter and the button send it only once there's a name
		onSubmit: options.onSubmit,
		onSubmitAndStay: options.onSubmitAndStay,
		submitDisabled: !ready,
		children: h.div.attrs({ "aria-busy": busy ? "true" : undefined, ...sx(styles.compose) }).children(
			h.input
				.attrs({ name: "title", placeholder: options.titlePlaceholder, "aria-label": options.titlePlaceholder, autocomplete: "off", autofocus: "", readonly: busy ? "" : undefined, ...sx(styles.composeTitle) })
				.value(options.title)
				.on("input", ({ value }) => options.onTitle(value)),
			options.editor !== undefined
				? h.div.attrs(sx(styles.composeEditor)).children(options.editor)
				: onDescription !== undefined &&
				h.textarea
					.attrs({ name: "description", placeholder: options.descriptionPlaceholder ?? t(h, "dialog.addDescription"), "aria-label": options.descriptionPlaceholder ?? t(h, "dialog.addDescription"), readonly: busy ? "" : undefined, ...sx(styles.composeText) })
					.value(options.description ?? "")
					.on("input", ({ value }) => onDescription(value)),
			h.div.attrs(sx(styles.composeFoot)).children(
				h.div.attrs(sx(styles.composeChips)).children(options.chips),
				Button(h, { tone: "primary", type: "submit" })
					.attr("title", options.onSubmitAndStay === undefined ? `${options.submitLabel} (${formatKeys("Mod+Enter")})` : `${options.submitLabel} (${formatKeys("Mod+Enter")}) · ${t(h, "dialog.createAndKeepOpen")} (${formatKeys("Mod+Shift+Enter")})`)
					.attr("aria-keyshortcuts", options.onSubmitAndStay === undefined ? "Meta+Enter Control+Enter" : "Meta+Enter Control+Enter Meta+Shift+Enter Control+Shift+Enter")
					.disabled(!ready)
					.attr("aria-busy", busy ? "true" : undefined)
					.children(options.busyLabel === undefined ? options.submitLabel : ButtonLabel(h, busy, options.submitLabel, options.busyLabel)),
			),
			options.more,
			options.error !== undefined && options.error !== null && h.p.attrs({ role: "alert", ...sx(styles.composeError) }).children(options.error),
		),
	})
}

/** The dialog as it looks open, drawn in place and inert: for docs and still pictures. */
export const DialogPreview = <M, C extends View.Input<M, any>, F extends View.Input<M, unknown> = []>(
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
export const DialogBody = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, children: C) =>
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
		readonly confirmDisabled?: boolean | undefined
		/** More content between the description and the buttons, such as a field to type the name. */
		readonly body?: View.Children<M, never> | undefined
		/** names the confirmation among dialogs in the same view, "confirm" by default; its title may change */
		readonly key?: string | undefined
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
