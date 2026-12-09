import * as Native from "@effect/ui-native/Native"
import {
	blockLine,
	canReview,
	pendingOf,
	type ReviewedChange,
	SuggestedEditsLogic,
	SuggestedEditsMessage,
	type SuggestedEditsModel,
	type SuggestedEditsProps,
	waiting,
} from "../SuggestedEdits.core.ts"
import { suggestedEditsLabels } from "../locale/en/suggestedEdits.ts"
import { labels } from "../locale/labels.ts"
import { Button } from "./Button.ts"
import { iconPaths, PathIcon } from "./Icon.ts"
import { mix, themed, themeOf } from "./Theme.ts"

// Suggested edits on a phone: the same rules as the browser's (../SuggestedEdits.core.ts). Each
// change is a card: what it was, what it would be, and Reject and Accept wide enough for a thumb.
// Accept all and Reject all close the list.

const { t } = labels(suggestedEditsLabels)

const kindText = (h: Parameters<typeof t>[0], kind: "added" | "removed" | "changed") =>
	t(h, kind === "added" ? "suggestedEdits.added" : kind === "removed" ? "suggestedEdits.removed" : "suggestedEdits.changed")

const countText = (h: Parameters<typeof t>[0], props: SuggestedEditsProps) => {
	const total = props.changes.length
	const left = props.changes.filter((c) => c.decision === "pending").length
	return left === total
		? total === 1 ? t(h, "suggestedEdits.oneChange") : t(h, "suggestedEdits.changes", { count: String(total) })
		: left === 0 ? t(h, "suggestedEdits.allReviewed") : t(h, "suggestedEdits.left", { left: String(left), total: String(total) })
}

const styles = themed((t) => ({
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: mix(t.color.agent, t.color.panel, 0.04) },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	by: { ...t.type.cardTitle, flex: 1, color: t.color.fg },
	count: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	summary: { ...t.type.body, color: t.color.fg },
	change: { gap: t.space.xs, padding: t.space.md, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app },
	decided: { opacity: 0.6 },
	conflict: { borderColor: t.color.warning },
	kind: { ...t.type.meta, color: t.color.muted },
	before: { ...t.type.body, color: t.color.muted, textDecorationLine: "line-through" },
	after: { ...t.type.body, color: t.color.fg },
	note: { ...t.type.meta, color: t.color.warning },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm, paddingTop: t.space.xs },
	outcome: { ...t.type.meta, color: t.color.muted },
	notice: { ...t.type.meta, color: t.color.danger },
} as const))

type H = Native.H<SuggestedEditsMessage>

const changeView = (h: H, props: SuggestedEditsProps, model: SuggestedEditsModel, item: ReviewedChange) => {
	const s = styles(themeOf(h))
	const { change, decision } = item
	const conflict = item.conflict ?? null
	const before = blockLine(change.before)
	const after = blockLine(change.next)
	const label = `${kindText(h, change.kind)}: ${change.kind === "removed" ? before : after}`
	return h.view
		.key(String(change.index))
		.style({ ...s.change, ...(decision !== "pending" ? s.decided : {}), ...(conflict !== null && decision === "pending" ? s.conflict : {}) })
		.prop("testID", `change-${change.index}`)
		.children(
			h.text.style(s.kind).children(kindText(h, change.kind)),
			change.kind !== "added" && h.text.style(s.before).prop("accessibilityLabel", `Was: ${before}`).children(before),
			change.kind !== "removed" && h.text.style(s.after).prop("accessibilityLabel", change.kind === "changed" ? `Now: ${after}` : after).children(after),
			conflict !== null && decision === "pending" && h.text.style(s.note).children(conflict === "gone" ? t(h, "suggestedEdits.gone") : t(h, "suggestedEdits.edited")),
			h.view.style(s.row).children(
				decision !== "pending"
					? h.text.style(s.outcome).children(decision === "accepted" ? t(h, "suggestedEdits.accepted") : t(h, "suggestedEdits.rejected"))
					: waiting(model, item)
						? h.text.style(s.outcome).prop("accessibilityLiveRegion", "polite").children(t(h, "suggestedEdits.saving"))
						: canReview(props) && [
								Button(h, { label: t(h, "suggestedEdits.reject"), size: "sm", emphasis: "ghost", onPress: SuggestedEditsMessage.ClickedReject({ index: change.index }), testID: `reject-${change.index}` }),
								Button(h, {
									label: conflict === null ? t(h, "suggestedEdits.accept") : t(h, "suggestedEdits.acceptAnyway"),
									size: "sm",
									emphasis: "outline",
									onPress: conflict === null ? SuggestedEditsMessage.ClickedAccept({ index: change.index }) : SuggestedEditsMessage.ClickedAcceptAnyway({ index: change.index }),
									testID: `accept-${change.index}`,
								}),
							],
			),
		)
		.prop("accessibilityLabel", label)
}

export const SuggestedEdits = /* @__PURE__ */ Native.component(SuggestedEditsLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const left = pendingOf(model, props).length
		return h.view.style(s.card).prop("testID", `suggestion-${props.id}`).children(
			h.view.style(s.head).children(
				PathIcon(h, iconPaths.spark, { size: 16, color: theme.color.agent }),
				h.text.style(s.by).prop("role", "heading").prop("numberOfLines", 1).children(t(h, "suggestedEdits.byName", { name: props.by.name })),
				h.text.style(s.count).prop("accessibilityLiveRegion", "polite").children(countText(h, props)),
			),
			props.summary !== "" && h.text.style(s.summary).children(props.summary),
			...props.changes.map((item) => changeView(h, props, model, item)),
			props.notice !== undefined && h.text.style(s.notice).prop("role", "alert").children(props.notice),
			canReview(props) && left > 0 &&
				h.view.style(s.row).children(
					Button(h, { label: left === props.changes.length ? t(h, "suggestedEdits.acceptAll") : t(h, "suggestedEdits.acceptLeft", { count: String(left) }), size: "sm", tone: "primary", onPress: SuggestedEditsMessage.ClickedAcceptAll(), testID: "accept-all" }),
					Button(h, { label: left === props.changes.length ? t(h, "suggestedEdits.rejectAll") : t(h, "suggestedEdits.rejectLeft", { count: String(left) }), size: "sm", emphasis: "ghost", onPress: SuggestedEditsMessage.ClickedRejectAll() }),
				),
		)
	},
})
