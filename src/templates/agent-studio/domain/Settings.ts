import { Schema } from "effect"
import { formatCount } from "../../../domain/Format.ts"
import type { ConnectorCardProps } from "../../../Connect.core.ts"
import { RepoAction } from "./Run.ts"
import { DefaultAgent } from "../../../domain/AgentDefault.ts"
import { RepoAccess } from "./Access.ts"

// The studio's settings: how each repository's worktrees start (setup, the command that runs the
// app, its environment) and what its agents may spend; the prompts saved as slash commands; and the
// apps and tool servers agents can use; and the grants that let an outside AI tool use the studio.

/** A name and value the worktree runs with; a secret's value stays hidden. The shape EnvEditor edits. */
export const EnvVar = /* @__PURE__ */ Schema.Struct({ key: Schema.String, value: Schema.String, secret: Schema.optional(Schema.Boolean) })
export type EnvVar = typeof EnvVar.Type

export const RepoSettings = /* @__PURE__ */ Schema.Struct({
	repo: Schema.String,
	/** run in order in a new worktree before the agent starts */
	setup: Schema.Array(Schema.String),
	/** starts the app in the worktree, for the preview: "bun run dev" */
	run: Schema.String,
	/** the worktree's environment; secrets stay hidden */
	env: Schema.Array(EnvVar),
	/** dollars a month the repository's agents may spend; null for no limit */
	budget: Schema.NullOr(Schema.Number),
	/** dollars one turn may spend before it stops to ask; null for no cap */
	turnCap: Schema.NullOr(Schema.Number),
	/** named commands a person runs in the workspace's terminal tabs: dev, test, lint */
	actions: Schema.optional(Schema.Array(RepoAction)),
	/** the action Run runs when none is picked */
	defaultAction: Schema.optional(Schema.String),
	/**
	 * Whether this person owns or administers the repository. An action is a command that runs on every
	 * workspace's machine, so only owners and admins change actions; members run them. Absent: they do.
	 */
	admin: Schema.optional(Schema.Boolean),
	/** how much its agents do without asking; "accept_edits" when absent (see `decide`) */
	permission: Schema.optional(Schema.Literals(["read_only", "ask", "accept_edits", "bypass"])),
	/** commands, tools and hosts always allowed or never allowed; a deny wins */
	rules: Schema.optional(Schema.Array(Schema.Struct({ kind: Schema.Literals(["command", "tool", "host"]), pattern: Schema.String, effect: Schema.Literals(["allow", "deny"]) }))),
})
export type RepoSettings = typeof RepoSettings.Type
export type Permission = NonNullable<RepoSettings["permission"]>
export type PermissionRule = NonNullable<RepoSettings["rules"]>[number]

/** The permission modes, from least to most the agent does alone. */
export const PERMISSIONS: ReadonlyArray<{ readonly value: Permission; readonly label: string; readonly hint: string }> = [
	{ value: "read_only", label: "Read only", hint: "The agent reads and answers. It can't edit, delete or run commands." },
	{ value: "ask", label: "Ask first", hint: "Every edit, delete and command waits for a yes." },
	{ value: "accept_edits", label: "Accept edits", hint: "Edits run; deleting and running commands ask first." },
	{ value: "bypass", label: "Bypass", hint: "Everything runs without asking, in the workspace's sandbox. Deny rules still apply." },
]

export const RULE_KINDS: ReadonlyArray<{ readonly value: PermissionRule["kind"]; readonly label: string; readonly placeholder: string }> = [
	{ value: "command", label: "Command prefix", placeholder: "git push" },
	{ value: "tool", label: "Tool", placeholder: "fetch" },
	{ value: "host", label: "Host", placeholder: "registry.npmjs.org" },
]

// from what the agent does alone least (read only) to most (bypass)
const rankOf = (mode: Permission) => PERMISSIONS.findIndex((p) => p.value === mode)

/** The modes one workspace can be held to: its repository's, and every tighter one. */
export const modesUnder = (ceiling: Permission): ReadonlyArray<(typeof PERMISSIONS)[number]> => PERMISSIONS.filter((p) => rankOf(p.value) <= rankOf(ceiling))

/** The mode a workspace's agent works under: the workspace's own while it's tighter, else the repository's. */
export const modeIn = (ceiling: Permission, held: Permission | undefined): Permission => (held !== undefined && rankOf(held) < rankOf(ceiling) ? held : ceiling)

/** Why a workspace can't be held to `mode`, or null. */
export const holdProblem = (ceiling: Permission, mode: Permission): string | null =>
	rankOf(mode) <= rankOf(ceiling) ? null : "A workspace can only be tighter than its repository. An owner or admin changes the repository in Settings."

/** What a rule reads as: "Never: git push --force". */
export const ruleWords = (r: PermissionRule): string => `${r.effect === "allow" ? "Always" : "Never"}: ${r.pattern}`

