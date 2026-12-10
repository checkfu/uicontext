import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { type PullRequestOverviewData, PullRequestOverview } from "../../../../src/PullRequestOverview.ts"

const Message = UiSchema.TaggedEnum({ ClickedLinkIssue: {} })

// the pull request is yours; leave `issue` out when the app has no issues
export const Overview = (h: Html.H<typeof Message.Type>, pullRequest: PullRequestOverviewData) =>
	PullRequestOverview(h, { pullRequest, onLinkIssue: Message.ClickedLinkIssue() })
