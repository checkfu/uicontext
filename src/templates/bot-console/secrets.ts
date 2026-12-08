import { Redacted } from "effect"
import type { Outcome } from "../../domain/Outcome.ts"
import type { VaultItem } from "../../Secret.ts"
import { type BotSecret, loginStages } from "./domain/Bot.ts"
import type { SecretChange } from "./writes.ts"

// What the browser's panel and the phone's screen both read from a bot's secrets: its logins with
// where each sign-in stands, and every secret as a vault row. Values never pass through here.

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

/** Every secret as a vault row: its name, what it is, where it goes, and who saved it. */
export const vaultItemsOf = (secrets: ReadonlyArray<BotSecret>, outcome: Outcome | null): ReadonlyArray<VaultItem> =>
	secrets.map((s) => ({
		id: s.id,
		name: s.name,
		kind: s.kind === "key" ? "Key" : "Login",
		detail: s.kind === "key" ? `Sent only to ${s.host}` : `${s.username ?? ""} · ${s.host}`,
		saved: { at: s.savedAt, actor: { id: s.savedBy, name: s.savedBy, kind: "person" } },
		...(s.stage === "rejected" ? { expires: "Turned away", expired: true } : {}),
		inputs: [{ name: "value", label: s.kind === "key" ? "New value" : "New password" }],
		removeWarning: s.kind === "key" ? `Anything that sends $${s.name} fails until you add it again.` : `The bot can't sign in to ${s.host} until you add it again.`,
		...(outcome !== null && outcome.request === s.id ? { outcome } : {}),
	}))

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
