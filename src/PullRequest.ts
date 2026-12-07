import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button, ButtonLabel } from "./Button.ts"
import { sx } from "./Sx.ts"
import { formatNumber, initials } from "./domain/Format.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import type { Tone } from "./variants.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Outcome, pendingOf, refusalOf } from "./domain/Outcome.ts"
import { iconStroke } from "./IconStroke.ts"
import { Callout } from "./Callout.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { pullRequestLabels } from "./locale/en/pullRequest.ts"

const english = pullRequestLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Pull Request: a pull request: its state, branch and base, the size of the change, checks, reviewers, and
// whether it can merge and what stands in the way. It asks for a review, a merge and a re-run of a
// failed check; the app owns the pull request and answers each through `outcome`.

// A check's status is the code host's own: passed, failed, pending (still running or not yet
// started; the host doesn't say which) and skipped. It reports a check the host runs, not a run this
// app performs, so it keeps the host's words rather than RunStatus.
export const PullRequestCheck = Schema.Struct({
	name: Schema.String,
	status: Schema.Literals(["passed", "failed", "pending", "skipped"]),
	href: Schema.optional(Schema.String),
	/** a short line under its name: "2 tests failed", "Waiting for a runner" */
	description: Schema.optional(Schema.String),
	/** it must pass before the pull request can merge */
	required: Schema.optional(Schema.Boolean),
})
export type PullRequestCheck = typeof PullRequestCheck.Type

export const PullRequestCardProps = Schema.Struct({
	/** the pull request's id in the app, sent back with `RequestedReview` */
	id: Schema.String,
	/** the pull request's title */
	title: Schema.String,
	/** "#482" */
	number: Schema.optional(Schema.String),
	/** where the pull request opens on the code host */
	href: Schema.optional(Schema.String),
	/** "acme/web" */
	repository: Schema.optional(Schema.String),
	/** the branch with the changes: "fix/login-redirect" */
	head: Schema.optional(Schema.String),
	/** the branch it merges into: "main" */
	base: Schema.optional(Schema.String),
	/**
	 * the pull request's lifecycle on the code host, not a run: pending (being opened), draft, open,
	 * merged, closed, or refused (the agent wasn't allowed to open it; see `reason`)
	 */
	state: Schema.Literals(["pending", "draft", "open", "merged", "closed", "refused"]),
	/** why it was refused or closed: "This repository isn't granted to the agent." */
	reason: Schema.optional(Schema.String),
	/** how many lines were added and removed, in how many files */
	diff: Schema.optional(Schema.Struct({ additions: Schema.Number, deletions: Schema.Number, files: Schema.Number })),
	/** the checks run on it, each passed, failed, pending or skipped */
	checks: Schema.optional(Schema.Array(PullRequestCheck)),
	/** where review stands, with an optional line such as "Ada approved" */
	review: Schema.optional(
		Schema.Struct({
			state: Schema.Literals(["none", "requested", "approved", "changes", "commented"]),
			/** "Ada approved", "Waiting for Grace" */
			text: Schema.optional(Schema.String),
		}),
	),
	/** each reviewer and where their review stands */
	reviewers: Schema.optional(
		Schema.Array(
			Schema.Struct({
				name: Schema.String,
				state: Schema.Literals(["pending", "approved", "changes", "commented"]),
				/** their approval is needed to merge (a code owner) */
				required: Schema.optional(Schema.Boolean),
			}),
		),
	),
	/** approving reviews the base branch requires */
	requiredApprovals: Schema.optional(Schema.Number),
	/** whether the branch merges cleanly into the base: `checking` while the host works it out */
	mergeable: Schema.optional(Schema.Literals(["clean", "conflicts", "behind", "checking"])),
	/** "Merge", "Squash and merge"; "Merge" by default */
	mergeLabel: Schema.optional(Schema.String),
	/** whose name it is under and who asked: "Opened by the agent as Ada Lovelace" */
	attribution: Schema.optional(Schema.String),
	/** the session or run that owns it */
	owner: Schema.optional(Schema.Struct({ label: Schema.String, href: Schema.optional(Schema.String) })),
	/** a verdict or note: "The auto-reviewer would approve" */
	note: Schema.optional(Schema.String),
	/** what the person may do: "review" asks for a review, "merge" merges, "rerun" re-runs a failed check */
	can: Schema.Array(Schema.Literals(["review", "merge", "rerun"])),
	/** "Ask the agent to review", "Request review" */
	reviewLabel: Schema.optional(Schema.String),
	/** the app's answer to the last request: "review", "merge", or "rerun:<check name>" */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** this card's id for agents, unique on the page; `pr:<id>` by default */
	agentId: Schema.optional(Schema.String),
})
export type PullRequestCardProps = typeof PullRequestCardProps.Type

