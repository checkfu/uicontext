import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import type { Glyph } from "./domain/Glyph.ts"
import { GlyphView } from "./Glyph.ts"
import { iconPaths } from "./icons/paths.ts"
import { labels } from "./locale/labels.ts"
import { draftListLabels } from "./locale/en/draftList.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, motion, space, stroke, weight } from "./tokens.stylex.ts"

export { changeDrafts, Draft, DraftChange, draftHeading, draftPreview, DraftSave, isBlankDraft } from "./domain/Drafts.ts"

const { t } = labels(draftListLabels)

// Draft List: new records the person closed before creating them, newest first, as cards to pick up
// again. A card opens its draft (the app reopens its form, filled); its trash throws it away. The
// rules for keeping and replacing drafts are in src/domain/Drafts.ts; the app keeps the list and
// says what a card shows: a heading, a preview, a line such as how long ago, and a glyph.
//
//   DraftList(h, { label: "Issue drafts", drafts: cards, onOpen: (id) => Msg.Opened({ id }), onDiscard: (id) => Msg.Discarded({ id }) })

export interface DraftCard {
	readonly id: string
	/** the title, or the body's first words; null for "Untitled" */
	readonly heading: string | null
	readonly preview?: string | undefined
	/** a short line at the end of the heading, such as "5m ago" */
	readonly meta?: string | undefined
	/** a status ring or a kind's mark before the heading */
	readonly glyph?: Glyph | undefined
}

export interface DraftListOptions<M> {
	/** names the list for screen readers: "Issue drafts" */
	readonly label: string
	readonly drafts: ReadonlyArray<DraftCard>
	readonly onOpen: (id: string) => M
	readonly onDiscard: (id: string) => M
	/** shown in the list's place when there are none */
	readonly empty?: Html.Child<M> | undefined
}

const styles = stylex.create({
	grid: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))", gap: space.md },
	card: { position: "relative", minWidth: 0 },
	open: {
		display: "grid", gridTemplateRows: "auto minmax(0, 1fr)", alignContent: "start", gap: space.sm, width: "100%", minBlockSize: 112, boxSizing: "border-box",
		padding: space.lg, textAlign: "start", font: "inherit", color: color.fg, cursor: "pointer",
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card,
		transitionProperty: "background-color, transform", transitionDuration: motion.enter, transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
	},
	// the trash sits over the heading's end, so the heading keeps room for it
	top: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, paddingInlineEnd: 28 },
	heading: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm, fontWeight: weight.medium },
	untitled: { color: color.muted },
	meta: { flexShrink: 0, fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	preview: { margin: 0, fontSize: font.sm, color: color.muted, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflowWrap: "anywhere" },
	// shows with a mouse over the card or focus in it; always on a touch screen
	trash: {
		position: "absolute", insetBlockStart: space.sm, insetInlineEnd: space.sm,
		opacity: { default: 0, ":focus-visible": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, [stylex.when.ancestor(":focus-within")]: 1, "@media (hover: none)": 1 },
		transitionProperty: "opacity", transitionDuration: motion.enter,
	},
	icon: { display: "block", width: 14, height: 14, fill: "none", stroke: "currentColor", strokeWidth: 1.65, strokeLinecap: "round", strokeLinejoin: "round" },
})

export const DraftList = <M>(h: Html.H<M>, options: DraftListOptions<M>) => {
	if (options.drafts.length === 0) return options.empty ?? null
	return h.ul.attrs({ "aria-label": options.label, ...sx(styles.grid) }).children(...options.drafts.map((draft) => {
		const name = draft.heading ?? t(h, "draftList.untitled")
		return h.li.key(draft.id).attrs(sx(styles.card, stylex.defaultMarker())).children(
			h.button.attrs({ type: "button", "aria-label": t(h, "draftList.open", { name }), ...sx(styles.open) }).on("click", options.onOpen(draft.id)).children(
				h.span.attrs(sx(styles.top)).children(
					draft.glyph !== undefined && GlyphView(h, draft.glyph, 14),
					h.span.attrs(sx(styles.heading, draft.heading === null && styles.untitled)).children(name),
					draft.meta !== undefined && h.span.attrs(sx(styles.meta)).children(draft.meta),
				),
				h.p.attrs(sx(styles.preview)).children(draft.preview === undefined || draft.preview === "" ? null : draft.preview),
			),
			Button(h, { size: "sm", emphasis: "ghost", iconOnly: true, style: styles.trash })
				.attrs({ type: "button", "aria-label": t(h, "draftList.discard", { name }), title: t(h, "draftList.discardShort") })
				.on("click", options.onDiscard(draft.id))
				.children(h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(styles.icon) }).children(h.path.attr("d", iconPaths.trash))),
		)
	}))
}
