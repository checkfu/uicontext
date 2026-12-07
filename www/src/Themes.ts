import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import * as stylex from "@stylexjs/stylex"
import { ReadingDirectionProvider } from "../../src/Direction.ts"
import { sx } from "../../src/Sx.ts"
import type { Style } from "../../src/Sx.ts"
import { color, family, motion } from "../../src/tokens.stylex.ts"
import * as themeStyles from "../../src/themes.stylex.ts"
import { themeNames } from "../../src/themeValues.ts"

/** The registry's themes a preview can be shown in; the default follows the page's appearance. */
export const PreviewTheme = Schema.Literals(["default", ...themeNames])
export type PreviewTheme = typeof PreviewTheme.Type

export const previewThemes: Readonly<Record<PreviewTheme, ReadonlyArray<Style>>> = {
	default: [],
	midnight: themeStyles.midnight,
	ink: themeStyles.ink,
	slate: themeStyles.slate,
	paper: themeStyles.paper,
	parchment: themeStyles.parchment,
	carbon: themeStyles.carbon,
	glass: themeStyles.glass,
	sunburst: themeStyles.sunburst,
}

/** The reading direction a preview is shown in. */
export const PreviewDirection = Schema.Literals(["ltr", "rtl"])
export type PreviewDirection = typeof PreviewDirection.Type

const HOVER = "@media (hover: hover) and (pointer: fine)"
const COARSE = "@media (pointer: coarse)"

const toggle = stylex.create({
	// hidden, it keeps its room, so the tabs beside it don't move under the pointer
	group: {
		display: "flex",
		visibility: { default: null, ":is([hidden])": "hidden" },
		padding: "0.125rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.4375rem",
	},
	button: {
		minWidth: { default: "2.25rem", [COARSE]: "2.75rem" },
		minHeight: { default: "1.5rem", [COARSE]: "2.5rem" },
		paddingBlock: 0,
		paddingInline: "0.375rem",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: "0.3125rem",
		backgroundColor: { default: "transparent", ":is([aria-pressed=true])": color.selected },
		color: { default: color.muted, ":is([aria-pressed=true])": color.fg, [HOVER]: { default: color.muted, ":is([aria-pressed=true])": color.fg, ":hover": color.fg } },
		fontFamily: family.sans,
		fontSize: "0.6875rem",
		fontWeight: 500,
		lineHeight: 1,
		letterSpacing: "0.04em",
		cursor: "pointer",
		scale: { default: null, ":active": motion.press },
		transitionProperty: "color, background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	data: { whiteSpace: "nowrap", letterSpacing: 0, fontSize: "0.75rem" },
})

/** LTR and RTL buttons. */
export const DirectionToggle = <M>(h: Html.H<M>, current: PreviewDirection, choose: (direction: PreviewDirection) => M, hidden?: boolean) =>
	h.div.attrs({ role: "group", "aria-label": "Direction", "data-copy-skip": "", hidden: hidden === true ? "" : undefined, ...sx(toggle.group) }).children(
		PreviewDirection.literals.map((option) =>
			h.button.key(option).attrs({
				type: "button",
				"aria-pressed": `${option === current}`,
				title: option === "ltr" ? "Left to right" : "Right to left",
				...sx(toggle.button),
			}).on("click", choose(option)).children(option.toUpperCase()),
		),
	)

const dataLabels = { sample: "Sample", worst: "Worst case", empty: "Empty", "no-repos": "No repository" } as const

/**
 * Which data a preview shows: its sample, the worst realistic case (long, short, missing, huge,
 * non-Latin, right-to-left), or nothing at all. Flip it to see a layout hold before real data arrives.
 */
export const DataToggle = <M, D extends keyof typeof dataLabels>(
	h: Html.H<M>,
	options: { readonly current: D; readonly options: ReadonlyArray<D>; readonly choose: (data: D) => M; readonly hidden?: boolean },
) =>
	h.div.attrs({ role: "group", "aria-label": "Preview data", "data-copy-skip": "", hidden: options.hidden === true ? "" : undefined, ...sx(toggle.group) }).children(
		options.options.map((option) =>
			h.button.key(option).attrs({ type: "button", "aria-pressed": `${option === options.current}`, ...sx(toggle.button, toggle.data) })
				.on("click", options.choose(option)).children(dataLabels[option]),
		),
	)

/**
 * A preview's content in a reading direction: the provider, so components that handle the arrow
 * keys follow it, and `dir` on the element the caller passes, so the layout does.
 */
export const Directed = <M>(h: Html.H<M>, direction: PreviewDirection, content: () => View.Content<M>) =>
	ReadingDirectionProvider(h, { props: { direction }, view: () => content() })
