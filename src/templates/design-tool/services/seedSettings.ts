import { defaultAppearance, defaultPersonal } from "../../../domain/Appearance.ts"
import { sampleNow } from "../../shared/clock.ts"
import type { DesignSettings } from "../domain/Settings.ts"
import { collaborators, me } from "./seed.ts"

// The sample team's settings: four people and the design agent, two invitations (one expired), two
// outside apps connected and one expired, a grant that lets a coding agent read for Alex and one that ended, what they did
// today, and the month's spend near its limit with one run going.

const minutesAgo = (n: number) => new Date(Date.parse(sampleNow) - n * 60_000).toISOString()
const daysFromNow = (n: number) => new Date(Date.parse(sampleNow) + n * 86_400_000).toISOString()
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
	triggers: [
		{ id: "trigger-ready", label: "Issues ready for design", source: "hook", app: "Issue tracker", events: "issue.labeled, issue.opened", stage: "listening", address: "https://design.example.com/hooks/trigger-ready" },
		{ id: "trigger-briefs", label: "New briefs", source: "poll", app: "Team docs", events: "*", stage: "failing", tool: "recent_pages", every: 15, checkedAt: minutesAgo(50), reason: "Team docs asked to sign in again" },
		{ id: "trigger-feedback", label: "Feedback in chat", source: "hook", app: "Team chat", events: "message", stage: "paused", address: "https://design.example.com/hooks/trigger-feedback" },
	],
	triggerEvents: [
		{ id: "e1", trigger: "trigger-ready", kind: "issue.labeled", stage: "taken", at: minutesAgo(12), preview: "“Streak freeze” labeled ready for design" },
		{ id: "e2", trigger: "trigger-ready", kind: "issue.opened", stage: "ignored", at: minutesAgo(48), preview: "“Crash on launch” has no design label" },
		{ id: "e3", trigger: "trigger-ready", kind: "issue.labeled", stage: "taken", at: minutesAgo(60 * 5), preview: "“Paywall copy” labeled ready for design" },
		{ id: "e4", trigger: "trigger-briefs", kind: "page.created", stage: "failed", at: minutesAgo(50), preview: "Couldn’t read the page: sign in again" },
	],
	grants: [
		{ id: "grant-coder", client: "Coding agent on Alex's laptop", level: 1, reach: [], issuedAt: minutesAgo(60 * 24 * 9), expiresAt: daysFromNow(21), lastUsedAt: minutesAgo(6), calls: 48 },
		{ id: "grant-script", client: "Token export script", level: 2, reach: ["Design system"], issuedAt: minutesAgo(60 * 24 * 40), expiresAt: minutesAgo(60 * 24 * 10), lastUsedAt: minutesAgo(60 * 24 * 11), calls: 9 },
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
