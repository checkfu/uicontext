import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { Layer } from "effect"
import { isIsoDate } from "../../../../dates/DateMath.ts"
import { only } from "../../../../Emit.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { type Release, type Releases, releaseStatus, scheduleOf, scheduleWords, stageOf } from "../../../../domain/Release.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Icon } from "../../../../native/Icon.ts"
import { LargeTitle, pageScroll } from "../../../../native/LargeTitle.ts"
import { Menu } from "../../../../native/Menu.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { pressFeedback, type Theme, themed, themeOf } from "../../../../native/Theme.ts"
import { scheduleTone } from "../../domain/Releases.ts"
import { AiMenu } from "../AiMenu.ts"
import { shortDate } from "../../domain/Workspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListReleases } from "../../queries/Releases.ts"
import { ReleaseLogic, ReleaseMessage, ReleasesLogic, ReleasesMessage } from "../../release.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeRelease } from "../../writes.ts"

// Releases on a phone: each pipeline's releases as rows, open ones first, and New release in a sheet.
// A release's screen moves it between stages, sets its days, adds issues by key and writes its notes.
// What they do is the browser's, from ../../release.ts.

/** How far a release scrolls before its name, beside its version and stage, is under the bar: the bar's title shows from there. */
export const releaseTitlePast = (t: Theme) => t.space.lg + t.type.section.lineHeight

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.lg, padding: t.space.lg, paddingBottom: t.space.xxl },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xs },
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.lg, paddingVertical: t.space.sm, paddingHorizontal: t.space.lg },
	closed: { opacity: 0.7 },
	text: { flex: 1, gap: 2 },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted },
	pressed: { backgroundColor: t.color.hover },
	problem: { ...t.type.meta, color: t.color.danger },
	head: { gap: t.space.sm },
	titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	title: { ...t.type.section, color: t.color.fg },
	version: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	issue: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control + t.space.md, paddingStart: t.space.lg, paddingEnd: t.space.xs },
	key: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	issueLink: { flex: 1, flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control },
	issueTitle: { ...t.type.body, flex: 1, color: t.color.fg },
	add: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm },
	grow: { flex: 1 },
	quiet: { ...t.type.body, color: t.color.muted },
	notes: { ...t.type.body, color: t.color.fg },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
} as const))

const dayValue = (day: string) => (isIsoDate(day) ? day : null)

/** open first by target day (none last), then closed, newest first */
const ordered = (data: Releases, pipeline: string) => {
	const all = data.releases.filter((r) => r.pipeline === pipeline)
	const open = all.filter((r) => releaseStatus(data, r) === "open").sort((a, b) => (a.targetDate || "9999").localeCompare(b.targetDate || "9999"))
	const closed = all.filter((r) => releaseStatus(data, r) !== "open").sort((a, b) => b.closedDay.localeCompare(a.closedDay))
	return [...open, ...closed]
}

// ---- the list ------------------------------------------------------------------------------------

