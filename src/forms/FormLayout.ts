import { Component, Mount, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { Button } from "../Button.ts"
import { Dialog } from "../Dialog.ts"
import { type Style, sx } from "../Sx.ts"
import { tint } from "../tints.stylex.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight } from "../tokens.stylex.ts"
import { fieldId, type FormError } from "./Form.ts"
import { safeArea } from "../safeArea.stylex.ts"
import { countLabel, labels, localeSource } from "../Locale.ts"
import { formLayoutLabels } from "../locale/en/formLayout.ts"

const { t } = labels(formLayoutLabels)

// The frame around a form's fields: sections with a heading beside or above them, rows of two
// fields that stack in a narrow container, the error summary at the top of a long form, the actions
// at its end, and the bar that says there are unsaved changes, with the guard that asks before
// they're lost.
//
//   h.form.attrs({ novalidate: "" }).on("submit", Msg.Submitted()).children(
//     ErrorSummary(h, { form: "workspace", errors: checked.errors, submits: model.form.submits }),
//     FormSection(h, { title: "Profile", description: "Shown to everyone in the workspace.", children: [
//       FieldGrid(h, [nameField, emailField]),
//     ] }),
//     SaveBar(h, { changes: checked.changed.length, saving: model.saving, onDiscard: Msg.ClickedDiscard() }),
//   )

// rises into place as it fades in; with reduced motion it only fades
const rise = stylex.keyframes({ from: { opacity: 0, transform: `translateY(calc(${motion.shift} * 3))` }, to: { opacity: 1, transform: "none" } })

const styles = stylex.create({
	form: { display: "grid", gap: space.xxl, minInlineSize: 0, containerType: "inline-size", inlineSize: "100%" },
	// a section's heading sits beside its fields in a wide form and above them in a narrow one
	section: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 720px)": "minmax(0, 15rem) minmax(0, 1fr)" },
		columnGap: space.xxl,
		rowGap: space.lg,
		paddingBlockStart: { default: space.xxl, ":first-child": 0 },
		borderBlockStartWidth: { default: 1, ":first-child": 0 },
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
		minInlineSize: 0,
	},
	sectionHead: { display: "grid", gap: space.xs, alignContent: "start", minInlineSize: 0 },
	sectionTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: tracking.title, color: color.fg },
	sectionText: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted, maxInlineSize: "65ch" },
	sectionBody: { display: "grid", gap: space.xl, minInlineSize: 0 },
	// two fields to a row once there's room for both; one when there isn't
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 480px)": "repeat(2, minmax(0, 1fr))" },
		gap: space.xl,
		alignItems: "start",
		minInlineSize: 0,
	},
	three: { gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 480px)": "repeat(3, minmax(0, 1fr))" } },
	full: { gridColumnStart: "1", gridColumnEnd: "-1" },
	actions: {
		display: "flex",
		flexWrap: "wrap",
		flexDirection: { default: "row", "@container (max-width: 479px)": "column-reverse" },
		alignItems: { default: "center", "@container (max-width: 479px)": "stretch" },
		justifyContent: "flex-end",
		gap: space.sm,
	},
	actionsNote: { marginInlineEnd: "auto", fontSize: font.sm, color: color.muted, textAlign: { default: "start", "@container (max-width: 479px)": "center" } },

	summary: {
		display: "grid",
		gap: space.md,
		padding: space.xl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: tint.dangerEdge,
		borderInlineStartWidth: 3,
		borderInlineStartColor: color.danger,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: `color-mix(in srgb, ${color.danger} 5%, ${color.panel})`,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	summaryTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	summaryText: { margin: 0, fontSize: font.sm, color: color.fg },
	summaryList: { display: "grid", gap: space.xs, margin: 0, paddingInlineStart: space.xl },
	summaryItem: { fontSize: font.sm, color: color.danger, "::marker": { color: color.danger } },
	summaryLink: {
		color: color.danger,
		textDecorationLine: "underline",
		textDecorationThickness: 1,
		textUnderlineOffset: 3,
		overflowWrap: "anywhere",
		borderRadius: `calc(${corner.control} - 2px)`,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		// a finger needs room
		display: { default: "inline", "@media (pointer: coarse)": "inline-block" },
		paddingBlock: { default: 0, "@media (pointer: coarse)": `calc((${density.control} - 1lh) / 2)` },
	},
	summaryLabel: { fontWeight: weight.semibold },

	bar: {
		position: "sticky",
		insetBlockEnd: { default: space.lg, "@media (max-width: 639px)": space.sm },
		// clear of a phone's home indicator
		marginBlockEnd: safeArea.bottom,
		zIndex: 2,
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.md,
		paddingBlock: space.md,
		paddingInlineStart: space.xl,
		paddingInlineEnd: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		animationName: rise,
		animationDuration: motion.enter,
		animationTimingFunction: motion.easeOut,
	},
	barText: { display: "flex", alignItems: "center", gap: space.sm, flexGrow: 1, minInlineSize: "10rem", margin: 0, fontSize: font.sm, color: color.fg },
	barDot: { flexShrink: 0, inlineSize: 8, blockSize: 8, borderRadius: corner.pill, backgroundColor: color.warning },
	barDotSaved: { backgroundColor: color.success },
	barDotFailed: { backgroundColor: color.danger },
	barError: { color: color.danger },
	barActions: { display: "flex", gap: space.sm, marginInlineStart: "auto" },

	hidden: { display: "none" },
})

