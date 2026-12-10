import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PullRequestOverview } from "../../../../src/PullRequestOverview.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, space, stroke } from "../../../../src/tokens.stylex.ts"
import { issues, pullRequest, written } from "../_shared/pull-request-overview.ts"

export const example = {
	title: "Review page",
	description: "Sam's pull request as Rosa opens it. Link an issue, or have one written, then unlink it.",
	order: 1,
}

const Message = UiSchema.TaggedEnum({ Linked: { key: Schema.String }, Wrote: {}, Unlinked: {} })

const styles = stylex.create({
	frame: { inlineSize: "100%", maxInlineSize: "48rem", padding: space.xl, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
})

export const Overview = Html.component({ name: "PullRequestOverviewExample", model: Schema.Struct({ issue: Schema.NullOr(Schema.String) }), message: Message }).make({
	init: () => ({ issue: null }),
	update: {
		Linked: ($, { key }) => $.evolve({ issue: key }),
		// a written issue is new: the sample's last
		Wrote: ($) => $.evolve({ issue: written.key }),
		Unlinked: ($) => $.evolve({ issue: null }),
	},
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(PullRequestOverview(h, {
		pullRequest: { ...pullRequest, issue: [...issues, written].find((i) => i.key === model.issue) ?? null },
		issues, onLinkIssue: (key) => Message.Linked({ key }), onWriteIssue: Message.Wrote(), onUnlinkIssue: Message.Unlinked(),
	})),
})