const ReleasesScreenNoDeps = Native.component(ReleasesLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const page = h.props.page
		const { now } = h.props
		const today = now.slice(0, 10)
		if (!AsyncResult.isSuccess(h.queries.releases)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.releases, { label: "Loading releases", fill: true, retry: ReleasesMessage.PressedRetry(), ready: () => null }))
		const data = h.queries.releases.value
		const draft = model.draft
		const row = (r: Release, last: boolean) => {
			const schedule = scheduleOf(data, r, today)
			const meta = [r.version, stageOf(data, r)?.name, r.targetDate === "" ? undefined : shortDate(r.targetDate, now), formatCount(r.issues.length, "issue")].filter(Boolean).join(" · ")
			return h.view.key(r.id).children(
				Pressable(h, { onPress: ReleasesMessage.PressedRelease({ id: r.id }), props: { ...pressFeedback(s.pressed) } })
					.style({ ...s.row, ...(releaseStatus(data, r) === "open" ? {} : s.closed) }).prop("role", "link").prop("testID", `release-${r.id}`)
					.prop("accessibilityLabel", `${r.name}, ${scheduleWords[schedule]}. ${meta}`)
					.children(
						h.view.style(s.text).children(
							h.text.style(s.name).prop("numberOfLines", 1).children(r.name),
							h.text.style(s.meta).prop("numberOfLines", 1).children(meta),
						),
						Badge(h, { label: scheduleWords[schedule], tone: scheduleTone[schedule], size: "sm", dot: true }),
					),
				!last && RowSeparator(h, { inset: theme.space.lg }),
			)
		}
		const pipeline = draft.pipeline ?? data.pipelines[0]?.id ?? ""
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).pipe(pageScroll(h, page)).children(
				LargeTitle(h, page),
				h.view.style(s.content).children(
					Button(h, { label: "New release", icon: Icon(h, "plus", { size: 16, color: theme.color.accentFg }), tone: "accent", onPress: ReleasesMessage.PressedNew({ open: true }), testID: "new-release" }),
					...(data.releases.length === 0
						? [EmptyState(h, { title: "No releases yet", hint: "A release gathers the issues that ship together, with its days and notes." })]
						: data.pipelines.map((p) => {
							const rows = ordered(data, p.id)
							return h.view.key(p.id).style(s.section).children(
								h.text.style(s.heading).prop("role", "heading").children(p.name),
								rows.length === 0 ? h.text.style(s.quiet).children("No releases.") : h.view.style(s.list).children(...rows.map((r, i) => row(r, i === rows.length - 1))),
							)
						})),
				),
			),
			Sheet(h, {
				key: "new",
				open: model.creating,
				title: "New release",
				onOpenChange: (open) => (open ? undefined : ReleasesMessage.PressedNew({ open: false })),
				children: [
					TextField(h, { key: "name", label: "Name", value: draft.name, placeholder: "Web 2.6", onChange: (text) => ReleasesMessage.EditedName({ text }), testID: "release-name" }),
					TextField(h, { key: "version", label: "Version", optional: true, value: draft.version, placeholder: "2.6.0", onChange: (text) => ReleasesMessage.EditedVersion({ text }) }),
					Menu(h, {
						key: "pipeline",
						props: { label: `Pipeline: ${data.pipelines.find((p) => p.id === pipeline)?.name ?? ""}`, title: "Pipeline", entries: [{ _tag: "Radio", group: "pipeline", value: pipeline, options: data.pipelines.map((p) => ({ value: p.id, label: p.name })) }] },
						onEmit: only({ RequestedPickRadio: ({ value }) => ReleasesMessage.PickedPipeline({ pipeline: value }) }),
					}),
					DatePicker(h, { key: "start", props: { label: "Start", value: dayValue(draft.startDate), today }, onEmit: { RequestedChange: ({ value }) => ReleasesMessage.PickedDay({ field: "start", value }) } }),
					DatePicker(h, { key: "target", props: { label: "Target", value: dayValue(draft.targetDate), today }, onEmit: { RequestedChange: ({ value }) => ReleasesMessage.PickedDay({ field: "target", value }) } }),
					model.problem !== null && h.text.key("problem").style(s.problem).prop("role", "alert").children(model.problem),
				],
				footer: [Button(h, { label: "Create release", tone: "accent", busy: model.busy, busyLabel: "Creating…", onPress: ReleasesMessage.PressedCreate(), testID: "create-release" })],
			}),
		)
	},
})

export const ReleasesScreen = ReleasesScreenNoDeps.pipe(Component.provide(Layer.mergeAll(ListReleases.layer, ChangeRelease.layer).pipe(Layer.provide(IssuesLive))))

// ---- one release ---------------------------------------------------------------------------------

