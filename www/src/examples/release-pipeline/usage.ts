import type { Html } from "effect/ui/html"
import { changeReleases, defaultReleaseStages, ReleasePipeline, type Releases, ShipsIn } from "../../../../src/ReleasePipeline.ts"

// a web app's releases, with the stages a new pipeline starts with
export const data: Releases = {
	pipelines: [{ id: "web", name: "Web", stages: defaultReleaseStages }],
	releases: [],
}

// a pipeline's releases, each a link to its page
export const Pipeline = <M>(h: Html.H<M>, releases: Releases, today: string) =>
	ReleasePipeline(h, { data: releases, pipeline: "web", today, unit: "issue", href: (id) => `/releases/${id}` })

// on a record's page: the release it goes out in, or nothing
export const Chip = <M>(h: Html.H<M>, releases: Releases, item: string, today: string) =>
	ShipsIn(h, { data: releases, item, today, href: (id) => `/releases/${id}` })

// a change answers the new releases, or a sentence saying why not
export const attach = (releases: Releases, release: string, item: string, today: string) =>
	changeReleases(releases, { _tag: "Attach", release, issue: item }, today)
