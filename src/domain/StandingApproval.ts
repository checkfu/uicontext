import { Schema } from "effect"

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

export const isActive = (standing: StandingApproval) => standing.revokedAt === undefined

/** The yes a call runs under, if one is in force for exactly this key. */
export const covering = (standings: ReadonlyArray<StandingApproval>, key: string) =>
	standings.find((s) => s.key === key && isActive(s))

/** A new yes, in place of any earlier one for the same automation, connection and tool (an older version's). */
export const grant = (standings: ReadonlyArray<StandingApproval>, standing: StandingApproval): ReadonlyArray<StandingApproval> => [
	standing,
	...standings.filter((s) => !(s.automation === standing.automation && s.connection === standing.connection && s.tool === standing.tool)),
]

/** Takes a yes back; the step asks again from the next call. */
export const revoke = (standings: ReadonlyArray<StandingApproval>, key: string, at: string): ReadonlyArray<StandingApproval> =>
	standings.map((s) => (s.key === key && isActive(s) ? { ...s, revokedAt: at } : s))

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
}): string | undefined => {
	const { standings, key, owner, account, mine } = options
	if (covering(standings, key) !== undefined) return undefined
	const taken = standings.some((s) => s.key === key)
	if (taken) return mine ? `You took back your yes for this step on ${account}.` : `${owner} took back their yes for this step on ${account}.`
	return mine ? `Waits for your yes to use ${account}.` : `Waits for ${owner}’s yes to use ${account}.`
}
