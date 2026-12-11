import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { countLabels } from "../locale/en/count.ts"
import { settingsLabels } from "../locale/en/settings.ts"
import { Button } from "./Button.ts"
import { drawsLargeTitle, LargeTitle, type Page, pageScroll } from "./LargeTitle.ts"
import { themed, themeOf, lineOf } from "./Theme.ts"

const { t } = labels({ ...settingsLabels, "count.unsavedChange.one": countLabels["count.unsavedChange.one"], "count.unsavedChange.other": countLabels["count.unsavedChange.other"] })

// Settings on a phone: a settings screen's body, a scrolling column of titled sections, each a
// heading, a sentence about it, an optional control beside the heading, and a card that holds the
// rows. Use SettingList for rows of switches and choices. A form saved as one shows SettingsSaveBar
// under the scroll while it has changes; the app guards Back while it does.
//
//   SettingsBody(h, { title: "Notifications", children: [
//     SettingsSection(h, { title: "Email", children: SettingList(h, { props: { label: "Email", items } }) }),
//   ] })

export type SettingsSaveState = "clean" | "dirty" | "saving" | "saved" | "failed"

export interface SettingsBodyOptions<M, R = never> {
	/** the screen's title: "Notifications" */
	readonly title: string
	/** the app's bar already shows the title: the body leaves it out and keeps it as its name for screen readers */
	readonly titleInBar?: boolean | undefined
	/** a sentence under the title about what the screen sets */
	readonly lead?: string | undefined
	/** a wider column on a tablet; a phone is narrower than either */
	readonly wide?: boolean | undefined
	/** 2 when it's part of a screen with its own title: no scroll of its own, and its sections' headings follow one level down */
	readonly headingLevel?: 1 | 2 | undefined
	/** the screen's sections */
	readonly children: Native.NoTextInput<M, R>
	/** a first screen's page (LargeTitle.ts): its large title heads the scroll and scrolls away */
	readonly page?: Page | undefined
}

export interface SettingsSectionOptions<M, R = never> {
	/** the section's heading, which also names it for screen readers */
	readonly title: string
	/** a sentence under the heading */
	readonly description?: string | undefined
	/** content beside the heading, such as a button */
	readonly aside?: Native.NoTextInput<M, R> | undefined
	/** the frame around the children: `plain` by default; `false` leaves them unframed */
	readonly card?: "plain" | "padded" | "flush" | false | undefined
	/** 3 in a page block that's part of another screen; 2 by default */
	readonly headingLevel?: 2 | 3 | undefined
	/** the section's rows or fields */
	readonly children: Native.NoTextInput<M, R>
}

export interface SettingsSaveBarOptions<M> {
	readonly state: SettingsSaveState
	/** how many settings changed, to say so: "3 unsaved changes" */
	readonly changes?: number | undefined
	/** why the save was refused, with what to do: "The name is taken. Choose another." */
	readonly error?: string | undefined
	readonly onSave: M
	readonly onDiscard: M
	/** "Save changes" by default */
	readonly saveLabel?: string | undefined
}

const styles = themed((t) => ({
	// the groups sit on a gray ground, as a phone's settings do
	body: { flex: 1, backgroundColor: t.color.grouped },
	column: { gap: t.space.xxl + t.space.md, paddingHorizontal: t.space.xl, paddingTop: t.space.xl, paddingBottom: t.space.xxl * 2 },
	wide: { maxWidth: t.density.content, alignSelf: "center", width: "100%" },
	nested: { gap: t.space.xxl, minWidth: 0 },
	intro: { gap: t.space.sm },
	title: { ...t.type.pageTitle, color: t.color.fg },
	nestedTitle: { ...t.type.section },
	lead: { ...t.type.body, fontSize: t.font.lg, lineHeight: lineOf(t, "body", t.font.lg), color: t.color.muted },
	section: { gap: t.space.sm, minWidth: 0 },
	// the heading and its words on the group's text margin
	// an aside (a New button) centers on the words, and lets its touch target reach past them rather
	// than push the heading off the group
	head: { flexDirection: "row", alignItems: "center", gap: t.space.lg, paddingHorizontal: t.space.xl },
	aside: { marginVertical: -t.space.sm },
	headText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	heading: { ...t.type.meta, color: t.color.muted },
	description: { ...t.type.meta, color: t.color.muted },
	// an inset group: no frame or shadow, the ground sets it off; a dark one steps up from it
	card: {
		minWidth: 0,
		paddingHorizontal: t.space.xl,
		paddingVertical: t.space.xs,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		backgroundColor: t.scheme === "dark" ? t.color.raised : t.color.panel,
	},
	flush: { paddingHorizontal: 0, paddingVertical: 0, overflow: "hidden" },
	padded: { paddingVertical: t.space.lg, gap: t.space.lg },
	bar: {
		flexDirection: "row",
		flexWrap: "wrap",
		alignItems: "center",
		gap: t.space.md,
		paddingVertical: t.space.md,
		paddingHorizontal: t.space.lg,
		borderTopWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.overlay,
	},
	barText: { ...t.type.body, flex: 1, minWidth: 120, color: t.color.fg },
	error: { color: t.color.danger },
	saved: { color: t.color.success },
	actions: { flexDirection: "row", gap: t.space.sm, marginStart: "auto" },
} as const))

