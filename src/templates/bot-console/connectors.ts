import { Effect } from "effect"
import type { CatalogConnector, ConnectorStatus } from "../../Connect.core.ts"
import { formatList } from "../../domain/Format.ts"
import { roundTrip } from "../shared/sample.ts"
import { type Bot, connections } from "./domain/Bot.ts"

// The apps bots work in, as the Connections page and screen draw them: which bots use each, and what
// stops when one isn't connected. A real backend runs each sign-in; the sample answers after a round trip.

/** Where each app stands in the sample: the calendar isn't connected, and Social's sign-in expired. */
export const initialConnectorStatus = (): Record<string, ConnectorStatus> =>
	Object.fromEntries(connections.map((c) => [c.id, c.id === "calendar" ? "available" : c.id === "social" ? "expired" : "connected"]))

/** A sign-in in flight doesn't survive a reload: it goes back to where it stood. */
export const settledStatus = (status: Readonly<Record<string, ConnectorStatus>>): Record<string, ConnectorStatus> =>
	Object.fromEntries(Object.entries(status).map(([id, s]) => [id, s === "connecting" ? initialConnectorStatus()[id] ?? "available" : s]))

/** Stands in for an app's sign-in. */
export const signIn: Effect.Effect<void> = roundTrip(Effect.void)

/** Each app as a catalog card: its status, account, the bots that use it, and why a broken one matters. */
export const connectorsOf = (bots: ReadonlyArray<Bot>, status: Readonly<Record<string, ConnectorStatus>>): ReadonlyArray<CatalogConnector> =>
	connections.map((c): CatalogConnector => {
		const state = status[c.id] ?? "available"
		const names = bots.filter((b) => b.connections.includes(c.id)).map((b) => b.name)
		const using = names.length === 0 ? undefined : formatList(names, "en-US")
		return {
			id: c.id, name: c.name, description: c.description, category: c.category, status: state,
			...(state === "connected" || state === "expired" ? { account: c.account } : {}),
			// a connection that isn't working names its bots in the line under it instead
			...(using === undefined || state !== "connected" ? {} : { usedBy: `Used by ${using}` }),
			...(state === "expired" ? { detail: `Its sign-in expired. ${using ?? "Bots"} can't use it until you reconnect.` }
				: using !== undefined && (state === "available" || state === "disconnected") ? { detail: `${using} can't use it until you connect it.` }
				: {}),
			can: ["connect", "disconnect"],
			disconnectWarning: using === undefined ? "No bot uses it yet." : `${using} stop using it.`,
		}
	})