const PullRequestCardMessage = UiSchema.TaggedEnum({
	ClickedReview: {},
	ClickedMerge: {},
	ClickedRerun: { check: Schema.String },
})

export const PullRequestCardEvents = UiSchema.TaggedEnum({
	/** ask for a review of this pull request; answer through `outcome` with request "review" */
	RequestedReview: { id: Schema.String },
	/** merge it into the base; answer through `outcome` with request "merge" */
	RequestedMerge: { id: Schema.String },
	/** run a failed check again; answer through `outcome` with request `rerun:<check>` */
	RequestedRerun: { id: Schema.String, check: Schema.String },
})

const live = (p: PullRequestCardProps) => p.state === "open" || p.state === "draft"

const canReview = (p: PullRequestCardProps) => p.can.includes("review") && pendingOf(p.outcome) === null && live(p)

const canRerun = (p: PullRequestCardProps, check: string) =>
	p.can.includes("rerun") &&
	pendingOf(p.outcome) === null &&
	live(p) &&
	(p.checks ?? []).some((c) => c.name === check && c.status === "failed")

/** One thing that stands between the pull request and a merge. */
export interface MergeBlocker {
	readonly tone: "danger" | "warning" | "info"
	readonly text: string
}

const names = (list: ReadonlyArray<string>) =>
	list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`

/**
 * What stands in the way of merging, most serious first; empty when it can merge. Reads the state,
 * whether the branch merges cleanly, the checks (the required ones, when some are) and reviews.
 */
export const mergeBlockers = (p: PullRequestCardProps): ReadonlyArray<MergeBlocker> => {
	if (!live(p)) return []
	const base = p.base ?? "the base branch"
	const out: Array<MergeBlocker> = []
	if (p.state === "draft") out.push({ tone: "warning", text: "It's a draft. Mark it ready for review to merge it." })
	if (p.mergeable === "conflicts") out.push({ tone: "danger", text: `It conflicts with ${base}. Resolve the conflicts to merge.` })
	if (p.mergeable === "behind") out.push({ tone: "warning", text: `It's behind ${base}. Update the branch to merge.` })
	if (p.mergeable === "checking") out.push({ tone: "info", text: "Checking whether it merges cleanly…" })
	const checks = p.checks ?? []
	const gating = checks.some((c) => c.required === true) ? checks.filter((c) => c.required === true) : checks
	const failed = gating.filter((c) => c.status === "failed")
	const running = gating.filter((c) => c.status === "pending")
	if (failed.length > 0) {
		out.push({ tone: "danger", text: failed.length === 1 ? `The ${failed[0]!.name} check failed.` : `${failed.length} checks failed.` })
	}
	if (running.length > 0) out.push({ tone: "info", text: `${running.length === 1 ? "1 check is" : `${running.length} checks are`} still running.` })
	const reviewers = p.reviewers ?? []
	const changes = reviewers.filter((r) => r.state === "changes")
	if (changes.length > 0 || p.review?.state === "changes") {
		out.push({ tone: "danger", text: changes.length > 0 ? `${names(changes.map((r) => r.name))} requested changes.` : "Changes were requested." })
	}
	const approvals = reviewers.length > 0 ? reviewers.filter((r) => r.state === "approved").length : p.review?.state === "approved" ? 1 : 0
	const missing = Math.max(0, (p.requiredApprovals ?? 0) - approvals)
	const owners = reviewers.filter((r) => r.required === true && r.state !== "approved" && r.state !== "changes")
	if (owners.length > 0) out.push({ tone: "warning", text: `Needs approval from ${names(owners.map((r) => r.name))}.` })
	else if (missing > 0) out.push({ tone: "warning", text: `Needs ${missing === 1 ? "1 more approving review" : `${missing} more approving reviews`}.` })
	return out
}

const canMerge = (p: PullRequestCardProps) =>
	p.can.includes("merge") && pendingOf(p.outcome) === null && p.state === "open" && mergeBlockers(p).length === 0

/** Failed first, then running, passed and skipped: what needs attention reads first. */
const checkOrder = { failed: 0, pending: 1, passed: 2, skipped: 3 } as const

