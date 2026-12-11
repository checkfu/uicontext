import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { iconStroke } from "../IconStroke.ts"
import { labels, localeSource } from "../Locale.ts"
import { promptSuggestionsLabels } from "../locale/en/promptSuggestions.ts"
import type { PromptSuggestion } from "../domain/Chat.ts"

export type { PromptSuggestion }

const { t } = labels(promptSuggestionsLabels)

// Prompt Suggestions: what an empty chat offers to start with, each sending (or filling in) its
// prompt when pressed. As cards, a short title and the rest of the prompt, two columns where there's
// room and one on a phone: keep them to four. As chips, one short line each with a mark, centered
// under the composer: up to eight, each one a thing the app does well, so the first press shows it.
//
//   PromptSuggestions(h, { suggestions, onSelect: (s) => Msg.PickedSuggestion({ prompt: promptOf(s) }) })
//   PromptSuggestions(h, { suggestions, variant: "chips", onSelect: ... })

// each mark on a 16-pixel grid with a 1.5 stroke
const marks: ReadonlyMap<string, string> = new Map([
	["page", "M2.5 3h11v10h-11z M2.5 5.75h11 M4.5 4.4h.01 M6 4.4h.01"],
	["chart", "M2.5 13.25h11 M4.75 10.75V8 M8 10.75V4.5 M11.25 10.75V6.5"],
	["document", "M4 1.75h5.5l2.75 2.75v9.75H4z M9.5 1.75V4.5h2.75 M6 8h4 M6 10.5h4"],
	["search", "M7 2.75a4.25 4.25 0 1 0 0 8.5 4.25 4.25 0 0 0 0-8.5z M10.1 10.1l3.15 3.15"],
	["code", "M5.5 4.5 2 8l3.5 3.5 M10.5 4.5 14 8l-3.5 3.5"],
	["table", "M2.25 2.75h11.5v10.5H2.25z M2.25 6.25h11.5 M2.25 9.75h11.5 M6.25 2.75v10.5"],
	["idea", "M8 1.75a4.25 4.25 0 0 0-2.5 7.7V11h5V9.45A4.25 4.25 0 0 0 8 1.75z M6 13.25h4"],
])

const styles = stylex.create({
	grid: {
		containerType: "inline-size",
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 480px)": "minmax(0, 1fr)" },
		gap: space.md,
		width: "100%",
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	// on a phone only the first two show: the keyboard needs the room
	extra: { display: { default: "block", "@media (max-width: 480px)": "none" } },
	card: {
		boxSizing: "border-box",
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		width: "100%",
		minHeight: { default: 64, "@media (pointer: coarse)": 56 },
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		textAlign: "start",
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	title: { fontSize: font.sm, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	chips: {
		display: "flex",
		flexWrap: "wrap",
		justifyContent: "center",
		gap: space.sm,
		width: "100%",
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	// on a phone four show: the keyboard needs the room
	extraChip: { display: { default: "block", "@media (max-width: 480px)": "none" } },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		paddingInline: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: color.panel, "@media (hover: hover) and (pointer: fine)": { default: color.panel, ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	chipMark: { flexShrink: 0, color: color.muted },
	detail: { color: color.muted, fontSize: font.sm, lineHeight: leading.body, overflowWrap: "anywhere" },
})

/** The prompt a suggestion sends: its own, or its title and detail as one sentence. */
export const promptOf = (suggestion: PromptSuggestion) =>
	suggestion.prompt ?? (suggestion.detail === undefined ? suggestion.title : `${suggestion.title} ${suggestion.detail}`)

export const PromptSuggestions = <M>(
	h: Html.H<M>,
	options: {
		readonly suggestions: ReadonlyArray<PromptSuggestion>
		readonly onSelect: (suggestion: PromptSuggestion) => M
		/** the list's accessible name: "Suggestions" by default */
		readonly label?: string | undefined
		/** cards with a title and detail, or one-line chips; cards by default */
		readonly variant?: "cards" | "chips" | undefined
		/** @deprecated Use `variant`. */
		readonly look?: "cards" | "chips" | undefined
	},
) =>
	(options.variant ?? options.look) === "chips"
		? h.ul.attrs({ "aria-label": options.label ?? t(h, "promptSuggestions.suggestions"), ...sx(styles.chips) }).children(
			...options.suggestions.map((suggestion, index) => {
				const mark = suggestion.icon === undefined ? undefined : marks.get(suggestion.icon)
				return h.li.key(suggestion.id).attrs(sx(index >= 4 && styles.extraChip)).children(
					h.button
						.attrs({ type: "button", title: promptOf(suggestion) === suggestion.title ? undefined : promptOf(suggestion), ...sx(styles.chip) })
						.on("click", options.onSelect(suggestion))
						.children(
							mark !== undefined && h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true", ...sx(styles.chipMark) }).children(
								h.path.attrs({ d: mark, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
							),
							suggestion.title,
						),
				)
			}),
		)
		: h.ul.attrs({ "aria-label": options.label ?? t(h, "promptSuggestions.suggestions"), ...sx(styles.grid) }).children(
		...options.suggestions.map((suggestion, index) =>
			h.li.key(suggestion.id).attrs(sx(index >= 2 && styles.extra)).children(
				h.button.attrs({ type: "button", ...sx(styles.card) }).on("click", options.onSelect(suggestion)).children(
					h.span.attrs(sx(styles.title)).children(suggestion.title),
					suggestion.detail !== undefined && h.span.attrs(sx(styles.detail)).children(suggestion.detail),
				),
			)
		),
	)
