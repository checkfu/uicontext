import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Prose } from "../../../../native/Prose.ts"
import { PublicLink } from "../../../../native/PublicLink.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { commentProblem, latestOf, linkUrl, pageText, publishProblem, shareWords, STATUS_WORDS, statusOf, titleOf } from "../../domain/Artifact.ts"
import type { Workspace } from "../../domain/Workspace.ts"
import { ListWorkspaces } from "../../queries/ListWorkspaces.ts"
import { ReloadStudio } from "../../queries/Reload.ts"
import { StudioRoute } from "../../routes.ts"
import { ActOnWorkspace } from "../commands.ts"

// Pages the agents made, on a phone: the list, newest first, and one page to read (its words; the
// page itself opens at its link on a computer), with its link, versions and comments. The same
// service and rules as the browser's /artifacts.

const Act = Schema.Literals(["Publish", "UpdateLink", "Unpublish", "Comment"])

const ArtifactsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedPage: { artifact: Schema.String },
	PickedVersion: { version: Schema.Number },
	EditedComment: { text: Schema.String },
	Requested: { act: Act },
	Settled: { act: Act },
	Failed: { reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	lead: { ...t.type.body, color: t.color.muted, paddingHorizontal: t.space.xl, paddingVertical: t.space.lg },
	page: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	title: { ...t.type.pageTitle, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	notice: { ...t.type.meta, color: t.color.danger },
	article: { paddingTop: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	grouped: { marginHorizontal: -t.space.xl },
	row: { flexDirection: "row", gap: t.space.sm, flexWrap: "wrap" },
} as const))

const push = (route: StudioRoute) => Router.push(StudioRoute, route).pipe(Command.asNoop)

const pagesIn = (workspaces: ReadonlyArray<Workspace>) =>
	workspaces.flatMap((w) => (w.artifacts ?? []).map((a) => ({ w, a }))).sort((x, y) => latestOf(y.a).at.localeCompare(latestOf(x.a).at))

