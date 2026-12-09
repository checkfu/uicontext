import { Schema } from "effect"
import type { Embed } from "../../../Blocks.ts"
import type { ConnectedApp } from "./Settings.ts"

// A link on a page as a card. A link into a connected app that may show previews reads as what it
// is (a doc's title and owner, a ticket's subject and status), through the account that connected
// the app; any other link is a plain bookmark of its address. Pure: the service reads what the app
// says about the link and hands it here.

/** The editor's `/` command that adds a link as a card. */
export const LINK = "link"

/** Where each sample app's links live. */
export const appHosts: Readonly<Record<string, string>> = {
	drive: "drive.oakline.example",
	tickets: "help.oakline.example",
	code: "code.oakline.example",
	chat: "chat.oakline.example",
	calendar: "calendar.oakline.example",
	crm: "crm.oakline.example",
}

/** What an app said about one of its links. */
export interface AppItem {
	readonly title: string
	readonly detail: string
}

export class LinkRefused extends Schema.TaggedError<LinkRefused>()("LinkRefused", { reason: Schema.String }) {}

/** The address, if it's one a browser opens. */
export const webAddress = (text: string): URL | null => {
	const trimmed = text.trim()
	if (trimmed === "") return null
	try {
		const url = new URL(/^[a-z][a-z0-9+.-]*:/iu.test(trimmed) ? trimmed : `https://${trimmed}`)
		return url.protocol === "https:" || url.protocol === "http:" ? url : null
	} catch {
		return null
	}
}

/** The connected app a link is in, when it may show it to `me`: connected, working, previews on, and shared or theirs. */
export const previewApp = (url: URL, apps: ReadonlyArray<ConnectedApp>, me: string): ConnectedApp | undefined => {
	const app = apps.find((a) => appHosts[a.id] === url.hostname.toLowerCase())
	if (app === undefined || app.account === undefined || app.broken !== undefined || !app.uses.includes("previews")) return undefined
	return app.shared || app.by === me ? app : undefined
}

/** A bookmark's title from its address: the last part of the path in words, or the site. */
const bookmarkTitle = (url: URL): string => {
	const last = decodeURIComponent(url.pathname.split("/").filter((p) => p !== "").at(-1) ?? "")
	const words = last.replace(/\.[a-z0-9]+$/iu, "").replace(/[-_]+/gu, " ").trim()
	return words === "" ? url.hostname.replace(/^www\./u, "") : words.charAt(0).toUpperCase() + words.slice(1)
}

/**
 * The card for `url`: the app's, when it may preview and knows the link; otherwise a bookmark. An
 * app that can't preview this link says why under the bookmark, so the person knows what to fix.
 */
export const linkCard = (url: URL, id: string, app: ConnectedApp | undefined, item: AppItem | undefined, blocked?: ConnectedApp): Embed => {
	const href = url.toString()
	if (app !== undefined && item !== undefined) return { kind: app.name, id, title: item.title, detail: item.detail, href }
	const site = url.hostname.replace(/^www\./u, "")
	const note = blocked === undefined ? null
		: blocked.broken !== undefined ? `${blocked.name}: ${blocked.broken}`
			: blocked.account === undefined ? `Connect ${blocked.name} to preview it`
				: !blocked.uses.includes("previews") ? `${blocked.name} doesn’t show previews`
					: `${blocked.name} isn’t shared with you`
	return { kind: "Link", id, title: bookmarkTitle(url), detail: note === null ? site : `${site} · ${note}`, href }
}
