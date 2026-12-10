import { Command, Component, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Random, Schema, Stream } from "effect"
import { Can } from "./domain/Permission.ts"
import { direction, inlineKey } from "./Direction.ts"
import { Popover } from "./Popover.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { Item, Property, readValue, ValueView } from "./Property.ts"
import { iconStroke } from "./IconStroke.ts"
import { anchorName } from "./Anchor.ts"
import { labels, localeSource, withLocale } from "./Locale.ts"
import { pageTitleLabels } from "./locale/en/pageTitle.ts"

const { t } = labels(pageTitleLabels)

// PageTitle: the top of a document. A large title the person types into, with "Untitled" until
// they do; an icon (an emoji) and a cover that "Add icon" and "Add cover" put there, showing as
// the header is hovered or focused; and, for a page that is a record in a database, its
// properties, read-only. Enter or Down at the end of the title goes on into the page's body.
//
//   PageTitle(h, {
//     props: { id: "spec", title: page.title, icon: page.icon, cover: page.cover, body: "spec-body" },
//     onEmit: { RequestedTitle: ({ title }) => ..., RequestedIcon: ({ icon }) => ..., RequestedCover: ({ cover }) => ... },
//   })
//
// The cover spans the header's width; the rest sits in a column `width` wide. Put the body in the
// same column, so the title and the text line up: `h.div.attrs(sx(...pageColumn())).children(Editor(h, …))`.
// A cover is an image address, or one of the built-in gradients ("gradient:dusk").

export const coverGradients = ["dusk", "meadow", "sand", "tide", "ember", "graphite"] as const
export type CoverGradient = (typeof coverGradients)[number]

/** The icons offered when the app passes none: calm, common page marks. */
export const pageIcons: ReadonlyArray<string> = [
	"📄", "📝", "📘", "📗", "📕", "📒", "🗂️", "📁", "📌", "📍", "🧭", "🗺️",
	"🚀", "🎯", "✅", "🧪", "🛠️", "⚙️", "🔒", "🔑", "💡", "🧠", "📊", "📈",
	"🗓️", "⏱️", "🌱", "🌊", "🔥", "⭐", "🎨", "🧩", "🏷️", "📣", "🤝", "👋",
]

/** Names for the built-in icons: their accessible names, and what the picker's filter matches. */
export const iconNames: ReadonlyMap<string, string> = new Map([
	["📄", "page document"], ["📝", "memo note write"], ["📘", "blue book"], ["📗", "green book"], ["📕", "red book"],
	["📒", "ledger notebook"], ["🗂️", "dividers index"], ["📁", "folder"], ["📌", "pin pushpin"], ["📍", "location pin"],
	["🧭", "compass"], ["🗺️", "map"], ["🚀", "rocket launch"], ["🎯", "target goal"], ["✅", "check done"],
	["🧪", "test tube experiment"], ["🛠️", "tools build"], ["⚙️", "gear settings"], ["🔒", "lock private"], ["🔑", "key access"],
	["💡", "light bulb idea"], ["🧠", "brain"], ["📊", "bar chart"], ["📈", "chart up growth"], ["🗓️", "calendar"],
	["⏱️", "stopwatch timer"], ["🌱", "seedling plant"], ["🌊", "wave water"], ["🔥", "fire"], ["⭐", "star"],
	["🎨", "palette art design"], ["🧩", "puzzle piece"], ["🏷️", "label tag"], ["📣", "megaphone announce"], ["🤝", "handshake"],
	["👋", "wave hello"],
])

/** The icons whose name or character matches what was typed in the picker's filter. */
export const filterIcons = (icons: ReadonlyArray<string>, query: string): ReadonlyArray<string> => {
	const q = query.trim().toLowerCase()
	if (q === "") return icons
	return icons.filter((icon) => icon === q || (iconNames.get(icon) ?? "").split(" ").some((word) => word.startsWith(q)))
}

/** The icon grid's columns: arrow keys move by one, Up and Down by a row. */
const ICON_COLUMNS = 8

export const PageTitleProps = /* @__PURE__ */ Schema.Struct({
	/** unique on the page */
	id: Schema.String,
	/** the page's title; edits come back as `RequestedTitle` */
	title: Schema.String,
	/** an emoji, or null for none */
	icon: Schema.optional(Schema.NullOr(Schema.String)),
	/** an image address, or "gradient:<name>" for a built-in gradient; null for none */
	cover: Schema.optional(Schema.NullOr(Schema.String)),
	/** where an image cover sits vertically, from 0 (its top) to 100 (its bottom); 50 by default */
	coverPosition: Schema.optional(Schema.Number),
	/** what an empty title shows; "Untitled" by default */
	placeholder: Schema.optional(Schema.String),
	/** the page's body: the `id` of the Editor that Enter at the end of the title goes on to */
	body: Schema.optional(Schema.String),
	/** a page that is a record: its fields and values, shown read-only under the title */
	record: Schema.optional(Schema.Struct({ fields: Schema.Array(Property), item: Item })),
	/** the icons to offer */
	icons: Schema.optional(Schema.Array(Schema.String)),
	/** the covers to offer: image addresses or gradients; the built-in gradients by default */
	covers: Schema.optional(Schema.Array(Schema.String)),
	/** "edit" by default: without it the title, icon and cover can't change */
	can: Schema.optional(Can(["edit"])),
	/** the column's width in pixels (720) */
	width: Schema.optional(Schema.Number),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
})
export type PageTitleProps = typeof PageTitleProps.Type

