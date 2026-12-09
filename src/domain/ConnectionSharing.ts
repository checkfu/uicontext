import { Schema } from "effect"

// Connected accounts belong to the member who signed in. Each member sees their own, plus the ones
// their owners shared with the workspace. The workspace says whose connections may be shared:
// anyone who builds, only owners and admins, or nobody. Only its owner shares a connection, and
// taking a share back is never refused.

/** Who may share a connection with the workspace. */
export const SharingPolicy = /* @__PURE__ */ Schema.Literals(["builders", "admins", "nobody"])
export type SharingPolicy = typeof SharingPolicy.Type

export const isSharingPolicy = (value: string): value is SharingPolicy => value === "builders" || value === "admins" || value === "nobody"

export const sharingPolicies: ReadonlyArray<{ readonly value: SharingPolicy; readonly label: string }> = [
	{ value: "builders", label: "Anyone who builds" },
	{ value: "admins", label: "Only owners and admins" },
	{ value: "nobody", label: "Nobody" },
]

/** The parts of a connection sharing reads: who owns it and whether the workspace may use it. */
export interface OwnedConnection {
	readonly owner: string
	readonly shared: boolean
}

/** Whether `me` sees a connection: it's theirs, or its owner shared it. */
export const visibleTo = (connection: OwnedConnection, me: string) => connection.owner === me || connection.shared

/** Whether someone with workspace `role` may share their connections under `policy`. Viewers never do. */
export const mayShare = (policy: SharingPolicy, role: string) =>
	role !== "viewer" && (policy === "builders" || (policy === "admins" && (role === "owner" || role === "admin")))

/** Why `me` can't share or stop sharing `connection`; undefined when they may. */
export const shareRefusal = (options: {
	readonly connection: OwnedConnection
	readonly shared: boolean
	readonly me: string
	readonly role: string
	readonly policy: SharingPolicy
	/** the owner's name: "Only Priya Sethi can share it." */
	readonly ownerName: string
}): string | undefined => {
	const { connection, shared, me, role, policy } = options
	if (connection.owner !== me) return `Only ${options.ownerName} can share it.`
	if (!shared || mayShare(policy, role)) return undefined
	if (role === "viewer") return "Viewers can’t share connections."
	return policy === "nobody" ? "Sharing connections is turned off for this workspace." : "Only owners and admins may share connections."
}

/** Whose it is, in a few words: "Yours, shared with the workspace", "Yours, not shared", "Shared by Priya Sethi". */
export const ownerLine = (connection: OwnedConnection, me: string, ownerName: string) =>
	connection.owner === me ? (connection.shared ? "Yours, shared with the workspace" : "Yours, not shared") : `Shared by ${ownerName}`

/** What a policy change means, for the setting's description. */
export const sharingHint = "A connection is its owner’s until they share it with the workspace. This says who may share. Taking a share back is always allowed."
