import { Schema } from "effect"
import type { Outcome } from "./Outcome.ts"

// Who may change a shared thing: a bot, a page, a workflow. Its owner picks one of three; the app
// asks `mayChange` before every change and shows `lockedReason` where the controls would be.
// Only the owner changes the policy itself.

/** Who may change it: only its owner, its owner and managers, or anyone it's shared with. */
export const ChangePolicy = /* @__PURE__ */ Schema.Literals(["owner", "managers", "anyone"])
export type ChangePolicy = typeof ChangePolicy.Type

export const isChangePolicy = (value: string): value is ChangePolicy => value === "owner" || value === "managers" || value === "anyone"

/** Where the viewer stands on the thing: its owner, a manager of it, or someone it's shared with. */
export type Standing = "owner" | "manager" | "member"

/** A workspace role's standing: its owner, admins as managers, and everyone else a member. */
export const standingOfRole = (role: string): Standing => (role === "owner" ? "owner" : role === "admin" ? "manager" : "member")

export const changePolicies: ReadonlyArray<{ readonly value: ChangePolicy; readonly label: string }> = [
	{ value: "owner", label: "Only the owner" },
	{ value: "managers", label: "Owner and managers" },
	{ value: "anyone", label: "Anyone it's shared with" },
]

/** The two choices for a thing with no managers, such as a workspace the whole team sees. */
export const ownerOrAnyone: ReadonlyArray<{ readonly value: ChangePolicy; readonly label: string }> = [
	{ value: "owner", label: "Only the owner" },
	{ value: "anyone", label: "Anyone" },
]

/** Whether someone of `standing` may change it under `policy`. */
export const mayChange = (policy: ChangePolicy, standing: Standing): boolean =>
	standing === "owner" || policy === "anyone" || (policy === "managers" && standing === "manager")

/**
 * Why someone of `standing` can't change it, to show in place of the controls; undefined when they
 * can. `owner` is the owner's name: "Only Tomás Lind can change Tally."
 */
export const lockedReason = (options: { readonly policy: ChangePolicy; readonly standing: Standing; readonly owner: string; readonly name: string }): string | undefined => {
	if (mayChange(options.policy, options.standing)) return undefined
	return options.policy === "owner"
		? `Only ${options.owner} can change ${options.name}.`
		: `Only ${options.owner} and managers can change ${options.name}.`
}

/** The policy as a choice row for SettingList: the owner picks it, anyone else sees it read-only. */
export const changePolicySetting = (options: {
	readonly id: string
	readonly value: ChangePolicy
	readonly standing: Standing
	/** the owner's name, for the read-only reason */
	readonly owner: string
	readonly outcome?: Outcome | undefined
	/** the choices offered; all three by default, `ownerOrAnyone` where there are no managers */
	readonly policies?: ReadonlyArray<{ readonly value: ChangePolicy; readonly label: string }> | undefined
	/** what stays open to everyone; "Everyone it's shared with can still use it." by default */
	readonly description?: string | undefined
}) => ({
	id: options.id,
	label: "Who can change it",
	description: options.description ?? "Everyone it's shared with can still use it.",
	options: (options.policies ?? changePolicies).map((p) => ({ ...p })),
	value: options.value,
	...(options.standing === "owner" ? {} : { readOnly: `Only ${options.owner} can change this.` }),
	...(options.outcome === undefined ? {} : { outcome: options.outcome }),
})
