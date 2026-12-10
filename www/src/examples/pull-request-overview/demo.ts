import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PullRequestOverview } from "../../../../src/PullRequestOverview.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, space, stroke } from "../../../../src/tokens.stylex.ts"
import { issues, pullRequest } from "../_shared/pull-request-overview.ts"

export const example = {
	title: "Review page",
	description: "Sam's pull request as Rosa opens it. Link an issue, or have one written, then unlink it.",
	order: 1,
}

const Message = UiSchema.TaggedEnum({ Linked: {}, Wrote: {}, Unlinked: {} })

const styles = stylex.create({
	frame: { inlineSize: "100%", maxInlineSize: "48rem", padding: space.xl, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
})

export const Overview = Html.component({ name: "PullRequestOverviewExample", model: Schema.Struct({ issue: Schema.NullOr(Schema.Number) }), message: Message }).make({
	init: () => ({ issue: null }),
	update: {
		Linked: ($) => $.evolve({ issue: 0 }),
		// a written issue is new, so it's the second sample
		Wrote: ($) => $.evolve({ issue: 1 }),
		Unlinked: ($) => $.evolve({ issue: null }),
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(PullRequestOverview(h, {
		pullRequest: { ...pullRequest, issue: model.issue === null ? null : issues[model.issue] ?? null },
		onLinkIssue: Message.Linked(), onWriteIssue: Message.Wrote(), onUnlinkIssue: Message.Unlinked(),
	})),
})