// --- sections -------------------------------------------------------------------------------------

/** The form's body: sections and rows that respond to the form's own width, not the window's. */
export const FormBody = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, children: C, style?: Style) =>
	h.div.attrs(sx(styles.form, style)).children(children)

/** A titled group of fields: the heading beside them in a wide form, above them in a narrow one. */
export const FormSection = <M, C extends View.Input<M, unknown>>(
	h: Html.H<M>,
	options: {
		readonly title: string
		/** a sentence on what the fields are for */
		readonly description?: string | undefined
		readonly children: C
		readonly style?: Style | undefined
	},
) => {
	const id = `section-${options.title.replaceAll(/[^A-Za-z0-9]+/gu, "-").toLowerCase()}`
	return h.section.attrs({ "aria-labelledby": id, ...sx(styles.section, options.style) }).children(
		h.div.attrs(sx(styles.sectionHead)).children(
			h.h2.attrs({ id, ...sx(styles.sectionTitle) }).children(options.title),
			options.description === undefined ? null : h.p.attrs(sx(styles.sectionText)).children(options.description),
		),
		h.div.attrs(sx(styles.sectionBody)).children(options.children),
	)
}

/** Fields side by side, two (or three) to a row once the form is wide enough, one to a row when it isn't. */
export const FieldGrid = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, children: C, options: { readonly columns?: 2 | 3; readonly style?: Style } = {}) =>
	h.div.attrs(sx(styles.grid, options.columns === 3 && styles.three, options.style)).children(children)

/** Spans a whole row of a FieldGrid: a long field among short ones. */
export const fullRow = styles.full

/** The form's buttons at its end: the main one last. In a narrow form they stack, full width, main one on top. */
export const FormActions = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, children: C, note?: string) =>
	h.div.attrs(sx(styles.actions)).children(note === undefined ? null : h.p.attrs(sx(styles.actionsNote)).children(note), children)

// --- the error summary ----------------------------------------------------------------------------

/** A link in the summary focuses its field and brings it into view, instead of only scrolling to it. */
const FocusLinkedField = /* @__PURE__ */ Mount.makeStream("Form.FocusLinkedField", { args: {} }, (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const click = (event: MouseEvent) => {
					const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href^='#']") : null
					if (link === null || !node.contains(link)) return
					const target = document.getElementById(decodeURIComponent(link.hash.slice(1)))
					if (target === null) return
					event.preventDefault()
					const control = target.matches("input, select, textarea, button, [tabindex]")
						? target
						: target.querySelector<HTMLElement>("input, select, textarea, button, [tabindex]")
					control?.focus({ preventScroll: true })
					;(control ?? target).scrollIntoView({ block: "center" })
				}
				node.addEventListener("click", click)
				return click
			}),
			(click) => Effect.sync(() => node.removeEventListener("click", click)),
		),
	),
)

