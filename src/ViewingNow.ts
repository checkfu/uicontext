import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatList } from "./domain/Format.ts"
import { type Viewer, viewingNow } from "./domain/Viewers.ts"
import { Avatar } from "./Glyph.ts"
import { countLabel, labels, localeOf } from "./Locale.ts"
import { viewingNowLabels } from "./locale/en/viewingNow.ts"
import { liveRegion, type Style, sx, visuallyHidden } from "./Sx.ts"
import { color, corner, font, space } from "./tokens.stylex.ts"

export { Viewer, ViewerActivity, viewingNow } from "./domain/Viewers.ts"

const { t } = labels(viewingNowLabels)

// Viewing now: who else has this page or record open, as faces and a few words: "Ana and Bo are
// viewing", or "Bo is replying" once someone starts to change it. It says nothing when nobody's
// here, and a screen reader hears each change once.
//
//   ViewingNow(h, { viewers: others })                       // beside a title
//   ViewingNow(h, { viewers: others, words: false })         // faces only, in a crowded header

export interface ViewingNowOptions {
	/** everyone else on the page; leave the reader out */
	readonly viewers: ReadonlyArray<Viewer>
	/** names to spell out before "and 3 others"; two by default */
	readonly names?: number | undefined
	/** faces to show; three by default */
	readonly faces?: number | undefined
	/** false shows only the faces; the words become their label */
	readonly words?: boolean | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}

const styles = stylex.create({
	root: { display: "inline-flex", alignItems: "center", gap: space.sm, minWidth: 0, color: color.muted, fontSize: font.sm },
	faces: { display: "inline-flex", flexShrink: 0 },
	face: { display: "inline-flex", marginInlineStart: { default: `calc(-1 * ${space.xs})`, ":first-child": 0 }, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.panel}` },
	busy: { boxShadow: `0 0 0 2px ${color.panel}, 0 0 0 3px ${color.accent}` },
	more: { marginInlineStart: space.xxs, fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	words: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
})

/** "Ana and Bo are viewing", "Cy, Di and 3 others are editing". */
export const viewingWords = (from: object, viewers: ReadonlyArray<Viewer>, shown = 2, locale?: string): string => {
	const { doing, names } = viewingNow(viewers)
	// one name left over reads better spelled out than as "1 other"
	const spelled = names.length <= shown + 1 ? names : names.slice(0, shown)
	const rest = names.length - spelled.length
	const list = formatList(rest === 0 ? spelled : [...spelled, countLabel(from, rest, "other", locale)], locale)
	return t(from, `viewingNow.${doing}.${names.length === 1 ? "one" : "other"}`, { names: list })
}

/** Who else is here: their faces, ringed while they change the page, and what they're doing. */
export const ViewingNow = <M>(h: Html.H<M>, options: ViewingNowOptions) => {
	const locale = localeOf(h, options.locale)
	const { faces } = viewingNow(options.viewers)
	const words = options.viewers.length === 0 ? null : viewingWords(h, options.viewers, options.names ?? 2, locale)
	const shown = faces.slice(0, options.faces ?? 3)
	return h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.root, options.style) }).children(
		words !== null && [
			h.span.attrs({ "aria-hidden": "true", title: faces.map((v) => v.name).join(", "), ...sx(styles.faces) }).children(
				...shown.map((v) =>
					h.span.key(v.id).attrs(sx(styles.face, (v.doing ?? "viewing") !== "viewing" && styles.busy)).children(
						Avatar(h, { id: v.id, name: v.name, agent: v.kind === "agent", image: v.image }, 20))),
				faces.length > shown.length && h.span.attrs(sx(styles.more)).children(`+${faces.length - shown.length}`),
			),
			options.words === false ? h.span.attrs(sx(visuallyHidden)).children(words) : h.span.attrs(sx(styles.words)).children(words),
		],
	)
}
