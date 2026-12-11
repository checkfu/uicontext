import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { pressThumb, type Thumb } from "./domain/Thumb.ts"
import { iconPaths } from "./icons/paths.ts"
import { labels } from "./Locale.ts"
import { thumbsLabels } from "./locale/en/thumbs.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, motion, space, stroke, state } from "./tokens.stylex.ts"

export { pressThumb, Thumb } from "./domain/Thumb.ts"

const { t } = labels(thumbsLabels)

// Thumbs: helpful or not, on one thing the AI made (a proposal, a draft, a run). The page holds the
// thumb; pressing the one given takes it back. ./native/Thumbs.ts is the same on a phone.
//
//   Thumbs(h, { rating: proposal.rating, label: `Rate ${proposal.title}`, onRate: (rating) => Msg.Rated({ id, rating }) })

const styles = stylex.create({
	group: { display: "inline-flex", alignItems: "center", gap: space.xxs, flexShrink: 0 },
	thumb: {
		display: "inline-grid", placeItems: "center", padding: 0, borderWidth: 0, borderRadius: corner.control,
		inlineSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	on: { color: color.fg, backgroundColor: color.selected },
	off: { opacity: state.disabled, cursor: "not-allowed" },
})

export interface ThumbsOptions<M> {
	/** the thumb given, or null */
	readonly rating: Thumb | null | undefined
	/** the new thumb: null when the one given was pressed again */
	readonly onRate: (rating: Thumb | null) => M
	/** names the group for screen readers: "Rate this proposal"; "Rate this" by default */
	readonly label?: string | undefined
	readonly disabled?: boolean | undefined
}

/** A thumb up and a thumb down, each a toggle; the one given is lit. */
export const Thumbs = <M>(h: Html.H<M>, options: ThumbsOptions<M>) => {
	const thumb = (kind: Thumb) => {
		const on = options.rating === kind
		const label = t(h, kind === "up" ? "thumbs.helpful" : "thumbs.notHelpful")
		return h.button.key(kind)
			.attrs({ type: "button", "aria-pressed": on ? "true" : "false", "aria-label": label, title: label, disabled: options.disabled === true ? "" : undefined, ...sx(styles.thumb, on && styles.on, options.disabled === true && styles.off) })
			.on("click", options.onRate(pressThumb(options.rating, kind)))
			.children(
				h.svg.attrs({ width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.65", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })
					.children(h.path.attr("d", iconPaths[kind === "up" ? "thumbUp" : "thumbDown"])),
			)
	}
	return h.span.attrs({ role: "group", "aria-label": options.label ?? t(h, "thumbs.rate"), ...sx(styles.group) }).children(thumb("up"), thumb("down"))
}
