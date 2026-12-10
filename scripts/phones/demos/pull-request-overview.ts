import { PullRequestOverview } from "../../../src/native/PullRequestOverview.ts"
import { issues, pullRequest, written } from "../../../www/src/examples/_shared/pull-request-overview.ts"
import { scene } from "../demo.ts"

export default scene((h, s) => {
	const issue = s.get("issue", "") as string
	return h.scroll.contentContainerStyle({ padding: 16 }).children(PullRequestOverview(h, {
		pullRequest: { ...pullRequest, issue: [...issues, written].find((i) => i.key === issue) ?? null },
		issues,
		onLinkIssue: (key) => s.to("issue", key), onWriteIssue: s.to("issue", written.key), onUnlinkIssue: s.to("issue", ""),
	}))
})