/** The heading level of a page block's sections: one below the screen's title. */
export const sectionLevel = (pageLevel: 1 | 2 | undefined): 2 | 3 => (pageLevel === 2 ? 3 : 2)

/**
 * The screen's scrolling body with its title and a sentence about it. With `headingLevel: 2` it's
 * one part of a screen that has its own title: a titled block, no scroll of its own.
 */
export const SettingsBody = <M, R = never>(h: Native.H<M>, options: SettingsBodyOptions<M, R>) => {
	const s = styles(themeOf(h))
	const nested = options.headingLevel === 2
	const large = !nested && drawsLargeTitle(h, options.page)
	const inBar = options.titleInBar === true || large
	const intro = inBar && options.lead === undefined ? null : h.view.style(s.intro).children(
		!inBar && h.text.style({ ...s.title, ...(nested ? s.nestedTitle : {}) }).prop("role", "heading").children(options.title),
		options.lead !== undefined && h.text.style(s.lead).children(options.lead),
	)
	if (nested) return h.view.style(s.nested).prop("accessibilityLabel", options.title).children(intro, options.children)
	return h.scroll
		.style(s.body)
		.keyboardShouldPersistTaps("handled")
		.prop("accessibilityLabel", inBar ? options.title : undefined)
		.pipe(pageScroll(h, large ? options.page : undefined))
		.children(large && LargeTitle(h, options.page), h.view.style({ ...s.column, ...(options.wide === true ? s.wide : {}) }).children(intro, options.children))
}

/** One titled section; `card` false leaves the children unframed (a list brings its own frame). */
export const SettingsSection = <M, R = never>(h: Native.H<M>, options: SettingsSectionOptions<M, R>) => {
	const s = styles(themeOf(h))
	const card = options.card ?? "plain"
	return h.view.style(s.section).children(
		h.view.style(s.head).children(
			h.view.style(s.headText).children(
				h.text.style(s.heading).prop("role", "heading").children(options.title),
				options.description !== undefined && h.text.style(s.description).children(options.description),
			),
			options.aside !== undefined && h.view.style(s.aside).children(options.aside),
		),
		card === false
			? options.children
			: h.view
					.style({ ...s.card, ...(card === "flush" ? s.flush : {}), ...(card === "padded" ? s.padded : {}) })
					.prop("accessibilityLabel", options.title)
					.children(options.children),
	)
}

/**
 * The bar under a form of settings saved together, for the bottom of the screen below its scroll.
 * It shows while there are changes, says how many, and offers Discard and Save; it says Saved when
 * they land and the refusal when they don't.
 */
export const SettingsSaveBar = <M>(h: Native.H<M>, options: SettingsSaveBarOptions<M>) => {
	if (options.state === "clean") return null
	const s = styles(themeOf(h))
	const unsaved = options.state === "dirty" || options.state === "saving" || options.state === "failed"
	const saving = options.state === "saving"
	const text =
		options.state === "saved"
			? "Saved"
			: options.state === "failed"
				? (options.error ?? "Your changes weren’t saved. Try again.")
				: saving
					? "Saving…"
					: options.changes === undefined
						? "You have unsaved changes"
						: t(h, options.changes === 1 ? "count.unsavedChange.one" : "count.unsavedChange.other", { n: options.changes })
	return h.view
		.style(s.bar)
		.prop("role", "region")
		.prop("accessibilityLabel", t(h, "settings.unsavedChanges"))
		.children(
			h.text
				.style({ ...s.barText, ...(options.state === "failed" ? s.error : {}), ...(options.state === "saved" ? s.saved : {}) })
				.prop("role", options.state === "failed" ? "alert" : "status")
				.prop("accessibilityLiveRegion", "polite")
				.children(text),
			unsaved &&
				h.view.style(s.actions).children(
					Button(h, { label: t(h, "settings.discard"), size: "sm", emphasis: "ghost", disabled: saving, onPress: options.onDiscard }),
					Button(h, {
						label: options.state === "failed" ? t(h, "settings.tryAgain") : (options.saveLabel ?? t(h, "settings.saveChanges")),
						size: "sm",
						tone: "primary",
						busy: saving,
						busyLabel: t(h, "settings.saving"),
						onPress: options.onSave,
					}),
				),
		)
}
