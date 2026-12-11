import type * as Native from "@effect/ui-native/Native"
import { formatList } from "../domain/Format.ts"
import { type Viewer, viewingNow } from "../domain/Viewers.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { viewingNowLabels } from "../locale/en/viewingNow.ts"
import { Avatar } from "./Avatar.ts"
import { themed, themeOf } from "./Theme.ts"

export { Viewer, ViewerActivity, viewingNow } from "../domain/Viewers.ts"

const { t } = labels(viewingNowLabels)

// Viewing now on a phone: the same faces and words as the browser's (../ViewingNow.ts), read once
// by a screen reader as people come and go.
//
//   ViewingNow(h, { viewers: others })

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
}

const styles = themed((t) => ({
	root: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minWidth: 0 },
	faces: { flexDirection: "row", alignItems: "center" },
	face: { marginStart: -t.space.xs, borderRadius: t.corner.pill, borderWidth: 2, borderColor: t.color.panel },
	first: { marginStart: 0 },
	busy: { borderColor: t.color.accent },
	more: { ...t.type.meta, color: t.color.faint, marginStart: t.space.xxs, fontVariant: ["tabular-nums"] },
	words: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
} as const))

/** "Ana and Bo are viewing", "Cy, Di and 3 others are editing". */
export const viewingWords = (from: object, viewers: ReadonlyArray<Viewer>, shown = 2, locale?: string): string => {
	const { doing, names } = viewingNow(viewers)
	const spelled = names.length <= shown + 1 ? names : names.slice(0, shown)
	const rest = names.length - spelled.length
	const list = formatList(rest === 0 ? spelled : [...spelled, countLabel(from, rest, "other", locale)], locale)
	return t(from, `viewingNow.${doing}.${names.length === 1 ? "one" : "other"}`, { names: list })
}

/** Who else is here: their faces, ringed while they change the page, and what they're doing. */
export const ViewingNow = <M>(h: Native.H<M>, options: ViewingNowOptions) => {
	if (options.viewers.length === 0) return null
	const s = styles(themeOf(h))
	const locale = options.locale ?? localeRead(h)?.locale
	const { faces } = viewingNow(options.viewers)
	const words = viewingWords(h, options.viewers, options.names ?? 2, locale)
	const shown = faces.slice(0, options.faces ?? 3)
	return h.view
		.style(s.root)
		.prop("accessible", true)
		.prop("accessibilityLabel", words)
		.prop("accessibilityLiveRegion", "polite")
		.prop("testID", "viewing-now")
		.children(
			h.view.style(s.faces).children(
				...shown.map((v, i) =>
					h.view.key(v.id).style({ ...s.face, ...(i === 0 ? s.first : {}), ...((v.doing ?? "viewing") !== "viewing" ? s.busy : {}) }).children(
						Avatar(h, { id: v.id, name: v.name, agent: v.kind === "agent", size: "xs", decorative: true, ...(v.image === undefined ? {} : { image: v.image }) }),
					)),
				faces.length > shown.length ? h.text.style(s.more).children(`+${faces.length - shown.length}`) : null,
			),
			options.words === false ? null : h.text.style(s.words).prop("numberOfLines", 1).children(words),
		)
}
