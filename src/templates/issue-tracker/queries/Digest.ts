import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { CreditsTag } from "../domain/Credits.ts"
import { Digest, DigestTag } from "../domain/Digest.ts"
import { IssueRefused } from "../domain/Issue.ts"
import { Digests } from "../services/Digests.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The digest written for a team's week, or null. */
export class GetDigest extends Query.Service<GetDigest>()("issue-tracker/GetDigest", {
	args: { team: Schema.String, week: Schema.String },
	success: Schema.NullOr(Digest),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [DigestTag],
}) {
	static readonly layer = this.toLayer(Digests.useSync((digests) => ({ team, week }) => digests.digest(team, week)))
}

/** Writes a team's week up, again if it was. */
export class WriteDigest extends Command.Service<WriteDigest>()("issue-tracker/WriteDigest", {
	args: { team: Schema.String, week: Schema.String },
	success: Digest,
	error: IssueRefused,
	invalidates: () => [DigestTag, CreditsTag],
}) {
	static readonly layer = this.toLayer(Digests.useSync((digests) => ({ team, week }) => digests.write(team, week)))
}
