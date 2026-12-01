import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import type { Tone } from "../variants.ts"
import { NoticeView, StatusBadge } from "./Status.ts"

// K-PR: a pull request an agent opened: its state, branch and base, the size of the change, checks,
// review state, and under whose name it was opened. The one action is asking for a review; the app
// owns the pull request and answers through props.

export const PullRequestCheck = Schema.Struct({
	name: Schema.String,
	status: Schema.Literals(["passed", "failed", "pending", "skipped"]),
	href: Schema.optional(Schema.String),
})
export type PullRequestCheck = typeof PullRequestCheck.Type

export const PullRequestCardProps = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** "#482" */
	number: Schema.optional(Schema.String),
	href: Schema.optional(Schema.String),
	/** "acme/web" */
	repository: Schema.optional(Schema.String),
	head: Schema.optional(Schema.String),
	base: Schema.optional(Schema.String),
	/** pending: being opened; refused: the agent wasn't allowed to open it (see `reason`) */
	state: Schema.Literals(["pending", "draft", "open", "merged", "closed", "refused"]),
	/** why it was refused or closed: "This repository isn't granted to the agent." */
	reason: Schema.optional(Schema.String),
	diff: Schema.optional(Schema.Struct({ additions: Schema.Number, deletions: Schema.Number, files: Schema.Number })),
	checks: Schema.optional(Schema.Array(PullRequestCheck)),
	review: Schema.optional(
		Schema.Struct({
			state: Schema.Literals(["none", "requested", "approved", "changes", "commented"]),
			/** "Ada approved", "Waiting for Grace" */
			text: Schema.optional(Schema.String),
		}),
	),
	/** whose name it is under and who asked: "Opened by the agent as Ada Lovelace" */
	attribution: Schema.optional(Schema.String),
	/** the session or run that owns it */
	owner: Schema.optional(Schema.Struct({ label: Schema.String, href: Schema.optional(Schema.String) })),
	/** a verdict or note: "The auto-reviewer would approve" */
	note: Schema.optional(Schema.String),
	can: Schema.Array(Schema.Literals(["review"])),
	/** "Ask the agent to review", "Request review" */
	reviewLabel: Schema.optional(Schema.String),
	pending: Schema.optional(Schema.NullOr(Schema.Literals(["review"]))),
	refusal: Schema.optional(Schema.NullOr(Schema.String)),
	agentId: Schema.optional(Schema.String),
})
export type PullRequestCardProps = typeof PullRequestCardProps.Type

const PullRequestCardMessage = UiSchema.TaggedEnum({ ClickedReview: {} })

export const PullRequestCardEvents = UiSchema.TaggedEnum({ RequestedReview: { id: Schema.String } })

const canReview = (p: PullRequestCardProps) =>
	p.can.includes("review") && (p.pending ?? null) === null && (p.state === "open" || p.state === "draft")

const checkCounts = (checks: ReadonlyArray<PullRequestCheck>) => ({
	passed: checks.filter((c) => c.status === "passed").length,
	failed: checks.filter((c) => c.status === "failed").length,
	pending: checks.filter((c) => c.status === "pending").length,
	skipped: checks.filter((c) => c.status === "skipped").length,
})
const checksSummary = (checks: ReadonlyArray<PullRequestCheck>) => {
	const n = checkCounts(checks)
	return n.failed > 0
		? { tone: "danger" as const, text: `${n.failed} of ${checks.length} checks failed` }
		: n.pending > 0
			? { tone: "info" as const, text: `${n.pending} of ${checks.length} checks running` }
			: { tone: "success" as const, text: `All ${n.passed} checks passed${n.skipped > 0 ? `, ${n.skipped} skipped` : ""}` }
}

