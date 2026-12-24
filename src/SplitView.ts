import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { iconStroke } from "./IconStroke.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { splitViewLabels } from "./locale/en/splitView.ts"

const { t } = labels(splitViewLabels)

// SplitView: a list beside the detail of the row that's open: mail and its message, tickets and the
// ticket, runs and the run. Each side scrolls on its own. Below 640px of its own width, it shows one
// side at a time: the list, or the open row's detail with a Back button that returns to the list.
// It measures its own box, not the window, so it works inside a sidebar layout or a dialog too.
//
//   SplitView(h, { listLabel: "Inbox", detailLabel: "Message", list: Rows(h, model), detail: model.open === null ? Empty(h) : Message(h, model.open),
//     open: model.open !== null, onBack: Msg.Closed(), backLabel: "Inbox" })

// narrow, the detail fades in where the list was
const slideIn = stylex.keyframes({ from: { opacity: 0, transform: "translateY(6px)" }, to: { opacity: 1, transform: "none" } })

// the list's column beside the detail; one column when it's narrow
const columns = stylex.create({
	list: (list: string) => ({ gridTemplateColumns: { default: `${list} minmax(0, 1fr)`, "@container (max-width: 639px)": "minmax(0, 1fr)" } }),
})

const styles = stylex.create({
	frame: { containerType: "inline-size", inlineSize: "100%", blockSize: "100%", minInlineSize: 0 },
	root: {
		display: "grid",
		blockSize: "100%",
		minBlockSize: 0,
	},
	pane: { minInlineSize: 0, minBlockSize: 0, overflowY: "auto", overscrollBehavior: "contain" },
	list: {
		borderInlineEndWidth: { default: stroke.hairline, "@container (max-width: 639px)": 0 },
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
	},
	// narrow, one side shows: the list until a row opens, then its detail
	listHidden: { display: { default: "block", "@container (max-width: 639px)": "none" } },
	detailHidden: { display: { default: "block", "@container (max-width: 639px)": "none" } },
	back: {
		display: { default: "none", "@container (max-width: 639px)": "inline-flex" },
		alignItems: "center",
		gap: space.xs,
		minBlockSize: density.control,
		marginBlock: space.xs,
		marginInline: space.sm,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	chevron: { transform: { default: "none", ":dir(rtl)": "scaleX(-1)" } },
	detailIn: {
		animationName: { default: "none", "@container (max-width: 639px)": slideIn },
		animationDuration: { default: motion.base, "@media (prefers-reduced-motion: reduce)": "0s" },
		animationTimingFunction: motion.easeOut,
	},
})

export interface SplitViewOptions<M> {
	/** The rows; each opens its detail. */
	readonly list: View.Content<M>
	/** The open row's detail, or what shows before one is open. */
	readonly detail: View.Content<M> | null
	/** A row is open: narrow, the detail shows in place of the list. */
	readonly open: boolean
	/** Back to the list, narrow. Close the open row here. */
	readonly onBack: M
	/** Where Back goes, named: "Inbox". The button reads "Back to Inbox". */
	readonly backLabel: string
	/** Names the list's region: "Inbox". */
	readonly listLabel: string
	/** Names the detail's region: "Message". */
	readonly detailLabel: string
	/** The list's width beside the detail; "minmax(16rem, 22rem)" by default. */
	readonly listWidth?: string | undefined
	readonly style?: Style | undefined
}

/** A list beside the open row's detail; one at a time, with Back, when it's narrow. */
export const SplitView = <M>(h: Html.H<M>, options: SplitViewOptions<M>): View.Content<M> =>
	h.div.attrs(sx(styles.frame, options.style)).children(
		h.div.attrs(sx(styles.root, columns.list(options.listWidth ?? "minmax(16rem, 22rem)"))).children(
			h.section.attrs({ "aria-label": options.listLabel, ...sx(styles.pane, styles.list, options.open && styles.listHidden) }).children(options.list),
			h.section.attrs({ "aria-label": options.detailLabel, ...sx(styles.pane, !options.open && styles.detailHidden, options.open && styles.detailIn) }).children(
				h.button.attrs({ type: "button", ...sx(styles.back) }).on("click", options.onBack).children(
					h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.chevron) }).children(
						h.path.attrs({ d: "M10 3.5L5.5 8l4.5 4.5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
					),
					t(h, "splitView.backToBacklabel", { backLabel: options.backLabel }),
				),
				options.detail,
			),
		),
	)
