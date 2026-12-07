import { Option, Schema } from "effect"
import type { Item } from "../../../domain/Record.ts"

// An issue's values are a Record, so any view, board or picker can show them. The ones the app reads
// by name are typed here: the workflow status, where the issue lives, and who raised it.

/** The workflow, in order. Triage comes first: new requests wait there until someone accepts them. */
export const IssueStatus = /* @__PURE__ */ Schema.Literals(["triage", "backlog", "todo", "started", "review", "done", "canceled"])
export type IssueStatus = typeof IssueStatus.Type

const Text = /* @__PURE__ */ Schema.optional(Schema.NullOr(Schema.String))

export const IssueValues = /* @__PURE__ */ Schema.Struct({
	status: Schema.optional(IssueStatus),
	team: Text,
	cycle: Text,
	project: Text,
	milestone: Text,
	/** when it was filed, an ISO date-time */
	created: Text,
	/** where a triaged request came from */
	source: Text,
	/** people ids */
	subscribers: Schema.optional(Schema.Array(Schema.String)),
})
export type IssueValues = typeof IssueValues.Type

const decode = /* @__PURE__ */ Schema.decodeUnknownOption(IssueValues)
const cache = new WeakMap<object, IssueValues>()

/** The values of `issue` the app reads by name; none when they don't match their Schema. */
export const issueValues = (issue: Pick<Item, "values">): IssueValues => {
	const known = cache.get(issue.values)
	if (known !== undefined) return known
	const values = Option.getOrElse(decode(issue.values), () => ({}))
	cache.set(issue.values, values)
	return values
}
