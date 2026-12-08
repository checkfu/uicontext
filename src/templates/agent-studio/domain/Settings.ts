import { Schema } from "effect"

// The studio's settings: how each repository's worktrees start (setup, the command that runs the
// app, its environment) and what its agents may spend; the prompts saved as slash commands; and the
// apps and tool servers agents can use.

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
})
export type RepoSettings = typeof RepoSettings.Type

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
	status: Schema.Literals(["available", "connected", "failed"]),
	account: Schema.optional(Schema.String),
})
export type Connection = typeof Connection.Type

export const StudioSettings = /* @__PURE__ */ Schema.Struct({
	repos: Schema.Array(RepoSettings),
	prompts: Schema.Array(SavedPrompt),
	connections: Schema.Array(Connection),
})
export type StudioSettings = typeof StudioSettings.Type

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
