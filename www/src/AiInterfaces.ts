import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { blockHref } from "./BlockCatalog.ts"
import { componentHref } from "./components.ts"
import { aiInterfacesHref, DocHeader } from "./Docs.ts"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import { color, weight } from "../../src/tokens.stylex.ts"
import { Paragraph, prose } from "./prose.ts"

export const patterns = [
	{
		id: "conversation",
		title: "Build a conversation",
		description: "A place to ask, watch the reply arrive and scroll back.",
		links: [
			["Conversation", componentHref("conversation"), "Saved messages and their actions."],
			["Conversation Viewport", componentHref("conversation-viewport"), "Follows new replies, and brings people back to the latest."],
			["Composer", componentHref("composer"), "Takes a message and its attachments."],
			["Streaming Text", componentHref("streaming-text"), "The reply and its tool activity as they arrive."],
			["Citations", componentHref("citations"), "Links claims in a reply to their sources."],
		],
	},
	{
		id: "decisions",
		title: "Ask for a decision",
		description: "Show what needs a person, the exact target and the choices. Keep the answer visible afterwards.",
		links: [
			["Question", componentHref("question"), "Asks for an answer before the work goes on."],
			["Approval", componentHref("approval"), "A proposed action, then the decision on it."],
			["Tool Confirmation", componentHref("tool-confirmation"), "Confirms an agent’s action before it changes anything."],
			["Inbox", componentHref("inbox"), "Questions and approvals from background work, in one place."],
		],
	},
	{
		id: "runs",
		title: "Follow work and review outputs",
		description: "Show whether work is queued, running, waiting or done, and what it changed.",
		links: [
			["Run History", componentHref("run-history"), "Runs, each linking to its details."],
			["AI Summary", componentHref("ai-summary"), "The result, with any follow-up actions."],
			["Artifact", componentHref("artifact"), "A file or other output from the work."],
			["Diff", componentHref("diff"), "Added and removed lines, to review before a change applies."],
		],
	},
	{
		id: "context",
		title: "Manage agent context",
		description: "Let people see what an agent knows and correct it. Your app owns access, storage and outcomes.",
		links: [
			["Memory", componentHref("memory"), "Saved context to review, correct, forget or reset."],
			["Agent Settings", componentHref("agent-settings"), "An agent’s instructions and settings."],
			["Agent Tools", componentHref("agent-tools"), "The page actions your app lets agents take."],
		],
	},
	{
		id: "app-starters",
		title: "Start from a working screen",
		description: "Blocks add the layout and working interactions around the pieces.",
		links: [
			["Chat", blockHref("ai-chat"), "A chat app with streaming, files and sharing."],
			["Agent workspace", blockHref("agent-workspace"), "Instructions and a proposed action to review, in one place."],
			["Agent studio", blockHref("agent-studio"), "Coding agents in parallel, with their changes to review and merge."],
			["Work", blockHref("work"), "Outcomes handed to an agent, with approvals and the files it makes."],
		],
	},
] as const

// each pattern's pieces: a name, then what it's for
const styles = stylex.create({
	links: { display: "grid", margin: 0, borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: color.line },
	row: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(9rem, 1fr) minmax(0, 2.5fr)", "@media (max-width: 48rem)": "1fr" },
		rowGap: "0.25rem",
		columnGap: "1rem",
		paddingBlock: "0.75rem",
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	name: { fontWeight: weight.medium, fontSize: "0.9375rem" },
	link: { textUnderlineOffset: "0.2em" },
	detail: { margin: 0, color: color.muted, fontSize: "0.9375rem" },
})

export const aiInterfaceLinks = patterns.map(({ id, title }) => [id, title] as const)

export function AiInterfaces<M>(h: Html.H<M>): View.Content<M> {
	return h.article.attrs({ "data-copy-page": "", ...sx(prose.page) }).children(
		DocHeader(h, {
			path: aiInterfacesHref,
			trail: [{ href: "/docs", label: "Docs" }, { label: "AI interfaces" }],
			title: "AI interfaces",
			description: "Which pieces to use, from the first message to the result someone reviews.",
		}),
		patterns.map(({ id, title, description, links }) =>
			h.section.key(id).attrs({ id, ...sx(prose.section) }).children(
				h.h2.attrs(sx(prose.sectionTitle)).children(title),
				Paragraph(h, description),
				h.dl.attrs(sx(styles.links)).children(
					links.map(([label, href, detail]) => h.div.key(href).attrs(sx(styles.row)).children(
						h.dt.attrs(sx(styles.name)).children(h.a.attrs({ href, ...sx(styles.link) }).children(label)),
						h.dd.attrs(sx(styles.detail)).children(detail),
					)),
				),
			),
		),
	)
}
