import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, font, motion, space, weight, stroke } from "./tokens.stylex.ts"
import { localeOf } from "./Locale.ts"

// Rating: stars to give a score, and stars that show one. A review form, a support chat's "How did
// we do?", a product card's 4.6 from 1,284 reviews.
//
//   Rating(h, { label: "Your rating", value: model.stars, onChange: (stars) => Msg.Rated({ stars }) })
//   RatingDisplay(h, { value: 4.6, count: 1284 })
//
// The stars are native radio buttons, so Tab reaches the group once, the arrow keys move through it
// in reading order, and a form submits the value under `name`. Hovering shows what a click would give.
// Pressing the picked star again clears the rating when `clearable`.

const values = stylex.create({ fill: (share: string) => ({ inlineSize: share }) })

const styles = stylex.create({
	group: { display: "inline-flex", alignItems: "center", gap: space.sm, margin: 0, padding: 0, borderWidth: 0, minInlineSize: 0 },
	legend: { padding: 0, marginBlockEnd: space.xs, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, float: "inline-start", inlineSize: "100%" },
	stars: { display: "inline-flex", alignItems: "center" },
	star: {
		position: "relative",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		// 44px apart by touch, close together by pointer
		inlineSize: { default: 28, "@media (pointer: coarse)": 44 },
		blockSize: { default: 28, "@media (pointer: coarse)": 44 },
		cursor: { default: "pointer", ":has(:disabled)": "not-allowed" },
		color: {
			default: color.lineStrong,
			":is([data-on])": color.caution,
			// hovering previews the score a click would give: this star and those before it fill, the rest empty
			":is(:hover, :has(~ :hover))": { default: null, "@media (hover: hover) and (pointer: fine)": color.caution },
			":is(:hover ~ *)": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong },
		},
		WebkitTapHighlightColor: "transparent",
	},
	input: {
		position: "absolute",
		inset: 0,
		margin: 0,
		opacity: 0,
		cursor: "inherit",
	},
	icon: {
		inlineSize: 22,
		blockSize: 22,
		borderRadius: corner.tag,
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":is(:active > *)": `scale(${motion.press})` },
		outline: { default: "none", ":is(:has(:focus-visible) > *)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	words: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums", minInlineSize: "6ch" },
	// display
	display: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	small: { position: "relative", display: "inline-flex" },
	smallIcon: { inlineSize: 16, blockSize: 16, maxInlineSize: "none", flexShrink: 0 },
	largeIcon: { inlineSize: 22, blockSize: 22 },
	empty: { color: color.lineStrong },
	full: { color: color.caution },
	part: { position: "absolute", display: "flex", insetBlock: 0, insetInlineStart: 0, overflow: "hidden", color: color.caution },
	score: { color: color.fg, fontWeight: weight.semibold },
})

const STAR = "M12 2.8l2.75 5.8 6.35.75-4.7 4.35 1.25 6.3L12 16.85 6.35 20l1.25-6.3L2.9 9.35l6.35-.75z"

const Star = <M>(h: Html.H<M>, style: Style) =>
	h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(style) }).children(h.path.attrs({ d: STAR, fill: "currentColor" }))

const plural = new Intl.PluralRules("en")
/** "1 star", "4 stars". */
export const starWords = (n: number) => `${n} ${plural.select(n) === "one" ? "star" : "stars"}`

export interface RatingOptions<M> {
	/** The question, as the group's legend: "How was your stay?" */
	readonly label: string
	/** Show the label above the stars; it's still read out when hidden. */
	readonly showLabel?: boolean | undefined
	/** The stars given, or null for none yet. The caller keeps it. */
	readonly value: number | null
	readonly onChange: (value: number | null) => M
	/** How many stars; 5 by default. */
	readonly max?: number | undefined
	/** Words for each score, shown beside the stars and read with them: ["Poor", …, "Excellent"]. */
	readonly words?: ReadonlyArray<string> | undefined
	/** Pressing the picked star again clears the rating. */
	readonly clearable?: boolean | undefined
	readonly disabled?: boolean | undefined
	/** Submits the value under this form field name. */
	readonly name: string
	readonly style?: Style | undefined
}

