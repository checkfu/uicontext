import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { type LinkedIssue, type PullRequestOverviewData, PullRequestOverview } from "../../../../src/PullRequestOverview.ts"

const Message = UiSchema.TaggedEnum({ PickedIssue: { key: Schema.String } })

// the pull request is yours; leave `issue` out when the app has no issues
export const Overview = (h: Html.H<typeof Message.Type>, pullRequest: PullRequestOverviewData, issues: ReadonlyArray<LinkedIssue>) =>
	PullRequestOverview(h, { pullRequest, issues, onLinkIssue: (key) => Message.PickedIssue({ key }) })
