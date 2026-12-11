import type * as Native from "@effect/ui-native/Native"
import { only } from "../Emit.ts"
import { formatNumber } from "../domain/Format.ts"
import { iconPaths } from "../icons/paths.ts"
import { countLabel, labels } from "../locale/labels.ts"
import { pullRequestOverviewLabels } from "../locale/en/pullRequestOverview.ts"
import {
	checksProgress, issueActions, issueEntries, type LinkedIssue, type OverviewReviewer, type PullRequestOverviewData, REVIEWER_TONES, reviewerGroups, STATE_TONES,
} from "../PullRequestOverview.core.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { DiffStat } from "./DiffStat.ts"
import { Menu } from "./Menu.ts"
import { PathIcon } from "./Icon.ts"
import { Progress } from "./Progress.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { TextLink } from "./TextLink.ts"
import { themed, themeOf } from "./Theme.ts"

export {
	type BranchSync, checksProgress, issueActions, type LinkedIssue, type OverviewReviewer, type PullRequestOverviewData, reviewerGroups,
} from "../PullRequestOverview.core.ts"

const { t } = labels(pullRequestOverviewLabels)

// Pull Request Overview on a phone, as in the browser's PullRequestOverview.ts: the title and number,
// who opened it and which branch goes into which, the size of the change, the issue it closes (or
// Write one / Link issue), then where it stands, who reviews it (people and agents apart) and what
// stands between it and a merge. The facts stack in grouped sections, one under another.
//
//   PullRequestOverview(h, { pullRequest, issues, onLinkIssue: (key) => Msg.PickedIssue({ key }), onWriteIssue: Msg.PressedWriteIssue() })

export interface PullRequestOverviewOptions<M, R = never> {
	readonly key?: string | undefined
	readonly pullRequest: PullRequestOverviewData
	/** 1 draws the title at a screen title's size; 2 by default */
	readonly headingLevel?: 1 | 2 | 3 | undefined
	/** buttons at the title's end */
	readonly actions?: Native.NoTextInput<M, R> | undefined
	readonly onLinkIssue?: ((key: string) => M) | undefined
	/** the issues Link issue offers, in a menu that searches them */
	readonly issues?: ReadonlyArray<LinkedIssue> | undefined
	readonly onWriteIssue?: M | undefined
	readonly onUnlinkIssue?: M | undefined
	/** opens a link: the pull request on its host, or the linked issue; without it they're plain text */
	readonly onOpenLink?: ((url: string) => M) | undefined
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	head: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	headText: { flex: 1, minWidth: 0, gap: t.space.xs },
	title: { ...t.type.section, color: t.color.fg },
	titleLarge: { ...t.type.pageTitle, color: t.color.fg },
	number: { color: t.color.faint, fontWeight: t.weight.regular },
	byline: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	branches: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minWidth: 0 },
	headBranch: { flexShrink: 1 },
	meta: { ...t.type.meta, color: t.color.muted },
	branch: { ...t.type.code, fontSize: t.type.meta.fontSize, color: t.color.fg, backgroundColor: t.color.selected, borderRadius: t.corner.tag, paddingHorizontal: t.space.xs, overflow: "hidden" },
	issue: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm, minHeight: t.density.field, paddingHorizontal: t.space.md, paddingVertical: t.space.xxs, borderRadius: t.corner.control, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line },
	issueNone: { ...t.type.meta, color: t.color.muted, flex: 1 },
	issueKey: { ...t.type.code, fontSize: t.type.meta.fontSize, color: t.color.muted },
	issueTitle: { ...t.type.meta, color: t.color.fg, flex: 1, minWidth: 0 },
	link: { color: t.color.accent },
	section: { gap: t.space.sm },
	term: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.faint },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	group: { gap: t.space.xs },
	groupName: { ...t.type.meta, color: t.color.muted },
	person: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.chip },
	personName: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	nobody: { ...t.type.meta, color: t.color.faint },
	line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm },
	lineName: { ...t.type.body, color: t.color.muted },
} as const))