/** Stars to pick a score from. */
export const Rating = <M>(h: Html.H<M>, options: RatingOptions<M>) => {
	const max = options.max ?? 5
	const value = options.value
	const word = value === null ? undefined : options.words?.[value - 1]
	return h.fieldset.attrs({ disabled: options.disabled === true ? "" : undefined, ...sx(styles.group, options.style) }).children(
		h.legend.attrs(sx(options.showLabel === true ? styles.legend : visuallyHidden)).children(options.label),
		h.span.attrs(sx(styles.stars)).children(
			Array.from({ length: max }, (_, i) => {
				const n = i + 1
				const checked = value === n
				const input = h.input
					.attrs({
						type: "radio",
						name: options.name,
						value: String(n),
						"aria-label": options.words?.[i] === undefined ? starWords(n) : `${starWords(n)}, ${options.words[i]}`,
						...sx(styles.input),
					})
					.checked(checked)
					.on("change", options.onChange(n))
				return h.label.key(String(n)).attrs({ "data-on": value !== null && n <= value ? "" : undefined, ...sx(styles.star) }).children(
					// a radio that's already on sends no change: its click is the request to clear
					options.clearable === true && checked ? input.on("click", options.onChange(null)) : input,
					Star(h, styles.icon),
				)
			}),
		),
		options.words === undefined ? null : h.span.attrs({ "aria-hidden": "true", ...sx(styles.words) }).children(word ?? ""),
	)
}

export interface RatingDisplayOptions {
	/** The average, such as 4.6. */
	readonly value: number
	readonly max?: number | undefined
	/** How many ratings it's from; shown as "(1,284)". */
	readonly count?: number | undefined
	/** The reader's locale, for the numbers. */
	readonly locale?: string | undefined
	/** 16px stars, or 22px for a reviews summary; `sm` by default. */
	readonly size?: "sm" | "lg" | undefined
	/** Leaves out the number beside the stars, where it's shown larger elsewhere or the stars are a single review's. */
	readonly hideScore?: boolean | undefined
	readonly style?: Style | undefined
}

/** A score shown as stars, with part of a star for the fraction, the number and the count. */
export const RatingDisplay = <M>(h: Html.H<M>, options: RatingDisplayOptions) => {
	const max = options.max ?? 5
	const value = Math.max(0, Math.min(max, options.value))
	const score = new Intl.NumberFormat(localeOf(h, options.locale), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)
	const count = options.count === undefined ? undefined : new Intl.NumberFormat(localeOf(h, options.locale)).format(options.count)
	const label = `${score} out of ${max}${count === undefined ? "" : `, from ${count} ${options.count === 1 ? "rating" : "ratings"}`}`
	return h.span.attrs({ role: "img", "aria-label": label, ...sx(styles.display, options.style) }).children(
		h.span.attrs(sx(styles.stars)).children(
			Array.from({ length: max }, (_, i) => {
				const fill = Math.max(0, Math.min(1, value - i))
				return h.span.key(String(i)).attrs(sx(styles.small, fill >= 1 ? styles.full : styles.empty)).children(
					Star(h, [styles.smallIcon, options.size === "lg" && styles.largeIcon]),
					fill > 0 && fill < 1 ? h.span.attrs(sx(styles.part, values.fill(`${Math.round(fill * 100)}%`))).children(Star(h, [styles.smallIcon, options.size === "lg" && styles.largeIcon])) : null,
				)
			}),
		),
		options.hideScore === true ? null : h.span.attrs(sx(styles.score)).children(score),
		count === undefined ? null : h.span.children(`(${count})`),
	)
}
