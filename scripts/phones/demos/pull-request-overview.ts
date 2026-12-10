import { PullRequestOverview } from "../../../src/native/PullRequestOverview.ts"
import { issues, pullRequest } from "../../../www/src/examples/_shared/pull-request-overview.ts"
import { scene } from "../demo.ts"

export default scene((h, s) => {
	const issue = s.get("issue", "") as string
	return h.scroll.contentContainerStyle({ padding: 16 }).children(PullRequestOverview(h, {
		pullRequest: { ...pullRequest, issue: issue === "" ? null : issues.find((i) => i.key === issue) ?? null },
		onLinkIssue: s.to("issue", "FW-431"), onWriteIssue: s.to("issue", "FW-418"), onUnlinkIssue: s.to("issue", ""),
	}))
})
