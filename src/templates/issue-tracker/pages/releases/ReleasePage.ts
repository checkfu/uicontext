import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { Badge } from "../../../../Badge.ts"
import { Button } from "../../../../Button.ts"
import { DatePicker } from "../../../../DatePicker.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { releaseStatus, scheduleOf, scheduleWords } from "../../../../domain/Release.ts"
import { FormField, Input, Select, Textarea } from "../../../../FormControls.ts"
import { localeOf } from "../../../../Locale.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { AiMenu } from "../../components/AiMenu.ts"
import { FavoriteStar } from "../../components/FavoriteStar.ts"
import { scheduleTone } from "../../domain/Releases.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListReleases } from "../../queries/Releases.ts"
import { ReleaseLogic, ReleaseMessage } from "../../release.ts"
import { IssueTrackerRoute, issueHref, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeRelease } from "../../writes.ts"
import { dayValue } from "./ReleasesPage.ts"

// `/releases/:id`: one release. Its stage and days change in place; issues are added by key and
// taken out; the notes are saved as a draft, then published. A closed release keeps its issues.

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 880, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start", gap: space.xl },
	head: { display: "grid", gap: space.sm },
	titleRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, color: color.fg, overflowWrap: "anywhere" },
	version: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	fields: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [narrow]: "minmax(0, 1fr)" }, gap: space.md },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	section: { display: "grid", gap: space.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	issue: { display: "flex", alignItems: "center", gap: space.sm, minHeight: `calc(${density.row} + 8px)`, paddingInlineStart: space.md, paddingInlineEnd: space.xs, borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	key: { flexShrink: 0, fontSize: font.sm, color: color.faint, fontVariantNumeric: "tabular-nums" },
	issueLink: { flexGrow: 1, minWidth: 0, fontSize: font.sm, color: color.fg, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textUnderlineOffset: 3, ":hover": { textDecoration: { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	add: { display: "flex", gap: space.sm, alignItems: "center" },
	grow: { flexGrow: 1, minWidth: 0, maxWidth: 280 },
	quiet: { margin: 0, fontSize: font.sm, color: color.muted },
	notes: { margin: 0, fontSize: font.base, color: color.fg, whiteSpace: "pre-wrap", lineHeight: 1.6 },
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "center" },
})

const ReleasePageNoDeps = Html.component(ReleaseLogic).make({
	view: (h, model) => {
		const { now, id } = h.props
		const today = now.slice(0, 10)
		const locale = localeOf(h, undefined) ?? "en-US"
		const data = AsyncResult.getOrElse(h.queries.releases, () => ({ pipelines: [], releases: [] }))
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const release = data.releases.find((r) => r.id === id)
		const page = () => {
			if (release === undefined) return EmptyState(h, { headingLevel: 2, title: "Release not found", hint: "It may have been removed.", actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Releases()) }).children("Go to releases")] })
			const pipeline = data.pipelines.find((p) => p.id === release.pipeline)
			const open = releaseStatus(data, release) === "open"
			const schedule = scheduleOf(data, release, today)
			const notes = model.notes ?? release.notes.body
			const day = (field: "start" | "target", label: string) => FormField(h, { id: `release-${field}`, label }, (attrs) => DatePicker(h, {
				key: field,
				props: { label, hideLabel: true, id: attrs.id, today, locale, value: dayValue(field === "start" ? release.startDate : release.targetDate) },
				onEmit: { RequestedChange: ({ value }) => ReleaseMessage.PickedDay({ field, value }) },
			}))
			return h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.head)).children(
					h.div.attrs(sx(styles.titleRow)).children(
						h.h1.attrs(sx(styles.title)).children(release.name),
						release.version !== "" && h.span.attrs(sx(styles.version)).children(release.version),
						Badge(h, { tone: scheduleTone[schedule], size: "sm", dot: true }).children(scheduleWords[schedule]),
					),
					h.div.attrs(sx(styles.fields)).children(
						FormField(h, { id: "release-stage", label: "Stage" }, (attrs) => Select(h).attrs(attrs).on("change", ({ value }) => ReleaseMessage.PickedStage({ stage: value })).children(
							...(pipeline?.stages ?? []).map((s) => h.option.key(s.id).attrs({ value: s.id, selected: s.id === release.stage ? "" : undefined }).children(s.name)),
						)),
						day("start", "Start"),
						day("target", "Target"),
					),
					h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(model.problem),
				),
				h.section.attrs({ "aria-labelledby": "release-issues", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "release-issues", ...sx(styles.heading) }).children(`Issues · ${formatCount(release.issues.length, "issue")}`),
					release.issues.length === 0
						? h.p.attrs(sx(styles.quiet)).children("No issues ship in it yet.")
						: h.ul.attrs({ "aria-label": `Issues in ${release.name}`, ...sx(styles.list) }).children(...release.issues.map((key) => {
							const issue = issues.find((i) => i.id === key)
							return h.li.key(key).attrs(sx(styles.issue)).children(
								h.span.attrs(sx(styles.key)).children(key),
								h.a.attrs({ href: issueHref(key), ...sx(styles.issueLink) }).children(issue?.title ?? key),
								open && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button", "aria-label": `Take ${key} out of ${release.name}` }).on("click", ReleaseMessage.PressedDetach({ issue: key })).children("Remove"),
							)
						})),
					open && h.form.attrs({ "aria-label": "Add an issue", ...sx(styles.add) }).on("submit", ReleaseMessage.PressedAttach(), { preventDefault: true }).children(
						h.div.attrs(sx(styles.grow)).children(Input(h, { size: "sm" }).attrs({ "aria-label": "Issue key", placeholder: "Add an issue: WEB-12", autocomplete: "off" }).value(model.attach).on("input", ({ value }) => ReleaseMessage.EditedAttach({ text: value }))),
						Button(h, { size: "sm", type: "submit" }).children("Add"),
					),
				),
				h.section.attrs({ "aria-labelledby": "release-notes", ...sx(styles.section) }).children(
					h.h2.attrs({ id: "release-notes", ...sx(styles.heading) }).children(release.notes.state === "published" ? "Notes · Published" : release.notes.state === "draft" ? "Notes · Draft" : "Notes"),
					release.notes.state === "published"
						? [
							h.p.attrs(sx(styles.notes)).children(release.notes.body),
							h.div.attrs(sx(styles.actions)).children(Button(h, { size: "sm" }).attrs({ type: "button" }).on("click", ReleaseMessage.PressedPublish({ published: false })).children("Unpublish to edit")),
						]
						: [
							Textarea(h).attrs({ "aria-label": "Release notes", rows: "5", placeholder: "What changed for the people who use it." }).value(notes).on("input", ({ value }) => ReleaseMessage.EditedNotes({ text: value })),
							h.div.attrs(sx(styles.actions)).children(
								Button(h, { size: "sm" }).attrs({ type: "button", "aria-disabled": model.notes === null ? "true" : undefined }).on("click", ReleaseMessage.PressedSaveNotes()).children("Save draft"),
								Button(h, { size: "sm", tone: "primary" }).attrs({ type: "button" }).on("click", ReleaseMessage.PressedPublish({ published: true })).children("Publish"),
							),
						],
				),
				AiMenu(h, { key: `ai:${release.id}`, props: { entity: "release", ref: release.id, label: release.name } }),
			)
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, {
				heading: false, sidebarId: SIDEBAR, trail: [{ label: "Releases", href: IssueTrackerRoute.print(IssueTrackerRoute.Releases()) }, { label: release?.name ?? "Release" }],
				actions: release === undefined ? [] : [FavoriteStar(h, { key: `favorite:${release.id}`, props: { kind: "release", target: release.id, label: release.name } })],
			}),
			h.div.attrs(sx(frame.scroll)).children(QueryView(h, h.queries.releases, {
				label: "Loading the release",
				loading: () => h.div.attrs(sx(styles.body)).children(SkeletonList(h, { label: "Loading the release", shape: "rows", count: 4 })),
				copy: { Unreachable: "Couldn’t load the release." },
				retry: ReleaseMessage.PressedRetry(),
				ready: page,
			})),
		)
	},
})

export const ReleasePage = ReleasePageNoDeps.pipe(Component.provide(Layer.mergeAll(ListReleases.layer, ListIssues.layer, ChangeRelease.layer).pipe(Layer.provide(IssuesLive))))
