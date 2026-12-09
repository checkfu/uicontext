import { defaultAppearance, defaultPersonal } from "../../../domain/Appearance.ts"
import { sampleNow } from "../../shared/clock.ts"
import type { DesignSettings } from "../domain/Settings.ts"
import { collaborators, me } from "./seed.ts"

// The sample team's settings: four people and the design agent, two invitations (one expired), two
// outside apps connected and one expired, two AI clients with one acting for Alex, what they did
// today, and the month's spend near its limit with one run going.

const minutesAgo = (n: number) => new Date(Date.parse(sampleNow) - n * 60_000).toISOString()
const [priya, tom, leah] = [collaborators[0]!, collaborators[1]!, collaborators[2]!]
const alex = { id: me.id, name: me.name, kind: "person" as const }
const coder = { id: "client-coder", name: "Coding agent on Alex's laptop", kind: "agent" as const }

export const seedSettings: DesignSettings = {
	me: me.id,
	members: [
		{ id: me.id, name: me.name, kind: "person", email: "alex@studio.example", role: "owner" },
		{ id: priya.id, name: priya.name, kind: "person", email: "priya@studio.example", role: "admin" },
		{ id: tom.id, name: tom.name, kind: "person", email: "tom@studio.example", role: "member" },
		{ id: leah.id, name: leah.name, kind: "person", email: "leah@studio.example", role: "member" },
		{ id: "agent", name: "Design agent", kind: "agent", role: "member" },
		{ id: "jun", name: "Jun Park", kind: "person", email: "jun@freelance.example", role: "guest" },
	],
	invitations: [
		{ id: "invite-sam", email: "sam@studio.example", role: "member", sent: "Sent Nov 28 by Alex" },
		{ id: "invite-ola", email: "ola@studio.example", role: "guest", sent: "Sent Nov 12 by Priya", expired: true },
	],
	teams: [],
	appearance: defaultAppearance,
	personal: defaultPersonal,
	apps: [
		{ id: "docs", name: "Team docs", category: "Docs", description: "Read briefs and specs when the agent drafts a screen.", status: "connected", account: "alex@studio.example", detail: "Synced 4 minutes ago", permissions: ["Read pages"], can: ["connect", "disconnect"], disconnectWarning: "The agent stops reading briefs." },
		{ id: "issues", name: "Issue tracker", category: "Planning", description: "Link frames to issues and mark them ready for dev.", status: "connected", account: "studio", owner: "Shared by Priya", usedBy: "Used on 3 files", permissions: ["Read issues", "Comment on issues"], can: ["connect", "disconnect"], disconnectWarning: "Frames keep their links, but status stops updating." },
		{ id: "images", name: "Stock images", category: "Assets", description: "Search photos and drop them into a frame.", status: "expired", detail: "Expired Nov 26", can: ["connect", "disconnect"] },
		{ id: "chat", name: "Team chat", category: "Communication", description: "Post a version to a channel when you name it.", status: "available", can: ["connect", "disconnect"] },
		{ id: "repo", name: "Code repository", category: "Developer tools", description: "Compare a frame to the built screen.", status: "available", can: ["connect", "disconnect"] },
	],
	clients: [
		{ id: "client-coder", name: "Coding agent on Alex's laptop", description: "Reads frames and tokens to build screens.", status: "connected", detail: "Can read · until Dec 30", permissions: ["Read files", "Read tokens"], can: ["connect", "disconnect"], connectLabel: "Allow", disconnectWarning: "Its next call is refused." },
		{ id: "client-desktop", name: "Desktop assistant", description: "Edits files when you ask it to.", status: "available", permissions: ["Read files", "Edit files"], can: ["connect", "disconnect"], connectLabel: "Allow" },
	],
	activity: [
		{ id: "a1", at: minutesAgo(6), actor: coder, onBehalfOf: alex, via: "MCP", action: "Read the tokens", kind: "read", target: { label: "Habit app — v2" }, result: { status: "succeeded" }, detail: "0.4 s" },
		{ id: "a2", at: minutesAgo(7), actor: coder, onBehalfOf: alex, via: "MCP", action: "Read a frame", kind: "read", target: { label: "Home — today" }, place: "Habit app — v2", result: { status: "succeeded" }, detail: "0.9 s" },
		{ id: "a3", at: minutesAgo(9), actor: coder, onBehalfOf: alex, via: "MCP", action: "Edited a layer", kind: "edit", target: { label: "Streak badge" }, place: "Habit app — v2", result: { status: "refused", reason: "This client can only read" } },
		{ id: "a4", at: minutesAgo(60 * 26), actor: coder, onBehalfOf: alex, via: "MCP", action: "Listed files", kind: "read", result: { status: "succeeded" }, detail: "0.2 s" },
		{ id: "a5", at: minutesAgo(60 * 27), actor: coder, onBehalfOf: alex, via: "MCP", action: "Exported a frame", kind: "export", target: { label: "Onboarding — welcome" }, place: "Habit app — v2", result: { status: "failed", reason: "The frame was deleted" } },
	],
	spend: {
		used: 812_400,
		limit: 1_000_000,
		runs: [
			{ id: "r1", what: "Variations of the home screen", by: me.name, at: minutesAgo(2), status: "running", tokens: 60_000 },
			{ id: "r2", what: "Critique of Flows", by: priya.name, at: minutesAgo(40), status: "settled", tokens: 18_200 },
			{ id: "r3", what: "Empty state for Today", by: me.name, at: minutesAgo(95), status: "settled", tokens: 41_750 },
			{ id: "r4", what: "Dark theme for the style guide", by: tom.name, at: minutesAgo(60 * 20), status: "refused", tokens: 0, reason: "Would go over the month's limit" },
		],
	},
}
