import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { a11yState } from "./AccessibilityState.ts"
import { Avatar, avatarBox, avatarLabel, type AvatarOptions } from "./Avatar.ts"
import { Icon, type IconName } from "./Icon.ts"
import { drawsLargeTitle, LargeTitle, type Page, pageScroll } from "./LargeTitle.ts"
import { LARGE_TEXT, themed, themeOf, pressFeedback } from "./Theme.ts"

// Grouped list on a phone: the inset groups of a settings or profile screen. Rows sit in rounded
// groups on a gray ground, a hairline between them from where their text starts, each group under a
// short heading and over a note. A row names a setting and its value, opens a screen (a chevron at
// its end), or acts (in the accent or the danger color). A row of people leads with their avatars.
// A row that is one of a set of choices carries a check when it's the one picked.
//
//   GroupedList(h, { page, label: "You", children: [
//     GroupedSection(h, { title: "Account", rows: [
//       GroupedRow(h, { label: "Status", value: "In a meeting" }),
//       GroupedRow(h, { label: "Notifications", value: "On", onPress: Msg.PressedNotifications() }),
//     ] }),
//     GroupedSection(h, { rows: [GroupedRow(h, { label: "Sign out", tone: "danger", onPress: Msg.PressedSignOut() })] }),
//   ] })
//
//   GroupedSection(h, { title: "Members", avatars: true, rows: people.map((p) =>
//     GroupedRow(h, { key: p.id, label: p.name, detail: p.title, avatar: { id: p.id, name: p.name, presence: p.presence } })) })
//
//   GroupedSection(h, { icons: true, rows: priorities.map((p) =>
//     GroupedRow(h, { key: p.value, label: p.label, lead: GlyphView(h, p.glyph), checked: p.value === picked, onPress: Msg.Picked({ value: p.value }) })) })

const styles = themed((t) => ({
	list: { flex: 1, backgroundColor: t.color.grouped },
	column: { gap: t.space.xxl + t.space.md, paddingHorizontal: t.space.xl, paddingTop: t.space.md, paddingBottom: t.space.xxl * 2 },
	// under a large title, which brings its own gap
	titled: { paddingTop: 0 },
	wide: { maxWidth: t.density.prose, alignSelf: "center", width: "100%" },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl },
	note: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl },
	// a dark group steps up from the ground, as the system's do
	group: { borderRadius: t.corner.card, borderCurve: "continuous", overflow: "hidden", backgroundColor: t.scheme === "dark" ? t.color.raised : t.color.panel },
	rule: { height: t.stroke.hairline, backgroundColor: t.color.separator },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: t.density.row, paddingHorizontal: t.space.xl, paddingVertical: t.space.md },
	pressed: { backgroundColor: t.color.hover },
	// a glyph or a dot, centered where an icon's tile would be
	lead: { width: 28, alignItems: "center", justifyContent: "center" },
	icon: { width: 28, height: 28, borderRadius: t.corner.control - 1, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	label: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	detail: { ...t.type.meta, color: t.color.muted },
	value: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted, flexShrink: 1, maxWidth: "55%", textAlign: "right" },
	// at the largest text sizes the value goes under the label, so neither breaks mid-word
	valueUnder: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted },
	accent: { color: t.color.accent },
	danger: { color: t.color.danger },
} as const))

// a row's text starts after its padding, and after an icon or an avatar and the gap beside it
const ICON = 28
const AVATAR = avatarBox("md")

