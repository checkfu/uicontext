import { Option, Schema } from "effect"
import type { Item } from "../../../domain/Record.ts"

// An issue's values are a Record, so any view, board or picker can show them. The ones the app reads
// by name are typed here: the workflow status, where the issue lives, and who raised it.

const Text = /* @__PURE__ */ Schema.optional(Schema.NullOr(Schema.String))

export const IssueValues = /* @__PURE__ */ Schema.Struct({
	/** a workflow state's id: the workspace's `states` say what it means */
	status: Schema.optional(Schema.String),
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

const texts = ["team", "cycle", "project", "milestone", "created", "source"] as const

// the Schema's check, by hand: decoding 10,000 issues took 150 ms on an Android phone. Values it
// doesn't pass go to the Schema, which has the last word.
const checked = (values: Item["values"]): IssueValues | undefined => {
	const out: { -readonly [K in keyof IssueValues]: IssueValues[K] } = {}
	if ("status" in values) {
		const status = values["status"]
		if (status !== undefined && typeof status !== "string") return undefined
		out.status = status
	}
	for (const key of texts) {
		if (!(key in values)) continue
		const value = values[key]
		if (value !== undefined && value !== null && typeof value !== "string") return undefined
		out[key] = value
	}
	if ("subscribers" in values) {
		const subscribers = values["subscribers"]
		if (subscribers === undefined) out.subscribers = undefined
		else if (Array.isArray(subscribers) && subscribers.every((s): s is string => typeof s === "string")) out.subscribers = subscribers
		else return undefined
	}
	return out
}

/** The values of `issue` the app reads by name; none when they don't match their Schema. */
export const issueValues = (issue: Pick<Item, "values">): IssueValues => {
	const known = cache.get(issue.values)
	if (known !== undefined) return known
	const values = checked(issue.values) ?? Option.getOrElse(decode(issue.values), () => ({}))
	cache.set(issue.values, values)
	return values
}