const ReleaseScreenNoDeps = Native.component(ReleaseLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { now, id } = h.props
		const today = now.slice(0, 10)
		if (!AsyncResult.isSuccess(h.queries.releases)) return h.view.style(s.screen).children(QueryView(h, h.queries.releases, { label: "Loading the release", fill: true, retry: ReleaseMessage.PressedRetry(), ready: () => null }))
		const data = h.queries.releases.value
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const release = data.releases.find((r) => r.id === id)
		if (release === undefined) return h.view.style(s.screen).children(EmptyState(h, { title: "Release not found", hint: "It may have been removed." }))
		const pipeline = data.pipelines.find((p) => p.id === release.pipeline)
		const open = releaseStatus(data, release) === "open"
		const schedule = scheduleOf(data, release, today)
		const published = release.notes.state === "published"
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, h.props.page)).children(
			h.view.style(s.head).children(
				h.view.style(s.titleRow).children(
					h.text.style(s.title).prop("role", "heading").children(release.name),
					release.version !== "" && h.text.style(s.version).children(release.version),
					Badge(h, { label: scheduleWords[schedule], tone: scheduleTone[schedule], size: "sm", dot: true }),
				),
				Menu(h, {
					key: "stage",
					props: { label: `Stage: ${stageOf(data, release)?.name ?? ""}`, title: "Stage", entries: [{ _tag: "Radio", group: "stage", value: release.stage, options: (pipeline?.stages ?? []).map((st) => ({ value: st.id, label: st.name })) }] },
					onEmit: only({ RequestedPickRadio: ({ value }) => ReleaseMessage.PickedStage({ stage: value }) }),
				}),
				DatePicker(h, { key: "start", props: { label: "Start", value: dayValue(release.startDate), today }, onEmit: { RequestedChange: ({ value }) => ReleaseMessage.PickedDay({ field: "start", value }) } }),
				DatePicker(h, { key: "target", props: { label: "Target", value: dayValue(release.targetDate), today }, onEmit: { RequestedChange: ({ value }) => ReleaseMessage.PickedDay({ field: "target", value }) } }),
				model.problem !== null && h.text.style(s.problem).prop("role", "alert").children(model.problem),
			),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(`Issues · ${formatCount(release.issues.length, "issue")}`),
				release.issues.length === 0
					? h.text.style(s.quiet).children("No issues ship in it yet.")
					: h.view.style(s.list).children(...release.issues.map((key, i) => h.view.key(key).children(
						h.view.style(s.issue).children(
							Pressable(h, { onPress: ReleaseMessage.PressedOpenIssue({ issue: key }), props: { ...pressFeedback(s.pressed) } })
								.style(s.issueLink).prop("role", "link").prop("accessibilityLabel", `${key} ${issues.find((x) => x.id === key)?.title ?? ""}`)
								.children(
									h.text.style(s.key).children(key),
									h.text.style(s.issueTitle).prop("numberOfLines", 1).children(issues.find((x) => x.id === key)?.title ?? key),
								),
							open && Button(h, { label: `Take ${key} out`, iconOnly: true, emphasis: "ghost", size: "sm", icon: Icon(h, "close", { size: 16, color: theme.color.muted }), onPress: ReleaseMessage.PressedDetach({ issue: key }) }),
						),
						i < release.issues.length - 1 && RowSeparator(h, { inset: theme.space.lg }),
					))),
				open && h.view.style(s.add).children(
					h.view.style(s.grow).children(TextField(h, { key: "attach", label: "Add an issue", hideLabel: true, value: model.attach, placeholder: "Add an issue: WEB-12", onChange: (text) => ReleaseMessage.EditedAttach({ text }), onSubmit: ReleaseMessage.PressedAttach(), testID: "release-attach" })),
					Button(h, { label: "Add", onPress: ReleaseMessage.PressedAttach(), testID: "release-attach-add" }),
				),
			),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(published ? "Notes · Published" : release.notes.state === "draft" ? "Notes · Draft" : "Notes"),
				published
					? h.text.style(s.notes).children(release.notes.body)
					: TextField(h, { key: "notes", label: "Release notes", hideLabel: true, multiline: true, value: model.notes ?? release.notes.body, placeholder: "What changed for the people who use it.", onChange: (text) => ReleaseMessage.EditedNotes({ text }), testID: "release-notes" }),
				h.view.style(s.actions).children(
					published
						? Button(h, { label: "Unpublish to edit", onPress: ReleaseMessage.PressedPublish({ published: false }) })
						: [
							Button(h, { label: "Save draft", disabled: model.notes === null, onPress: ReleaseMessage.PressedSaveNotes() }),
							Button(h, { label: "Publish", tone: "accent", onPress: ReleaseMessage.PressedPublish({ published: true }), testID: "release-publish" }),
						],
				),
			),
			AiMenu(h, { key: `ai:${release.id}`, props: { entity: "release", ref: release.id, label: release.name } }),
		)
	},
})

export const ReleaseScreen = ReleaseScreenNoDeps.pipe(Component.provide(Layer.mergeAll(ListReleases.layer, ListIssues.layer, ChangeRelease.layer).pipe(Layer.provide(IssuesLive))))
