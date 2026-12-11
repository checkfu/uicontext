import { Schema } from "effect"
import { ApprovalState } from "./Approval.ts"

// A standing approval: a connection owner's yes for one exact version of an automation to run one
// tool that changes something through their account, without asking each time. The owner gives it
// by publishing or testing that version (or by saying yes when asked); any change to the steps needs
// a new yes, and the owner may take it back whenever they like. Its key names all three, so a
// changed version, another account or another tool never rides on an old yes.

export const StandingApproval = /* @__PURE__ */ Schema.Struct({
	/** `<automation>@<digest>/<connection>/<tool>` */
	key: Schema.String,
	automation: Schema.String,
	/** the version's fingerprint: digestOf its steps */
	digest: Schema.String,
	connection: Schema.String,
	tool: Schema.String,
	/** whose runs make the calls: the automation's owner */
	grantee: Schema.String,
	/** the connection's owner, who said yes */
	grantedBy: Schema.String,
	at: Schema.String,
	/** when its owner took it back */
	revokedAt: Schema.optional(Schema.String),
	/** a yes for so many runs: how many are left, of how many */
	usesLeft: Schema.optional(Schema.Number),
	usesGranted: Schema.optional(Schema.Number),
	/** a yes for so long: when it ends */
	expiresAt: Schema.optional(Schema.String),
})
export type StandingApproval = typeof StandingApproval.Type

export const standingKey = (automation: string, digest: string, connection: string, tool: string) =>
	`${automation}@${digest}/${connection}/${tool}`.slice(0, 200)

/** A short fingerprint of a definition: equal definitions share it, and almost any change moves it. */
export const digestOf = (definition: unknown): string => {
	const text = JSON.stringify(definition) ?? ""
	let hash = 0x811c9dc5
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i)
		hash = Math.imul(hash, 0x01000193)
	}
	return (hash >>> 0).toString(16).padStart(8, "0")
}

/** Whether its owner took it back. */
export const isRevoked = (standing: StandingApproval) => standing.revokedAt !== undefined

/** It ran out: its uses are spent, or its time is up at `now`. */
export const ranOut = (standing: StandingApproval, now?: string) =>
	(standing.usesLeft !== undefined && standing.usesLeft <= 0) || (now !== undefined && standing.expiresAt !== undefined && now >= standing.expiresAt)

/** In force at `now`: not taken back, and not run out. */
export const isActive = (standing: StandingApproval, now?: string) => !isRevoked(standing) && !ranOut(standing, now)

/** A yes's limits from now: so many runs, so many days, both or neither. */
export const limitsOf = (options: { readonly uses?: number | undefined; readonly days?: number | undefined; readonly at: string }) => ({
	...(options.uses === undefined ? {} : { usesLeft: options.uses, usesGranted: options.uses }),
	...(options.days === undefined ? {} : { expiresAt: new Date(Date.parse(options.at) + options.days * 86_400_000).toISOString() }),
})

/** One call ran under the yes for `key`: a yes for so many runs has one fewer. */
export const use = (standings: ReadonlyArray<StandingApproval>, key: string): ReadonlyArray<StandingApproval> =>
	standings.map((s) => (s.key === key && !isRevoked(s) && s.usesLeft !== undefined ? { ...s, usesLeft: Math.max(0, s.usesLeft - 1) } : s))

/** The yes a call runs under, if one is in force for exactly this key. */
export const covering = (standings: ReadonlyArray<StandingApproval>, key: string, now?: string) =>
	standings.find((s) => s.key === key && isActive(s, now))

/** A new yes, in place of any earlier one for the same automation, connection and tool (an older version's). */
export const grant = (standings: ReadonlyArray<StandingApproval>, standing: StandingApproval): ReadonlyArray<StandingApproval> => [
	standing,
	...standings.filter((s) => !(s.automation === standing.automation && s.connection === standing.connection && s.tool === standing.tool)),
]

/** Takes a yes back; the step asks again from the next call. */
export const revoke = (standings: ReadonlyArray<StandingApproval>, key: string, at: string): ReadonlyArray<StandingApproval> =>
	standings.map((s) => (s.key === key && !isRevoked(s) ? { ...s, revokedAt: at } : s))

/**
 * Why a call can't run on its own, in a line; undefined when a yes covers it. `owner` is the
 * connection owner's name, `mine` whether the reader is that owner.
 */
export const missingYes = (options: {
	readonly standings: ReadonlyArray<StandingApproval>
	readonly key: string
	readonly owner: string
	readonly account: string
	readonly mine: boolean
	readonly now?: string | undefined
}): string | undefined => {
	const { standings, key, owner, account, mine } = options
	if (covering(standings, key, options.now) !== undefined) return undefined
	if (standings.some((s) => s.key === key && !isRevoked(s))) return mine ? `Your yes for this step on ${account} ran out.` : `${owner}’s yes for this step on ${account} ran out.`
	const taken = standings.some((s) => s.key === key)
	if (taken) return mine ? `You took back your yes for this step on ${account}.` : `${owner} took back their yes for this step on ${account}.`
	return mine ? `Waits for your yes to use ${account}.` : `Waits for ${owner}’s yes to use ${account}.`
}

/**
 * A request for a yes: a version was published with a step on someone else's account, so its runs
 * stop at that step until the account's owner answers. A yes grants the standing approval; a newer
 * version's request retires the older one.
 */
export const StandingRequest = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the yes it asks for */
	key: Schema.String,
	automation: Schema.String,
	digest: Schema.String,
	connection: Schema.String,
	tool: Schema.String,
	/** whose runs would make the calls */
	grantee: Schema.String,
	/** the account's owner, who answers */
	owner: Schema.String,
	/** who published the version that asks */
	askedBy: Schema.String,
	at: Schema.String,
	state: ApprovalState,
})
export type StandingRequest = typeof StandingRequest.Type

/** Asks for a yes, once: an older version's open request for the same step retires, and an open one for this key stays. */
export const ask = (requests: ReadonlyArray<StandingRequest>, request: StandingRequest): ReadonlyArray<StandingRequest> => {
	if (requests.some((r) => r.key === request.key && r.state._tag === "Pending")) return requests
	const older = (r: StandingRequest) => r.state._tag === "Pending" && r.automation === request.automation && r.connection === request.connection && r.tool === request.tool
	return [request, ...requests.map((r) => (older(r) ? { ...r, state: { _tag: "Retired" as const, reason: "A newer version asked again." } } : r))]
}
