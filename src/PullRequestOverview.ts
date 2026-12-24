import type { View } from "effect/ui"
import { only } from "./Emit.ts"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "./Avatar.ts"
import { buttonStyle } from "./Button.ts"
import { DiffStat } from "./DiffStat.ts"
import { iconPaths } from "./icons/paths.ts"
import { Menu } from "./Menu.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeOf } from "./Locale.ts"
import { pullRequestOverviewLabels } from "./locale/en/pullRequestOverview.ts"
import { countLabel } from "./locale/labels.ts"
import { Progress } from "./Progress.ts"
import {
	checksProgress, issueActions, issueEntries, type LinkedIssue, type OverviewReviewer, type PullRequestOverviewData, REVIEWER_TONES, reviewerGroups, STATE_TONES,
} from "./PullRequestOverview.core.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, family, font, leading, space, stroke, tracking, weight } from "./tokens.stylex.ts"

export {
	type BranchSync, checksProgress, issueActions, type LinkedIssue, type OverviewReviewer, type PullRequestOverviewData, reviewerGroups,
} from "./PullRequestOverview.core.ts"

const { t } = labels(pullRequestOverviewLabels)

// Pull Request Overview: the top of a pull request's review page. Its title and number, who opened
// it and which branch goes into which, the size of the change, and a bar for the issue it closes
// (none yet: write one or link one). Under it, three facts: where it stands, who reviews it (people
// and agents apart, each with their answer), and what stands between it and a merge (the checks'
// progress, and whether the branch merges cleanly). The pull request is the app's; Link, Write and
// Unlink send the app's messages.
//
//   PullRequestOverview(h, { pullRequest, actions: [editButton],
//     issues, onLinkIssue: (key) => Msg.PickedIssue({ key }), onWriteIssue: Msg.ClickedWriteIssue(), onUnlinkIssue: Msg.ClickedUnlink() })

export interface PullRequestOverviewOptions<M> {
	readonly key?: string | undefined
	readonly pullRequest: PullRequestOverviewData
	/** the title's heading level; 2 by default */
	readonly headingLevel?: 1 | 2 | 3 | undefined
	/** buttons at the title's end: Edit, a link to the code host */
	readonly actions?: View.Input<M> | undefined
	/** with no linked issue: link the one picked from `issues` */
	readonly onLinkIssue?: ((key: string) => M) | undefined
	/** the issues Link issue offers, in a menu that searches them */
	readonly issues?: ReadonlyArray<LinkedIssue> | undefined
	/** with no linked issue: have one written from the change */
	readonly onWriteIssue?: M | undefined
	/** take the linked issue off */
	readonly onUnlinkIssue?: M | undefined
}

const styles = stylex.create({
	// a size container takes no width from its content, so it fills the space it's given
	root: { containerType: "inline-size", inlineSize: "100%", display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0, color: color.fg },
	head: { display: "flex", alignItems: "flex-start", gap: space.md },
	headText: { display: "flex", flexDirection: "column", gap: space.xs, flexGrow: 1, minWidth: 0 },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, lineHeight: leading.title, letterSpacing: tracking.title, overflowWrap: "anywhere" },
	number: { color: color.faint, fontWeight: weight.regular, fontVariantNumeric: "tabular-nums" },
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
	byline: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, margin: 0, fontSize: font.sm, color: color.muted },
	branch: { paddingInline: space.sm, borderRadius: corner.tag, backgroundColor: color.selected, fontFamily: family.mono, fontVariantLigatures: "none", fontSize: font.xs, color: color.fg, overflowWrap: "anywhere" },
	issue: {
		display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm, minBlockSize: density.field, paddingInline: space.md, paddingBlock: space.xxs,
		borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, fontSize: font.sm,
	},
	issueIcon: { flexShrink: 0, color: color.faint },
	issueNone: { color: color.muted, flexGrow: 1 },
	issueLabel: { color: color.muted },
	issueKey: { fontFamily: family.mono, fontVariantLigatures: "none", fontSize: font.xs, color: color.muted, flexShrink: 0 },
	issueTitle: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg },
	issueLink: { color: "inherit", textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, textUnderlineOffset: 2 },
	facts: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 36rem)": "repeat(3, minmax(0, 1fr))" }, gap: space.lg, margin: 0 },
	fact: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	term: { fontSize: font.meta, fontWeight: weight.medium, color: color.faint },
	detail: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.sm, margin: 0, minWidth: 0 },
	group: { display: "flex", flexDirection: "column", gap: space.xxs, alignSelf: "stretch" },
	groupName: { fontSize: font.meta, color: color.muted },
	people: { display: "flex", flexDirection: "column", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	person: { display: "flex", alignItems: "center", gap: space.sm, minBlockSize: density.chip, fontSize: font.sm, minWidth: 0 },
	personName: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	nobody: { fontSize: font.sm, color: color.faint },
	line: { display: "flex", alignItems: "center", justifyContent: "space-between", alignSelf: "stretch", gap: space.sm, fontSize: font.sm },
	lineName: { color: color.muted },
	success: { color: color.success },
	danger: { color: color.danger },
	warning: { color: color.warning },
	muted: { color: color.muted },
})

