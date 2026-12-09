import { Schema } from "effect"

// Grants that let an outside AI client act for a person: what it may do, where it reaches, and until
// when. The client acts as the person, never past the grant; a change that can't be put back waits
// for the person's yes. Its token is shown once, when the grant is made. Data and rules only, so a
// server, the browser's ClientGrants and the phone's read the same words.

/** 1 reads, 2 also makes changes that can be put back, 3 also asks for ones that can't. */
export const GrantLevel = /* @__PURE__ */ Schema.Literals([1, 2, 3])
export type GrantLevel = typeof GrantLevel.Type

export const ClientGrant = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** who it's for, as the person named it: "Editor on my laptop" */
	client: Schema.String,
	level: GrantLevel,
	/** the places it's limited to; empty for everywhere the person can go */
	reach: Schema.Array(Schema.String),
	/** ISO times */
	issuedAt: Schema.String,
	expiresAt: Schema.String,
	/** when it last called, if ever */
	lastUsedAt: Schema.optional(Schema.String),
	/** calls it made, for the list's line */
	calls: Schema.optional(Schema.Number),
})
export type ClientGrant = typeof ClientGrant.Type

/** What a new grant asks for. */
export const GrantRequest = /* @__PURE__ */ Schema.Struct({
	client: Schema.String,
	level: GrantLevel,
	reach: Schema.Array(Schema.String),
	/** how long it lasts, in milliseconds: one of `grantLifetimes` */
	lifetime: Schema.Number,
})
export type GrantRequest = typeof GrantRequest.Type

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** How long a grant can last; the shorter the better. */
export const grantLifetimes: ReadonlyArray<number> = [HOUR, DAY, 7 * DAY, 30 * DAY, 90 * DAY, 365 * DAY]
export const DEFAULT_LIFETIME = 7 * DAY

/** Places typed as `a, b` or one per line: trimmed, without blanks or repeats. */
export const parseReach = (text: string): ReadonlyArray<string> => [
	...new Set(text.split(/[\n,]/u).map((place) => place.trim()).filter((place) => place !== "")),
]

/** The grant a form asks for, or which field is wrong. */
export const grantRequestOf = (form: { readonly client: string; readonly level: number; readonly reach: string; readonly lifetime: number }):
	| { readonly _tag: "Ok"; readonly request: GrantRequest }
	| { readonly _tag: "Problem"; readonly field: "client" | "level" | "lifetime" } => {
	const client = form.client.trim()
	if (client === "" || client.length > 100) return { _tag: "Problem", field: "client" }
	if (form.level !== 1 && form.level !== 2 && form.level !== 3) return { _tag: "Problem", field: "level" }
	if (!grantLifetimes.includes(form.lifetime)) return { _tag: "Problem", field: "lifetime" }
	return { _tag: "Ok", request: { client, level: form.level, reach: parseReach(form.reach), lifetime: form.lifetime } }
}

/** Whether a grant still stands at `now`. */
export const grantStands = (grant: ClientGrant, now: string) => Date.parse(grant.expiresAt) > Date.parse(now)

/** A name a client's config can use: lowercase letters, digits and dashes. */
export const configName = (name: string) => name.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-").replaceAll(/^-+|-+$/gu, "") || "app"

/** Setup to paste into a client that speaks MCP over HTTP, with the token where it goes. */
export const clientSetup = (input: { readonly appName: string; readonly url: string; readonly token: string }): ReadonlyArray<{ readonly id: "config" | "check"; readonly text: string }> => {
	const bearer = `Bearer ${input.token}`
	return [
		{ id: "config", text: JSON.stringify({ mcpServers: { [configName(input.appName)]: { url: input.url, headers: { Authorization: bearer } } } }, null, 2) },
		{
			id: "check",
			text: [
				`curl -s ${input.url} \\`,
				`  -H "Authorization: ${bearer}" \\`,
				`  -H "Content-Type: application/json" \\`,
				`  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
			].join("\n"),
		},
	]
}
