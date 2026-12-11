import { Component, Mount, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Stream } from "effect"
import { Button } from "./Button.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { settingsLabels } from "./locale/en/settings.ts"

const { t } = labels(settingsLabels)

// Settings: a settings page's body, a scrolling column of titled sections, each a heading, a
// sentence about it, an optional control beside the heading, and a card that holds the controls.
// Use SettingList for rows of switches and choices.

export const settingsStyles = stylex.create({
	body: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", containerType: "inline-size" },
	column: {
		display: "flex",
		flexDirection: "column",
		gap: { default: 40, "@container (max-width: 560px)": space.xxl },
		maxWidth: 880,
		marginInline: "auto",
		paddingInline: { default: space.xxl, "@container (max-width: 560px)": space.lg },
		paddingTop: { default: 32, "@container (max-width: 560px)": space.xl },
		paddingBottom: 64,
	},
	wide: { maxWidth: 1120 },
	// a page block inside another page: no scrolling body of its own, the page's column holds it
	nested: { display: "flex", flexDirection: "column", gap: { default: 40, "@container (max-width: 560px)": space.xxl }, minWidth: 0 },
	nestedTitle: { fontSize: font.xl },
	intro: { display: "flex", flexDirection: "column", gap: space.sm },
	title: { margin: 0, fontSize: font.xxl, fontWeight: weight.semibold, letterSpacing: tracking.title, color: color.fg },
	lead: { margin: 0, maxWidth: "65ch", fontSize: font.base, lineHeight: leading.prose, color: color.muted },
	section: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	head: { display: "flex", alignItems: "flex-end", gap: space.lg, flexWrap: "wrap" },
	headText: { display: "flex", flexDirection: "column", gap: space.xs, flexGrow: 1, minWidth: 0 },
	heading: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: tracking.title, color: color.fg },
	description: { margin: 0, maxWidth: "65ch", fontSize: font.sm, lineHeight: leading.body, color: color.muted },
	card: {
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		paddingInline: space.xl,
		paddingBlock: space.xs,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
	},
	flush: { paddingInline: 0, paddingBlock: 0, overflow: "hidden" },
	padded: { paddingBlock: space.xl, gap: space.xl },
})

/**
 * The page's scrolling body with its title and a sentence about the page. It centers and pads itself,
 * so it goes in AppFrame's `main` as is, not inside `frame.content`. With `headingLevel: 2` it's one
 * part of a page that has its own title: a titled section, no scrolling body of its own.
 */
export const SettingsBody = <M, C extends View.Input<M, unknown>>(
	h: Html.H<M>,
	options: {
		/** the page's title: "Notifications" */
		readonly title: string
		/** a sentence under the title about what the page sets */
		readonly lead?: string | undefined
		/** a wider column, for a page that stands alone; account pages share the usual one, so switching between them keeps the width */
		readonly wide?: boolean | undefined
		/** 2 when it's part of a page with its own `h1`; its sections' headings follow one level down */
		readonly headingLevel?: 1 | 2 | undefined
		/** the page's sections */
		readonly children: C
	},
) => {
	if (options.headingLevel === 2) {
		const id = `settings-page-${options.title.replaceAll(/[^A-Za-z0-9]+/g, "-").toLowerCase()}`
		return h.section
			.attrs({ "aria-labelledby": id, ...sx(settingsStyles.nested) })
			.children(
				h.div
					.attrs(sx(settingsStyles.intro))
					.children(
						h.h2.attrs({ id, ...sx(settingsStyles.title, settingsStyles.nestedTitle) }).children(options.title),
						options.lead !== undefined && h.p.attrs(sx(settingsStyles.lead)).children(options.lead),
					),
				options.children,
			)
	}
	return h.div
		.attrs(sx(settingsStyles.body))
		.children(
			h.div
				.attrs(sx(settingsStyles.column, options.wide && settingsStyles.wide))
				.children(
					h.div
						.attrs(sx(settingsStyles.intro))
						.children(
							h.h1.attrs(sx(settingsStyles.title)).children(options.title),
							options.lead !== undefined && h.p.attrs(sx(settingsStyles.lead)).children(options.lead),
						),
					options.children,
				),
		)
}

/** The heading level of a page block's sections: one below the page's title. */
export const sectionLevel = (pageLevel: 1 | 2 | undefined): 2 | 3 => (pageLevel === 2 ? 3 : 2)