const glyph = <M>(h: Html.H<M>, d: string, style: stylex.StyleXStyles) =>
	h.svg.attrs({ viewBox: "0 0 24 24", width: "16", height: "16", fill: "none", "aria-hidden": "true", ...sx(style) }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w175) }),
	)

const reviewerList = <M>(h: Html.H<M>, list: ReadonlyArray<OverviewReviewer>, agent: boolean) =>
	list.length === 0
		? h.span.attrs(sx(styles.nobody)).children(t(h, "pullRequestOverview.nobody"))
		: h.ul.attrs(sx(styles.people)).children(list.map((r) => h.li.key(r.name).attrs(sx(styles.person)).children(
			Avatar(h, { id: r.name, name: r.name, size: "xs", decorative: true, ...(agent ? { agent: true } : {}) }),
			h.span.attrs(sx(styles.personName)).children(r.name),
			StatusBadge(h, { tone: REVIEWER_TONES[r.state], label: t(h, `pullRequestOverview.${r.state}`) }),
		)))

export const PullRequestOverview = <M>(h: Html.H<M>, o: PullRequestOverviewOptions<M>) => {
	const pr = o.pullRequest
	const locale = localeOf(h, undefined)
	const { people, agents } = reviewerGroups(pr.reviewers)
	const progress = checksProgress(pr.checks)
	const actions = issueActions(pr.issue, { link: o.onLinkIssue !== undefined && (o.issues ?? []).length > 0, write: o.onWriteIssue !== undefined, unlink: o.onUnlinkIssue !== undefined })
	const button = (label: string, message: M | undefined, aria?: string) =>
		message !== undefined && h.button.key(label).attrs({ type: "button", ...(aria === undefined ? {} : { "aria-label": aria }), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", message).children(label)
	const linkMenu = (link: (key: string) => M) => Menu(h, {
		key: "link-issue",
		props: { label: t(h, "pullRequestOverview.linkIssue"), emphasis: "ghost", size: "sm", align: "end", entries: issueEntries(o.issues ?? []), search: { placeholder: t(h, "pullRequestOverview.findIssue"), empty: t(h, "pullRequestOverview.noIssues") } },
		onEmit: only({ RequestedPick: ({ value }) => link(value) }),
	})
	const sync = pr.sync
	const syncWords = sync === undefined ? null
		: sync.state === "clean" ? { text: t(h, "pullRequestOverview.clean"), style: styles.success }
		: sync.state === "checking" ? { text: t(h, "pullRequestOverview.checking"), style: styles.muted }
		: sync.state === "conflicts" ? { text: t(h, "pullRequestOverview.conflicts", { files: countLabel(h, sync.files, "file") }), style: styles.danger }
		: { text: t(h, "pullRequestOverview.behind", { commits: countLabel(h, sync.commits, "commit") }), style: styles.warning }
	const checksWord = progress.state === "passed" ? t(h, "pullRequestOverview.checksPassed") : progress.state === "failed" ? t(h, "pullRequestOverview.checksFailed") : t(h, "pullRequestOverview.checksPending")
	const issue = pr.issue
	const root = h.section.attrs({ "aria-label": t(h, "pullRequestOverview.label", { number: pr.number }), ...sx(styles.root) }).children(
		h.header.attrs(sx(styles.head)).children(
			h.div.attrs(sx(styles.headText)).children(
				(o.headingLevel === 1 ? h.h1 : o.headingLevel === 3 ? h.h3 : h.h2).attrs(sx(styles.title)).children(pr.title, " ", pr.href === undefined ? h.span.attrs(sx(styles.number)).children(`#${pr.number.toLocaleString(locale)}`) : h.a.attrs({ href: pr.href, ...sx(styles.number, styles.issueLink) }).children(`#${pr.number.toLocaleString(locale)}`)),
				h.p.attrs(sx(styles.byline)).children(
					h.span.children(pr.author),
					h.code.attrs(sx(styles.branch)).children(pr.base),
					h.span.attrs({ role: "img", "aria-label": t(h, "pullRequestOverview.from") }).children("←"),
					h.code.attrs(sx(styles.branch)).children(pr.head),
					pr.additions !== undefined && pr.deletions !== undefined && DiffStat(h, { additions: pr.additions, deletions: pr.deletions, ...(locale === undefined ? {} : { locale }) }),
				),
			),
			o.actions !== undefined && h.div.attrs(sx(styles.actions)).children(o.actions),
		),
		issue !== undefined && h.div.attrs(sx(styles.issue)).children(
			glyph(h, iconPaths.target, styles.issueIcon),
			issue === null
				? [h.span.key("none").attrs(sx(styles.issueNone)).children(t(h, "pullRequestOverview.noIssue")),
					actions.includes("write") && button(t(h, "pullRequestOverview.writeIssue"), o.onWriteIssue),
					actions.includes("link") && o.onLinkIssue !== undefined && linkMenu(o.onLinkIssue)]
				: [h.span.key("label").attrs(sx(styles.issueLabel)).children(t(h, "pullRequestOverview.issue")),
					h.span.key("key").attrs(sx(styles.issueKey)).children(issue.key),
					h.span.key("title").attrs({ title: issue.title, ...sx(styles.issueTitle) }).children(issue.href === undefined ? issue.title : h.a.attrs({ href: issue.href, ...sx(styles.issueLink) }).children(issue.title)),
					issue.state === "done" && StatusBadge(h, { tone: "success", label: t(h, "pullRequestOverview.issueDone") }),
					issue.state === "closed" && StatusBadge(h, { tone: "neutral", label: t(h, "pullRequestOverview.issueClosed") }),
					actions.includes("unlink") && o.onUnlinkIssue !== undefined && h.button.key("unlink").attrs({ type: "button", "aria-label": t(h, "pullRequestOverview.unlinkIssue", { key: issue.key }), title: t(h, "pullRequestOverview.unlinkIssue", { key: issue.key }), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
						.on("click", o.onUnlinkIssue).children(glyph(h, iconPaths.close, styles.muted))],
		),
		h.dl.attrs(sx(styles.facts)).children(
			h.div.attrs(sx(styles.fact)).children(
				h.dt.attrs(sx(styles.term)).children(t(h, "pullRequestOverview.status")),
				h.dd.attrs(sx(styles.detail)).children(StatusBadge(h, { tone: STATE_TONES[pr.state], label: t(h, `pullRequestOverview.${pr.state}`) })),
			),
			h.div.attrs(sx(styles.fact)).children(
				h.dt.attrs(sx(styles.term)).children(t(h, "pullRequestOverview.reviewers")),
				h.dd.attrs(sx(styles.detail)).children(
					h.div.attrs(sx(styles.group)).children(h.span.attrs(sx(styles.groupName)).children(t(h, "pullRequestOverview.people")), reviewerList(h, people, false)),
					h.div.attrs(sx(styles.group)).children(h.span.attrs(sx(styles.groupName)).children(t(h, "pullRequestOverview.agents")), reviewerList(h, agents, true)),
				),
			),
			h.div.attrs(sx(styles.fact)).children(
				h.dt.attrs(sx(styles.term)).children(t(h, "pullRequestOverview.changesHeading")),
				h.dd.attrs(sx(styles.detail)).children(
					progress.total === 0
						? h.span.attrs(sx(styles.nobody)).children(t(h, "pullRequestOverview.noChecks"))
						: h.div.attrs(sx(styles.group)).children(
							h.div.attrs(sx(styles.line)).children(
								h.span.attrs(sx(styles.lineName)).children(t(h, "pullRequestOverview.checks")),
								h.span.attrs(sx(progress.state === "passed" ? styles.success : progress.state === "failed" ? styles.danger : styles.muted)).children(checksWord),
							),
							Progress(h, {
								key: "checks", value: progress.done, max: progress.total, size: "sm", hideLabel: true,
								label: t(h, "pullRequestOverview.checks"),
								valueText: t(h, "pullRequestOverview.checksOf", { done: progress.done.toLocaleString(locale), total: progress.total.toLocaleString(locale) }),
								tone: progress.state === "failed" ? "danger" : progress.state === "passed" ? "success" : "info",
							}),
						),
					syncWords !== null && h.div.attrs(sx(styles.line)).children(
						h.span.attrs(sx(styles.lineName)).children(t(h, "pullRequestOverview.branch")),
						h.span.attrs(sx(syncWords.style)).children(syncWords.text),
					),
				),
			),
		),
	)
	return o.key === undefined ? root : root.key(o.key)
}