/** Agents read the pull request and ask for a review. */
const PullRequestCardAgent = Agent.contract({
	component: "PullRequestCard",
	message: PullRequestCardMessage,
	id: (props: PullRequestCardProps) => props.agentId ?? `pr:${props.id}`,
	label: (_model: null, props: PullRequestCardProps) => `Pull request ${props.number ?? ""} ${props.title}`.replaceAll(/\s+/gu, " "),
	snapshot: {
		schema: Schema.Struct({
			title: Schema.String,
			state: Schema.String,
			reason: Schema.NullOr(Schema.String),
			branch: Schema.NullOr(Schema.String),
			checks: Schema.NullOr(Schema.String),
			review: Schema.NullOr(Schema.String),
			href: Schema.NullOr(Schema.String),
			refusal: Schema.NullOr(Schema.String),
		}),
		from: (_m: null, p: PullRequestCardProps) => ({
			title: p.title,
			state: p.state,
			reason: p.reason ?? null,
			branch: p.head === undefined ? null : `${p.head} → ${p.base ?? ""}`,
			checks: p.checks === undefined || p.checks.length === 0 ? null : checksSummary(p.checks).text,
			review: p.review === undefined ? null : (p.review.text ?? p.review.state),
			href: p.href ?? null,
			refusal: p.refusal ?? null,
		}),
	},
	actions: { ClickedReview: { description: "Ask for a review of the pull request", enabled: (_m, p) => canReview(p) } },
})

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		color: color.fg,
		fontSize: font.base,
		minWidth: 0,
	},
	head: { display: "flex", alignItems: "flex-start", gap: space.md },
	icon: { flexShrink: 0, marginTop: 2 },
	headText: { display: "flex", flexDirection: "column", gap: space.xs, flexGrow: 1, minWidth: 0 },
	title: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em", overflowWrap: "anywhere" },
	link: {
		color: "inherit",
		textDecoration: { default: "none", ":hover": "underline" },
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: radius.sm,
	},
	number: { color: color.faint, fontWeight: 400, fontVariantNumeric: "tabular-nums" },
	sub: { margin: 0, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	branch: {
		paddingInline: space.sm,
		paddingBlock: 1,
		borderRadius: radius.sm,
		backgroundColor: color.selected,
		fontFamily: font.mono,
		fontSize: font.xs,
		color: color.fg,
	},
	facts: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.lg, margin: 0, padding: 0, listStyle: "none" },
	fact: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	add: { color: color.success, fontFamily: font.mono, fontSize: font.xs, fontWeight: 500, fontVariantNumeric: "tabular-nums" },
	del: { color: color.danger, fontFamily: font.mono, fontSize: font.xs, fontWeight: 500, fontVariantNumeric: "tabular-nums" },
	checks: { fontSize: font.sm },
	summary: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		cursor: "pointer",
		color: { default: color.muted, ":hover": color.fg },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: radius.sm,
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	checkList: {
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		marginTop: space.md,
		marginBottom: 0,
		padding: space.xs,
		listStyle: "none",
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	check: { display: "flex", alignItems: "center", gap: space.md, minHeight: 32, paddingInline: space.sm },
	foot: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexWrap: "wrap",
		paddingTop: space.lg,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	grow: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.xs, color: color.faint },
	ownerLink: {
		color: color.muted,
		textDecorationLine: "underline",
		textDecorationColor: { default: color.lineStrong, ":hover": color.muted },
		textUnderlineOffset: 3,
	},
	stateOpen: { color: color.success },
	stateMerged: { color: color.done },
	stateClosed: { color: color.danger },
	stateDraft: { color: color.muted },
})

const stateWords: Record<PullRequestCardProps["state"], { readonly tone: Tone; readonly label: string }> = {
	pending: { tone: "info", label: "Opening…" },
	draft: { tone: "neutral", label: "Draft" },
	open: { tone: "success", label: "Open" },
	merged: { tone: "accent", label: "Merged" },
	closed: { tone: "danger", label: "Closed" },
	refused: { tone: "danger", label: "Not opened" },
}
const checkTone = { passed: "success", failed: "danger", pending: "info", skipped: "neutral" } as const
const reviewTone = { none: "neutral", requested: "info", approved: "success", changes: "warning", commented: "neutral" } as const
const reviewWords = {
	none: "No review yet",
	requested: "Review requested",
	approved: "Approved",
	changes: "Changes requested",
	commented: "Commented",
} as const

