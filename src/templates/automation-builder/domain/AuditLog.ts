import { Schema } from "effect"
import { AuditEntry, AuditFilter, filterAudit } from "../../../domain/Audit.ts"

// The workspace's audit log, a page at a time. The service filters and pages with these; the pages
// and the phone's screen only draw what it returns.

/** What the log is narrowed to; an empty value matches everything. */
export const AuditSearch = /* @__PURE__ */ Schema.Struct({
	/** a person's id */
	who: Schema.String,
	kind: Schema.String,
	query: Schema.String,
})
export type AuditSearch = typeof AuditSearch.Type

export const everything: AuditSearch = { who: "", kind: "", query: "" }

export const AuditEntries = /* @__PURE__ */ Schema.Struct({
	entries: Schema.Array(AuditEntry),
	/** asks for the entries after these; null at the end of the log */
	next: Schema.NullOr(Schema.String),
	/** how many entries match in all */
	total: Schema.Number,
	/** the people and kinds in the whole log, so choosing one never hides the others */
	filters: Schema.Array(AuditFilter),
})
export type AuditEntries = typeof AuditEntries.Type

export const ENTRIES_PER_PAGE = 50

const kinds = [
	{ value: "workflow", label: "Workflows" },
	{ value: "workspace", label: "Workspace" },
	{ value: "connection", label: "Connections" },
	{ value: "run", label: "Runs" },
	{ value: "member", label: "Members" },
	{ value: "memory", label: "Agent notes" },
	{ value: "knowledge", label: "Knowledge" },
	{ value: "clients", label: "AI clients" },
]

/** A filter per person who appears in the log, and one per kind of change; the ids are `AuditSearch`'s fields. */
const filtersOf = (log: ReadonlyArray<AuditEntry>): ReadonlyArray<AuditFilter> => [
	{ id: "who", label: "Person", field: "actor", options: [...new Map(log.map((e) => [e.actor.id, e.actor.name]))].map(([value, label]) => ({ value, label })) },
	{ id: "kind", label: "Kind", field: "kind", options: kinds.filter((k) => log.some((e) => e.kind === k.value)) },
]

/** Where an entry stands in the log: its time, then its id, since two can share a time. */
const placeOf = (entry: AuditEntry) => `${entry.at} ${entry.id}`

export const newestFirst = (a: AuditEntry, b: AuditEntry) => (placeOf(a) < placeOf(b) ? 1 : -1)

/** Every entry that matches. */
export const matchingEntries = (log: ReadonlyArray<AuditEntry>, search: AuditSearch) => filterAudit(log, filtersOf(log), search, search.query)

/**
 * The page after the cursor `after`, or the first. The cursor is the last entry's place rather than a
 * count, so entries recorded since then don't shift the pages.
 */
export const entriesPage = (log: ReadonlyArray<AuditEntry>, search: AuditSearch, after?: string): AuditEntries => {
	const matching = matchingEntries(log, search)
	const rest = after === undefined ? matching : matching.filter((e) => placeOf(e) < after)
	const entries = rest.slice(0, ENTRIES_PER_PAGE)
	const last = entries.at(-1)
	return { entries, next: last === undefined || rest.length === entries.length ? null : placeOf(last), total: matching.length, filters: filtersOf(log) }
}