const Picker = /* @__PURE__ */ Schema.Literals(["icon", "cover"])
const PageTitleModel = /* @__PURE__ */ Schema.Struct({
	picker: Schema.NullOr(Picker),
	/** what's typed in the icon picker's filter */
	iconQuery: Schema.String,
	/** what's typed in the cover picker's link field, and whether it was tried and refused */
	coverLink: Schema.String,
	coverLinkRefused: Schema.Boolean,
	/** moving an image cover: where it sits now, and where a drag started */
	reposition: Schema.NullOr(
		Schema.Struct({ position: Schema.Number, grab: Schema.NullOr(Schema.Struct({ y: Schema.Number, from: Schema.Number })) }),
	),
	/** a touch screen tapped the cover: its controls show until the next tap */
	coverTapped: Schema.Boolean,
})

const PageTitleMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedTitle: { value: Schema.String },
	PressedTitleKey: { key: Schema.String, atEnd: Schema.Boolean },
	ClickedAddIcon: {},
	ClickedAddCover: {},
	ToggledPicker: { picker: Picker, open: Schema.Boolean },
	PickedIcon: { icon: Schema.NullOr(Schema.String) },
	PickedCover: { cover: Schema.NullOr(Schema.String) },
	UpdatedIconQuery: { value: Schema.String },
	PressedIconKey: { icon: Schema.String, key: Schema.String },
	PressedIconQueryKey: { key: Schema.String },
	ClickedRandomIcon: {},
	CompletedRandomIcon: { index: Schema.Number },
	UpdatedCoverLink: { value: Schema.String },
	SubmittedCoverLink: {},
	ClickedReposition: {},
	TappedCover: {},
	PressedCover: { y: Schema.Number },
	MovedCoverPointer: { y: Schema.Number },
	ReleasedCover: {},
	PressedCoverKey: { key: Schema.String },
	ClickedSavePosition: {},
	ClickedCancelPosition: {},
})

export const PageTitleEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person changed the title */
	RequestedTitle: { id: Schema.String, title: Schema.String },
	/** the person picked an icon, or removed it (null) */
	RequestedIcon: { id: Schema.String, icon: Schema.NullOr(Schema.String) },
	/** the person picked a cover, or removed it (null); after a reposition, `position` is where it sits (0–100) */
	RequestedCover: { id: Schema.String, cover: Schema.NullOr(Schema.String), position: Schema.optional(Schema.Number) },
})

const may = (props: PageTitleProps) => props.can === undefined || props.can.includes("edit")

/** Puts the caret at the start of an editor's first line. */
const FocusBody = /* @__PURE__ */ Command.make("PageTitle.FocusBody", { args: { editor: Schema.String } }, ({ editor }) =>
	Effect.sync(() => {
		const root = document.querySelector<HTMLElement>(`[data-editor="${CSS.escape(editor)}"]`)
		if (root === null) return Component.noop
		root.focus()
		const first = root.querySelector("[data-text]")
		if (first !== null) {
			const range = document.createRange()
			range.setStart(first, 0)
			range.collapse(true)
			document.getSelection()?.removeAllRanges()
			document.getSelection()?.addRange(range)
		}
		return Component.noop
	}),
)

/** Picks an icon at random: randomness belongs in a Command, not in `update`. */
const PickRandomIcon = /* @__PURE__ */ Command.make("PageTitle.PickRandomIcon", { args: { count: Schema.Number } }, ({ count }) =>
	Random.nextIntBetween(0, Math.max(0, count - 1)).pipe(Effect.map((index) => PageTitleMessage.CompletedRandomIcon({ index }))),
)

/** Moves focus to an icon in the picker's grid. */
const FocusIcon = /* @__PURE__ */ Command.make("PageTitle.FocusIcon", { args: { grid: Schema.String, index: Schema.Number } }, ({ grid, index }) =>
	Effect.sync(() => {
		document.getElementById(grid)?.querySelectorAll<HTMLElement>("button")[index]?.focus()
		return Component.noop
	}),
)

/**
 * Moves focus into a picker once it's open, so typing filters at once: the icon filter, or the
 * cover in use (else the first cover).
 */
const FocusPicker = /* @__PURE__ */ Command.make("PageTitle.FocusPicker", { args: { target: Schema.String } }, ({ target }) =>
	Effect.promise(
		() =>
			new Promise<typeof Component.noop>((resolve) =>
				requestAnimationFrame(() => {
					const node = document.getElementById(target)
					const into = node instanceof HTMLInputElement || node instanceof HTMLButtonElement ? node : (node?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? node?.querySelector<HTMLElement>("button"))
					into?.focus({ preventScroll: true })
					resolve(Component.noop)
				}),
			),
	),
)

const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n)))

