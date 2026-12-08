import { Redacted } from "effect"
import { type AppAccount, type BotSecret, loginStages, possessive } from "./domain/Bot.ts"
import type { SecretChange } from "./writes.ts"

// What the browser's panel and the phone's screen both read from a bot's secrets: its logins with
// where each sign-in stands, and who signs in to each app. Values never pass through here.

/** The request id an outcome carries for a change. */
export const requestOf = (change: SecretChange) =>
	change._tag === "Add" ? "add" : change._tag === "SignIn" ? `signin:${change.secret}` : change.secret

/** A bot's logins, with the words and tone for where each sign-in stands. */
export const loginsOf = (secrets: ReadonlyArray<BotSecret>) =>
	secrets.flatMap((s) => {
		if (s.kind !== "login") return []
		const stage = s.stage ?? "stored"
		return [{
			id: s.id, name: s.name, host: s.host, username: s.username ?? "", note: s.note, stage: loginStages[stage],
			/** a login that isn't in signs in; one turned away takes a new password first */
			canSignIn: stage === "stored",
			needsPerson: stage === "needsPerson",
		}]
	})

const text = (values: Readonly<Record<string, Redacted.Redacted<string>>>, name: string) => {
	const value = values[name]
	return value === undefined ? "" : Redacted.value(value)
}

/** A new secret from the form's values: the name, site and username are plain; the value stays redacted. */
export const addOf = (kind: "key" | "login", values: Readonly<Record<string, Redacted.Redacted<string>>>): SecretChange => {
	const host = text(values, "host").trim()
	const name = kind === "key" ? text(values, "name") : `${host.split(".")[0] ?? "site"}_login`
	return { _tag: "Add", kind, name, host, value: values["value"] ?? Redacted.make(""), ...(kind === "login" ? { username: text(values, "username") } : {}) }
}

/** Who signs in to an app: everyone with the one shared account, or each person with their own. */
export const accountLine = (bot: string, a: AppAccount) =>
	a.sharedBy === null ? "Each person signs in with their own account." : `Everyone on ${possessive(bot)} team uses ${a.account}. Shared by ${a.sharedBy}.`