export const ArtifactsScreen = Native.component({
	name: "ArtifactsScreen",
	// `artifact`: `<workspace>/<name>` of the page shown, or null for the list; `page`: the list as a first screen
	props: Schema.Struct({ artifact: Schema.NullOr(Schema.String), now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ shown: Schema.NullOr(Schema.Number), comment: Schema.String, pending: Schema.NullOr(Act), notice: Schema.NullOr(Schema.String) }),
	message: ArtifactsMessage,
	reads: { theme: themeSource },
	queries: { workspaces: { query: ListWorkspaces, args: () => ({}) } },
}).make({
	init: () => ({ shown: null, comment: "", pending: null, notice: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadStudio.make()),
		PressedPage: ($, { artifact }) => $.run(push(StudioRoute.Artifacts({ search: { artifact } }))),
		PickedVersion: ($, { version }) => $.evolve({ shown: version }),
		EditedComment: ($, { text }) => $.evolve({ comment: text, notice: null }),
		Requested: ($, { act }) => {
			const key = $.props.artifact
			if (key === null || $.model.pending !== null) return $.model
			const slash = key.indexOf("/")
			const id = key.slice(0, slash)
			const name = key.slice(slash + 1)
			if (act === "Comment") {
				const problem = commentProblem($.model.comment)
				if (problem !== null) return $.evolve({ notice: problem })
			}
			// 0: the latest version, which the service reads at the time it arrives
			const version = $.model.shown ?? 0
			const action = act === "Comment"
				? { _tag: "Artifact" as const, name, act: { _tag: "Comment" as const, version, body: $.model.comment } }
				: { _tag: "Artifact" as const, name, act: { _tag: act } }
			return $.evolve({ pending: act, notice: null }).run(ActOnWorkspace.make({ id, action }).pipe(Command.match({
				onSuccess: () => ArtifactsMessage.Settled({ act }),
				onFailure: (e) => ArtifactsMessage.Failed({ reason: e._tag === "WorkspaceRefused" ? e.reason : "This workspace no longer exists." }),
			})))
		},
		Settled: ($, { act }) => $.evolve({ pending: null, comment: act === "Comment" ? "" : $.model.comment, notice: act === "Comment" ? "Sent to the agent." : null }),
		Failed: ($, { reason }) => $.evolve({ pending: null, notice: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const list = h.props.artifact === null ? h.props.page : undefined
		if (!AsyncResult.isSuccess(h.queries.workspaces)) return h.view.style(s.screen).children(LargeTitle(h, list), QueryView(h, h.queries.workspaces, { label: "Loading pages", fill: true, retry: ArtifactsMessage.PressedRetry(), ready: () => null }))
		const pages = pagesIn(h.queries.workspaces.value)
		const when = (at: string) => relativeTime(at, h.props.now)

		if (h.props.artifact === null) {
			if (pages.length === 0) return h.view.style(s.screen).children(LargeTitle(h, list), EmptyState(h, { title: "No pages yet", hint: "Ask an agent for a report, a checklist or a prototype page, and it shows here." }))
			return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, list)).children(
				LargeTitle(h, list),
				h.text.style(s.lead).children("Pages your agents made. Only people in the workspace see one until it's published."),
				GroupedSection(h, {
					rows: pages.map(({ w, a }) => GroupedRow(h, {
						key: `${w.id}/${a.name}`,
						label: titleOf(a),
						detail: [STATUS_WORDS[statusOf(a)], `version ${latestOf(a).version}`, w.title].join(" · "),
						value: when(latestOf(a).at),
						onPress: ArtifactsMessage.PressedPage({ artifact: `${w.id}/${a.name}` }),
						testID: `artifact-row-${a.name}`,
					})),
				}),
			)
		}

		const key = h.props.artifact
		const found = pages.find(({ w, a }) => `${w.id}/${a.name}` === key)
		if (found === undefined) return h.view.style(s.screen).children(EmptyState(h, { title: "This page is gone", hint: "Its workspace may have been archived or removed." }))
		const { w, a } = found
		const latest = latestOf(a)
		const shown = a.versions.find((v) => v.version === model.shown) ?? latest
		const status = statusOf(a)
		const canWrite = w.locked === undefined
		const problem = publishProblem(a, canWrite)
		const behind = a.link !== null && a.link.live !== latest.version
		const commenting = model.pending === "Comment"
		return h.scroll.style(s.screen).contentContainerStyle(s.page).prop("keyboardShouldPersistTaps", "handled").pipe(pageScroll(h, h.props.page)).children(
			h.text.style(s.title).prop("role", "heading").children(shown.title),
			h.text.style(s.meta).children(`@${a.name} · ${w.title} · ${STATUS_WORDS[status]}`),
			h.text.style(s.meta).children(shareWords(a)),
			problem !== null && status !== "published" && h.text.style(canWrite ? s.notice : s.meta).children(problem),
			PublicLink(h, {
				key: `link-${key}`,
				props: {
					id: key,
					title: "Read-only link",
					url: a.link === null ? null : linkUrl(a.link.id),
					scope: `Anyone with the link reads version ${a.link?.live ?? latest.version} and can change nothing.`,
					can: problem === null || status === "published" ? ["share"] : [],
					pending: model.pending === "Publish" ? "make" : model.pending === "Unpublish" ? "stop" : null,
				},
				onEmit: only({
					RequestedLink: () => ArtifactsMessage.Requested({ act: "Publish" }),
					RequestedStop: () => ArtifactsMessage.Requested({ act: "Unpublish" }),
				}),
			}),
			behind && canWrite && !latest.flagged && Button(h, {
				label: `Show version ${latest.version} at the link`, size: "sm", emphasis: "outline", busy: model.pending === "UpdateLink",
				disabled: model.pending !== null, onPress: ArtifactsMessage.Requested({ act: "UpdateLink" }), testID: "artifact-update-link",
			}),
			h.view.style(s.grouped).children(GroupedSection(h, {
				title: `Versions · ${a.versions.length}`,
				rows: [...a.versions].reverse().map((v) => GroupedRow(h, {
					key: `v${v.version}`,
					label: `Version ${v.version}`,
					detail: [a.link?.live === v.version ? "Live at the link" : null, v.flagged ? "Secret found" : null, v.version === shown.version ? "Showing" : null].filter((x) => x !== null).join(" · ") || undefined,
					value: when(v.at),
					onPress: ArtifactsMessage.PickedVersion({ version: v.version }),
					role: "button",
					testID: `artifact-version-${v.version}`,
				})),
			})),
			h.view.style(s.article).children(Prose(h, { key: `body-${key}-${shown.version}`, props: { text: pageText(shown.html) } })),
			h.view.style(s.grouped).children(GroupedSection(h, {
				title: a.comments.length === 0 ? "Comments" : `Comments · ${formatCount(a.comments.length, "comment")}`,
				...(a.comments.length === 0 ? { note: "No comments yet. Say what to change; the agent reads it and revises." } : {}),
				rows: a.comments.map((c) => GroupedRow(h, {
					key: c.id,
					label: c.body,
					detail: `${c.author} on version ${c.version} · ${when(c.at)} · ${c.relay === "sent" ? "the agent has it" : "sending…"}`,
				})),
			})),
			TextField(h, {
				label: "Your comment", hideLabel: true, multiline: true, value: model.comment, placeholder: `What should change in version ${shown.version}?`,
				onChange: (text) => ArtifactsMessage.EditedComment({ text }), disabled: commenting, testID: "artifact-comment",
			}),
			h.view.style(s.row).children(Button(h, {
				label: "Send to the agent", size: "sm", busy: commenting, busyLabel: "Sending…", disabled: model.pending !== null && !commenting,
				onPress: ArtifactsMessage.Requested({ act: "Comment" }), testID: "artifact-send-comment",
			})),
			model.notice !== null && h.text.style(s.meta).prop("accessibilityLiveRegion", "polite").children(model.notice),
		)
	},
})
