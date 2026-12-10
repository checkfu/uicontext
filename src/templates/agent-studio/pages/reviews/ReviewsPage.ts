import { Command, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PageBar } from "../../../../AppFrame.ts"
import { localeSource } from "../../../../Locale.ts"
import { ReviewQueue } from "../../../../ReviewQueue.ts"
import { sx } from "../../../../Sx.ts"
import { color, space } from "../../../../tokens.stylex.ts"
import { queueItemsOf } from "../../domain/Reviews.ts"
import { me, Workspace } from "../../domain/Workspace.ts"
import { homeHref, SIDEBAR, StudioRoute, workspaceRoute } from "../../routes.ts"

// `/reviews`: the pull requests that concern you, on the kit's Review Queue. Asked of you lists a
// teammate's pull request that waits on your review; Opened by you lists your workspaces'. A row
// opens its workspace on the changes.

const View = Schema.Literals(["review", "created"])
const Stage = Schema.Literals(["waiting", "changes", "approved", "draft", "merged", "closed"])

const ReviewsMessage = UiSchema.TaggedEnum({
	PickedView: { view: View },
	FoldedStage: { stage: Stage },
	OpenedReview: { id: Schema.String },
})

const styles = stylex.create({
	page: { position: "relative", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { inlineSize: "100%", maxInlineSize: 820, marginInline: "auto", paddingBlock: { default: space.xl, "@container (max-width: 639px)": space.md }, paddingInline: { default: space.lg, "@container (max-width: 639px)": 0 } },
	// the page's header row stays over its scrolling body
	bar: { position: "sticky", insetBlockStart: 0, zIndex: 1, flexShrink: 0, backgroundColor: color.panel },
})

export const ReviewsPage = Html.component({
	name: "ReviewsPage",
	props: Schema.Struct({ workspaces: Schema.Array(Workspace), now: Schema.String }),
	model: Schema.Struct({ view: View, folded: Schema.Array(Stage) }),
	message: ReviewsMessage,
	reads: { locale: localeSource },
}).make({
	// merged and closed ones fold until asked for
	init: () => ({ view: "review" as const, folded: ["merged" as const, "closed" as const] }),
	update: {
		PickedView: ($, { view }) => $.evolve({ view }),
		FoldedStage: ($, { stage }) => $.evolve({ folded: (folded) => (folded.includes(stage) ? folded.filter((s) => s !== stage) : [...folded, stage]) }),
		OpenedReview: ($, { id }) => $.run(Router.push(StudioRoute, workspaceRoute(id, "changes")).pipe(Command.asNoop)),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.bar)).children(PageBar(h, { trail: [{ label: "Reviews" }], sidebarId: SIDEBAR, back: { href: homeHref(), label: "All workspaces" } })),
			h.div.attrs(sx(styles.body)).children(ReviewQueue(h, {
				key: "reviews",
				items: queueItemsOf(h.props.workspaces, me.name),
				me: me.name,
				view: model.view,
				onView: (view) => ReviewsMessage.PickedView({ view }),
				onOpen: (id) => ReviewsMessage.OpenedReview({ id }),
				folded: model.folded,
				onFold: (stage) => ReviewsMessage.FoldedStage({ stage }),
				now: h.props.now,
			})),
		),
})