const checkCounts = (checks: ReadonlyArray<PullRequestCheck>) => ({
	passed: checks.filter((c) => c.status === "passed").length,
	failed: checks.filter((c) => c.status === "failed").length,
	pending: checks.filter((c) => c.status === "pending").length,
	skipped: checks.filter((c) => c.status === "skipped").length,
})
const checksSummary = (checks: ReadonlyArray<PullRequestCheck>, from: object = {}) => {
	const n = checkCounts(checks)
	const all = countLabel(from, checks.length, "check")
	const passed =
		n.passed === 1 ? t(from, "pullRequest.checkPassed", { checks: countLabel(from, 1, "check") })
			: n.passed === 0 ? t(from, "pullRequest.noChecksRan")
			: t(from, "pullRequest.allChecksPassed", { checks: countLabel(from, n.passed, "check") })
	return n.failed > 0
		? { tone: "danger" as const, text: n.failed === checks.length ? t(from, "pullRequest.checksFailed", { checks: all }) : t(from, "pullRequest.someChecksFailed", { n: n.failed, checks: all }) }
		: n.pending > 0
			? { tone: "info" as const, text: n.pending === checks.length ? t(from, "pullRequest.checksRunning", { checks: all }) : t(from, "pullRequest.someChecksRunning", { n: n.pending, checks: all }) }
			: { tone: "success" as const, text: n.skipped > 0 ? t(from, "pullRequest.nSkipped", { summary: passed, n: n.skipped }) : passed }
}

/** What the person did here: re-ran a check, so the checks stay open while it runs and after. */
const PullRequestCardModel = Schema.Struct({ reran: Schema.Boolean })
type PullRequestCardModel = typeof PullRequestCardModel.Type

