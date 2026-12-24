import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../../src/Sx.ts"
import { TableOfContents } from "../../../../src/TableOfContents.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	// the text scrolls in a panel here; a whole page that scrolls works the same
	panel: {
		position: "relative",
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) 11rem",
		gap: space.xxl,
		inlineSize: "100%",
		maxBlockSize: 340,
		overflowY: "auto",
		overscrollBehavior: "contain",
		padding: space.xxl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	contents: { position: "sticky", insetBlockStart: 0, alignSelf: "start" },
	heading: { margin: 0, marginBlockEnd: space.md, fontSize: font.lg, fontWeight: weight.semibold, scrollMarginBlockStart: space.xl },
	text: { margin: 0, marginBlockEnd: space.xl, fontSize: font.base, lineHeight: leading.prose, color: color.muted },
})

const sections = [
	{
		id: "guide-start", level: 2, text: "Before you start",
		body: [
			"Ask an owner to add you to the workspace. You need a member's access to connect an account, and an admin's to share it with the team.",
			"Have the account's own sign-in at hand. If your company signs in through a provider, start there: the service recognizes you from it, and asks nothing else.",
		],
	},
	{
		id: "guide-connect", level: 2, text: "Connect an account",
		body: [
			"Open Settings, then Connections, and pick the service. You sign in on its own page, and it sends you back here with the account listed.",
			"The first sync brings the last 90 days. It takes a few minutes for most accounts and up to an hour for a large one, and you can keep working while it runs.",
		],
	},
	{
		id: "guide-scopes", level: 3, text: "What it can read",
		body: [
			"A connection reads what you can read, and no more. Turn a scope off and the pages that used it say so, instead of showing old data.",
			"It writes only where you allow it. Each write is listed in the connection's log with the person or the workflow that asked for it.",
		],
	},
	{
		id: "guide-share", level: 3, text: "Share it with a team",
		body: [
			"A shared connection acts as the workspace, not as you, so it keeps working after you leave. Its log shows who used it and when.",
			"Share it with one team first. You can widen it later, and taking it back stops every workflow that used it at its next step.",
		],
	},
	{
		id: "guide-trouble", level: 2, text: "When it stops working",
		body: [
			"Most failures are an expired sign-in. Reconnect from the banner on the page, and the sync picks up where it stopped.",
			"If that fails twice, send us the reference under the error. It names the request, so we can find it without asking for your data.",
			"A service that is down shows its own notice. Nothing is lost: we try again every few minutes, then once an hour, until it answers.",
		],
	},
]

export const ConnectGuide = <M>(h: Html.H<M>) =>
	h.div.attrs({ role: "region", "aria-label": "Connecting an account", tabindex: "0", ...sx(styles.panel) }).children(
		h.div.children(sections.map(({ id, level, text, body }) =>
			h.section.key(id).children(
				(level === 2 ? h.h2 : h.h3).attrs({ id, ...sx(styles.heading) }).children(text),
				body.map((words, i) => h.p.key(`${i}`).attrs(sx(styles.text)).children(words)),
			))),
		TableOfContents(h, { items: sections, title: "On this page", style: styles.contents }),
	)

export const example = { title: "Beside a guide", description: "Scroll the text: the list marks the heading you've reached.", stage: "fill" }
