import { Component, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { ringRoom } from "./ringRoom.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { type CustomEmoji, EMOJI_CATEGORIES, EmojiCategory, customEmojiShown, emojiShown, splitCustomEmoji } from "./Emoji.core.ts"
import type { ButtonBuilder } from "./Reactions.ts"

// Emoji: the set a team picks from, by name, and a picker with a search field and categories. The
// same names drive the composer's ":emoji" suggestions, so ":tada" finds 🎉 in both.
//
// `EmojiPicker` is a component that keeps its own search and category and reports `Picked`.
// `EmojiPanel` is the same picker as a view function, for a component that keeps the search in its
// own Model and binds each part itself (Channel's reaction popover does):
//
//   EmojiPicker(h, { props: { mine: ["🎉"] }, onEmit: { Picked: ({ emoji, on }) => Msg.Reacted({ emoji, on }) } })
//
// The set and the name search are host-free, in ./Emoji.core.ts; this file draws the picker.

export {
	EMOJI,
	EMOJI_CATEGORIES,
	EmojiCategory,
	type EmojiEntry,
	emojiMatches,
	emojiName,
	closedEmoji,
	emojiOf,
	emojiQuery,
	emojiShown,
	FREQUENT_EMOJI,
	insertEmoji,
	CustomEmoji,
	customEmojiOf,
	customEmojiShown,
	splitCustomEmoji,
} from "./Emoji.core.ts"
import { labels, localeSource, withNotes } from "./Locale.ts"
import { emojiLabels } from "./locale/en/emoji.ts"

const { t } = labels(emojiLabels)

// --- styles ----------------------------------------------------------------------------------------

const styles = stylex.create({
	// a custom emoji sits in a line of text like a character: about a line high, on the text's baseline
	custom: { display: "inline-block", inlineSize: "1.375em", blockSize: "1.375em", objectFit: "contain", verticalAlign: "-0.3em" },
	panel: { display: "flex", flexDirection: "column", gap: space.xs, inlineSize: "min(19.5rem, calc(100vw - 32px))", padding: space.xs },
	search: {
		boxSizing: "border-box",
		inlineSize: "100%",
		blockSize: density.control,
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.line, ":focus": color.controlLine },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::placeholder": { color: color.faint },
	},
	tabs: { display: "flex", gap: space.xxs, overflowX: "auto", scrollbarWidth: "none" },
	tab: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control },
		blockSize: { default: `calc(${density.control} - 2px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		fontSize: font.lg,
		lineHeight: leading.solid,
		cursor: "pointer",
		filter: { default: "grayscale(1)", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "none" } },
		opacity: { default: 0.7, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": 1 } },
		transitionProperty: "background-color, opacity",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	tabOn: { backgroundColor: color.selected, filter: "none", opacity: 1 },
	heading: { margin: 0, paddingInline: space.xs, paddingBlockStart: space.xs, fontSize: font.xs, fontWeight: weight.medium, color: color.faint },
	grid: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(8, 1fr)", "@media (pointer: coarse)": "repeat(6, 1fr)" },
		gap: space.xxs,
		maxBlockSize: 220,
		overflowY: "auto",
		overscrollBehavior: "contain",
	},
	choice: {
		display: "grid",
		placeItems: "center",
		aspectRatio: "1",
		minInlineSize: 0,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":focus-visible": color.hover },
		fontSize: 22,
		lineHeight: leading.solid,
		cursor: "pointer",
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	chosen: { backgroundColor: color.selected },
	empty: { margin: 0, paddingBlock: space.xl, textAlign: "center", fontSize: font.sm, color: color.faint },
})

/**
 * The grid's keyboard: one Tab stop, arrows move by the columns the layout draws, Home and End go
 * to the ends. Down from the search field enters the grid, and Up from its first row goes back; a
 * letter typed in the grid goes to the search field.
 * Focus is DOM state, so it lives in a mount.
 */
const RoveEmoji = /* @__PURE__ */ Mount.makeStream("Emoji.Rove", { args: {} }, (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const grid = () => node.querySelector<HTMLElement>("[data-emoji-grid]")
				const buttons = () => [...(grid()?.querySelectorAll<HTMLButtonElement>("button") ?? [])]
				const columns = () => {
					const g = grid()
					return g === null ? 1 : getComputedStyle(g).gridTemplateColumns.split(" ").filter((c) => c !== "").length || 1
				}
				const settle = (current: HTMLButtonElement | undefined) => {
					for (const b of buttons()) b.tabIndex = b === current ? 0 : -1
				}
				const keydown = (event: KeyboardEvent) => {
					const all = buttons()
					const target = event.target as HTMLElement
					if (target instanceof HTMLInputElement) {
						if (event.key !== "ArrowDown" || all.length === 0) return
						event.preventDefault()
						settle(all[0])
						all[0]!.focus()
						return
					}
					const at = all.indexOf(target as HTMLButtonElement)
					if (at < 0) return
					// a letter typed in the grid searches: focus moves to the field, and the letter lands there
					if (event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing) {
						node.querySelector<HTMLInputElement>("input")?.focus()
						return
					}
					const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns(), ArrowUp: -columns() }
					if (event.key === "ArrowUp" && at < columns()) {
						event.preventDefault()
						node.querySelector<HTMLInputElement>("input")?.focus()
						return
					}
					const next = event.key === "Home" ? 0 : event.key === "End" ? all.length - 1 : step[event.key] === undefined ? -1 : at + step[event.key]!
					if (next === -1 && event.key !== "Home") return
					event.preventDefault()
					const to = all[Math.min(Math.max(next, 0), all.length - 1)]
					settle(to)
					to?.focus()
				}
				const focusin = (event: FocusEvent) => {
					if (event.target instanceof HTMLButtonElement && grid()?.contains(event.target) === true) settle(event.target)
				}
				settle(buttons()[0])
				node.addEventListener("keydown", keydown)
				node.addEventListener("focusin", focusin)
				return { keydown, focusin }
			}),
			({ keydown, focusin }) => Effect.sync(() => {
				node.removeEventListener("keydown", keydown)
				node.removeEventListener("focusin", focusin)
			}),
		),
	),
)

type InputBuilder<M> = Html.H<M>["input"]

/** The search field takes focus as the picker opens, so typing finds an emoji at once. */
const FocusSearch = /* @__PURE__ */ Mount.make("Emoji.FocusSearch", { args: {} }, (node: HTMLInputElement) =>
	Effect.sync(() => {
		node.focus({ preventScroll: true })
		return Component.noop
	}))

export interface EmojiPanelOptions<M> {
	/** what's typed in the search field */
	readonly query: string
	/** the category tab that's open while nothing is typed */
	readonly category: EmojiCategory
	/** emoji the reader already used here (their reactions), shown chosen */
	readonly mine?: ReadonlyArray<string> | undefined
	/** binds the search field: its input, and Enter to pick the first match */
	readonly search: (input: InputBuilder<M>, first: string | undefined) => InputBuilder<M>
	/** binds a category tab's press */
	readonly tab: (button: ButtonBuilder<M>, category: EmojiCategory) => ButtonBuilder<M>
	/** binds an emoji's press: the emoji, and whether it adds the reader's (false takes it back) */
	readonly choice: (button: ButtonBuilder<M>, emoji: string, on: boolean) => ButtonBuilder<M>
	/** the workspace's own emoji: first in the grid, picked as `:name:` */
	readonly custom?: ReadonlyArray<CustomEmoji> | undefined
}

/** A custom emoji's picture, sized and aligned to sit in a line of text. */
export const CustomEmojiImage = <M>(h: Html.H<M>, emoji: CustomEmoji) =>
	h.img.attrs({ src: emoji.image, alt: `:${emoji.name}:`, title: `:${emoji.name}:`, loading: "lazy", decoding: "async", ...sx(styles.custom) })

/** Text with each custom emoji it names (`:shipit:`) drawn as its picture; the text itself when it names none. */
export const withCustomEmoji = <M>(h: Html.H<M>, text: string, custom: ReadonlyArray<CustomEmoji>) => {
	const parts = splitCustomEmoji(text, custom)
	return parts.length === 1 && typeof parts[0] === "string"
		? text
		: h.span.children(...parts.map((p) => (typeof p === "string" ? p : CustomEmojiImage(h, p))))
}

/** The picker as a view function: a search field, category tabs, and the grid. */
export const EmojiPanel = <M>(h: Html.H<M>, options: EmojiPanelOptions<M>) => {
	const mine = new Set(options.mine ?? [])
	const searching = options.query.trim() !== ""
	// the workspace's own come first: in the results, and on the first tab
	const custom = searching || options.category === EMOJI_CATEGORIES[0]?.id ? customEmojiShown(options.query, options.custom ?? []) : []
	const shown = [
		...custom.map((c) => ({ emoji: `:${c.name}:`, name: c.name, image: c as CustomEmoji | undefined })),
		...emojiShown(options.query, options.category).map((e) => ({ emoji: e.emoji, name: e.name, image: undefined })),
	]
	const heading = searching ? "Results" : EMOJI_CATEGORIES.find((c) => c.id === options.category)?.label ?? ""
	return h.div.attrs(sx(styles.panel)).onMount(RoveEmoji({})).children(
		options.search(h.input.attrs({
			type: "search",
			"aria-label": t(h, "emoji.searchEmoji"),
			placeholder: t(h, "emoji.searchEmoji"),
			autocomplete: "off",
			spellcheck: "false",
			...sx(styles.search),
		}).value(options.query).onMount(FocusSearch({})), shown[0]?.emoji),
		!searching && h.div.attrs({ role: "group", "aria-label": t(h, "emoji.categories"), ...sx(ringRoom, styles.tabs) }).children(
			...EMOJI_CATEGORIES.map((c) => options.tab(h.button.key(c.id).attrs({
				type: "button",
				"aria-label": c.label,
				"aria-pressed": `${c.id === options.category}`,
				title: c.label,
				...sx(styles.tab, c.id === options.category && styles.tabOn),
			}), c.id).children(c.icon)),
		),
		h.p.attrs({ "aria-hidden": "true", ...sx(styles.heading) }).children(heading),
		h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(shown.length === 0 ? t(h, "emoji.noEmojiMatchQuery", { query: options.query.trim() }) : null),
		!(shown.length === 0) && h.div.attrs({ role: "group", "aria-label": heading, "data-emoji-grid": "", ...sx(ringRoom, styles.grid) }).children(
				...shown.map((e) => options.choice(h.button.key(e.emoji).attrs({
					type: "button",
					tabindex: "-1",
					"aria-label": withNotes(h, e.name.replaceAll("_", " "), [mine.has(e.emoji) && t(h, "emoji.yours")]),
					"aria-pressed": `${mine.has(e.emoji)}`,
					title: `:${e.name}:`,
					...sx(styles.choice, mine.has(e.emoji) && styles.chosen),
				}), e.emoji, !mine.has(e.emoji)).children(e.image === undefined ? e.emoji : CustomEmojiImage(h, e.image))),
			),
	)
}

// --- the component ---------------------------------------------------------------------------------

export const EmojiPickerProps = /* @__PURE__ */ Schema.Struct({
	/** emoji the reader already used here, shown chosen; picking one again takes it back */
	mine: Schema.optional(Schema.Array(Schema.String)),
})
export type EmojiPickerProps = typeof EmojiPickerProps.Type

const EmojiPickerModel = /* @__PURE__ */ Schema.Struct({ query: Schema.String, category: EmojiCategory })

const EmojiPickerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedQuery: { query: Schema.String },
	ClickedCategory: { category: EmojiCategory },
	ClickedEmoji: { emoji: Schema.String, on: Schema.Boolean },
})

export const EmojiPickerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the reader picked an emoji: add it (`on`), or take back one they'd used */
	RequestedChange: { emoji: Schema.String, on: Schema.Boolean },
})
export type EmojiPickerEvents = typeof EmojiPickerEvents.Type

/** A picker with its own search and category: place it in a Popover or a sheet. */
export const EmojiPicker = /* @__PURE__ */ Html.component({
	name: "EmojiPicker",
	props: EmojiPickerProps,
	model: EmojiPickerModel,
	message: EmojiPickerMessage,
	events: EmojiPickerEvents,
	reads: { locale: localeSource },
	restore: false,
}).make({
	init: () => ({ query: "", category: "frequent" as const }),
	update: {
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		ClickedCategory: ($, { category }) => $.evolve({ category }),
		// a pick clears the search, so the picker opens fresh next time
		ClickedEmoji: ($, { emoji, on }) => $.evolve({ query: "" }).emit(EmojiPickerEvents.RequestedChange({ emoji, on })),
	},
	view: (h, model) => {
		const mine = h.props.mine ?? []
		return EmojiPanel(h, {
			query: model.query,
			category: model.category,
			mine,
			search: (input, first) => input
				.on("input", ({ value }) => EmojiPickerMessage.UpdatedQuery({ query: value }))
				.on("keydown", ({ key }) => key === "Enter" && first !== undefined
					? EmojiPickerMessage.ClickedEmoji({ emoji: first, on: !mine.includes(first) })
					: undefined),
			tab: (button, category) => button.on("click", EmojiPickerMessage.ClickedCategory({ category })),
			choice: (button, emoji, on) => button.on("click", EmojiPickerMessage.ClickedEmoji({ emoji, on })),
		})
	},
})