/** Agents read the pull request and ask for a review. */
const PullRequestCardAgent = Agent.contract({
	component: "PullRequestCard",
	message: PullRequestCardMessage,
	id: (props: PullRequestCardProps) => props.agentId ?? `pr:${props.id}`,
	label: (_model: PullRequestCardModel, props: PullRequestCardProps) => `Pull request ${props.number ?? ""} ${props.title}`.replaceAll(/\s+/gu, " "),
	snapshot: {
		schema: Schema.Struct({
			title: Schema.String,
			state: Schema.String,
			reason: Schema.NullOr(Schema.String),
			branch: Schema.NullOr(Schema.String),
			checks: Schema.NullOr(Schema.String),
			review: Schema.NullOr(Schema.String),
			href: Schema.NullOr(Schema.String),
			outcome: Schema.NullOr(Outcome),
			blockers: Schema.Array(Schema.String),
			failedChecks: Schema.Array(Schema.String),
		}),
		from: (_m: PullRequestCardModel, p: PullRequestCardProps) => ({
			title: p.title,
			state: p.state,
			reason: p.reason ?? null,
			branch: p.head === undefined ? null : `${p.head} → ${p.base ?? ""}`,
			checks: p.checks === undefined || p.checks.length === 0 ? null : checksSummary(p.checks).text,
			review: p.review === undefined ? null : (p.review.text ?? p.review.state),
			href: p.href ?? null,
			outcome: p.outcome ?? null,
			blockers: mergeBlockers(p).map((b) => b.text),
			failedChecks: (p.checks ?? []).filter((c) => c.status === "failed").map((c) => c.name),
		}),
	},
	actions: {
		ClickedReview: { description: "Ask for a review of the pull request", enabled: (_m, p) => canReview(p) },
		ClickedMerge: {
			description: "Merge the pull request into its base; only when nothing blocks it",
			enabled: (_m, p) => canMerge(p),
			consequential: true,
			target: (_m, p) => ({ id: p.id, state: p.state }),
		},
		ClickedRerun: {
			description: "Run a failed check again, by its name",
			enabled: (_m, p) => p.can.includes("rerun") && (p.checks ?? []).some((c) => c.status === "failed"),
			check: (_m, p, m: { readonly check: string }) => (canRerun(p, m.check) ? undefined : `${m.check} isn't a failed check.`),
		},
	},
})

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		padding: space.xl,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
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
	// a finger gets 44px around it
	position: { default: null, "@media (pointer: coarse)": "relative" },
	"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: `calc(${corner.control} - 2px)`,
	},
	number: { color: color.faint, fontWeight: 400, fontVariantNumeric: "tabular-nums" },
	sub: { margin: 0, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	branch: {
		paddingInline: space.sm,
		paddingBlock: 1,
		borderRadius: corner.tag,
		backgroundColor: color.selected,
		fontFamily: font.mono,
		fontVariantLigatures: "none",
		fontSize: font.xs,
		color: color.fg,
	},
	facts: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.lg, margin: 0, padding: 0, listStyle: "none" },
	fact: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	add: { color: color.success, fontFamily: font.mono, fontVariantLigatures: "none", fontSize: font.xs, fontWeight: 500, fontVariantNumeric: "tabular-nums" },
	del: { color: color.danger, fontFamily: font.mono, fontVariantLigatures: "none", fontSize: font.xs, fontWeight: 500, fontVariantNumeric: "tabular-nums" },
	checks: { fontSize: font.sm },
	summary: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: { default: null, "@media (pointer: coarse)": density.control },
		cursor: "pointer",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: corner.tag,
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	checkList: {
		containerType: "inline-size",
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		marginTop: space.md,
		marginBottom: 0,
		padding: space.xs,
		listStyle: "none",
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	// status, name, then what applies to it: a grid, so a Re-run never wraps under the status
	check: {
		display: "grid",
		gridTemplateColumns: { default: "auto minmax(0, 1fr) auto", "@container (max-width: 400px)": "auto minmax(0, 1fr)" },
		// on a phone what applies to a check goes under its name, so the name keeps its width
		gridTemplateAreas: { default: "'status name meta'", "@container (max-width: 400px)": "'status name' '. meta'" },
		alignItems: "center",
		columnGap: space.md,
		minHeight: 36,
		paddingInline: space.sm,
		paddingBlock: space.xxs,
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	checkMeta: { gridArea: "meta", display: "flex", alignItems: "center", gap: space.sm },
	checkStatus: { gridArea: "status", flexShrink: 0, minInlineSize: 76 },
	checkLink: {
		color: color.fg,
	// a finger gets 44px around it
	position: { default: null, "@media (pointer: coarse)": "relative" },
	"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: `calc(${corner.control} - 2px)`,
	},
	checkName: { gridArea: "name", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 },
	checkDesc: { fontSize: font.xs, color: color.faint, overflowWrap: "anywhere" },
	required: { fontSize: font.xs, color: color.faint },
	reviewers: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	reviewer: { display: "flex", alignItems: "center", gap: space.md, minHeight: 28, fontSize: font.sm },
	avatar: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 22,
		height: 22,
		borderRadius: corner.pill,
		backgroundColor: color.selected,
		color: color.muted,
		fontSize: 10,
		fontWeight: 600,
	},
	reviewerName: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	merge: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	mergeReady: { boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color.success} 45%, transparent)` },
	mergeHead: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md },
	mergeTitle: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: 600 },
	blockers: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	blocker: { display: "flex", alignItems: "baseline", gap: space.sm, fontSize: font.sm, color: color.muted },
	dot: { flexShrink: 0, width: 6, height: 6, borderRadius: corner.pill, transform: "translateY(-1px)" },
	dotDanger: { backgroundColor: color.danger },
	dotWarning: { backgroundColor: color.warning },
	dotInfo: { backgroundColor: color.info },
	foot: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexWrap: "wrap",
		paddingTop: space.lg,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	grow: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.xs, color: color.faint },
	ownerLink: {
		color: color.muted,
		textDecorationLine: "underline",
		textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.muted } },
		textUnderlineOffset: 3,
	},
	stateOpen: { color: color.success },
	stateMerged: { color: color.done },
	stateClosed: { color: color.danger },
	stateDraft: { color: color.muted },
})

/** A check's row: where focus goes after Re-run, since the button leaves as the check runs. */
const CheckRow = Html.ref("PullRequest.check", "li")

const stateWords: Record<PullRequestCardProps["state"], { readonly tone: Tone; readonly label: LabelKey }> = {
	pending: { tone: "info", label: "pullRequest.stateOpening" },
	draft: { tone: "neutral", label: "pullRequest.stateDraft" },
	open: { tone: "success", label: "pullRequest.stateOpen" },
	merged: { tone: "accent", label: "pullRequest.stateMerged" },
	closed: { tone: "danger", label: "pullRequest.stateClosed" },
	refused: { tone: "danger", label: "pullRequest.stateNotOpened" },
}
const checkTone = { passed: "success", failed: "danger", pending: "info", skipped: "neutral" } as const
const checkWords = { passed: "Passed", failed: "Failed", pending: "Running", skipped: "Skipped" } as const
const reviewTone = { none: "neutral", requested: "info", approved: "success", changes: "warning", commented: "neutral" } as const
const reviewerWords = { pending: "Pending", approved: "Approved", changes: "Changes requested", commented: "Commented" } as const
const reviewerTone = { pending: "neutral", approved: "success", changes: "warning", commented: "neutral" } as const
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
	model: PullRequestCardModel,
	message: PullRequestCardMessage,
	events: PullRequestCardEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ reran: false }),
	subscriptions: ($) => [PullRequestCardAgent($)],
	update: {
		ClickedReview: ($) => (canReview($.props) ? $.emit(PullRequestCardEvents.RequestedReview({ id: $.props.id })) : $.model),
		ClickedMerge: ($) => (canMerge($.props) ? $.emit(PullRequestCardEvents.RequestedMerge({ id: $.props.id })) : $.model),
		// the Re-run button goes once the check runs again, so focus moves to the check's row, which stays
		// and says how the run is going
		ClickedRerun: ($, { check }) =>
			canRerun($.props, check)
				? $.evolve({ reran: true })
						.emit(PullRequestCardEvents.RequestedRerun({ id: $.props.id, check }))
						.run(HtmlCommand.focus(CheckRow.at(check), () => Component.noop))
				: $.model,
	},
	view: (h, model) => {
		const p = h.props
		const state = stateWords[p.state]
		const titleId = `pr-${p.id}-title`
		const checks = [...(p.checks ?? [])].sort((a, b) => checkOrder[a.status] - checkOrder[b.status])
		const waitingOn = pendingOf(p.outcome)
		const blockers = mergeBlockers(p)
		const showMerge = live(p) && (p.can.includes("merge") || p.mergeable !== undefined || p.requiredApprovals !== undefined)
		const summary = checks.length === 0 ? undefined : checksSummary(checks, h)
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
						h.circle.attrs({ cx: "4", cy: "3.5", r: "1.8", fill: "none", stroke: "currentColor", "stroke-width": "1.4", ...sx(iconStroke.w140) }),
						h.circle.attrs({ cx: "4", cy: "12.5", r: "1.8", fill: "none", stroke: "currentColor", "stroke-width": "1.4", ...sx(iconStroke.w140) }),
						h.circle.attrs({ cx: "12", cy: "12.5", r: "1.8", fill: "none", stroke: "currentColor", "stroke-width": "1.4", ...sx(iconStroke.w140) }),
						h.path.attrs({ d: "M4 5.3v5.4M12 10.7V6.5a2 2 0 0 0-2-2H7.5", fill: "none", stroke: "currentColor", "stroke-width": "1.4", ...sx(iconStroke.w140) }),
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
							p.head !== undefined && p.base !== undefined && h.span.attrs({ role: "img", "aria-label": t(h, "pullRequest.into") }).children(" → "),
							p.base !== undefined && h.code.attrs(sx(styles.branch)).children(p.base),
						),
				),
				StatusBadge(h, { tone: state.tone, label: t(h, state.label) }),
			),
			(p.state === "refused" || p.state === "closed" || p.state === "merged") &&
				p.reason !== undefined &&
				Callout(h, { tone: p.state === "refused" ? "danger" : "neutral" }, p.reason),
			(p.diff !== undefined || p.review !== undefined) &&
				h.ul.attrs(sx(styles.facts)).children(
					p.diff !== undefined &&
						h.li.attrs(sx(styles.fact)).children(
							h.span.attrs({ role: "img", "aria-label": t(h, "pullRequest.formatcountAdded", { formatCount: countLabel(h, p.diff.additions, "line") }), ...sx(styles.add) }).children(`+${formatNumber(p.diff.additions)}`),
							h.span.attrs({ role: "img", "aria-label": t(h, "pullRequest.formatcountRemoved", { formatCount: countLabel(h, p.diff.deletions, "line") }), ...sx(styles.del) }).children(`−${formatNumber(p.diff.deletions)}`),
							t(h, "pullRequest.inFormatcount", { formatCount: countLabel(h, p.diff.files, "file") }),
						),
					p.review !== undefined &&
						h.li
							.attrs(sx(styles.fact))
							.children(StatusBadge(h, { tone: reviewTone[p.review.state], label: p.review.text ?? reviewWords[p.review.state] })),
				),
			(p.reviewers ?? []).length > 0 &&
				h.ul.attrs({ "aria-label": t(h, "pullRequest.reviewers"), ...sx(styles.reviewers) }).children(
					...(p.reviewers ?? []).map((r) =>
						h.li
							.key(r.name)
							.attrs(sx(styles.reviewer))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.avatar) }).children(initials(r.name)),
								h.span.attrs(sx(styles.reviewerName)).children(r.name),
								r.required && h.span.attrs(sx(styles.required)).children(t(h, "pullRequest.required")),
								StatusBadge(h, { tone: reviewerTone[r.state], label: reviewerWords[r.state] }),
							),
					),
				),
			summary !== undefined &&
				// open by default while something failed: that's what the reader came for
				// open while something failed, and after a re-run here, so the run's progress stays in view
				h.details.attrs({ open: summary.tone === "danger" || model.reran ? "" : undefined, ...sx(styles.checks) }).children(
					h.summary.attrs(sx(styles.summary)).children(StatusBadge(h, { tone: summary.tone, label: summary.text }), t(h, "pullRequest.checks")),
					h.ul.attrs(sx(styles.checkList)).children(
						...checks.map((c) =>
							h.li
								.key(c.name)
								.ref(CheckRow.at(c.name))
								.attrs({ tabindex: "-1", ...sx(styles.check) })
								.children(
									// one width for every status, so the names line up
									h.span.attrs(sx(styles.checkStatus)).children(StatusBadge(h, { tone: checkTone[c.status], label: checkWords[c.status] })),
									h.span.attrs(sx(styles.checkName)).children(
										c.href === undefined ? c.name : h.a.attrs({ href: c.href, ...sx(styles.checkLink) }).children(c.name),
										c.description !== undefined && h.span.attrs(sx(styles.checkDesc)).children(c.description),
									),
									h.span.attrs(sx(styles.checkMeta)).children(
										c.required && h.span.attrs(sx(styles.required)).children(t(h, "pullRequest.required")),
										c.status === "failed" &&
											p.can.includes("rerun") &&
											live(p) &&
											Button(h, { size: "sm", emphasis: "ghost" })
												.attrs({ "aria-label": t(h, "pullRequest.reRunName", { name: c.name }) })
												.disabled(!canRerun(p, c.name))
												.on("click", PullRequestCardMessage.ClickedRerun({ check: c.name }))
												.children(waitingOn === `rerun:${c.name}` ? t(h, "pullRequest.reRunning") : t(h, "pullRequest.reRun")),
									),
								),
						),
					),
				),
			showMerge &&
				h.section
					.attrs({ "aria-label": t(h, "pullRequest.merge"), ...sx(styles.merge, blockers.length === 0 && styles.mergeReady) })
					.children(
						h.div.attrs(sx(styles.mergeHead)).children(
							h.p
								.attrs({ role: "status", ...sx(styles.mergeTitle) })
								.children(
									waitingOn === "merge" ? t(h, "pullRequest.merging") : (blockers.length === 0 ? t(h, "pullRequest.readyToMerge") : (blockers.length === 1 ? t(h, "pullRequest.thingBlocksMerging") : t(h, "pullRequest.lengthThingsBlockMerging", { length: blockers.length }))),
								),
							p.can.includes("merge") &&
								p.state === "open" &&
								Button(h, { size: "sm", tone: blockers.length === 0 ? "success" : "neutral" })
									.disabled(!canMerge(p))
									.on("click", PullRequestCardMessage.ClickedMerge())
									.children(ButtonLabel(h, waitingOn === "merge", (p.mergeLabel ?? t(h, "pullRequest.merge")), t(h, "pullRequest.merging"))),
						),
						blockers.length > 0 &&
							h.ul.attrs(sx(styles.blockers)).children(
								...blockers.map((b) =>
									h.li
										.key(b.text)
										.attrs(sx(styles.blocker))
										.children(
											h.span.attrs({
												"aria-hidden": "true",
												...sx(styles.dot, b.tone === "danger" ? styles.dotDanger : b.tone === "warning" ? styles.dotWarning : styles.dotInfo),
											}),
											b.text,
										),
								),
							),
					),
			p.note !== undefined && h.p.attrs(sx(styles.sub)).children(p.note),
			refusalOf(p.outcome) !== null && Callout(h, { tone: "danger" }, refusalOf(p.outcome) ?? ""),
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
							.children(ButtonLabel(h, waitingOn === "review", (p.reviewLabel ?? t(h, "pullRequest.requestReview")), t(h, "pullRequest.requesting"))),
				),
		)
	},
})