/**
 * What to fix, at the top of a long form, after a submit that didn't go through: how many fields, and
 * a link to each that focuses it. Its `role="alert"` reads it out once per submit, while focus moves
 * to the first field to fix. The server's error about the whole form comes first.
 */
export const ErrorSummary = <M>(
	h: Html.H<M>,
	options: {
		/** the form's id, which the fields' ids start with */
		readonly form: string
		readonly errors: ReadonlyArray<FormError>
		/** submits tried: the summary shows after the first, and is read out again on each */
		readonly submits: number
		/** the server's error about the whole form */
		readonly formError?: string | undefined
		/** "Fix 2 fields to continue" by default */
		readonly title?: ((count: number) => string) | undefined
	},
) => {
	const show = options.submits > 0 && (options.errors.length > 0 || options.formError !== undefined)
	if (!show) return h.div.attrs(sx(styles.hidden))
	const count = options.errors.length
	const title = count === 0 ? "We couldn't save this" : (options.title ?? ((n) => `Fix ${countLabel(h, n, "field")} to continue`))(count)
	return h.div
		// keyed by the submit, so each failed submit reads the summary out again
		.key(`summary-${options.submits}`)
		.attrs({ role: "alert", "aria-labelledby": `${options.form}-summary-title`, ...sx(styles.summary) })
		.onMount(FocusLinkedField({}).pipe(Mount.map(() => Component.noop)))
		.children(
			h.h2.attrs({ id: `${options.form}-summary-title`, ...sx(styles.summaryTitle) }).children(title),
			options.formError === undefined ? null : h.p.attrs(sx(styles.summaryText)).children(options.formError),
			count === 0
				? null
				: h.ul.attrs(sx(styles.summaryList)).children(
						options.errors.map((error) =>
							h.li.key(error.path).attrs(sx(styles.summaryItem)).children(
								h.a.attrs({ href: `#${fieldId(options.form, error.path)}`, ...sx(styles.summaryLink) }).children(
									h.span.attrs(sx(styles.summaryLabel)).children(error.label),
									`: ${error.message}`,
								),
							)),
					),
		)
}

// --- unsaved changes ------------------------------------------------------------------------------

export type SaveState = "dirty" | "saving" | "saved" | "failed"

/**
 * The bar that rises at the bottom of a form with unsaved changes: how many, Discard, and Save, which
 * submits the form. It says Saving…, then Saved, or why the save failed with Try again. On a phone it
 * spans the screen's width. Put it last inside the form, so Enter in a field and its Save submit alike.
 */
export const SaveBar = <M>(
	h: Html.H<M>,
	options: {
		/** where the changes stand; nothing shows while there are none */
		readonly state: SaveState | "clean"
		/** how many fields changed: "3 unsaved changes" */
		readonly changes?: number | undefined
		/** why the save failed, and what to do */
		readonly error?: string | undefined
		readonly onDiscard: M
		/** "Save changes" by default */
		readonly saveLabel?: string | undefined
	},
) => {
	if (options.state === "clean") return h.div.attrs({ role: "status", "aria-live": "polite", ...sx(styles.hidden) })
	const text =
		options.state === "saved"
			? "Saved"
			: options.state === "failed"
				? (options.error ?? "Your changes weren't saved. Try again.")
				: options.state === "saving"
					? "Saving…"
					: options.changes === undefined || options.changes <= 1
						? "Unsaved changes"
						: countLabel(h, options.changes, "unsavedChange")
	const busy = options.state === "saving"
	return h.div.attrs({ role: "region", "aria-label": t(h, "formLayout.unsavedChanges"), ...sx(styles.bar) }).children(
		h.p.attrs({ role: options.state === "failed" ? "alert" : "status", "aria-live": "polite", ...sx(styles.barText, options.state === "failed" && styles.barError) }).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.barDot, options.state === "saved" && styles.barDotSaved, options.state === "failed" && styles.barDotFailed) }),
			text,
		),
		options.state === "saved"
			? null
			: h.div.attrs(sx(styles.barActions)).children(
					Button(h, { size: "sm", emphasis: "ghost" }).disabled(busy).on("click", options.onDiscard).children(t(h, "formLayout.discard")),
					Button(h, { size: "sm", tone: "primary", type: "submit" })
						.attrs({ "aria-disabled": busy ? "true" : undefined })
						.children(busy ? t(h, "formLayout.saving") : (options.state === "failed" ? t(h, "formLayout.tryAgain") : (options.saveLabel ?? t(h, "formLayout.saveChanges")))),
				),
	)
}

