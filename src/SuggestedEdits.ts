import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Attribution } from "./Attribution.ts"
import { buttonStyle } from "./Button.ts"
import { InlineDiff } from "./Diff.ts"
import { labels } from "./Locale.ts"
import { suggestedEditsLabels } from "./locale/en/suggestedEdits.ts"
import { sx, liveRegion } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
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
} from "./SuggestedEdits.core.ts"

export * from "./SuggestedEdits.core.ts"

// Suggested edits in the browser: a card above the page with who suggested what, each change as a
// line (struck through when removed, a word diff when changed), Accept and Reject on each, and Accept
// all / Reject all. The rules are ./SuggestedEdits.core.ts, shared with native.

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

const styles = stylex.create({
	card: {
		display: "grid",
		gap: space.md,
		padding: space.lg,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		marginBlockEnd: space.lg,
	},
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minWidth: 0 },
	summary: { margin: 0, flexBasis: "100%", fontSize: font.base, color: color.fg, overflowWrap: "anywhere" },
	count: { marginInlineStart: "auto", fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	// a narrow card puts the buttons under the change, so the text keeps the width
	list: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none", containerType: "inline-size" },
	change: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) auto", "@container (max-width: 440px)": "minmax(0, 1fr)" },
		alignItems: "start",
		gap: space.sm,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: color.app,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	decided: { opacity: 0.6 },
	conflict: { boxShadow: `inset 0 0 0 1px ${color.warning}` },
	body: { display: "grid", gap: space.xxs, minWidth: 0 },
	kind: { fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	line: { margin: 0, fontSize: font.base, lineHeight: leading.body, whiteSpace: "pre-wrap", overflowWrap: "anywhere" },
	added: { backgroundColor: tint.successSoft, borderRadius: corner.tag },
	removed: { color: color.muted, textDecorationLine: "line-through" },
	note: { margin: 0, fontSize: font.sm, color: color.warning },
	outcome: { fontSize: font.sm, color: color.muted, whiteSpace: "nowrap" },
	buttons: { display: "flex", gap: space.xs, flexShrink: 0, justifyContent: { default: null, "@container (max-width: 440px)": "flex-end" } },
	// a finger needs 40px
	touch: { minHeight: { default: null, "@media (pointer: coarse)": density.control } },
	footer: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	notice: { margin: 0, fontSize: font.sm, color: color.danger },
})

type H = Html.H<SuggestedEditsMessage>

const changeView = (h: H, props: SuggestedEditsProps, model: SuggestedEditsModel, item: ReviewedChange) => {
	const { change, decision } = item
	const conflict = item.conflict ?? null
	const before = blockLine(change.before)
	const after = blockLine(change.next)
	const busy = waiting(model, item)
	const open = canReview(props) && decision === "pending"
	const label = `${kindText(h, change.kind)}: ${change.kind === "removed" ? before : after}`
	return h.li
		.key(String(change.index))
		.attrs({ "aria-label": label, "data-change": String(change.index), ...sx(styles.change, decision !== "pending" && styles.decided, conflict !== null && decision === "pending" && styles.conflict) })
		.children(
			h.div.attrs(sx(styles.body)).children(
				h.span.attrs(sx(styles.kind)).children(kindText(h, change.kind)),
				change.kind === "changed"
					? h.p.attrs(sx(styles.line)).children(InlineDiff(h, { before, after, label: t(h, "suggestedEdits.changesTo", { text: before }) }))
					: h.p.attrs(sx(styles.line, change.kind === "added" ? styles.added : styles.removed)).children(change.kind === "added" ? after : before),
				conflict !== null && decision === "pending" && h.p.attrs(sx(styles.note)).children(conflict === "gone" ? t(h, "suggestedEdits.gone") : t(h, "suggestedEdits.edited")),
			),
			decision !== "pending"
				? h.span.attrs(sx(styles.outcome)).children(decision === "accepted" ? t(h, "suggestedEdits.accepted") : t(h, "suggestedEdits.rejected"))
				: busy
					? h.span.attrs(sx(styles.outcome)).children(t(h, "suggestedEdits.saving"))
					: open &&
						h.div.attrs(sx(styles.buttons)).children(
							h.button
								.attrs({ type: "button", "aria-label": `${t(h, "suggestedEdits.reject")}: ${label}`, title: t(h, "suggestedEdits.reject"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.touch) })
								.on("click", SuggestedEditsMessage.ClickedReject({ index: change.index }))
								.children(t(h, "suggestedEdits.reject")),
							h.button
								.attrs({ type: "button", "aria-label": `${conflict === null ? t(h, "suggestedEdits.accept") : t(h, "suggestedEdits.acceptAnyway")}: ${label}`, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" }), styles.touch) })
								.on("click", conflict === null ? SuggestedEditsMessage.ClickedAccept({ index: change.index }) : SuggestedEditsMessage.ClickedAcceptAnyway({ index: change.index }))
								.children(conflict === null ? t(h, "suggestedEdits.accept") : t(h, "suggestedEdits.acceptAnyway")),
						),
		)
}

export const SuggestedEdits = /* @__PURE__ */ Html.component(SuggestedEditsLogic).make({
	view: (h, model) => {
		const props = h.props
		const left = pendingOf(model, props).length
		return h.section.attrs({ "aria-label": t(h, "suggestedEdits.label", { name: props.by.name }), "data-suggestion": props.id, ...sx(styles.card) }).children(
			h.div.attrs(sx(styles.head)).children(
				Attribution(h, { action: t(h, "suggestedEdits.by"), actor: props.by }),
				h.span.attrs({ ...sx(styles.count, liveRegion.quiet), "aria-live": "polite" }).children(countText(h, props)),
				props.summary !== "" && h.p.attrs(sx(styles.summary)).children(props.summary),
			),
			h.ul.attrs(sx(styles.list)).children(props.changes.map((item) => changeView(h, props, model, item))),
			props.notice !== undefined && h.p.attrs({ role: "alert", ...sx(styles.notice) }).children(props.notice),
			canReview(props) && left > 0 &&
				h.div.attrs(sx(styles.footer)).children(
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "accent", emphasis: "solid" }), styles.touch) })
						.on("click", SuggestedEditsMessage.ClickedAcceptAll())
						.children(left === props.changes.length ? t(h, "suggestedEdits.acceptAll") : t(h, "suggestedEdits.acceptLeft", { count: String(left) })),
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.touch) })
						.on("click", SuggestedEditsMessage.ClickedRejectAll())
						.children(left === props.changes.length ? t(h, "suggestedEdits.rejectAll") : t(h, "suggestedEdits.rejectLeft", { count: String(left) })),
				),
		)
	},
})