export const PullRequestOverview = <M, R = never>(h: Native.H<M>, o: PullRequestOverviewOptions<M, R>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const pr = o.pullRequest
	const { people, agents } = reviewerGroups(pr.reviewers)
	const progress = checksProgress(pr.checks)
	const actions = issueActions(pr.issue, { link: o.onLinkIssue !== undefined && (o.issues ?? []).length > 0, write: o.onWriteIssue !== undefined, unlink: o.onUnlinkIssue !== undefined })
	const linkMenu = (link: (key: string) => M) => Menu(h, {
		key: "link-issue",
		props: { label: t(h, "pullRequestOverview.linkIssue"), emphasis: "ghost", size: "sm", entries: issueEntries(o.issues ?? []), search: { placeholder: t(h, "pullRequestOverview.findIssue"), empty: t(h, "pullRequestOverview.noIssues") } },
		onEmit: only({ RequestedPick: ({ value }) => link(value) }),
	})
	const sync = pr.sync
	const syncWords = sync === undefined ? null
		: sync.state === "clean" ? { text: t(h, "pullRequestOverview.clean"), color: theme.color.success }
		: sync.state === "checking" ? { text: t(h, "pullRequestOverview.checking"), color: theme.color.muted }
		: sync.state === "conflicts" ? { text: t(h, "pullRequestOverview.conflicts", { files: countLabel(h, sync.files, "file") }), color: theme.color.danger }
		: { text: t(h, "pullRequestOverview.behind", { commits: countLabel(h, sync.commits, "commit") }), color: theme.color.warning }
	const checksWord = progress.state === "passed" ? t(h, "pullRequestOverview.checksPassed") : progress.state === "failed" ? t(h, "pullRequestOverview.checksFailed") : t(h, "pullRequestOverview.checksPending")
	const checksColor = progress.state === "passed" ? theme.color.success : progress.state === "failed" ? theme.color.danger : theme.color.muted
	const reviewers = (list: ReadonlyArray<OverviewReviewer>, agent: boolean) =>
		list.length === 0
			? h.text.style(s.nobody).children(t(h, "pullRequestOverview.nobody"))
			: h.view.style(s.group).children(...list.map((r) => h.view.key(r.name).style(s.person).prop("accessible", true).prop("accessibilityLabel", `${r.name}, ${t(h, `pullRequestOverview.${r.state}`)}`).children(
				Avatar(h, { id: r.name, name: r.name, size: "xs", decorative: true, ...(agent ? { agent: true } : {}) }),
				h.text.style(s.personName).prop("numberOfLines", 1).children(r.name),
				StatusBadge(h, { tone: REVIEWER_TONES[r.state], label: t(h, `pullRequestOverview.${r.state}`) }),
			)))
	const issue = pr.issue
	const term = (words: string) => h.text.style(s.term).prop("role", "heading").children(words)
	const root = h.view.style(s.root).prop("testID", o.testID).children(
		h.view.style(s.head).children(
			h.view.style(s.headText).children(
				h.text.style(o.headingLevel === 1 ? s.titleLarge : s.title).prop("role", "heading").children(pr.title, " ", pr.href !== undefined && o.onOpenLink !== undefined ? TextLink(h, h.text.style({ ...s.number, ...s.link }).children(`#${formatNumber(pr.number)}`), () => o.onOpenLink!(pr.href!)) : h.text.style(s.number).children(`#${formatNumber(pr.number)}`)),
				h.view.style(s.byline).children(
					StatusBadge(h, { tone: STATE_TONES[pr.state], label: t(h, `pullRequestOverview.${pr.state}`) }),
					h.text.style(s.meta).children(pr.author),
					pr.additions !== undefined && pr.deletions !== undefined && DiffStat(h, { additions: pr.additions, deletions: pr.deletions, size: "sm" }),
				),
				// the branches get a line of their own, so a long head name ends in "…" rather than wrapping the arrow
				h.view.style(s.branches).children(
					h.text.style(s.branch).prop("numberOfLines", 1).children(pr.base),
					h.text.style(s.meta).prop("accessibilityLabel", t(h, "pullRequestOverview.from")).children("←"),
					h.text.style({ ...s.branch, ...s.headBranch }).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(pr.head),
				),
			),
			o.actions,
		),
		issue !== undefined && h.view.style(s.issue).prop("testID", "linked-issue").children(
			PathIcon(h, iconPaths.target, { size: theme.icon.size, color: theme.color.faint }),
			issue === null && h.text.style(s.issueNone).children(t(h, "pullRequestOverview.noIssue")),
			issue === null && actions.includes("write") && o.onWriteIssue !== undefined && Button(h, { label: t(h, "pullRequestOverview.writeIssue"), size: "sm", emphasis: "ghost", onPress: o.onWriteIssue, testID: "write-issue" }),
			issue === null && actions.includes("link") && o.onLinkIssue !== undefined && linkMenu(o.onLinkIssue),
			issue !== null && h.text.style(s.issueKey).children(issue.key),
			issue !== null && (issue.href !== undefined && o.onOpenLink !== undefined
				? TextLink(h, h.text.style({ ...s.issueTitle, ...s.link }).prop("numberOfLines", 1).children(issue.title), () => o.onOpenLink!(issue.href!))
				: h.text.style(s.issueTitle).prop("numberOfLines", 1).children(issue.title)),
			issue?.state === "done" && StatusBadge(h, { tone: "success", label: t(h, "pullRequestOverview.issueDone") }),
			issue?.state === "closed" && StatusBadge(h, { tone: "neutral", label: t(h, "pullRequestOverview.issueClosed") }),
			issue !== null && actions.includes("unlink") && o.onUnlinkIssue !== undefined && Button(h, { label: t(h, "pullRequestOverview.unlinkIssue", { key: issue.key }), iconOnly: true, size: "sm", emphasis: "ghost", icon: PathIcon(h, iconPaths.close, { size: theme.icon.size, color: theme.color.muted }), onPress: o.onUnlinkIssue, testID: "unlink-issue" }),
		),
		h.view.style(s.section).children(term(t(h, "pullRequestOverview.reviewers")), h.view.style(s.card).children(
			h.view.style(s.group).children(h.text.style(s.groupName).children(t(h, "pullRequestOverview.people")), reviewers(people, false)),
			h.view.style(s.group).children(h.text.style(s.groupName).children(t(h, "pullRequestOverview.agents")), reviewers(agents, true)),
		)),
		h.view.style(s.section).children(term(t(h, "pullRequestOverview.changesHeading")), h.view.style(s.card).children(
			progress.total === 0
				? h.text.style(s.nobody).children(t(h, "pullRequestOverview.noChecks"))
				: h.view.style(s.group).children(
					h.view.style(s.line).children(
						h.text.style(s.lineName).children(t(h, "pullRequestOverview.checks")),
						h.text.style({ ...s.lineName, color: checksColor }).children(checksWord),
					),
					Progress(h, {
						value: progress.done, max: progress.total, size: "sm", hideLabel: true, label: t(h, "pullRequestOverview.checks"),
						valueText: t(h, "pullRequestOverview.checksOf", { done: formatNumber(progress.done), total: formatNumber(progress.total) }),
						tone: progress.state === "failed" ? "danger" : progress.state === "passed" ? "success" : "info",
					}),
				),
			syncWords !== null && h.view.style(s.line).children(
				h.text.style(s.lineName).children(t(h, "pullRequestOverview.branch")),
				h.text.style({ ...s.lineName, color: syncWords.color }).children(syncWords.text),
			),
		)),
	)
	return o.key === undefined ? root : root.key(o.key)
}
