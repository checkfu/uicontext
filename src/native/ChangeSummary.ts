import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { byChange, can, type ChangedFileStat, ChangeSummaryLogic, ChangeSummaryMessage, splitPath } from "../ChangeSummary.core.ts"
import { formatNumber } from "../domain/Format.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { changeSummaryLabels } from "../locale/en/changeSummary.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

export { ChangeSummaryEvents, ChangeSummaryProps } from "../ChangeSummary.core.ts"

const { t } = labels(changeSummaryLabels)

// What an agent's turn changed, as a card on a phone: the same as the browser's (../ChangeSummary.core.ts).
// "Edited 16 files +824 −317" with Review, the most changed files first, and "+14 more" for the rest.
// Tapping a file asks to open it.

const styles = themed((t) => ({
	card: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	glyph: { width: 32, height: 32, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, backgroundColor: t.color.raised },
	title: { flex: 1, minWidth: 0, gap: 1 },
	heading: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg },
	stat: { flexDirection: "row", gap: t.space.sm },
	added: { ...t.type.meta, color: t.color.success, fontVariant: ["tabular-nums"] },
	removed: { ...t.type.meta, color: t.color.danger, fontVariant: ["tabular-nums"] },
	file: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	pressed: { backgroundColor: t.color.hover },
	path: { flex: 1, minWidth: 0, flexDirection: "row" },
	dir: { ...t.type.code, fontSize: t.font.sm, flexShrink: 1, color: t.color.faint },
	name: { ...t.type.code, fontSize: t.font.sm, flexShrink: 0, maxWidth: "100%", color: t.color.fg },
	unseen: { width: 6, height: 6, borderRadius: t.corner.pill, backgroundColor: t.color.info },
	badge: { ...t.type.meta, color: t.color.success },
	badgeRemoved: { color: t.color.danger },
	more: { ...t.type.meta, color: t.color.muted },
} as const))

export const ChangeSummary = Native.component(ChangeSummaryLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const files = byChange(props.files)
		const limit = Math.max(1, props.limit ?? 3)
		const shown = model.expanded ? files : files.slice(0, limit)
		const rest = files.slice(limit)
		const total = (list: ReadonlyArray<ChangedFileStat>) => ({ additions: list.reduce((n, f) => n + f.additions, 0), deletions: list.reduce((n, f) => n + f.deletions, 0) })
		// a file's row leaves out a side with nothing on it; the card's total shows both
		const stat = ({ additions, deletions }: { readonly additions: number; readonly deletions: number }, both = false) => h.view.style(s.stat).children(
			(both || additions > 0) && h.text.style(s.added).children(`+${formatNumber(additions, locale)}`),
			(both || deletions > 0) && h.text.style(s.removed).children(`−${formatNumber(deletions, locale)}`),
		)
		// what the counts show, then what they mean: "+24 −9, 24 added, 9 removed"
		const statWords = ({ additions, deletions }: { readonly additions: number; readonly deletions: number }, both = false) =>
			[(both || additions > 0) && `+${formatNumber(additions, locale)}`, (both || deletions > 0) && `−${formatNumber(deletions, locale)}`].filter(Boolean).join(" ") + `, ${additions} added, ${deletions} removed`
		const created = props.files.length > 0 && props.files.every((f) => f.status === "added")
		const heading = `${created ? t(h, "changeSummary.created") : t(h, "changeSummary.edited")} ${countLabel(h, props.files.length, "file", locale)}`
		const all = total(props.files)
		return h.view.style(s.card).children(
			h.view.style(s.head).children(
				h.view.style(s.glyph).children(Icon(h, "files", { size: 16, color: theme.color.muted })),
				h.view.style(s.title).prop("accessible", true).prop("accessibilityLabel", `${heading}, ${statWords(all, true)}`).children(
					h.text.style(s.heading).prop("role", "heading").children(heading),
					stat(all, true),
				),
				can(props, "review") && Button(h, { label: props.reviewLabel ?? t(h, "changeSummary.review"), size: "sm", emphasis: "outline", onPress: ChangeSummaryMessage.ClickedReview() }),
			),
			...shown.map((file) => {
				const { dir, name } = splitPath(file.path)
				const words = [file.path, file.status === "added" ? t(h, "changeSummary.new") : file.status === "removed" ? t(h, "changeSummary.deleted") : null, statWords(file), file.unseen === true ? t(h, "changeSummary.notReviewed") : null].filter((w) => w !== null).join(", ")
				const body = [
					h.view.style(s.path).children(
						dir !== "" && h.text.style(s.dir).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(dir),
						h.text.style(s.name).prop("numberOfLines", 1).children(name),
					),
					file.unseen === true && h.view.style(s.unseen),
					file.status === "added" && h.text.style(s.badge).children(t(h, "changeSummary.new")),
					file.status === "removed" && h.text.style({ ...s.badge, ...s.badgeRemoved }).children(t(h, "changeSummary.deleted")),
					stat(file),
				]
				return can(props, "open")
					? Pressable(h, { onPress: ChangeSummaryMessage.ClickedFile({ path: file.path }), props: { ...pressFeedback(s.pressed) } }).key(file.path).style(s.file)
						.prop("role", "button").prop("accessibilityLabel", words).children(...body)
					: h.view.key(file.path).style(s.file).prop("accessible", true).prop("accessibilityLabel", words).children(...body)
			}),
			rest.length > 0 && Pressable(h, { onPress: ChangeSummaryMessage.ClickedMore(), props: { ...pressFeedback(s.pressed) } }).key("more").style(s.file)
				.prop("role", "button").prop("accessibilityState", a11yState({ expanded: model.expanded }))
				.prop("accessibilityLabel", model.expanded ? t(h, "changeSummary.showFewer") : `${t(h, "changeSummary.formatnumberMore", { formatNumber: formatNumber(rest.length, locale) })}, ${statWords(total(rest))}`)
				.children(
					h.text.style({ ...s.more, flex: 1 }).children(model.expanded ? t(h, "changeSummary.showFewer") : t(h, "changeSummary.formatnumberMore", { formatNumber: formatNumber(rest.length, locale) })),
					!model.expanded && stat(total(rest)),
				),
		)
	},
})
