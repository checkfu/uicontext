import { Query } from "effect/ui"
import type { ReleaseSchedule } from "../../../domain/Release.ts"
import type { Tone } from "../../../variants.ts"
import { IssueTrackerRoute } from "../routes.ts"

// Releases in the tracker: the kit's model (src/domain/Release.ts) with the pipelines a workspace
// keeps, how each standing reads, and where a release lives.

export const ReleasesTag = /* @__PURE__ */ Query.Tag("issue-tracker/releases")

/** How a release's standing is tinted: late is a warning, shipped is a success. */
export const scheduleTone: Readonly<Record<ReleaseSchedule, Tone>> = {
	unscheduled: "neutral",
	upcoming: "neutral",
	"in-window": "accent",
	"due-soon": "warning",
	overdue: "danger",
	"released-on-time": "success",
	"released-late": "warning",
	canceled: "neutral",
}

export const releaseHref = (id: string) => IssueTrackerRoute.print(IssueTrackerRoute.Release({ params: { id } }))
