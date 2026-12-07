import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { Actor } from "../../../../src/domain/Actor.ts"
import { Channel, type ChannelMessage } from "../../../../src/Channel.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: { display: "grid", blockSize: 620, inlineSize: "min(100%, 44rem)", overflow: "hidden", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
})

const maya: Actor = { id: "maya", name: "Maya Chen", kind: "person" }
const mira: Actor = { id: "mira", name: "Mira Patel", kind: "person" }
const ci: Actor = { id: "ci", name: "CI", kind: "integration" }

const messages: ReadonlyArray<ChannelMessage> = [
	{ id: "m1", actor: mira, at: "2026-12-01T10:02:00Z", body: "@Maya Chen can you check the pricing file before the review?", mentioned: true },
	{ id: "m2", actor: mira, at: "2026-12-01T10:03:00Z", body: "Here it is: https://design.northwind.dev/files/pricing-v4", pinned: true,
		links: [{ url: "https://design.northwind.dev/files/pricing-v4", site: "Northwind Design", title: "Pricing v4: mobile", description: "Comparison table with sticky plan names and the annual toggle." }],
		attachments: [{ id: "f1", name: "Pricing copy - final - v7 (Theo's edits).docx", size: 86_000, type: "application/msword", href: "#" }] },
	{ id: "m2b", actor: maya, at: "2026-12-01T10:05:00Z", body: "Sales asked the same thing yesterday:",
		forwarded: { actor: mira, at: "2026-11-30T16:40:00Z", where: "#sales-deals", body: "Does the annual toggle default to yearly on mobile too? Two prospects asked.", href: "#" } },
	{ id: "m3", actor: ci, at: "2026-12-01T10:20:00Z", body: "",
		card: { title: "Deploy #482 to staging failed", tone: "danger", fields: [{ label: "Step", value: "migrate" }, { label: "Error", value: "lock timeout" }], actions: [{ id: "retry", label: "Retry deploy", primary: true }] } },
	{ id: "m4", actor: maya, at: "2026-12-01T10:31:00Z", body: "Looks good, one nit on the annual toggle.", edited: true, saved: true },
	{ id: "m5", actor: maya, at: "2026-12-01T10:32:00Z", body: "", deleted: true },
	{ id: "m6", actor: maya, at: "2026-12-01T10:33:00Z", body: "Sending the mock in a minute", delivery: "pending" },
	{ id: "m7", actor: maya, at: "2026-12-01T10:34:00Z", body: "Mock attached", delivery: "failed" },
]

// A mention, a pinned link with its preview and a file, an app's card, an edited and saved message, one
// deleted, one sending and one that didn't send; hover a message for its bar, or long-press on a phone
export const MessageStates = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(Channel(h, {
		key: "states",
		props: { label: "#design-crit", messages, me: maya.id, now: "2026-12-01T12:00:00Z", timeZone: "UTC", can: ["react", "reply", "edit", "delete", "save"] },
	}))

export const example = { title: "Message states" }
