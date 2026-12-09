import { Schema } from "effect"
import { Actor } from "./Actor.ts"
import { RunStatus } from "./Run.ts"
import { formatTime } from "./Time.ts"
import { toCsv } from "./Csv.ts"
import { auditLabels } from "../locale/en/audit.ts"
import type { Tone } from "../variants.ts"

// An audit log's entries: who did what, where, and how it ended. Data only, so a phone's screens and
// a server read them without the browser's table.

/**
 * How an entry's action ended. An action is an execution, so it speaks the run status words; "info"
 * is the one extra: an entry that records a fact (a setting was read, a policy applied) rather than
 * something that ran.
 */
export const AuditStatus = /* @__PURE__ */ Schema.Literals([...RunStatus.literals, "info"])
export type AuditStatus = typeof AuditStatus.Type

export const AuditEntry = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** ISO timestamp */
	at: Schema.String,
	actor: Actor,
	/** the person an agent or routine acted for */
	onBehalfOf: Schema.optional(Actor),
	/** the way in: "MCP", "the API", "a routine" */
	via: Schema.optional(Schema.String),
	/** what happened, as a phrase: "Posted a reply", "Changed the spend limit" */
	action: Schema.String,
	/** a category to filter by: "session", "settings", "network" */
	kind: Schema.optional(Schema.String),
	/** what it acted on */
	target: Schema.optional(Schema.Struct({ label: Schema.String, href: Schema.optional(Schema.String) })),
	/** where: "#design", "Q3 plan", "api.example.com" */
	place: Schema.optional(Schema.String),
	result: Schema.Struct({
		/** held for approval is "waiting" */
		status: AuditStatus,
		/** replaces the default word: "Approved by Ben", "Forwarded" */
		label: Schema.optional(Schema.String),
		/** why: "Outside the allowed hosts", "Over the spend limit" */
		reason: Schema.optional(Schema.String),
	}),
	/** a figure that goes with it: "3 credits", "1.2 s" */
	detail: Schema.optional(Schema.String),
	/** a row action this entry offers, by label ("End session") */
	rowAction: Schema.optional(Schema.String),
})
export type AuditEntry = typeof AuditEntry.Type

export const AuditFilter = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "Person", "Kind", "Channel", "Outcome" */
	label: Schema.String,
	/** which part of an entry it matches */
	field: Schema.Literals(["actor", "actorKind", "kind", "place", "status"]),
	options: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
})
export type AuditFilter = typeof AuditFilter.Type

/** "Nov 29, 4:02 PM", in the reader's time zone. */
export const auditTime = (iso: string, timeZone?: string, locale?: string) =>
	formatTime(iso, { locale, timeZone }, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

/** "Saturday, November 29", the day an entry falls on in the reader's time zone, to group rows by. */
export const auditDay = (iso: string, timeZone?: string, locale?: string) =>
	formatTime(iso, { locale, timeZone }, { weekday: "long", month: "long", day: "numeric", year: "numeric" })

/** "4:02 PM", for a row under its day. */
export const auditClock = (iso: string, timeZone?: string, locale?: string) =>
	formatTime(iso, { locale, timeZone }, { hour: "numeric", minute: "2-digit" })

/** An audit log's own word and tone for each status, on every host: a finished action is "Done", one awaiting approval "Held". */
export const auditStatusWords: Readonly<Record<AuditStatus, { readonly label: keyof typeof auditLabels; readonly tone: Tone }>> = {
	queued: { label: "audit.statusQueued", tone: "neutral" },
	running: { label: "audit.statusRunning", tone: "accent" },
	waiting: { label: "audit.statusHeld", tone: "info" },
	succeeded: { label: "audit.statusDone", tone: "success" },
	failed: { label: "audit.statusFailed", tone: "danger" },
	stopped: { label: "audit.statusStopped", tone: "neutral" },
	skipped: { label: "audit.statusSkipped", tone: "neutral" },
	refused: { label: "audit.statusRefused", tone: "warning" },
	info: { label: "audit.statusRecorded", tone: "neutral" },
}

const fieldOf = (entry: AuditEntry, f: AuditFilter["field"]): string | undefined => {
	switch (f) {
		case "actor":
			return entry.actor.id
		case "actorKind":
			return entry.actor.kind
		case "kind":
			return entry.kind
		case "place":
			return entry.place
		default:
			return entry.result.status
	}
}

const searchText = (entry: AuditEntry) =>
	[entry.actor.name, entry.onBehalfOf?.name, entry.via, entry.action, entry.target?.label, entry.place, entry.result.label, entry.result.reason, entry.detail]
		.filter((part) => part !== undefined)
		.join(" ")
		.toLocaleLowerCase()

/**
 * The entries every chosen filter matches, and every word of `query`. An empty value matches
 * everything.
 */
export const filterAudit = (
	entries: ReadonlyArray<AuditEntry>,
	filters: ReadonlyArray<AuditFilter>,
	selected: Readonly<Record<string, string>>,
	query = "",
): ReadonlyArray<AuditEntry> => {
	const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter((w) => w !== "")
	return entries.filter((entry) => {
		if (!filters.every((f) => {
			const value = selected[f.id] ?? ""
			return value === "" || fieldOf(entry, f.field) === value
		})) return false
		if (words.length === 0) return true
		const text = searchText(entry)
		return words.every((w) => text.includes(w))
	})
}

/** The entries as CSV, one row each with a header row, for an export the app hands to the person. */
export const auditToCsv = (entries: ReadonlyArray<AuditEntry>): string =>
	toCsv(
		["Time", "Who", "Kind", "On behalf of", "Via", "What", "Target", "Where", "Outcome", "Reason", "Detail"],
		entries.map((e) => [
			e.at,
			e.actor.name,
			e.actor.kind,
			e.onBehalfOf?.name ?? "",
			e.via ?? "",
			e.action,
			e.target?.label ?? "",
			e.place ?? "",
			e.result.label ?? auditLabels[auditStatusWords[e.result.status].label],
			e.result.reason ?? "",
			e.detail ?? "",
		]),
	)