/** Why a rule can't be added, or null. */
export const ruleProblem = (rules: ReadonlyArray<PermissionRule>, r: PermissionRule): string | null =>
	r.pattern.trim() === "" ? "Write what the rule matches."
		: rules.some((x) => x.kind === r.kind && x.pattern === r.pattern.trim()) ? "There's already a rule for that."
			: null

// reading never asks, nor does looking at the workspace's own preview; these change the worktree or reach outside it
const ACTING = new Set(["edit", "create", "delete", "run", "fetch"])

const hostOf = (target: string) => target.replace(/^[a-z]+:\/\//u, "").split(/[/:]/u)[0] ?? ""

const matches = (r: PermissionRule, call: { readonly kind: string; readonly target: string }) =>
	r.kind === "tool" ? r.pattern === call.kind
		: r.kind === "command" ? call.kind === "run" && (call.target === r.pattern || call.target.startsWith(`${r.pattern} `))
			: call.kind === "fetch" && (hostOf(call.target) === r.pattern || hostOf(call.target).endsWith(`.${r.pattern}`))

/**
 * Whether the agent may make a call by itself, must ask, or may not. The mode is the ceiling: an allow
 * rule lifts an ask to a yes but never past read only, and a deny rule always wins. `held` is the
 * workspace's own mode, which counts only while it's tighter than the repository's.
 */
export const decide = (repo: Pick<RepoSettings, "permission" | "rules"> | undefined, call: { readonly kind: string; readonly target: string }, held?: Permission): { readonly verdict: "allow" | "ask" | "deny"; readonly why: string } => {
	if (!ACTING.has(call.kind)) return { verdict: "allow", why: "Reading" }
	const rules = repo?.rules ?? []
	const denied = rules.find((r) => r.effect === "deny" && matches(r, call))
	if (denied !== undefined) return { verdict: "deny", why: `A rule never allows ${denied.pattern}.` }
	const mode = modeIn(repo?.permission ?? "accept_edits", held)
	const tighter = mode !== (repo?.permission ?? "accept_edits")
	if (mode === "read_only") return { verdict: "deny", why: tighter ? "This workspace is read only for its agent." : "This repository is read only for agents." }
	if (mode === "bypass") return { verdict: "allow", why: "Bypass" }
	if (rules.some((r) => r.effect === "allow" && matches(r, call))) return { verdict: "allow", why: "A rule allows it" }
	if (mode === "accept_edits" && (call.kind === "edit" || call.kind === "create")) return { verdict: "allow", why: "Accept edits" }
	const place = tighter ? "This workspace" : "This repository"
	return { verdict: "ask", why: mode === "ask" ? `${place} asks before every change.` : `${place} asks before deleting, running commands or reaching the web.` }
}

/** Whether this person may add, change or remove the repository's actions. */
export const editsActions = (repo: RepoSettings): boolean => repo.admin !== false

export const ACTIONS_ADMIN_ONLY = "Only owners and admins change a repository's actions."
export const DEFAULTS_ADMIN_ONLY = "Only owners and admins set a repository's default agent."
export const PERMISSIONS_ADMIN_ONLY = "Only owners and admins change what a repository's agents may do."

/** A prompt saved as a slash command: `/name` sends `body`, with what follows the name as `$ARGUMENTS`. */
export const SavedPrompt = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	description: Schema.optional(Schema.String),
	body: Schema.String,
})
export type SavedPrompt = typeof SavedPrompt.Type

/** An app or tool server agents can use. */
export const Connection = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	description: Schema.optional(Schema.String),
	/** "app" signs in to an account; "server" is a tool server at an address */
	kind: Schema.Literals(["app", "server"]),
	/** "failed" stopped answering; "expired" needs signing in again */
	status: Schema.Literals(["available", "connected", "failed", "expired"]),
	account: Schema.optional(Schema.String),
	/** what agents may do with it, plainly: "Read issues", "Comment" */
	scopes: Schema.optional(Schema.Array(Schema.String)),
	/** the repositories whose agents may use it; every one when left out */
	repos: Schema.optional(Schema.Array(Schema.String)),
	/** why it stopped, while failed or expired */
	error: Schema.optional(Schema.String),
})
export type Connection = typeof Connection.Type

/** Whether agents in this repository may use the app: connected, and on for the repository. */
export const usesConnection = (c: Connection, repo: string): boolean =>
	c.status === "connected" && (c.repos === undefined || c.repos.includes(repo))

/** The app's state in a few words, for a row: "Connected · Fieldwork · 2 repositories". */
export const connectionLine = (c: Connection, repoCount: number): string =>
	c.status === "failed" ? "Stopped answering"
		: c.status === "expired" ? "Sign-in expired"
			: c.status === "available" ? (c.description ?? "Not connected")
				: ["Connected", c.account, c.repos === undefined || c.repos.length === repoCount ? null : c.repos.length === 0 ? "no repositories" : formatCount(c.repos.length, "repository", "repositories")]
					.filter((x) => x != null).join(" · ")

