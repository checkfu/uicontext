import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { draftListLabels } from "../locale/en/draftList.ts"
import type { DraftCard } from "../domain/Drafts.ts"
import { Button } from "./Button.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { RowSeparator } from "./Separator.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export type { DraftCard } from "../domain/Drafts.ts"

const { t: say } = labels(draftListLabels)

// Draft List on a phone: the new records closed before they were created, newest first, as rows in
// a card. A tap opens one (the app reopens its sheet, filled); its trash throws it away. The rules
// are src/domain/Drafts.ts; the app keeps the list.
//
//   DraftList(h, { label: "Issue drafts", drafts: cards, onOpen: (id) => Msg.Opened({ id }), onDiscard: (id) => Msg.Discarded({ id }) })

export interface DraftListOptions<M> {
	readonly label: string
	readonly drafts: ReadonlyArray<DraftCard>
	readonly onOpen: (id: string) => M
	readonly onDiscard: (id: string) => M
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingStart: t.space.lg, paddingEnd: t.space.xs },
	open: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: t.space.md, minHeight: t.density.listRow, paddingVertical: t.space.md },
	glyph: { paddingTop: 3 },
	text: { flex: 1, gap: t.space.xxs },
	heading: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	untitled: { color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
	pressed: { backgroundColor: t.color.hover },
} as const))

export const DraftList = <M>(h: Native.H<M>, options: DraftListOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	return h.view.style(s.list).prop("accessibilityLabel", options.label).prop("testID", options.testID).children(...options.drafts.map((draft, i) => {
		const name = draft.heading ?? say(h, "draftList.untitled")
		return h.view.key(draft.id).children(
			h.view.style(s.row).children(
				Pressable(h, { onPress: options.onOpen(draft.id), props: { ...pressFeedback(s.pressed) } })
					.style(s.open).prop("role", "button").prop("testID", `draft-${draft.id}`)
					.prop("accessibilityLabel", draft.meta === undefined ? say(h, "draftList.open", { name }) : `${say(h, "draftList.open", { name })}, ${draft.meta}`)
					.children(
						draft.glyph !== undefined && h.view.style(s.glyph).children(GlyphView(h, draft.glyph, 14)),
						h.view.style(s.text).children(
							h.text.style(draft.heading === null ? { ...s.heading, ...s.untitled } : s.heading).prop("numberOfLines", 1).children(name),
							draft.preview !== undefined && draft.preview !== "" && h.text.style(s.meta).prop("numberOfLines", 2).children(draft.preview),
							draft.meta !== undefined && h.text.style(s.meta).children(draft.meta),
						),
					),
				Button(h, { label: say(h, "draftList.discard", { name }), iconOnly: true, emphasis: "ghost", icon: Icon(h, "trash", 18), onPress: options.onDiscard(draft.id), testID: `draft-discard-${draft.id}` }),
			),
			i < options.drafts.length - 1 && RowSeparator(h, { inset: theme.space.lg }),
		)
	}))
}
