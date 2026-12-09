import { Query } from "effect/ui"
import { Releases } from "../../../domain/Release.ts"
import { ReleasesTag } from "../domain/Releases.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The release pipelines and every release: the Releases pages, and the release an issue ships in. */
export class ListReleases extends Query.Service<ListReleases>()("issue-tracker/ListReleases", {
	success: Releases,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [ReleasesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.releases))
}