/**
 * One app as the kit's connector card draws it, on either host: what it may do, the repositories
 * whose agents use it, why it stopped, and the step to take.
 */
export const connectorOf = (
	c: Connection,
	repos: ReadonlyArray<{ readonly id: string; readonly name: string }>,
	o: { readonly busy: boolean },
): ConnectorCardProps => ({
	id: c.id, name: c.name, agentId: `agent-studio-connection:${c.id}`,
	status: o.busy ? (c.status === "connected" ? "disconnecting" : "connecting") : c.status,
	...(c.description === undefined ? {} : { description: c.description }),
	...(c.account === undefined ? {} : { account: c.account }),
	...(c.error === undefined || o.busy ? {} : { detail: c.error }),
	...(c.scopes === undefined ? {} : { permissions: c.scopes }),
	...(repos.length < 2 ? {} : {
		appliesTo: {
			legend: "Agents use it in",
			options: repos.map((r) => ({ value: r.id, label: r.name, checked: c.repos === undefined || c.repos.includes(r.id) })),
		},
	}),
	can: ["connect", "disconnect"],
	connectLabel: c.kind === "server" ? "Add" : "Connect",
	disconnectWarning: "Agents stop using it from their next step.",
})

/** The repositories to save after one is ticked or cleared: none left out means every one. */
export const connectionReposOf = (picked: ReadonlyArray<string>, all: ReadonlyArray<string>): ReadonlyArray<string> | null =>
	all.every((r) => picked.includes(r)) ? null : all.filter((r) => picked.includes(r))

/**
 * Lets an outside AI tool (an editor's agent, a script) use the studio with a token. Read lists and
 * reads workspaces; drive also starts them, sends messages and opens pull requests. Merging,
 * approvals and settings stay with people. The token is shown once, when the grant is made.
 */
export const AccessGrant = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what the person called the tool: "Editor on my laptop" */
	name: Schema.String,
	scope: Schema.Literals(["read", "drive"]),
	/** the repository it reaches, or "*" for every one */
	repo: Schema.String,
	expiresAt: Schema.String,
	status: Schema.Literals(["active", "revoked", "expired"]),
	lastUsedAt: Schema.optional(Schema.String),
})
export type AccessGrant = typeof AccessGrant.Type

export const StudioSettings = /* @__PURE__ */ Schema.Struct({
	repos: Schema.Array(RepoSettings),
	prompts: Schema.Array(SavedPrompt),
	connections: Schema.Array(Connection),
	/** grants for outside AI tools, newest first; absent when the runner offers none */
	grants: Schema.optional(Schema.Array(AccessGrant)),
	/** where a new workspace starts: the person's own default and each repository's (see `startingChoice`) */
	defaults: Schema.optional(Schema.Array(DefaultAgent)),
	/** who works in each repository and their role; absent when the runner keeps no people */
	access: Schema.optional(Schema.Array(RepoAccess)),
})
export type StudioSettings = typeof StudioSettings.Type

/** What a new grant may not be: unnamed, or lasting less than a day or more than a year. */
export const grantProblem = (input: { readonly name: string; readonly days: number }): string | null =>
	input.name.trim() === "" ? "Name the tool, so you know which grant to revoke."
		: !Number.isInteger(input.days) || input.days < 1 || input.days > 365 ? "Pick between 1 and 365 days."
			: null

/** A prompt's name is what's typed after the slash: lowercase letters, digits and dashes. */
export const promptNameProblem = (name: string, others: ReadonlyArray<string>): string | null =>
	name === "" ? "Give it a name."
		: !/^[a-z][a-z0-9-]*$/u.test(name) ? "Use lowercase letters, digits and dashes."
			: others.includes(name) ? `There’s already a /${name}.`
				: null

/** What `/name rest` sends: the body with `rest` for `$ARGUMENTS`, or after it when the body has none. */
export const expandPrompt = (body: string, args: string): string => {
	const rest = args.trim()
	if (body.includes("$ARGUMENTS")) return body.replaceAll("$ARGUMENTS", rest)
	return rest === "" ? body : `${body}\n\n${rest}`
}

/** A message that starts with a saved prompt's slash command, sent as the prompt; any other message as typed. */
export const withPrompts = (text: string, prompts: ReadonlyArray<SavedPrompt>): string => {
	const match = /^\/([a-z][a-z0-9-]*)(?:\s+([\s\S]*))?$/u.exec(text.trim())
	const prompt = match === null ? undefined : prompts.find((p) => p.name === match[1])
	return prompt === undefined ? text : expandPrompt(prompt.body, match?.[2] ?? "")
}

/** Dollars typed in a field: a positive number, or null when blank. Undefined when it isn't a number. */
export const dollarsOf = (text: string): number | null | undefined => {
	const t = text.trim().replace(/^\$/u, "")
	if (t === "") return null
	const n = Number(t)
	return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined
}