/** A pull request an agent opened, in a transcript, an issue or a list. Give each a `key`. */
export const PullRequestCard = Html.component({
	name: "PullRequestCard",
	props: PullRequestCardProps,
	model: Schema.Null,
	message: PullRequestCardMessage,
	events: PullRequestCardEvents,
}).make({
	init: () => null,
	subscriptions: ($) => [PullRequestCardAgent($)],
	update: {
		ClickedReview: ($) => (canReview($.props) ? $.emit(PullRequestCardEvents.RequestedReview({ id: $.props.id })) : $.model),
	},
	view: (h) => {
		const p = h.props
		const state = stateWords[p.state]
		const titleId = `pr-${p.id}-title`
		const checks = p.checks ?? []
		const summary = checks.length === 0 ? undefined : checksSummary(checks)
		const stateColor =
			p.state === "merged"
				? styles.stateMerged
				: p.state === "closed" || p.state === "refused"
					? styles.stateClosed
					: p.state === "open"
						? styles.stateOpen
						: styles.stateDraft
		return h.article.attrs({ "aria-labelledby": titleId, ...sx(styles.card) }).children(
			h.header.attrs(sx(styles.head)).children(
				h.svg
					.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", "aria-hidden": "true", ...sx(styles.icon, stateColor) })
					.children(
						h.circle.attrs({ cx: "4", cy: "3.5", r: "1.8", fill: "none", stroke: "currentColor", "stroke-width": "1.4" }),
						h.circle.attrs({ cx: "4", cy: "12.5", r: "1.8", fill: "none", stroke: "currentColor", "stroke-width": "1.4" }),
						h.circle.attrs({ cx: "12", cy: "12.5", r: "1.8", fill: "none", stroke: "currentColor", "stroke-width": "1.4" }),
						h.path.attrs({ d: "M4 5.3v5.4M12 10.7V6.5a2 2 0 0 0-2-2H7.5", fill: "none", stroke: "currentColor", "stroke-width": "1.4" }),
					),
				h.div.attrs(sx(styles.headText)).children(
					h.h3.attrs({ id: titleId, ...sx(styles.title) }).children(
						p.href === undefined ? p.title : h.a.attrs({ href: p.href, ...sx(styles.link) }).children(p.title),
						p.number !== undefined && h.span.attrs(sx(styles.number)).children(` ${p.number}`),
					),
					(p.repository !== undefined || p.head !== undefined) &&
						h.p.attrs(sx(styles.sub)).children(
							p.repository ?? "",
							p.head !== undefined && p.repository !== undefined && " · ",
							p.head !== undefined && h.code.attrs(sx(styles.branch)).children(p.head),
							p.head !== undefined && p.base !== undefined && h.span.attrs({ "aria-label": "into" }).children(" → "),
							p.base !== undefined && h.code.attrs(sx(styles.branch)).children(p.base),
						),
				),
				StatusBadge(h, state),
			),
			(p.state === "refused" || p.state === "closed") &&
				p.reason !== undefined &&
				NoticeView(h, { tone: p.state === "refused" ? "danger" : "neutral", text: p.reason }),
			(p.diff !== undefined || p.review !== undefined) &&
				h.ul.attrs(sx(styles.facts)).children(
					p.diff !== undefined &&
						h.li.attrs(sx(styles.fact)).children(
							h.span.attrs({ "aria-label": `${p.diff.additions} lines added`, ...sx(styles.add) }).children(`+${p.diff.additions}`),
							h.span.attrs({ "aria-label": `${p.diff.deletions} lines removed`, ...sx(styles.del) }).children(`−${p.diff.deletions}`),
							`in ${p.diff.files} ${p.diff.files === 1 ? "file" : "files"}`,
						),
					p.review !== undefined &&
						h.li
							.attrs(sx(styles.fact))
							.children(StatusBadge(h, { tone: reviewTone[p.review.state], label: p.review.text ?? reviewWords[p.review.state] })),
				),
			summary !== undefined &&
				h.details.attrs(sx(styles.checks)).children(
					h.summary.attrs(sx(styles.summary)).children(StatusBadge(h, { tone: summary.tone, label: summary.text }), "Show checks"),
					h.ul.attrs(sx(styles.checkList)).children(
						...checks.map((c) =>
							h.li
								.key(c.name)
								.attrs(sx(styles.check))
								.children(
									StatusBadge(h, { tone: checkTone[c.status], label: c.status }),
									c.href === undefined ? c.name : h.a.attrs({ href: c.href, ...sx(styles.ownerLink) }).children(c.name),
								),
						),
					),
				),
			p.note !== undefined && h.p.attrs(sx(styles.sub)).children(p.note),
			(p.refusal ?? null) !== null && NoticeView(h, { tone: "danger", text: p.refusal ?? "" }),
			(p.attribution !== undefined || p.owner !== undefined || p.can.includes("review")) &&
				h.footer.attrs(sx(styles.foot)).children(
					h.p
						.attrs(sx(styles.grow))
						.children(
							p.attribution ?? "",
							p.attribution !== undefined && p.owner !== undefined && " · ",
							p.owner !== undefined &&
								(p.owner.href === undefined
									? p.owner.label
									: h.a.attrs({ href: p.owner.href, ...sx(styles.ownerLink) }).children(p.owner.label)),
						),
					p.can.includes("review") &&
						(p.state === "open" || p.state === "draft") &&
						Button(h, { size: "sm" })
							.disabled(!canReview(p))
							.on("click", PullRequestCardMessage.ClickedReview())
							.children(p.pending === "review" ? "Requesting…" : (p.reviewLabel ?? "Request review")),
				),
		)
	},
})