/** Takes focus as it appears: the cover, once "Reposition" turns it into a slider. */
const FocusOnMount = /* @__PURE__ */ Mount.make("PageTitle.FocusOnMount", { args: {} }, (node: HTMLElement) =>
	Effect.sync(() => node.focus({ preventScroll: true })).pipe(Effect.as(Component.noop)),
)

/** Keeps the field showing the title, also when the page was drawn on the server first. */
const ShowTitle = /* @__PURE__ */ Mount.make("PageTitle.ShowTitle", { args: { value: Schema.String } }, (node: HTMLTextAreaElement, { value }, changes) => {
	const show = (next: string) => {
		if (node.value !== next) node.value = next
	}
	return Effect.sync(() => show(value)).pipe(
		Effect.andThen(Stream.runForEach(changes, (next) => Effect.sync(() => show(next.value)))),
		Effect.as(Component.noop),
	)
})

/** A cover's look: an image, or a gradient by name. */
export const coverOf = (cover: string): { readonly gradient: CoverGradient } | { readonly src: string } | null => {
	if (cover.startsWith("gradient:")) {
		const name = cover.slice("gradient:".length)
		return (coverGradients as ReadonlyArray<string>).includes(name) ? { gradient: name as CoverGradient } : null
	}
	return /^(https?:\/\/|\/|data:image\/)/u.test(cover) ? { src: cover } : null
}

const values = stylex.create({ maxWidth: (width: string) => ({ maxWidth: width }) })

const columnStyles = stylex.create({
	column: {
		boxSizing: "border-box",
		width: "100%",
		marginInline: "auto",
		// narrower on a phone, or in a page squeezed by a side panel (a container 760px or less)
		paddingInline: { default: 56, "@media (max-width: 639px)": space.xl, "@container (max-width: 760px)": space.xl },
	},
})

/**
 * The page's column: `width` wide (720 by default) and centered, with the title's side margins.
 * PageTitle sits in it; put the body in it too, so they line up.
 */
export const pageColumn = (width = 720): ReadonlyArray<Style> => [columnStyles.column, values.maxWidth(`${width + 112}px`)]

// content color: covers a person picks for a page
const gradients = stylex.create({
	dusk: { backgroundImage: "linear-gradient(120deg, #f6d5c4 0%, #e8c3d8 45%, #b9c3ec 100%)" },
	meadow: { backgroundImage: "linear-gradient(120deg, #d7ecd2 0%, #b9dcc9 50%, #a7c9d9 100%)" },
	sand: { backgroundImage: "linear-gradient(120deg, #f3e7d2 0%, #ead5b5 55%, #d9c1a0 100%)" },
	tide: { backgroundImage: "linear-gradient(120deg, #cfe3f2 0%, #a9c8e8 50%, #8fa8d8 100%)" },
	ember: { backgroundImage: "linear-gradient(120deg, #f8d9b8 0%, #f0b49a 50%, #d98f8f 100%)" },
	graphite: { backgroundImage: "linear-gradient(120deg, #3a3f4b 0%, #262a33 60%, #1b1e25 100%)" },
})

