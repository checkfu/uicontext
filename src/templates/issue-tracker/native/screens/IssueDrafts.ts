import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { ConfirmDialog } from "../../../../native/Dialog.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { ago } from "../../components/ago.ts"
import { statusGlyph } from "../../domain/Issue.ts"
import { draftHeading, draftPreview } from "../../../../domain/Drafts.ts"
import { DraftList } from "../../../../native/DraftList.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssueDrafts } from "../../queries/IssueDrafts.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { DiscardIssueDrafts } from "../../writes.ts"
import { NewIssue } from "./NewIssue.ts"

// The new issues closed before they were created, on a phone: newest first. A tap reopens one in the
// new-issue sheet; its trash throws it away; Discard all, under the list, throws every one away.

const IssueDraftsMessage = UiSchema.TaggedEnum({
	PressedDraft: { id: Schema.String },
	PressedDiscard: { id: Schema.String },
	PressedDiscardAll: {},
	ConfirmedDiscardAll: {},
	CanceledDiscardAll: {},
	ClosedDraft: {},
	Discarded: {},
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.md, padding: t.space.lg, paddingBottom: t.space.xxl },
	problem: { ...t.type.body, color: t.color.danger },
} as const))

const IssueDraftsScreenNoDeps = Native.component({
	name: "TrackerIssueDrafts",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ open: Schema.NullOr(Schema.String), opened: Schema.Number, confirming: Schema.Boolean }),
	message: IssueDraftsMessage,
	reads: { theme: themeSource },
	queries: {
		drafts: { query: ListIssueDrafts, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ open: null, opened: 0, confirming: false }),
	update: {
		PressedDraft: ($, { id }) => $.evolve({ open: id, opened: (n) => n + 1 }),
		ClosedDraft: ($) => $.evolve({ open: null }),
		PressedDiscard: ($, { id }) => $.run(DiscardIssueDrafts.make({ ids: [id] }).pipe(Command.map(() => IssueDraftsMessage.Discarded()))),
		PressedDiscardAll: ($) => $.evolve({ confirming: true }),
		CanceledDiscardAll: ($) => $.evolve({ confirming: false }),
		ConfirmedDiscardAll: ($) => $.evolve({ confirming: false }).run(DiscardIssueDrafts.make({ ids: null }).pipe(Command.map(() => IssueDraftsMessage.Discarded()))),
		Discarded: ($) => $.model,
		PressedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const page = h.props.page
		const drafts = AsyncResult.getOrElse(h.queries.drafts, () => [])
		const { states } = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const open = drafts.find((d) => d.id === model.open)
		const body = AsyncResult.isFailure(h.queries.drafts)
			? [h.text.style(s.problem).prop("role", "alert").children("Couldn't load your drafts."), Button(h, { label: "Try again", emphasis: "outline", onPress: IssueDraftsMessage.PressedRetry() })]
			: !AsyncResult.isSuccess(h.queries.drafts)
			? [SkeletonList(h, { label: "Loading your drafts", count: 3 })]
			: drafts.length === 0
			? [EmptyState(h, { art: "drafts", title: "Nothing to pick up", hint: "Close a new issue before you create it and it waits here, words and fields intact." })]
			: [
				DraftList(h, {
					label: "Issue drafts",
					drafts: drafts.map((d) => ({ id: d.id, heading: draftHeading(d), preview: draftPreview(d), meta: ago(d.at, h.props.now), glyph: statusGlyph(states, d.values["status"]) })),
					onOpen: (id) => IssueDraftsMessage.PressedDraft({ id }),
					onDiscard: (id) => IssueDraftsMessage.PressedDiscard({ id }),
				}),
				Button(h, { label: "Discard all", emphasis: "ghost", tone: "danger", onPress: IssueDraftsMessage.PressedDiscardAll(), testID: "issue-drafts-discard-all" }),
			]
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).pipe(pageScroll(h, page)).children(
				LargeTitle(h, page),
				h.view.style(s.content).children(...body),
			),
			open !== undefined && NewIssue(h, {
				key: `draft:${model.opened}`,
				props: { values: {}, draft: open },
				onEmit: { Created: () => IssueDraftsMessage.ClosedDraft(), Closed: () => IssueDraftsMessage.ClosedDraft() },
			}),
			ConfirmDialog(h, {
				key: "discard-all",
				open: model.confirming,
				title: `Discard ${formatCount(drafts.length, "draft")}?`,
				description: "They can't be brought back.",
				confirmLabel: "Discard all",
				onCancel: IssueDraftsMessage.CanceledDiscardAll(),
				onConfirm: IssueDraftsMessage.ConfirmedDiscardAll(),
			}),
		)
	},
})

export const IssueDraftsScreen = IssueDraftsScreenNoDeps.pipe(Component.provide(Layer.mergeAll(ListIssueDrafts.layer, GetWorkspace.layer, DiscardIssueDrafts.layer).pipe(Layer.provide(IssuesLive))))