/** One titled section; `card` false leaves the children unframed (a table brings its own frame). */
export const SettingsSection = <M, C extends View.Input<M, unknown>, A extends View.Input<M, unknown> = never>(
	h: Html.H<M>,
	options: {
		/** the section's heading, which also names it for screen readers */
		readonly title: string
		/** a sentence under the heading */
		readonly description?: string | undefined
		/** content beside the heading, such as a button */
		readonly aside?: A | undefined
		/** the frame around the children: `plain` by default; `false` leaves them unframed */
		readonly card?: "plain" | "padded" | "flush" | false | undefined
		/** extra StyleX styles for the section */
		readonly style?: Style | undefined
		/** 3 in a page block that's part of another page; 2 by default */
		readonly headingLevel?: 2 | 3 | undefined
		/** the section's rows or fields */
		readonly children: C
	},
) => {
	const id = `settings-${options.title.replaceAll(/[^A-Za-z0-9]+/g, "-").toLowerCase()}`
	const card = options.card ?? "plain"
	return h.section
		.attrs({ "aria-labelledby": id, ...sx(settingsStyles.section, options.style) })
		.children(
			h.div
				.attrs(sx(settingsStyles.head))
				.children(
					h.div
						.attrs(sx(settingsStyles.headText))
						.children(
							h[`h${options.headingLevel ?? 2}`].attrs({ id, ...sx(settingsStyles.heading) }).children(options.title),
							options.description !== undefined && h.p.attrs(sx(settingsStyles.description)).children(options.description),
						),
					options.aside,
				),
			card === false
				? options.children
				: h.div
						.attrs(sx(settingsStyles.card, card === "flush" && settingsStyles.flush, card === "padded" && settingsStyles.padded))
						.children(options.children),
		)
}

// ---------------------------------------------------------------------------
// Saving: settings that apply at once (a SettingList row asks per change) need no bar. A form of
// several fields saved together shows the bar while it has changes, and warns before the page is
// left with them unsaved.
// ---------------------------------------------------------------------------

/** Where a form's changes stand: none, some, being saved, just saved, or refused. */
export type SettingsSaveState = "clean" | "dirty" | "saving" | "saved" | "failed"

/**
 * While it's mounted, leaving the page (closing the tab, reloading, following an outside link) asks
 * the browser's "Leave site?" first. A link inside the app is the app's to guard: check `dirty` in
 * the route change, as the router can't ask.
 */
export const GuardUnsavedChanges = /* @__PURE__ */ Mount.makeStream("Settings.GuardUnsavedChanges", { args: {} }, (_node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const ask = (event: BeforeUnloadEvent) => event.preventDefault()
				window.addEventListener("beforeunload", ask)
				return ask
			}),
			(ask) => Effect.sync(() => window.removeEventListener("beforeunload", ask)),
		),
	),
)

// rises into place as it fades in; with reduced motion it only fades
const rise = stylex.keyframes({ from: { opacity: 0, transform: `translateY(calc(${motion.shift} * 2))` }, to: { opacity: 1, transform: "none" } })

const barStyles = stylex.create({
	bar: {
		position: "sticky",
		insetBlockEnd: space.lg,
		zIndex: 1,
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.md,
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		animationName: rise,
		animationDuration: motion.enter,
		animationTimingFunction: motion.easeOut,
	},
	text: { flexGrow: 1, minWidth: "12rem", margin: 0, fontSize: font.sm, color: color.fg },
	error: { color: color.danger },
	saved: { color: color.success },
	actions: { display: "flex", gap: space.sm, marginInlineStart: "auto" },
})

/**
 * The bar under a form of settings saved together. It shows while there are changes, says how many,
 * and offers Discard and Save; it says Saved when they land and the refusal when they don't.
 * Mounted while there are unsaved changes, it also guards leaving the page.
 */
export const SettingsSaveBar = <M>(
	h: Html.H<M>,
	options: {
		readonly state: SettingsSaveState
		/** how many settings changed, to say so: "3 unsaved changes" */
		readonly changes?: number | undefined
		/** why the save was refused, with what to do: "The name is taken. Choose another." */
		readonly error?: string | undefined
		readonly onSave: M
		readonly onDiscard: M
		/** "Save changes" by default */
		readonly saveLabel?: string | undefined
	},
) => {
	if (options.state === "clean") return h.div.attrs({ role: "status", "aria-live": "polite" })
	const unsaved = options.state === "dirty" || options.state === "saving" || options.state === "failed"
	const text =
		options.state === "saved"
			? "Saved"
			: options.state === "failed"
				? (options.error ?? "Your changes weren’t saved. Try again.")
				: options.state === "saving"
					? "Saving…"
					: options.changes === undefined
						? "You have unsaved changes"
						: countLabel(h, options.changes, "unsavedChange")
	return h.div
		.attrs({ role: "region", "aria-label": t(h, "settings.unsavedChanges"), ...sx(barStyles.bar) })
		.children(
			h.p
				.attrs({
					role: options.state === "failed" ? "alert" : "status",
					"aria-live": "polite",
					...sx(barStyles.text, options.state === "failed" && barStyles.error, options.state === "saved" && barStyles.saved),
				})
				.children(text),
			// mounted only while there are unsaved changes
			unsaved && h.span.attrs({ hidden: "" }).onMount(GuardUnsavedChanges({}).pipe(Mount.map(() => Component.noop))),
			unsaved &&
				h.div.attrs(sx(barStyles.actions)).children(
					Button(h, { size: "sm", emphasis: "ghost" })
						.disabled(options.state === "saving")
						.on("click", options.onDiscard)
						.children(t(h, "settings.discard")),
					Button(h, { size: "sm", tone: "primary" })
						.attrs({ type: "submit" })
						.disabled(options.state === "saving")
						.on("click", options.onSave)
						.children(options.state === "saving" ? t(h, "settings.saving") : (options.state === "failed" ? t(h, "settings.tryAgain") : (options.saveLabel ?? t(h, "settings.saveChanges")))),
				),
		)
}