const styles = stylex.create({
	header: { position: "relative", display: "flex", flexDirection: "column", minWidth: 0 },
	cover: {
		position: "relative",
		height: { default: 200, "@media (max-width: 639px)": 132 },
		overflow: "hidden",
		backgroundColor: color.raised,
	},
	// gradients sit a little quieter in the dark
	coverTint: { opacity: { default: 1, "@media (prefers-color-scheme: dark)": 0.78 } },
	coverFill: { position: "absolute", inset: 0 },
	coverImage: { display: "block", width: "100%", height: "100%", objectFit: "cover" },
	coverActions: {
		position: "absolute",
		insetInlineEnd: space.lg,
		// on a touch screen they sit at the top, clear of the page icon that overlaps the bottom
		top: { default: null, "@media (pointer: coarse)": space.md },
		bottom: { default: space.md, "@media (pointer: coarse)": "auto" },
		display: "flex",
		gap: space.xs,
		opacity: { default: 0, ":focus-within": 1 },
		transitionProperty: "opacity",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
	},
	// a touch screen has no hover: its controls show once the cover is tapped, and take no taps while unseen
	coverActionsShown: {
		opacity: { default: 0, ":focus-within": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 } },
		pointerEvents: { default: null, "@media (hover: none)": { default: "none", ":focus-within": "auto" } },
	},
	coverActionsTapped: { opacity: { default: null, "@media (hover: none)": 1 }, pointerEvents: { default: null, "@media (hover: none)": "auto" } },
	// what a tap on the cover lands on, under its controls
	coverTap: { position: "absolute", inset: 0 },
	coverActionsOn: { opacity: 1 },
	coverMoving: {
		cursor: { default: "grab", ":active": "grabbing" },
		touchAction: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	moveHint: {
		position: "absolute",
		top: "50%",
		// eslint-disable-next-line no-restricted-syntax -- centered, the same in either direction
		left: "50%",
		translate: "-50% -50%",
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderRadius: corner.pill,
		backgroundColor: `color-mix(in srgb, ${color.panel} 88%, transparent)`,
		boxShadow: elevation.card,
		color: color.muted,
		fontSize: font.sm,
		whiteSpace: "nowrap",
		pointerEvents: "none",
	},
	iconRow: { position: "relative", height: 0 },
	icon: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 78,
		height: 78,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		fontSize: 62,
		lineHeight: leading.solid,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	iconOnCover: { position: "absolute", top: -42, insetInlineStart: -6 },
	iconAlone: { marginTop: space.xxl, marginInlineStart: `calc(-1 * ${space.sm})` },
	iconSpacer: { height: 40 },
	titleGap: { height: space.md },
	tools: {
		display: "flex",
		flexWrap: "wrap",
		gap: space.xxs,
		minHeight: `calc(${density.control} - 4px)`,
		marginTop: space.lg,
		marginBottom: space.xxs,
		marginInlineStart: `calc(-1 * ${space.sm})`,
		opacity: { default: 0, ":focus-within": 1 },
		transitionProperty: "opacity",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
	},
	toolsShown: { opacity: { default: 0, ":focus-within": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, "@media (hover: none)": 1 } },
	tool: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.muted } },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	onCover: {
		backgroundColor: { default: `color-mix(in srgb, ${color.panel} 88%, transparent)`, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.panel } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		boxShadow: elevation.card,
		backdropFilter: "blur(6px)",
	},
	toolIcon: { width: 15, height: 15 },
	title: {
		boxSizing: "border-box",
		display: "block",
		width: "100%",
		margin: 0,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: 40, "@media (max-width: 639px)": 32 },
		fontWeight: `calc(${weight.semibold} + 50)`,
		lineHeight: leading.title,
		letterSpacing: tracking.display,
		resize: "none",
		overflow: "hidden",
		fieldSizing: "content",
		// a finger needs a whole target even for a short title
		minBlockSize: { default: null, "@media (pointer: coarse)": density.control },
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: `color-mix(in srgb, ${color.faint} 55%, transparent)` },
	},
	titleRead: { overflowWrap: "anywhere" },
	titleEmpty: { color: `color-mix(in srgb, ${color.faint} 55%, transparent)` },
	properties: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(110px, 160px) minmax(0, 1fr)", "@media (max-width: 639px)": "minmax(88px, 112px) minmax(0, 1fr)" },
		alignItems: "center",
		columnGap: space.lg,
		rowGap: space.xxs,
		marginTop: space.xl,
		paddingBottom: space.lg,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.base,
	},
	propertyName: { minHeight: 30, display: "flex", alignItems: "center", color: color.faint, fontSize: font.sm },
	propertyValue: { minHeight: 30, display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs, minWidth: 0, margin: 0, color: color.fg },
	// on a narrow screen the pickers sit as a sheet along the bottom, clear of both edges
	picker: {
		width: { default: 300, "@media (max-width: 480px)": "auto" },
		maxWidth: { default: "min(92vw, 360px)", "@media (max-width: 480px)": "none" },
		padding: space.md,
		position: { default: null, "@media (max-width: 480px)": "fixed" },
		top: { default: null, "@media (max-width: 480px)": "auto" },
		bottom: { default: null, "@media (max-width: 480px)": space.sm },
		insetInlineStart: { default: null, "@media (max-width: 480px)": space.sm },
		insetInlineEnd: { default: null, "@media (max-width: 480px)": space.sm },
		marginTop: { default: null, "@media (max-width: 480px)": 0 },
	},
	pickerHead: { display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: space.sm, color: color.muted, fontSize: font.xs, fontWeight: weight.medium },
	pickerActions: { display: "flex", gap: space.xxs },
	filter: {
		boxSizing: "border-box",
		width: "100%",
		height: { default: 30, "@media (pointer: coarse)": density.control },
		marginBottom: space.sm,
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":focus": color.focusRing, ":is([aria-invalid=true])": color.danger },
		borderRadius: corner.tag,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	noMatch: { margin: 0, paddingBlock: space.md, color: color.faint, fontSize: font.sm, textAlign: "center" },
	linkForm: { display: "flex", gap: space.xs, marginTop: space.md },
	linkInput: { marginBottom: 0, flexGrow: 1, minWidth: 0 },
	use: {
		flexShrink: 0,
		height: { default: 30, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: color.hover, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	linkError: { margin: 0, marginTop: space.xs, color: color.danger, fontSize: font.xs },
	icons: { display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: space.xxs },
	emojiOn: { backgroundColor: color.selected },
	swatchOn: { boxShadow: `inset 0 0 0 ${stroke.focus} ${color.focusRing}` },
	emoji: {
		height: { default: 32, "@media (pointer: coarse)": density.control },
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		fontSize: font.xl,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	covers: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: space.sm },
	swatch: {
		height: 44,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundSize: "cover",
		backgroundPosition: "center",
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		cursor: "pointer",
		overflow: "hidden",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	swatchImage: { display: "block", width: "100%", height: "100%", objectFit: "cover" },
	remove: {
		height: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
	},
})

// where an image cover sits: set per page, so a dynamic style
const coverPlace = stylex.create({ cover: (position: string) => ({ objectPosition: position }) })

const Glyph = <M>(h: Html.H<M>, d: string) =>
	h.svg
		.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.35", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w135, styles.toolIcon) })
		.children(h.path.attr("d", d))

const SMILE = "M8 14.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM5.75 9.5s.75 1.25 2.25 1.25 2.25-1.25 2.25-1.25M6 6.25h.01M10 6.25h.01"
const IMAGE = "M2.5 3.5h11v9h-11zM2.5 10.5l3-3 3 3 2-2 3 3M10.25 6.25h.01"

const CoverView = <M>(h: Html.H<M>, cover: string, position: number) => {
	const look = coverOf(cover)
	if (look === null) return h.div.attrs(sx(styles.coverFill))
	return "gradient" in look
		? h.div.attrs(sx(styles.coverFill, gradients[look.gradient], styles.coverTint))
		: h.div
				.attrs(sx(styles.coverFill))
				.children(h.img.attrs({ src: look.src, alt: "", draggable: "false", ...sx(styles.coverImage, coverPlace.cover(`center ${position}%`)) }))
}

/** A drag of this many pixels moves an image cover by its whole height. */
const DRAG_SPAN = 200

export const PageTitle = /* @__PURE__ */ Html.component({
	name: "PageTitle",
	props: PageTitleProps,
	model: PageTitleModel,
	message: PageTitleMessage,
	events: PageTitleEvents,
	reads: { locale: localeSource, direction },
	restore: (model) => ({ ...model, picker: null, reposition: null, coverTapped: false }),
}).make({
	init: () => ({ picker: null, iconQuery: "", coverLink: "", coverLinkRefused: false, reposition: null, coverTapped: false }),
	update: {
		UpdatedTitle: ($, { value }) =>
			may($.props) ? $.emit(PageTitleEvents.RequestedTitle({ id: $.props.id, title: value.replaceAll(/\n/gu, " ") })) : $.model,
		PressedTitleKey: ($, { key, atEnd }) => {
			const body = $.props.body
			if (body === undefined) return $.model
			if (key === "Enter" || (key === "ArrowDown" && atEnd)) return $.run(FocusBody.make({ editor: body }))
			return $.model
		},
		ClickedAddIcon: ($) => {
			if (!may($.props)) return $.model
			const icons = $.props.icons ?? pageIcons
			// a first icon at once, picked from the title so it stays the same for the same page
			const at = [...$.props.title].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % icons.length
			return $.emit(PageTitleEvents.RequestedIcon({ id: $.props.id, icon: icons[at] ?? "📄" }))
		},
		ClickedAddCover: ($) => {
			if (!may($.props)) return $.model
			const covers = $.props.covers ?? coverGradients.map((g) => `gradient:${g}`)
			const at = [...$.props.title].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % covers.length
			return $.emit(PageTitleEvents.RequestedCover({ id: $.props.id, cover: covers[at] ?? null }))
		},
		ToggledPicker: ($, { picker, open }) =>
			open
				? $.evolve({ picker, iconQuery: "", coverLink: "", coverLinkRefused: false }).run(
						FocusPicker.make({ target: picker === "icon" ? `${$.props.id}-icon-filter` : `${$.props.id}-cover-grid` }),
					)
				: $.model.picker === picker
					? $.evolve({ picker: null })
					: $.model,
		PickedIcon: ($, { icon }) =>
			may($.props) ? $.evolve({ picker: null }).emit(PageTitleEvents.RequestedIcon({ id: $.props.id, icon })) : $.model,
		PickedCover: ($, { cover }) =>
			may($.props) ? $.evolve({ picker: null, reposition: null, coverTapped: false }).emit(PageTitleEvents.RequestedCover({ id: $.props.id, cover })) : $.model,
		UpdatedIconQuery: ($, { value }) => $.evolve({ iconQuery: value }),
		PressedIconQueryKey: ($, { key }) => {
			const shown = filterIcons($.props.icons ?? pageIcons, $.model.iconQuery)
			if (key === "Enter" && shown[0] !== undefined && may($.props))
				return $.evolve({ picker: null }).emit(PageTitleEvents.RequestedIcon({ id: $.props.id, icon: shown[0] }))
			if (key === "ArrowDown" && shown.length > 0) return $.run(FocusIcon.make({ grid: `${$.props.id}-icon-grid`, index: 0 }))
			return $.model
		},
		PressedIconKey: ($, { icon, key }) => {
			const shown = filterIcons($.props.icons ?? pageIcons, $.model.iconQuery)
			const at = shown.indexOf(icon)
			const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: ICON_COLUMNS, ArrowUp: -ICON_COLUMNS }
			const by = step[inlineKey(key, $.reads.direction)]
			const next = key === "Home" ? 0 : key === "End" ? shown.length - 1 : by === undefined ? -1 : at + by
			if (next < 0 || next >= shown.length) return $.model
			return $.run(FocusIcon.make({ grid: `${$.props.id}-icon-grid`, index: next }))
		},
		ClickedRandomIcon: ($) => $.run(PickRandomIcon.make({ count: ($.props.icons ?? pageIcons).length })),
		CompletedRandomIcon: ($, { index }) => {
			const icon = ($.props.icons ?? pageIcons)[index]
			return icon === undefined || !may($.props)
				? $.model
				: $.evolve({ picker: null }).emit(PageTitleEvents.RequestedIcon({ id: $.props.id, icon }))
		},
		UpdatedCoverLink: ($, { value }) => $.evolve({ coverLink: value, coverLinkRefused: false }),
		SubmittedCoverLink: ($) => {
			const link = $.model.coverLink.trim()
			const look = coverOf(link)
			if (look === null || !("src" in look)) return $.evolve({ coverLinkRefused: true })
			return may($.props)
				? $.evolve({ picker: null, coverLink: "", coverLinkRefused: false }).emit(
						PageTitleEvents.RequestedCover({ id: $.props.id, cover: link, position: 50 }),
					)
				: $.model
		},
		TappedCover: ($) => $.evolve({ coverTapped: !$.model.coverTapped }),
		ClickedReposition: ($) =>
			may($.props) ? $.evolve({ reposition: { position: $.props.coverPosition ?? 50, grab: null } }) : $.model,
		PressedCover: ($, { y }) => {
			const r = $.model.reposition
			return r === null ? $.model : $.evolve({ reposition: { position: r.position, grab: { y, from: r.position } } })
		},
		MovedCoverPointer: ($, { y }) => {
			const r = $.model.reposition
			if (r === null || r.grab === null) return $.model
			// dragging the image down shows more of its top
			return $.evolve({ reposition: { grab: r.grab, position: clamp(r.grab.from - ((y - r.grab.y) / DRAG_SPAN) * 100) } })
		},
		ReleasedCover: ($) => {
			const r = $.model.reposition
			return r === null || r.grab === null ? $.model : $.evolve({ reposition: { position: r.position, grab: null } })
		},
		PressedCoverKey: ($, { key }) => {
			const r = $.model.reposition
			if (r === null) return $.model
			// leaving the cover puts focus back on Reposition, where it came from
			if (key === "Escape") return $.evolve({ reposition: null }).run(FocusPicker.make({ target: `${$.props.id}-reposition` }))
			if (key === "Enter") {
				const cover = $.props.cover ?? null
				return $.evolve({ reposition: null })
					.emit(PageTitleEvents.RequestedCover({ id: $.props.id, cover, position: r.position })).run(FocusPicker.make({ target: `${$.props.id}-reposition` }))
			}
			const delta = key === "ArrowUp" ? 5 : key === "ArrowDown" ? -5 : key === "PageUp" ? 25 : key === "PageDown" ? -25 : 0
			return delta === 0 ? $.model : $.evolve({ reposition: { position: clamp(r.position + delta), grab: null } })
		},
		ClickedSavePosition: ($) => {
			const r = $.model.reposition
			if (r === null || !may($.props)) return $.evolve({ reposition: null })
			return $.evolve({ reposition: null })
				.emit(PageTitleEvents.RequestedCover({ id: $.props.id, cover: $.props.cover ?? null, position: r.position })).run(FocusPicker.make({ target: `${$.props.id}-reposition` }))
		},
		ClickedCancelPosition: ($) => $.evolve({ reposition: null }).run(FocusPicker.make({ target: `${$.props.id}-reposition` })),
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const edit = may(p)
		const icon = p.icon ?? null
		const cover = p.cover ?? null
		const look = cover === null ? null : coverOf(cover)
		const image = look !== null && "src" in look
		const repositioning = model.reposition !== null && image && edit
		const position = repositioning ? model.reposition!.position : (p.coverPosition ?? 50)
		const iconPicker = h.id("icons")
		const coverPicker = h.id("covers")
		const linkError = h.id("cover-link-error")
		const column = pageColumn(p.width)
		const icons = filterIcons(p.icons ?? pageIcons, model.iconQuery)
		const covers = p.covers ?? coverGradients.map((g) => `gradient:${g}`)
		return h.header.attrs({ ...sx(styles.header, stylex.defaultMarker()) }).children(
			cover !== null &&
				(repositioning
					? h.div.attrs(sx(styles.cover)).children(
							h.div
								.attrs({
									role: "slider",
									tabindex: "0",
									"aria-label": t(h, "pageTitle.coverPosition"),
									"aria-valuemin": "0",
									"aria-valuemax": "100",
									"aria-valuenow": String(position),
									"aria-valuetext": t(h, "pageTitle.positionFromTheTop", { position }),
									...sx(styles.coverFill, styles.coverMoving),
								})
								.onMount(FocusOnMount())
								.on("pointerdown", ({ y }) => PageTitleMessage.PressedCover({ y }), { capturePointer: true })
								.on("pointermove", ({ y }) => PageTitleMessage.MovedCoverPointer({ y }))
								.on("pointerup", PageTitleMessage.ReleasedCover())
								.on("pointercancel", PageTitleMessage.ReleasedCover())
								.on(
									"keydown",
									({ key }) =>
										["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Enter", "Escape"].includes(key)
											? PageTitleMessage.PressedCoverKey({ key })
											: undefined,
									{ preventDefault: true },
								)
								.children(
									CoverView(h, cover, position),
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.moveHint) }).children(t(h, "pageTitle.dragTheImageOr")),
								),
							h.div.attrs(sx(styles.coverActions, styles.coverActionsOn)).children(
								h.button
									.attrs({ type: "button", ...sx(styles.tool, styles.onCover) })
									.on("click", PageTitleMessage.ClickedSavePosition())
									.children(t(h, "pageTitle.savePosition")),
								h.button
									.attrs({ type: "button", ...sx(styles.tool, styles.onCover) })
									.on("click", PageTitleMessage.ClickedCancelPosition())
									.children(t(h, "pageTitle.cancel")),
							),
						)
					: h.div.attrs(sx(styles.cover)).children(
							CoverView(h, cover, position),
							edit && h.div.attrs({ "aria-hidden": "true", ...sx(styles.coverTap) }).on("click", PageTitleMessage.TappedCover()),
							edit &&
								h.div.attrs(sx(styles.coverActions, styles.coverActionsShown, model.coverTapped && styles.coverActionsTapped)).children(
									h.button
										.attrs({ type: "button", popovertarget: coverPicker, ...sx(styles.tool, styles.onCover, anchorName(coverPicker)) })
										.children(t(h, "pageTitle.changeCover")),
									image &&
										h.button
											.attrs({ id: `${p.id}-reposition`, type: "button", ...sx(styles.tool, styles.onCover) })
											.on("click", PageTitleMessage.ClickedReposition())
											.children(t(h, "pageTitle.reposition")),
									h.button
										.attrs({ type: "button", ...sx(styles.tool, styles.onCover) })
										.on("click", PageTitleMessage.PickedCover({ cover: null }))
										.children(t(h, "pageTitle.removeCover")),
								),
						)),
			h.div.attrs(sx(...column)).children(
				icon !== null &&
					(cover !== null
						? h.div.attrs(sx(styles.iconRow)).children(IconButton(h, icon, edit, iconPicker, styles.iconOnCover))
						: IconButton(h, icon, edit, iconPicker, styles.iconAlone)),
				icon !== null && cover !== null && h.div.attrs(sx(styles.iconSpacer)),
				edit && (icon === null || cover === null)
					? h.div.attrs(sx(styles.tools, styles.toolsShown)).children(
							icon === null &&
								h.button
									.attrs({ type: "button", ...sx(styles.tool) })
									.on("click", PageTitleMessage.ClickedAddIcon())
									.children(Glyph(h, SMILE), t(h, "pageTitle.addIcon")),
							cover === null &&
								h.button
									.attrs({ type: "button", ...sx(styles.tool) })
									.on("click", PageTitleMessage.ClickedAddCover())
									.children(Glyph(h, IMAGE), t(h, "pageTitle.addCover")),
						)
					: h.div.attrs(sx(icon === null && cover === null ? styles.iconSpacer : styles.titleGap)),
				edit
					? h.textarea
							.attrs({
								rows: "1",
								// the body's editor finds the title by this, for ArrowUp from its first line
								"data-page-title": p.id,
								"aria-label": t(h, "pageTitle.pageTitle"),
								placeholder: p.placeholder ?? t(h, "pageTitle.untitled"),
								spellcheck: "true",
								...sx(styles.title),
							})
							.value(p.title)
							.onMount(ShowTitle({ value: p.title }))
							// typing, pasting and undo carry an input type. Hydration over a prerendered page can replay
							// an input with none and an empty value, which would erase the title: that one is dropped
							.on("input", ({ value, inputType }) =>
								inputType === "" && value === "" && p.title !== "" ? undefined : PageTitleMessage.UpdatedTitle({ value }))
							.on(
								"keydown",
								({ key, shift, ctrl, meta, alt, selectionStart }) => {
									if (ctrl || meta || alt) return undefined
									// a title is one line: Enter never adds a break, and goes on into the body when there is one
									if (key === "Enter") return PageTitleMessage.PressedTitleKey({ key, atEnd: true })
									if (shift || p.body === undefined) return undefined
									const atEnd = (selectionStart ?? 0) >= p.title.length
									return key === "ArrowDown" && atEnd ? PageTitleMessage.PressedTitleKey({ key, atEnd }) : undefined
								},
								{ preventDefault: true },
							)
					: h.h1
							.attrs(sx(styles.title, styles.titleRead, p.title === "" && styles.titleEmpty))
							.children(p.title === "" ? (p.placeholder ?? t(h, "pageTitle.untitled")) : p.title),
				p.record !== undefined &&
					h.dl.attrs({ "aria-label": t(h, "pageTitle.properties"), ...sx(styles.properties) }).children(
						...p.record.fields.flatMap((field) => [
							h.dt.key(`n:${field.key}`).attrs(sx(styles.propertyName)).children(field.label),
							h.dd
								.key(`v:${field.key}`)
								.attrs(sx(styles.propertyValue))
								.children(
									ValueView(h, {
										property: field,
										value: readValue(p.record!.item, field.key),
										labelEmpty: true,
										locale: p.locale,
									}),
								),
						]),
					),
			),
			edit &&
				Popover(h, {
					id: iconPicker,
					open: model.picker === "icon",
					onOpenChange: (open) => PageTitleMessage.ToggledPicker({ picker: "icon", open }),
					label: t(h, "pageTitle.chooseAnIcon"),
					style: styles.picker,
					children: [
						h.div.attrs(sx(styles.pickerHead)).children(
							t(h, "pageTitle.icon"),
							h.span.attrs(sx(styles.pickerActions)).children(
								h.button
									.attrs({ type: "button", ...sx(styles.remove) })
									.on("click", PageTitleMessage.ClickedRandomIcon())
									.children(t(h, "pageTitle.random")),
								icon !== null &&
									h.button
										.attrs({ type: "button", ...sx(styles.remove) })
										.on("click", PageTitleMessage.PickedIcon({ icon: null }))
										.children(t(h, "pageTitle.remove")),
							),
						),
						h.input
							.attrs({ id: `${p.id}-icon-filter`, type: "search", "aria-label": t(h, "pageTitle.filterIcons"), placeholder: t(h, "pageTitle.filter"), autocomplete: "off", ...sx(styles.filter) })
							.value(model.iconQuery)
							.on("input", ({ value }) => PageTitleMessage.UpdatedIconQuery({ value }))
							.on("keydown", ({ key }) => (key === "Enter" || key === "ArrowDown" ? PageTitleMessage.PressedIconQueryKey({ key }) : undefined), {
								preventDefault: true,
							}),
						icons.length === 0
							? h.p.attrs(sx(styles.noMatch)).children(t(h, "pageTitle.noIconMatchesIconquery", { iconQuery: model.iconQuery.trim() }))
							: h.div.attrs({ id: `${p.id}-icon-grid`, role: "group", "aria-label": t(h, "pageTitle.icons"), ...sx(styles.icons) }).children(
									...icons.map((emoji) =>
										h.button
											.key(emoji)
											.attrs({
												type: "button",
												"aria-label": iconNames.get(emoji) ?? emoji,
												title: iconNames.get(emoji),
												"aria-pressed": emoji === icon ? "true" : "false",
												...sx(styles.emoji, emoji === icon && styles.emojiOn),
											})
											.on("click", PageTitleMessage.PickedIcon({ icon: emoji }))
											.on(
												"keydown",
												({ key }) =>
													["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(key)
														? PageTitleMessage.PressedIconKey({ icon: emoji, key })
														: undefined,
												{ preventDefault: true },
											)
											.children(emoji),
									),
								),
					],
				}),
			edit &&
				Popover(h, {
					id: coverPicker,
					open: model.picker === "cover",
					onOpenChange: (open) => PageTitleMessage.ToggledPicker({ picker: "cover", open }),
					label: t(h, "pageTitle.chooseACover"),
					side: "bottom", align: "end",
					style: styles.picker,
					children: [
						h.div.attrs(sx(styles.pickerHead)).children(t(h, "pageTitle.cover")),
						h.div.attrs({ id: `${p.id}-cover-grid`, ...sx(styles.covers) }).children(
							...covers.map((c) => {
								const look = coverOf(c)
								return h.button
									.key(c)
									.attrs({
										type: "button",
										"aria-label": look !== null && "gradient" in look ? t(h, "pageTitle.gradientGradient", { gradient: look.gradient }) : t(h, "pageTitle.image"),
										"aria-pressed": c === cover ? "true" : "false",
										...sx(styles.swatch, look !== null && "gradient" in look && gradients[look.gradient], c === cover && styles.swatchOn),
									})
									.on("click", PageTitleMessage.PickedCover({ cover: c }))
									.children(look !== null && "src" in look && h.img.attrs({ src: look.src, alt: "", ...sx(styles.swatchImage) }))
							}),
						),
						h.form
							.attrs({ novalidate: "", ...sx(styles.linkForm) })
							.on("submit", PageTitleMessage.SubmittedCoverLink())
							.children(
								h.input
									.attrs({
										type: "url",
										"aria-label": t(h, "pageTitle.imageLink"),
										placeholder: t(h, "pageTitle.pasteAnImageLink"),
										autocomplete: "off",
										"aria-invalid": model.coverLinkRefused ? "true" : undefined,
										"aria-describedby": model.coverLinkRefused ? linkError : undefined,
										...sx(styles.filter, styles.linkInput),
									})
									.value(model.coverLink)
									.on("input", ({ value }) => PageTitleMessage.UpdatedCoverLink({ value })),
								h.button.attrs({ type: "submit", ...sx(styles.use) }).children(t(h, "pageTitle.use")),
							),
						model.coverLinkRefused &&
							h.p
								.attrs({ id: linkError, role: "alert", ...sx(styles.linkError) })
								.children(t(h, "pageTitle.useALinkThat")),
					],
				}),
		)
	},
})

const IconButton = <M>(h: Html.H<M>, icon: string, edit: boolean, picker: string, place: Style) =>
	edit
		? h.button
				.attrs({ type: "button", popovertarget: picker, "aria-label": t(h, "pageTitle.changeIconValue", { value: (iconNames.get(icon)?.split(" ")[0] ?? icon) }), ...sx(styles.icon, place, anchorName(picker)) })
				.children(icon)
		: h.span.attrs({ role: "img", "aria-label": t(h, "pageTitle.pageIconValue", { value: (iconNames.get(icon)?.split(" ")[0] ?? icon) }), ...sx(styles.icon, place) }).children(icon)
