import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { similarListLabels } from "../locale/en/similarList.ts"
import { Button } from "./Button.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

const { t: say } = labels(similarListLabels)

// Records that read like this one, on a phone (src/domain/Similarity.ts ranks them): each row opens
// its record and says how alike it is; closed ones say so. Nothing shows until something is alike.
// With `onMark`, each row offers Mark as duplicate.
//
//   SimilarList(h, { items, onOpen: (id) => Msg.Opened({ id }), onMark: (id) => Msg.Marked({ id }) })

export interface SimilarItem {
	readonly id: string
	/** the short key shown before the title: "WEB-12" */
	readonly key: string
	readonly title: string
	/** 0 to 1 */
	readonly score: number
	readonly closed?: boolean | undefined
}

export interface SimilarListOptions<M> {
	readonly items: ReadonlyArray<SimilarItem>
	/** "Similar issues" by default */
	readonly heading?: string | undefined
	readonly onOpen: (id: string) => M
	readonly onMark?: ((id: string) => M) | undefined
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	open: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, borderRadius: t.corner.control },
	text: { flex: 1, gap: t.space.xxs },
	line: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	key: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	title: { ...t.type.body, flex: 1, color: t.color.fg },
	note: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	pressed: { backgroundColor: t.color.hover },
} as const))

export const SimilarList = <M>(h: Native.H<M>, options: SimilarListOptions<M>) => {
	if (options.items.length === 0) return h.view
	const s = styles(themeOf(h))
	const heading = options.heading ?? say(h, "similarList.heading")
	return h.view.style(s.root).prop("testID", options.testID).children(
		h.text.style(s.heading).prop("role", "heading").children(heading),
		...options.items.map((item) => {
			const note = say(h, item.closed === true ? "similarList.alikeClosed" : "similarList.alike", { percent: Math.round(item.score * 100) })
			return h.view.key(item.id).style(s.row).children(
				Pressable(h, { onPress: options.onOpen(item.id), props: { ...pressFeedback(s.pressed) } })
					.style(s.open).prop("role", "link").prop("accessibilityLabel", `${item.key} ${item.title}, ${note}`)
					.children(h.view.style(s.text).children(
						h.view.style(s.line).children(
							h.text.style(s.key).children(item.key),
							h.text.style(s.title).prop("numberOfLines", 1).children(item.title),
						),
						h.text.style(s.note).children(note),
					)),
				options.onMark !== undefined && Button(h, {
					label: say(h, "similarList.markDuplicate"), size: "sm", emphasis: "ghost", onPress: options.onMark(item.id),
				}),
			)
		}),
	)
}