export interface GroupedListOptions<M, R = never> {
	/** the screen's sections: GroupedSection, or anything else that sits on the ground */
	readonly children: Native.NoTextInput<M, R>
	/** a first screen's page (LargeTitle.ts): its large title heads the list and scrolls away */
	readonly page?: Page | undefined
	/** the list's accessible name, when no large title names it */
	readonly label?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** The scrolling ground the groups sit on, headed by the screen's large title when it has a page. */
export const GroupedList = <M, R = never>(h: Native.H<M>, options: GroupedListOptions<M, R>) => {
	const s = styles(themeOf(h))
	const titled = drawsLargeTitle(h, options.page)
	return h.scroll
		.style(s.list)
		.keyboardShouldPersistTaps("handled")
		.prop("accessibilityLabel", options.label)
		.prop("testID", options.testID)
		.pipe(pageScroll(h, options.page))
		.children(
			LargeTitle(h, options.page),
			h.view.style({ ...s.column, ...s.wide, ...(titled ? s.titled : {}) }).children(options.children),
		)
}

export interface GroupedSectionOptions<M, R = never> {
	/** a short heading over the group: "Account" */
	readonly title?: string | undefined
	/** a sentence under the group about what it sets */
	readonly note?: string | undefined
	/** the group's rows, a hairline between each two; nulls and falses are left out */
	readonly rows: ReadonlyArray<Native.NoTextInput<M, R> | null | false>
	/** where the hairlines start: past an icon when the rows have them */
	readonly icons?: boolean | undefined
	/** where the hairlines start: past an avatar when the rows have them */
	readonly avatars?: boolean | undefined
	/** names it among others in the same view */
	readonly key?: string | undefined
}

/** One rounded group of rows, with its heading and note. */
export const GroupedSection = <M, R = never>(h: Native.H<M>, options: GroupedSectionOptions<M, R>) => {
	const t = themeOf(h)
	const s = styles(t)
	const rows = options.rows.filter((row): row is Native.NoTextInput<M, R> => row !== null && row !== false)
	const inset = t.space.xl + (options.avatars === true ? AVATAR + t.space.lg : options.icons === true ? ICON + t.space.lg : 0)
	const section = h.view.style(s.section).children(
		options.title !== undefined && h.text.style(s.heading).prop("role", "heading").children(options.title),
		h.view.style(s.group).prop("accessibilityLabel", options.title).children(
			...rows.flatMap((row, i): ReadonlyArray<Native.NoTextInput<M, R>> => (i === 0 ? [row] : [h.view.key(`rule-${i}`).style({ ...s.rule, marginStart: inset }).prop("importantForAccessibility", "no-hide-descendants"), row])),
		),
		options.note !== undefined && h.text.style(s.note).children(options.note),
	)
	return options.key === undefined ? section : section.key(options.key)
}

export interface GroupedRowOptions<M, R = never> {
	readonly label: string
	/** a line under the label */
	readonly detail?: string | undefined
	/** the setting's value, at the end */
	readonly value?: string | undefined
	/** an icon on a tinted tile before the label */
	readonly icon?: IconName | undefined
	/** a person or an agent before the label, in place of an icon; the label names them, so the avatar is silent */
	readonly avatar?: Omit<AvatarOptions, "size" | "decorative" | "key"> | undefined
	/** a glyph or a dot before the label, where an icon would sit (the section's `icons` lines up past it) */
	readonly lead?: Native.NoTextInput<M, R> | undefined
	/** one of a set of choices: a check at its end when it's the one picked */
	readonly checked?: boolean | undefined
	/** a control at the end in place of the value: a switch, a button */
	readonly end?: Native.NoTextInput<M, R> | undefined
	/** what a press sends; a row that opens a screen shows a chevron */
	readonly onPress?: M | undefined
	/** `link` opens a screen (with a chevron); `button` acts; `radio` or `checkbox` picks. `link` by
	 *  default for a pressable row, `radio` for one that's `checked` or not */
	readonly role?: "link" | "button" | "radio" | "checkbox" | undefined
	/** the label's color, for a row that acts: `danger` for Sign out or Delete */
	readonly tone?: "accent" | "danger" | undefined
	/** what a screen reader hears; the label, detail and value by default */
	readonly accessibilityLabel?: string | undefined
	/** names it among others in the same group */
	readonly key?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** One row of a group: a label and its value, a screen it opens, or an action. */
export const GroupedRow = <M, R = never>(h: Native.H<M>, options: GroupedRowOptions<M, R>) => {
	const t = themeOf(h)
	const s = styles(t)
	const role = options.onPress === undefined ? undefined : (options.role ?? (options.checked === undefined ? "link" : "radio"))
	const stacked = t.textScale >= LARGE_TEXT
	const tone = options.tone === "danger" ? s.danger : options.tone === "accent" ? s.accent : {}
	const children = [
		options.avatar !== undefined
			? Avatar(h, { ...options.avatar, size: "md", decorative: true })
			: options.icon !== undefined
			? h.view.style(s.icon).children(Icon(h, options.icon, { size: 16, color: t.color.fg }))
			: options.lead !== undefined && h.view.style(s.lead).prop("importantForAccessibility", "no-hide-descendants").children(options.lead),
		h.view.style(s.text).children(
			h.text.style({ ...s.label, ...tone }).prop("numberOfLines", 2).children(options.label),
			options.detail !== undefined && h.text.style(s.detail).children(options.detail),
			stacked && options.value !== undefined && h.text.style(s.valueUnder).children(options.value),
		),
		!stacked && options.value !== undefined && h.text.style(s.value).prop("numberOfLines", 1).children(options.value),
		options.end,
		options.checked === true && Icon(h, "check", { size: 18, color: t.color.accent }),
		role === "link" && Icon(h, "forward", { size: 14, color: t.color.faint }),
	]
	// a person's row says whether they're here, as their avatar would: "Ada Lovelace, away"
	const name = options.avatar === undefined ? options.label : avatarLabel({ ...options.avatar, name: options.label })
	const label = options.accessibilityLabel ?? [name, options.detail, options.value].filter((x) => x !== undefined).join(", ")
	const row = options.onPress === undefined
		? h.view.style(s.row).prop("accessible", options.end === undefined).prop("accessibilityLabel", options.end === undefined ? label : undefined).children(...children)
		: Pressable(h, { onPress: options.onPress, props: { ...pressFeedback(s.pressed) } })
				.style(s.row)
				.prop("role", role)
				.prop("accessibilityLabel", label)
				.prop("accessibilityState", options.checked === undefined ? undefined : a11yState({ checked: options.checked }))
				.children(...children)
	const named = row.prop("testID", options.testID)
	return options.key === undefined ? named : named.key(options.key)
}
