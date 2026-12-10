import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { ReviewQueue } from "../../../../native/ReviewQueue.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { localeSource } from "../../../../locale/key.ts"
import { queueItemsOf } from "../../domain/Reviews.ts"
import { me } from "../../domain/Workspace.ts"
import { ListWorkspaces } from "../../queries/ListWorkspaces.ts"
import { ReloadStudio } from "../../queries/Reload.ts"
import { StudioRoute, workspaceRoute } from "../../routes.ts"

// The pull requests that concern you, on a phone: the kit's Review Queue over the same workspaces as
// the browser's /reviews. A tap opens the workspace on its changes.

const View = Schema.Literals(["review", "created"])
const Stage = Schema.Literals(["waiting", "changes", "approved", "draft", "merged", "closed"])

const ReviewsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedView: { view: View },
	FoldedStage: { stage: Stage },
	PressedReview: { id: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingTop: t.space.lg, paddingBottom: t.space.xxl },
	// under a large title, which brings its own gap
	titled: { paddingTop: 0 },
} as const))

export const ReviewsScreen = Native.component({
	name: "ReviewsScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ view: View, folded: Schema.Array(Stage) }),
	message: ReviewsMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { workspaces: { query: ListWorkspaces, args: () => ({}) } },
}).make({
	// merged and closed ones fold until asked for
	init: () => ({ view: "review" as const, folded: ["merged" as const, "closed" as const] }),
	update: {
		PressedRetry: ($) => $.run(ReloadStudio.make()),
		PickedView: ($, { view }) => $.evolve({ view }),
		FoldedStage: ($, { stage }) => $.evolve({ folded: (folded) => (folded.includes(stage) ? folded.filter((s) => s !== stage) : [...folded, stage]) }),
		PressedReview: ($, { id }) => $.run(Router.push(StudioRoute, workspaceRoute(id, "changes")).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.workspaces)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.workspaces, { label: "Loading reviews", fill: true, retry: ReviewsMessage.PressedRetry(), ready: () => null }))
		return h.scroll.style(s.screen).contentContainerStyle({ ...s.content, ...(drawsLargeTitle(h, page) ? s.titled : {}) }).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			ReviewQueue(h, {
				key: "reviews",
				testID: "reviews",
				items: queueItemsOf(h.queries.workspaces.value, me.name),
				me: me.name,
				view: model.view,
				onView: (view) => ReviewsMessage.PickedView({ view }),
				onOpen: (id) => ReviewsMessage.PressedReview({ id }),
				folded: model.folded,
				onFold: (stage) => ReviewsMessage.FoldedStage({ stage }),
				now: h.props.now,
			}),
		)
	},
})
