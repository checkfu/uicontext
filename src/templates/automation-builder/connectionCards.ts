import type { CatalogConnector } from "../../Connect.core.ts"
import { appOf, apps, type Connection } from "./domain/Apps.ts"

// The connections as the kit's connector cards, for the browser's page and the phone's screen alike:
// each account with where it stands and what relies on it, and every app that signs in.

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** One connected account as a card: where it stands and what relies on it. */
export const accountCard = (c: Connection, busy: string | null): CatalogConnector => {
	const app = appOf(c.app)
	const used = c.usedIn ?? 0
	return {
		id: c.id, agentId: `connection:${c.id}`, name: app?.name ?? c.app, category: app?.category ?? "Apps",
		description: app?.description ?? "", account: c.label,
		status: busy === c.id ? "connecting" : c.status === "expired" ? "expired" : "connected",
		...(c.status === "expired" && c.reason !== undefined ? { detail: `Sign in again: ${c.reason}` } : {}),
		usedBy: used === 0 ? "Not used by any workflow" : `Used in ${plural(used, "workflow", "workflows")}`,
		can: ["connect", "disconnect"],
		...(used === 0 ? {} : { disconnectWarning: `${plural(used, "workflow stops", "workflows stop")} at the step that uses this account until you choose another.` }),
		connectLabel: "Reconnect",
		layout: "row",
	}
}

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