const LeaveRequest = /* @__PURE__ */ Schema.Struct({ href: Schema.String })

/**
 * While it's mounted: closing the tab or reloading asks the browser's "Leave site?", and a press on a
 * link (inside `scope`, the whole document by default) is held back and reported, so the app can
 * ask first and follow it after. Links that open elsewhere (a new tab, a download, a modifier key)
 * pass. Mount it only while there are unsaved changes.
 */
const GuardLeaving = /* @__PURE__ */ Mount.makeStream("Form.GuardLeaving", { args: { scope: Schema.Literals(["document", "parent"]) } }, (node: HTMLElement, { scope }) =>
	Stream.callback<typeof LeaveRequest.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				// heard on the window, before the app's own handlers (which may sit on the document) can follow the link
				const root: Node = scope === "parent" ? (node.parentElement ?? node.ownerDocument) : node.ownerDocument
				const unload = (event: BeforeUnloadEvent) => event.preventDefault()
				const click = (event: MouseEvent) => {
					if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
					const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null
					if (link !== null && !root.contains(link)) return
					if (link === null || (link.target !== "" && link.target !== "_self") || link.hasAttribute("download")) return
					// a jump to something on the page, such as the error summary's links, isn't leaving; a
					// hash route ("#/members") is
					const href = link.getAttribute("href") ?? ""
					if (href.startsWith("#") && node.ownerDocument.getElementById(decodeURIComponent(href.slice(1))) !== null) return
					event.preventDefault()
					event.stopPropagation()
					Queue.offerUnsafe(queue, { href: link.href })
				}
				window.addEventListener("beforeunload", unload)
				window.addEventListener("click", click, { capture: true })
				return () => {
					window.removeEventListener("beforeunload", unload)
					window.removeEventListener("click", click, { capture: true })
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

/**
 * Guards unsaved changes while `when` holds: a link pressed reports `onLeave(href)` instead of
 * leaving, and closing the tab asks the browser's question. Show LeaveDialog from `onLeave`.
 */
export const LeaveGuard = <M>(
	h: Html.H<M>,
	options: {
		readonly when: boolean
		readonly onLeave: (href: string) => M
		/** guard links in the whole document, or only in the guard's parent element; `document` by default */
		readonly scope?: "document" | "parent" | undefined
	},
) =>
	options.when
		? h.span.attrs({ hidden: "" }).onMount(GuardLeaving({ scope: options.scope ?? "document" }).pipe(Mount.map(({ href }) => options.onLeave(href))))
		: null

/** Asks before unsaved changes are lost: Keep editing, or Discard and leave. */
export const LeaveDialog = <M>(
	h: Html.H<M>,
	options: {
		readonly open: boolean
		/** what's being edited: "workspace settings" */
		readonly subject?: string | undefined
		readonly onStay: M
		readonly onLeave: M
	},
) =>
	Dialog(h, {
		key: "leave",
		open: options.open,
		alert: true,
		size: "sm",
		title: t(h, "formLayout.discardUnsavedChanges"),
		description: `Your changes${options.subject === undefined ? "" : ` to ${options.subject}`} haven't been saved. If you leave, they'll be lost.`,
		onOpenChange: () => options.onStay,
		children: [],
		footer: [
			Button(h, {}).on("click", options.onStay).children(t(h, "formLayout.keepEditing")),
			Button(h, { tone: "danger" }).on("click", options.onLeave).children(t(h, "formLayout.discardAndLeave")),
		],
	})
