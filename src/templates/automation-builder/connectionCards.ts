import type { CatalogConnector } from "../../Connect.core.ts"
import { mayShare, ownerLine, shareRefusal, type SharingPolicy } from "../../domain/ConnectionSharing.ts"
import type { WorkspaceAdmin } from "../../domain/WorkspaceAdmin.ts"
import { appOf, apps, type Connection } from "./domain/Apps.ts"
import { builder, type Workspace } from "./domain/Workflow.ts"

// The connections as the kit's connector cards, for the browser's page and the phone's screen alike:
// each account with whose it is, where it stands and what relies on it, and every app that signs in.

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Who's looking, for whose each connection is and what they may do with it. */
export interface Viewer {
	readonly me: string
	readonly role: string
	readonly policy: SharingPolicy
	/** member names by id */
	readonly names: ReadonlyMap<string, string>
}

/** The viewer from the members and the workspace, once both have loaded. */
export const viewerOf = (admin: WorkspaceAdmin | null, workspace: Workspace | null): Viewer => ({
	me: builder.id,
	role: admin?.members.find((m) => m.id === builder.id)?.role ?? "viewer",
	policy: workspace?.sharing ?? "nobody",
	names: new Map((admin?.members ?? []).map((m) => [m.id, m.name])),
})

/** What a connection card's second button asks: share it, or take the share back. */
export const shareStep = (c: Connection, viewer: Viewer) =>
	c.owner !== viewer.me ? undefined
		: c.shared ? { label: "Stop sharing" }
		: mayShare(viewer.policy, viewer.role) ? { label: "Share with the workspace" }
		: undefined

/** One connected account as a card: whose it is, where it stands and what relies on it. Only its owner reconnects, disconnects or shares it. */
export const accountCard = (c: Connection, busy: string | null, viewer: Viewer): CatalogConnector => {
	const app = appOf(c.app)
	const used = c.usedIn ?? 0
	const owner = viewer.names.get(c.owner) ?? "its owner"
	const mine = c.owner === viewer.me
	const share = shareStep(c, viewer)
	return {
		id: c.id, agentId: `connection:${c.id}`, name: app?.name ?? c.app, category: app?.category ?? "Apps",
		description: app?.description ?? "", account: c.label, owner: ownerLine(c, viewer.me, owner),
		status: busy === c.id ? "connecting" : c.status === "expired" ? "expired" : "connected",
		...(c.status !== "expired" ? {} : mine ? (c.reason === undefined ? {} : { detail: `Sign in again: ${c.reason}` }) : { detail: `Waiting for ${owner} to sign in again` }),
		usedBy: used === 0 ? "Not used by any workflow" : `Used in ${plural(used, "workflow", "workflows")}`,
		can: mine ? ["connect", "disconnect"] : [],
		...(used === 0 ? {} : { disconnectWarning: `${plural(used, "workflow stops", "workflows stop")} at the step that uses this account until you choose another.` }),
		...(share === undefined ? {} : { secondary: share }),
		connectLabel: "Reconnect",
		layout: "row",
	}
}

/** Yours first, then what others shared, each in the order connected. */
export const byOwner = (connections: ReadonlyArray<Connection>, me: string) =>
	[...connections.filter((c) => c.owner === me), ...connections.filter((c) => c.owner !== me)]

/** Every app that signs in, to connect another account. */
export const appCards = (connections: ReadonlyArray<Connection>, busy: string | null): ReadonlyArray<CatalogConnector> =>
	apps.filter((a) => a.auth).map((a) => ({
		id: a.id, agentId: `app:${a.id}`, name: a.name, category: a.category, description: a.description,
		status: a.disabled !== undefined ? "unavailable" : busy === a.id ? "connecting" : "available",
		...(a.disabled === undefined ? {} : { lockedReason: a.disabled }),
		...(connections.some((c) => c.app === a.id) ? { connectLabel: "Connect another account", detail: plural(connections.filter((c) => c.app === a.id).length, "account connected", "accounts connected") } : {}),
	}))

/** What the screen says once an account connects or disconnects. */
export const connectedNotice = (app: string, label: string) => `Connected ${appOf(app)?.name ?? app} as ${label}. Steps that failed on it can be replayed now.`
export const accountName = (c: Connection) => `${appOf(c.app)?.name ?? c.app} · ${c.label}`

/** What the screen says once a share changes. */
export const sharedNotice = (label: string, shared: boolean) =>
	shared ? `Shared ${label} with the workspace. Anyone’s workflows may use it now.` : `Stopped sharing ${label}. Others’ steps that use it need another account.`

/** Why your own connections show no Share button, when they don't; nothing when they do or you have none. */
export const sharingNote = (connections: ReadonlyArray<Connection>, viewer: Viewer) => {
	const own = connections.find((c) => c.owner === viewer.me && !c.shared)
	return own === undefined ? undefined : shareRefusal({ connection: own, shared: true, me: viewer.me, role: viewer.role, policy: viewer.policy, ownerName: "" })
}
