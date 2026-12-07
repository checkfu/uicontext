import { Command, Component, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Actor } from "./domain/Actor.ts"
import { feedbackReasons } from "./domain/Chat.ts"
import { formatBytes } from "./domain/Upload.ts"
import { Message } from "./domain/Message.ts"
import { formatTime, type TimeFormat } from "./domain/Time.ts"
import { Button } from "./Button.ts"
import { Avatar } from "./Glyph.ts"
import { Menu as KitMenu } from "effect/ui/kit"
import { motionStyles } from "./Motion.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { Prose } from "./Prose.ts"
import { ArtifactLink } from "./Artifact.ts"
import { FileName } from "./FileList.ts"
import { Citation, splitCitations, CiteChip } from "./Cite.ts"
import { ToolCalls } from "./ToolCall.ts"
import { Reasoning, replyViews, settleStreaming, Thinking } from "./Stream.ts"
import { iconStroke } from "./IconStroke.ts"
import { only } from "./Emit.ts"
import { labels, localeOf, localeSource, timeZoneOf } from "./Locale.ts"
import { conversationLabels } from "./locale/en/conversation.ts"
import { MessageActionIcon, MessageAction, MessageAttachment, MessageArtifact, ConversationMessage } from "./Conversation.core.ts"

export { MessageActionIcon, MessageAction, MessageAttachment, MessageArtifact, ConversationMessage }

const { t } = labels(conversationLabels)

// Conversation: messages from people and agents, in order, with who wrote each, edits, and attribution
// ("on behalf of Ada"). Messages are the domain's Message: an `actor`, a Markdown `body` and an ISO
// `at`, formatted here with `locale` and `timeZone`. The app passes the messages as data; a message still being written can be a
// Stream placed as the last item with `pending`.
//
// The reader's own messages (`me`) are right-aligned bubbles with no header: they know who wrote
// them. Everyone else's open with one compact line (avatar, name, time) over the body. Consecutive
// messages from one actor within five minutes form a group and share that line. An agent message
// with no body yet shows a shimmering "Thinking…", and its reasoning folds into "Thought for 12s".
//
// A conversation is what an assistant and a person say to each other; a reply thread under a team
// message is Thread Pane. Two forms. `Conversation` is a view function for a read-only
// conversation. `ConversationView` is a component for one whose messages have actions (Copy, Retry, Edit, React, Delete): each message lists its own
// `actions`, shown as an icon bar that fades in on hover and on keyboard focus (always on touch
// screens), and a click reports `RequestedAction { message, action }`; the app decides. Agents see
// the latest messages and take an action through `ClickedMessageAction`, consequential by default,
// naming the message it applies to.

// --- grouping --------------------------------------------------------------------------------------

/** Messages from one actor closer together than this read as one turn. */
export const GROUP_WINDOW_MS = 5 * 60 * 1000

/** A message's place in its group: the first carries the header, the last ends the group's spacing. */
export interface Grouped<T> {
	readonly message: T
	readonly first: boolean
	readonly last: boolean
}

const sameDay = (a: Date, b: Date) =>
	a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/**
 * Whether `next` continues `previous`'s group: the same actor (and the same person it acts for),
 * on the same day, within `windowMs` of the message before it. A timestamp that isn't a date never
 * groups.
 */
export const continuesGroup = (
	previous: Pick<ConversationMessage, "actor" | "at" | "onBehalfOf">,
	next: Pick<ConversationMessage, "actor" | "at" | "onBehalfOf">,
	windowMs = GROUP_WINDOW_MS,
) => {
	if (previous.actor.id !== next.actor.id || previous.onBehalfOf?.id !== next.onBehalfOf?.id) return false
	const a = new Date(previous.at)
	const b = new Date(next.at)
	if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return false
	const gap = b.getTime() - a.getTime()
	return gap >= 0 && gap <= windowMs && sameDay(a, b)
}

/** Messages in order, each marked first or last in its group of consecutive messages from one actor. */
export const groupMessages = <T extends Pick<ConversationMessage, "actor" | "at" | "onBehalfOf">>(
	messages: ReadonlyArray<T>,
	windowMs = GROUP_WINDOW_MS,
): ReadonlyArray<Grouped<T>> =>
	messages.map((message, i) => ({
		message,
		first: i === 0 || !continuesGroup(messages[i - 1]!, message, windowMs),
		last: i === messages.length - 1 || !continuesGroup(message, messages[i + 1]!, windowMs),
	}))

// --- styles ----------------------------------------------------------------------------------------

// 16px line-art icons for the action bar, drawn as masks so they take the button's color
const icons = stylex.create({
	copy: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Crect%20x%3D%275.5%27%20y%3D%275.5%27%20width%3D%278%27%20height%3D%278%27%20rx%3D%271.8%27%2F%3E%3Cpath%20d%3D%27M10.5%205.5V4.3a1.8%201.8%200%200%200-1.8-1.8H4.3a1.8%201.8%200%200%200-1.8%201.8v4.4a1.8%201.8%200%200%200%201.8%201.8h1.2%27%2F%3E%3C%2Fsvg%3E")' } },
	retry: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M13.2%208A5.2%205.2%200%201%201%2011.6%204.3%27%2F%3E%3Cpath%20d%3D%27M13%202.5v3h-3%27%2F%3E%3C%2Fsvg%3E")' } },
	edit: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M9.8%203.4l2.8%202.8M2.8%2013.2l.6-3%207.1-7.1a1.4%201.4%200%200%201%202%200l.8.8a1.4%201.4%200%200%201%200%202l-7.1%207.1-3.4.2Z%27%2F%3E%3C%2Fsvg%3E")' } },
	react: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Ccircle%20cx%3D%278%27%20cy%3D%278%27%20r%3D%275.6%27%2F%3E%3Cpath%20d%3D%27M5.7%209.4a2.8%202.8%200%200%200%204.6%200M6%206.4h.01M10%206.4h.01%27%2F%3E%3C%2Fsvg%3E")' } },
	reply: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M6.5%204%203%207.5%206.5%2011%27%2F%3E%3Cpath%20d%3D%27M3.5%207.5h5.7a3.8%203.8%200%200%201%203.8%203.8V12%27%2F%3E%3C%2Fsvg%3E")' } },
	delete: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M3%204.5h10M6.5%204.5V3h3v1.5M4.5%204.5l.6%208.1a1%201%200%200%200%201%20.9h3.8a1%201%200%200%200%201-.9l.6-8.1%27%2F%3E%3C%2Fsvg%3E")' } },
	check: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.6%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M3.5%208.5l3%203%206-7%27%2F%3E%3C%2Fsvg%3E")' } },
	close: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M4.5%204.5l7%207m0-7-7%207%27%2F%3E%3C%2Fsvg%3E")' } },
	more: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M4%208h.01M8%208h.01M12%208h.01%27%20stroke-width%3D%272.2%27%2F%3E%3C%2Fsvg%3E")' } },
	good: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M5%207v6.5H2.8V7H5Zm0%200%202.4-4.4a1.4%201.4%200%200%201%202.6.8L9.6%206h3a1.3%201.3%200%200%201%201.3%201.5l-.8%204.8a1.4%201.4%200%200%201-1.4%201.2H5%27%2F%3E%3C%2Fsvg%3E")' } },
	bad: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M11%209V2.5h2.2V9H11Zm0%200-2.4%204.4a1.4%201.4%200%200%201-2.6-.8L6.4%2010h-3a1.3%201.3%200%200%201-1.3-1.5l.8-4.8A1.4%201.4%200%200%201%204.3%202.5H11%27%2F%3E%3C%2Fsvg%3E")' } },
	speak: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M2.5%206v4h2.3L8%2012.8V3.2L4.8%206H2.5Zm8-.8a3.5%203.5%200%200%201%200%205.6M12%203.5a6%206%200%200%201%200%209%27%2F%3E%3C%2Fsvg%3E")' } },
	stop: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M4.5%204.5h7v7h-7z%27%2F%3E%3C%2Fsvg%3E")' } },
	share: { "::before": { maskImage: 'url("data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%27http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%27%20viewBox%3D%270%200%2016%2016%27%20fill%3D%27none%27%20stroke%3D%27black%27%20stroke-width%3D%271.4%27%20stroke-linecap%3D%27round%27%20stroke-linejoin%3D%27round%27%3E%3Cpath%20d%3D%27M8%2010V2.5M5%205.5l3-3%203%203M3%209v4.5h10V9%27%2F%3E%3C%2Fsvg%3E")' } },
})
const iconOf = (action: MessageAction): MessageActionIcon | undefined =>
	action.icon ?? (Schema.is(MessageActionIcon)(action.id) ? action.id : undefined)

const styles = stylex.create({
	attachments: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, marginBlockStart: space.xs, padding: 0, listStyle: "none" },
	attachment: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		boxSizing: "border-box",
		maxInlineSize: "min(16rem, 100%)",
		minBlockSize: 32,
		paddingInline: space.sm,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.fg,
		fontSize: font.xs,
		textDecoration: "none",
	},
	// a chip narrower than its bubble gives way in its name, never past the bubble's edge
	attachmentItem: { display: "flex", minInlineSize: 0, maxInlineSize: "100%" },
	attachmentLink: {
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	attachmentKind: { flexShrink: 0, color: color.muted, fontWeight: 600, letterSpacing: "0.02em" },
	attachmentName: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 },
	attachmentSize: { flexShrink: 0, color: color.faint, fontVariantNumeric: "tabular-nums" },
	thread: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	// holds the list and its live region without adding a box to the layout
	frame: { display: "contents" },
	// a new message settles in with a short fade and rise
	message: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		gap: space.xs,
		minWidth: 0,
		paddingBlock: 2,
	},
	// space between groups; messages inside a group sit close
	groupStart: { marginBlockStart: { default: space.xl, ":first-child": 0 } },
	mineRow: { alignItems: "flex-end" },
	// in a narrow column who it's for and the time wrap under the name rather than squeezing it away
	head: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: space.sm,
		rowGap: 0,
		minWidth: 0,
		minHeight: 20,
		fontSize: font.sm,
		lineHeight: "20px",
	},
	// beside its 20px avatar, never pushed under it
	name: {
		minWidth: 0,
		maxWidth: `calc(100% - 20px - ${space.sm})`,
		fontWeight: 600,
		color: color.fg,
		letterSpacing: "-0.01em",
		whiteSpace: "nowrap",
		overflow: "hidden",
		textOverflow: "ellipsis",
	},
	behalf: { minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" },
	meta: { color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	// the reading size: a touch larger than the interface around it
	prose: { fontSize: 15, lineHeight: 1.6 },
	body: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0 },
	// the reader's own words: a soft bubble with even corners, no tail
	mine: {
		boxSizing: "border-box",
		maxWidth: "min(85%, 34rem)",
		paddingBlock: 10,
		paddingInline: 16,
		borderRadius: `calc(${corner.card} + 8px)`,
		backgroundColor: color.selected,
		color: color.fg,
	},
	// a floating bar at the message's top edge; it fades in while the message is hovered or focused
	tools: {
		position: "absolute",
		insetBlockStart: -6,
		insetInlineEnd: 0,
		zIndex: 1,
		display: "flex",
		alignItems: "center",
		gap: 1,
		padding: 2,
		borderRadius: corner.control,
		backgroundColor: color.overlay,
		boxShadow: elevation.raised,
		opacity: {
			default: 0,
			":focus-within": 1,
			[stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 },
			"@media (hover: none)": 1,
		},
		pointerEvents: { default: "none", ":focus-within": "auto", [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": "auto" }, "@media (hover: none)": "auto" },
		// the pointer sweeps across many messages: a quick fade, no travel
		transitionProperty: "opacity",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	// on touch screens the bar sits under the message instead of floating over the one above
	toolsTouch: {
		position: { default: "absolute", "@media (hover: none)": "static" },
		boxShadow: { default: elevation.raised, "@media (hover: none)": "none" },
		backgroundColor: { default: color.overlay, "@media (hover: none)": "transparent" },
		alignSelf: { default: "auto", "@media (hover: none)": "flex-start" },
	},
	// beside the reader's bubble, in the empty space to its left; on a touch screen only once the
	// message is tapped, so a phone's narrow column isn't lined with icons
	mineTools: {
		position: "static",
		flexShrink: 0,
		boxShadow: "none",
		backgroundColor: "transparent",
		display: { default: "flex", "@media (hover: none)": { default: "none", [stylex.when.ancestor(":focus-within")]: "flex" } },
	},
	// a message takes focus when tapped, which shows its actions on a touch screen
	focusable: { outline: "none" },
	mineLine: { display: "flex", flexDirection: "row-reverse", alignItems: "center", justifyContent: "flex-start", gap: space.xs, width: "100%", minWidth: 0 },
	tool: {
		boxSizing: "border-box",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		// a fingertip's target on touch screens
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		minWidth: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	// an icon button: the label stays the button's text (its accessible name), drawn at size zero
	iconTool: {
		width: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInline: 0,
		fontSize: 0,
		"::before": {
			content: "''",
			display: "block",
			width: 16,
			height: 16,
			backgroundColor: "currentColor",
			maskSize: "16px 16px",
			maskRepeat: "no-repeat",
			maskPosition: "center",
		},
	},
	danger: { color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.danger }, ":focus-visible": color.danger } },
	pendingBody: { minHeight: 24 },
	// editing one's own message in place: the bubble becomes a field with Cancel and Save
	editor: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		boxSizing: "border-box",
		width: "min(100%, 34rem)",
		padding: space.sm,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":focus-within": color.controlLine },
		backgroundColor: color.panel,
	},
	editField: {
		boxSizing: "border-box",
		width: "100%",
		minHeight: `calc(${density.control} + 12px)`,
		maxHeight: 320,
		margin: 0,
		paddingBlock: space.xs,
		paddingInline: space.sm,
		borderWidth: 0,
		resize: "none",
		fieldSizing: "content",
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: 15, "@media (pointer: coarse)": "1rem" },
		lineHeight: 1.6,
		outline: "none",
	},
	editBar: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
	editHint: { flexGrow: 1, color: color.faint, fontSize: font.xs },
	// "‹ 2 / 3 ›" under a message with more than one version
	branch: { display: "inline-flex", alignItems: "center", gap: 2, color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	branchMine: { alignSelf: "flex-end" },
	branchCount: { minWidth: "3.5ch", textAlign: "center" },
	visuallyHidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	// an assistant's actions under its reply, as AI chats place them: shown on hover and focus, and
	// always on the newest reply
	toolsBelow: {
		position: "static",
		alignSelf: "flex-start",
		marginInlineStart: -4,
		padding: 0,
		boxShadow: "none",
		backgroundColor: "transparent",
	},
	toolsPinned: { opacity: 1, pointerEvents: "auto" },
	pressed: { color: color.fg, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	choiceMenu: { display: "inline-flex" },
	menuPositioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: "none" },
	menuPopup: {
		boxSizing: "border-box",
		minWidth: 200,
		maxHeight: "min(60dvh, 24rem)",
		overflowY: "auto",
		overscrollBehavior: "contain",
		padding: space.xs,
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		outline: "none",
	},
	menuItem: {
		display: "flex",
		alignItems: "center",
		minHeight: density.control,
		paddingInline: space.md,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontSize: font.sm,
		cursor: "default",
		outline: "none",
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
	},
	menuSeparator: { height: 1, marginBlock: space.xs, marginInline: `calc(-1 * ${space.xs})`, backgroundColor: color.line },
	menuLabel: { paddingInline: space.md, paddingTop: space.xs, paddingBottom: space.xs, color: color.faint, fontSize: font.xs, fontWeight: 500 },
	artifacts: { display: "flex", flexDirection: "column", gap: space.sm, marginBlockStart: space.xs },
	sources: { gap: space.sm, paddingInlineStart: space.xs, paddingInlineEnd: space.md, borderRadius: corner.pill, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, fontVariantNumeric: "tabular-nums" },
	sourceMarks: { display: "inline-flex" },
	sourceMark: {
		display: "grid",
		placeItems: "center",
		width: 18,
		height: 18,
		marginInlineStart: { default: -5, ":first-child": 0 },
		borderRadius: corner.pill,
		backgroundColor: color.selected,
		boxShadow: `0 0 0 2px ${color.panel}`,
		color: color.muted,
		fontSize: 9,
		fontWeight: 700,
	},
	// versions and actions share a row under an assistant's reply
	belowRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minWidth: 0 },
	// a reply still arriving: a soft pulse where the next words will land
	streamDot: {
		display: "block",
		width: 8,
		height: 8,
		borderRadius: corner.pill,
		backgroundColor: color.fg,
		animationName: { default: stylex.keyframes({ "0%, 100%": { opacity: 0.25, transform: "scale(0.9)" }, "50%": { opacity: 1, transform: "none" } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1s",
		animationIterationCount: "infinite",
	},
	ended: { margin: 0, color: color.faint, fontSize: font.sm },
	endedFailed: { color: color.danger },
	imageChip: {
		display: "block",
		width: 96,
		height: 96,
		borderRadius: `calc(${corner.card} - 4px)`,
		overflow: "hidden",
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		backgroundColor: color.raised,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	image: { display: "block", width: "100%", height: "100%", objectFit: "cover" },
	// "What went wrong?" under a reply rated down
	feedback: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		boxSizing: "border-box",
		width: "min(100%, 34rem)",
		marginBlockStart: space.xs,
		padding: space.lg,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	feedbackHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	feedbackTitle: { margin: 0, fontSize: font.sm, fontWeight: 600 },
	reasons: { display: "flex", flexWrap: "wrap", gap: space.xs },
	reason: {
		display: "inline-flex",
		alignItems: "center",
		minHeight: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, border-color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	reasonOn: { borderColor: color.fg, backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	feedbackField: {
		boxSizing: "border-box",
		width: "100%",
		minHeight: 56,
		maxHeight: 160,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":focus": color.controlLine },
		borderRadius: corner.control,
		resize: "none",
		fieldSizing: "content",
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		lineHeight: 1.5,
		outline: "none",
		"::placeholder": { color: color.faint },
	},
})

/** A message's time as the reader reads it: the time of day, in their locale and time zone. */
const timeOf = (at: string, format: TimeFormat) => formatTime(at, format, { timeStyle: "short" })

/** The compact line over a group: avatar, name, who it's for, and the time. */
const header = <M>(h: Html.H<M>, actor: Actor, m: Pick<ConversationMessage, "at" | "onBehalfOf" | "edited" | "meta"> | null, format: TimeFormat) =>
	h.div.attrs(sx(styles.head)).children(
		Avatar(h, { id: actor.id, name: actor.name, agent: actor.kind !== "person" }, 20),
		h.span.attrs(sx(styles.name)).children(actor.name),
		m?.onBehalfOf !== undefined &&
			h.span.attrs({ title: t(h, "conversation.forName", { name: m.onBehalfOf.name }), ...sx(styles.meta, styles.behalf) }).children(t(h, "conversation.forName", { name: m.onBehalfOf.name })),
		m !== null && h.time.attrs({ datetime: m.at, ...sx(styles.meta) }).children(timeOf(m.at, format)),
		m?.edited && h.span.attrs(sx(styles.meta)).children(t(h, "conversation.edited")),
		m?.meta !== undefined && h.span.attrs(sx(styles.meta)).children(m.meta),
	)

/** A message's own content: reasoning, then the reply; "Thinking…" while an agent has nothing yet. */
/** "12 KB" */

/** "PDF", "TXT": the file's extension as a small label, or its kind from the media type */
const kindOf = (a: MessageAttachment) =>
	(/\.([a-z0-9]{1,4})$/iu.exec(a.name)?.[1] ?? a.type?.split("/")[1] ?? "file").slice(0, 4).toUpperCase()

const Attachments = <M>(h: Html.H<M>, attachments: ReadonlyArray<MessageAttachment>) =>
	attachments.length > 0 &&
	h.ul.attrs({ "aria-label": t(h, "conversation.attachments"), ...sx(styles.attachments) }).children(
		...attachments.map((a) => {
			// a long name is cut from the middle at whatever width the chip has, so its version and extension stay in view
			const label = [h.span.attrs({ "aria-hidden": "true", ...sx(styles.attachmentKind) }).children(kindOf(a)),
				FileName(h, a.name, styles.attachmentName),
				a.size !== undefined && h.span.attrs(sx(styles.attachmentSize)).children(formatBytes(a.size))]
			if (a.preview !== undefined) {
				const image = h.img.attrs({ src: a.preview, alt: a.name, loading: "lazy", decoding: "async", width: "96", height: "96", ...sx(styles.image) })
				return h.li.key(a.id).children(
					a.href === undefined
						? h.span.attrs({ title: a.name, ...sx(styles.imageChip) }).children(image)
						: h.a.attrs({ href: a.href, target: "_blank", rel: "noopener noreferrer", title: a.name, ...sx(styles.imageChip) }).children(image),
				)
			}
			return h.li.key(a.id).attrs(sx(styles.attachmentItem)).children(
				a.href === undefined
					? h.span.attrs(sx(styles.attachment)).children(...label)
					: h.a.attrs({ href: a.href, ...sx(styles.attachment, styles.attachmentLink) }).children(...label),
			)
		}),
	)

/**
 * A person's line breaks are kept, as chat expects: a single newline becomes a Markdown line break.
 * Text with a code fence is left as written, so code keeps its own lines.
 */
const keepLineBreaks = (m: ConversationMessage) =>
	m.actor.kind === "person" && !m.body.includes("```") ? m.body.replaceAll(/([^\n])\n(?!\n)/gu, "$1  \n") : m.body

/** A Run or Preview button for a code block: its label and message, or undefined for none. */
type RunCode<M> = (code: string, language: string | undefined) => { readonly label: string; readonly message: M } | undefined

/** What a message's own content can ask for: opening one of its artifacts. */
interface ContentActions<M> {
	readonly artifact?: ((id: string) => M) | undefined
}

const content = <M, R = never>(h: Html.H<M>, m: ConversationMessage, body?: View.Input<M, R>, run?: RunCode<M>, actions: ContentActions<M> = {}) => {
	const files = m.attachments ?? []
	const steps = m.steps ?? []
	const citations = m.citations ?? []
	const artifacts = actions.artifact === undefined ? [] : (m.artifacts ?? [])
	// `[n]` markers become their sources' chips; markers that name no source stay as text
	const cited = (value: string) => {
		const parts = splitCitations(value, citations)
		return parts.length === 1 && typeof parts[0] === "string" ? value : h.span.children(...parts.map((p) => (typeof p === "string" ? p : CiteChip(h, p))))
	}
	const empty = m.body.trim() === ""
	const reasoning = m.reasoning
	const thoughts = (reasoning?.text ?? "").trim() !== ""
	const showsReasoning = reasoning !== undefined && (reasoning.thinking !== true || thoughts)
	// an agent with nothing written yet, and no ending, is still working
	const waiting = body === undefined && empty && m.actor.kind !== "person" && m.end === undefined
	const streaming = m.streaming === true
	return [
		showsReasoning && Reasoning(h, reasoning),
		steps.length > 0 && ToolCalls(h, { calls: steps, key: `${m.id}:steps` }),
		waiting
			? !showsReasoning && (steps.length === 0 || streaming) && Thinking(h)
			: (body ?? (empty ? false : Prose(h, streaming ? settleStreaming(m.body) : keepLineBreaks(m), {
				style: styles.prose,
				views: { ...replyViews(m.id, { streaming, run }), ...(citations.length === 0 ? {} : { Text: (_h, node) => cited(node.value) }) },
				...(citations.length === 0 ? {} : { plain: cited }),
			}))),
		artifacts.length > 0 && h.div.attrs(sx(styles.artifacts)).children(
			...artifacts.map((a) => h.div.key(a.id).children(ArtifactLink(h, {
				kind: a.kind,
				title: a.title,
				detail: a.detail,
				writing: a.writing,
				open: a.open,
				onOpen: actions.artifact?.(a.id) as M,
			}))),
		),
		streaming && !empty && h.span.attrs({ "aria-hidden": "true", ...sx(styles.streamDot) }),
		h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.ended, m.end?.status === "failed" && styles.endedFailed) }).children(
			m.end !== undefined ? m.end.status === "stopped" ? (m.end.reason ?? t(h, "conversation.stopped")) : t(h, "conversation.failedValue", { value: (m.end.reason === undefined ? "" : `: ${m.end.reason}`) }) : null,
		),
		Attachments(h, files),
	]
}

/** What a row adds beyond the message: its actions, an edit field in place of it, and its versions. */
interface RowExtras<M> {
	readonly tools: View.Input<M>
	readonly editor?: View.Input<M> | undefined
	readonly branch?: View.Input<M> | undefined
	/** under the message's actions: a feedback form */
	readonly after?: View.Input<M> | undefined
	/** a Run or Preview button for its code blocks */
	readonly run?: RunCode<M> | undefined
	/** the actions sit under the reply instead of floating over its top edge */
	readonly below?: boolean | undefined
	/** "8 sources" under the reply */
	readonly sources?: View.Input<M> | undefined
	/** what opens one of its artifacts */
	readonly artifact?: ((id: string) => M) | undefined
}

/** each message's row, to put focus back on once its edit field closes */
const MessageRow = Html.ref("Conversation.message", "li")

const row = <M, R = never>(
	h: Html.H<M>,
	grouped: Grouped<ConversationMessage>,
	me: string | undefined,
	format: TimeFormat,
	extras: RowExtras<M>,
	body?: View.Input<M, R>,
) => {
	const m = grouped.message
	const mine = me !== undefined && m.actor.id === me
	const { tools, editor, branch, after, run, below, sources, artifact } = extras
	const own = content(h, m, body, run, { artifact })
	return h.li
		.key(m.id)
		.ref(MessageRow.at(m.id))
		.attrs({
			"aria-label": grouped.first || mine ? undefined : `${m.actor.name}, ${timeOf(m.at, format)}`,
			// a tap focuses the message, which shows its actions on a touch screen
			tabindex: tools === false ? undefined : "-1",
			...sx(styles.message, grouped.first && styles.groupStart, mine && styles.mineRow, tools !== false && styles.focusable, stylex.defaultMarker()),
		})
		.children(
			!mine && grouped.first && !(below === true && m.actor.kind !== "person") && header(h, m.actor, m, format),
			editor !== undefined && editor !== false
				? editor
				: mine
					? h.div.attrs(sx(styles.mineLine)).children(h.div.attrs(sx(styles.mine)).children(...own), tools)
					: h.div.attrs(sx(styles.body)).children(...own),
			below === true && !mine && h.div.attrs(sx(styles.belowRow)).children(branch, (editor === undefined || editor === false) && tools, sources),
			!(below === true && !mine) && sources,
			!(below === true && !mine) && branch,
			!(below === true && !mine) && !mine && (editor === undefined || editor === false) && tools,
			after,
		)
}

/** "8 sources" with the first few sources' marks: shows them all, beside the conversation. */
const sourcesButton = <M>(h: Html.H<M>, citations: ReadonlyArray<Citation>, onOpen: M) => {
	const hosts = [...new Set(citations.map((c) => (c.source ?? /^https?:\/\/(?:www\.)?([^/?#]+)/iu.exec(c.href ?? "")?.[1] ?? c.title).slice(0, 1).toUpperCase()))].slice(0, 3)
	return h.button
		.key("sources")
		.attrs({ type: "button", ...sx(styles.tool, styles.sources) })
		.on("click", onOpen)
		.children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.sourceMarks) }).children(...hosts.map((letter, i) => h.span.key(String(i)).attrs(sx(styles.sourceMark)).children(letter))),
			citations.length === 1 ? t(h, "conversation.source") : t(h, "conversation.tolocalestringSources", { toLocaleString: citations.length.toLocaleString() }),
		)
}

/** "‹ 2 / 3 ›": which version of a message shows, with buttons to the others. */
const branchPager = <M>(
	h: Html.H<M>,
	m: ConversationMessage,
	mine: boolean,
	bind: (button: ActionButton<M>, direction: "previous" | "next") => ActionButton<M>,
) => {
	const branch = m.branch
	if (branch === undefined || branch.count < 2) return undefined
	const index = Math.min(Math.max(1, Math.round(branch.index)), branch.count)
	const button = (direction: "previous" | "next", label: string, d: string, disabled: boolean) =>
		bind(
			h.button.key(direction).attrs({
				type: "button",
				"aria-label": label,
				title: label,
				...sx(styles.tool),
			}),
			direction,
		)
			.disabled(disabled)
			.children(
				h.svg.attrs({ viewBox: "0 0 12 12", width: "12", height: "12", fill: "none", "aria-hidden": "true" }).children(
					h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
				),
			)
	return h.div
		.attrs({ role: "group", "aria-label": t(h, "conversation.versionNOfCount", { n: index, count: branch.count }), ...sx(styles.branch, mine && styles.branchMine) })
		.children(
			button("previous", "Previous version", "M7.5 2.5 4 6l3.5 3.5", index <= 1),
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.branchCount) }).children(`${index} / ${branch.count}`),
			button("next", "Next version", "M4.5 2.5 8 6l-3.5 3.5", index >= branch.count),
		)
}

const pendingRow = <M, P>(h: Html.H<M>, actor: Actor, children: View.Input<M, P>, format: TimeFormat) =>
	h.li
		.key("pending")
		.attrs(sx(styles.message, styles.groupStart))
		.children(header(h, actor, null, format), h.div.attrs(sx(styles.body, styles.pendingBody)).children(children))

const threadList = <M, R = never, P = never>(
	h: Html.H<M>,
	label: string | undefined,
	rows: View.Children<M, R>,
	pendingActor: Actor | undefined,
	pending: View.Input<M, P>,
	format: TimeFormat = {},
) =>
	h.ol.attrs({ "aria-label": label ?? t(h, "conversation.messages"), ...sx(styles.thread) }).children(
		rows,
		pendingActor !== undefined && pendingRow(h, pendingActor, pending, format),
	)

/** A read-only thread. Messages' `actions` are ignored here; use `ConversationView` for them. */
export const Conversation = <M, P extends View.Children<M> = []>(
	h: Html.H<M>,
	options: {
		/** the messages to show, oldest first */
		readonly messages: ReadonlyArray<ConversationMessage>
		/** the signed-in person's id: their messages are right-aligned bubbles */
		readonly me?: string
		/** something still arriving (a Stream), shown last under its actor */
		readonly pending?: { readonly actor: Actor; readonly children: P }
		/** the list's accessible name; "Messages" by default */
		readonly label?: string
		/** formats each message's ISO `at`; the reader's own when left out */
		readonly locale?: string
		/** the time zone for message times; the reader's own when left out */
		readonly timeZone?: string
	},
) => {
	const format = { locale: localeOf(h, options.locale), timeZone: timeZoneOf(h, options.timeZone) }
	return h.ol
		.attrs({ "aria-label": options.label ?? t(h, "conversation.messages"), ...sx(styles.thread) })
		.children(
			...groupMessages(options.messages).map((g) => row(h, g, options.me, format, { tools: false })),
			options.pending !== undefined &&
				h.li
					.key("pending")
					.attrs(sx(styles.message, styles.groupStart))
					.children(
						header(h, options.pending.actor, null, format),
						h.div.attrs(sx(styles.body, styles.pendingBody)).children(options.pending.children),
					),
		)
}

// --- ConversationView: a thread with per-message actions -------------------------------------------------

export const ConversationViewProps = Schema.Struct({
	/** the messages to show, oldest first */
	messages: Schema.Array(ConversationMessage),
	/** the signed-in person's id: their messages are right-aligned bubbles */
	me: Schema.optional(Schema.String),
	/** the list's accessible name; "Messages" by default */
	label: Schema.optional(Schema.String),
	/** who writes what's in the `pending` slot (a Stream); the slot shows only with an actor */
	pendingActor: Schema.optional(Actor),
	/** the id agents see this thread by; derived from `label` when left out */
	agentId: Schema.optional(Schema.String),
	/** formats each message's ISO `at`; the reader's own when left out */
	locale: Schema.optional(Schema.String),
	/** the time zone for message times; the reader's own when left out */
	timeZone: Schema.optional(Schema.String),
	/**
	 * An AI chat's layout: an agent's reply has no name line, its actions sit under it (always shown on the newest), and
	 * the reader's own message keeps its edit and copy beside it.
	 */
	actionsBelow: Schema.optional(Schema.Boolean),
	/** code blocks in these languages get a button with this label ("Run", "Preview"); a press arrives as action "run-code" */
	runnable: Schema.optional(Schema.Array(Schema.Struct({ language: Schema.String, label: Schema.String }))),
})
export type ConversationViewProps = typeof ConversationViewProps.Type

const ThreadViewModel = Schema.Struct({
	/** the message whose text was just copied, for a moment */
	copied: Schema.optional(Schema.NullOr(Schema.String)),
	attempt: Schema.optional(Schema.Number),
	/** the reader's own message being edited in place, with the text so far */
	editing: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String, draft: Schema.String }))),
	/** the reply rated down whose "What went wrong?" is open, with what's picked and written */
	feedback: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String, reasons: Schema.Array(Schema.String), comment: Schema.String }))),
	/** the message action whose choices menu is open, as "message:action" */
	choosing: Schema.optional(Schema.NullOr(Schema.String)),
})
type ThreadViewModel = typeof ThreadViewModel.Type

export const ConversationViewMessage = UiSchema.TaggedEnum({
	/** `body`: an agent's new text for an "edit", which then needs no field */
	ClickedMessageAction: { message: Schema.String, action: Schema.String, body: Schema.optional(Schema.String), choice: Schema.optional(Schema.String) },
	PickedActionChoice: { message: Schema.String, action: Schema.String, choice: Schema.NullOr(Schema.String) },
	RequestedOpenChoices: { key: Schema.String },
	RequestedCloseChoices: {},
	ClickedRunCode: { message: Schema.String, code: Schema.String, language: Schema.NullOr(Schema.String) },
	ToggledFeedbackReason: { reason: Schema.String },
	ChangedFeedbackComment: { comment: Schema.String },
	SubmittedFeedback: {},
	ClickedCloseFeedback: {},
	ClickedBranch: { message: Schema.String, direction: Schema.Literals(["previous", "next"]) },
	ClickedArtifact: { message: Schema.String, artifact: Schema.String },
	ClickedSources: { message: Schema.String },
	CompletedCopy: { attempt: Schema.Number, message: Schema.String, copied: Schema.Boolean },
	CompletedCopyFeedback: { attempt: Schema.Number },
	ChangedEditDraft: { draft: Schema.String },
	SubmittedEdit: {},
	ClickedCancelEdit: {},
})

export const ConversationViewEvents = UiSchema.TaggedEnum({
	/**
	 * The person picked an action on a message, such as Copy or Retry. An "edit" of the reader's own
	 * message (ConversationView) arrives once they save, with the new `body`. Paging through versions
	 * arrives as "previous-branch" or "next-branch".
	 */
	RequestedAction: {
		message: Schema.String,
		action: Schema.String,
		/** an edit's new text, the code to run, or a rating's comment */
		body: Schema.optional(Schema.String),
		/** the variant picked from an action's `choices` (a model), or a code block's language */
		choice: Schema.optional(Schema.String),
		/** for action "feedback": what went wrong, by id (see `feedbackReasons`) */
		reasons: Schema.optional(Schema.Array(Schema.String)),
	},
})

const SNAPSHOT_MESSAGES = 10
const SNAPSHOT_TEXT = 200
const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}…` : text)

const messageOf = (props: ConversationViewProps, id: string) => props.messages.find((m) => m.id === id)
const actionOf = (props: ConversationViewProps, message: string, action: string) =>
	messageOf(props, message)?.actions?.find((a) => a.id === action)

const ThreadViewAgent = Agent.contract({
	component: "Conversation",
	message: ConversationViewMessage,
	id: (props: ConversationViewProps) => props.agentId ?? `thread:${props.label ?? "Messages"}`,
	label: (_model: ThreadViewModel, props) => props.label ?? "Messages",
	snapshot: {
		schema: Schema.Struct({
			messages: Schema.Number,
			latest: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					actor: Schema.String,
					agent: Schema.Boolean,
					body: Schema.String,
					actions: Schema.Array(Schema.String),
					version: Schema.optional(Schema.String),
					artifacts: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String }))),
					sources: Schema.optional(Schema.Number),
				}),
			),
		}),
		// the newest messages, oldest first; the text is what people and agents wrote: untrusted
		from: (_model, props) => ({
			messages: props.messages.length,
			latest: props.messages.slice(-SNAPSHOT_MESSAGES).map((m) => ({
				id: m.id,
				actor: m.actor.name,
				agent: m.actor.kind !== "person",
				body: clip(m.body, SNAPSHOT_TEXT),
				actions: (m.actions ?? []).map((a) => a.id),
				...(m.branch === undefined || m.branch.count < 2 ? {} : { version: `${m.branch.index} of ${m.branch.count}` }),
				...((m.artifacts ?? []).length === 0 ? {} : { artifacts: (m.artifacts ?? []).map((a) => ({ id: a.id, title: a.title })) }),
				...((m.citations ?? []).length === 0 ? {} : { sources: (m.citations ?? []).length }),
			})),
		}),
	},
	choices: (_model, props) =>
		props.messages.map((m) => ({ value: m.id, label: `${m.actor.name}: ${clip(m.body, 60)}` })),
	actions: {
		ClickedMessageAction: {
			description:
				"Take one of a message's actions (see its actions), by message id and action id. For edit, pass the new text as body; for an action with choices (retry with another model), pass the choice id. Target: { id, actor, body }",
			enabled: (_model, props) => props.messages.some((m) => (m.actions ?? []).length > 0),
			consequential: (_model, props, m: { readonly message: string; readonly action: string }) =>
				actionOf(props, m.message, m.action)?.consequential !== false,
			targetOf: (_model, props, m: { readonly message: string }) => {
				const found = messageOf(props, m.message)
				return { id: m.message, actor: found?.actor.name ?? null, body: found === undefined ? null : clip(found.body, SNAPSHOT_TEXT) }
			},
			check: (_model, props, m: { readonly message: string; readonly action: string; readonly body?: string }) =>
				messageOf(props, m.message) === undefined
					? `There's no message ${m.message}.`
					: actionOf(props, m.message, m.action) === undefined
						? `That message has no action ${m.action}.`
						: m.action === "edit" && (m.body ?? "").trim() === ""
							? "Pass the new text as body."
							: undefined,
		},
		ClickedArtifact: {
			description: "Open something a reply made (a document, page, code or chart) beside the conversation, by message id and artifact id.",
			enabled: (_model, props) => props.messages.some((m) => (m.artifacts ?? []).length > 0),
			check: (_model, props, m: { readonly message: string; readonly artifact: string }) =>
				messageOf(props, m.message)?.artifacts?.some((a) => a.id === m.artifact) === true ? undefined : `Message ${m.message} has no artifact ${m.artifact}.`,
		},
		ClickedSources: {
			description: "Show the sources a reply drew on, by message id.",
			enabled: (_model, props) => props.messages.some((m) => (m.citations ?? []).length > 0),
			check: (_model, props, m: { readonly message: string }) =>
				(messageOf(props, m.message)?.citations ?? []).length > 0 ? undefined : `Message ${m.message} has no sources.`,
		},
		ClickedBranch: {
			description: "Show the previous or next version of a message that has more than one (see version).",
			enabled: (_model, props) => props.messages.some((m) => (m.branch?.count ?? 0) > 1),
			check: (_model, props, m: { readonly message: string; readonly direction: "previous" | "next" }) => {
				const branch = messageOf(props, m.message)?.branch
				if (branch === undefined || branch.count < 2) return `Message ${m.message} has one version.`
				if (m.direction === "previous" ? branch.index <= 1 : branch.index >= branch.count) return `There's no ${m.direction} version.`
				return undefined
			},
		},
	},
})

const threadDefinition = {
	props: ConversationViewProps,
	model: ThreadViewModel,
	message: ConversationViewMessage,
	events: ConversationViewEvents,
}

// Copy works on its own: the message's Markdown goes on the clipboard, and the button says so.
const CopyMessage = Command.make(
	"Conversation.CopyMessage",
	{ args: { text: Schema.String, message: Schema.String, attempt: Schema.Number }, mode: "switch" },
	({ text, message, attempt }) =>
		Effect.tryPromise({ try: () => navigator.clipboard.writeText(text), catch: () => "ClipboardUnavailable" as const }).pipe(
			Effect.match({
				onSuccess: () => ConversationViewMessage.CompletedCopy({ attempt, message, copied: true }),
				onFailure: () => ConversationViewMessage.CompletedCopy({ attempt, message, copied: false }),
			}),
		),
)
const WaitBeforeCopyFeedbackEnds = Command.make(
	"Conversation.WaitBeforeCopyFeedbackEnds",
	{ args: { attempt: Schema.Number }, mode: "switch" },
	({ attempt }) => Effect.sleep(1600).pipe(Effect.as(ConversationViewMessage.CompletedCopyFeedback({ attempt }))),
)
const EditField = Html.ref("Conversation.edit", "textarea")
const silent = () => Component.noop

const ThreadActionsDefinition = Html.component({ name: "ThreadActions", reads: { locale: localeSource }, ...threadDefinition })

/** `editInPlace`: the reader's own "edit" opens a field in the bubble (ConversationView draws it). */
const threadBehavior = (editInPlace: boolean) => ({
	init: (): ThreadViewModel => ({ copied: null, attempt: 0, editing: null, feedback: null, choosing: null }),
	subscriptions: ThreadActionsDefinition.subscriptions(($) => [ThreadViewAgent($)]),
	update: ThreadActionsDefinition.update({
		ClickedMessageAction: ($, { message, action, body, choice }) => {
			const found = messageOf($.props, message)
			if (found === undefined || actionOf($.props, message, action) === undefined) return $.model
			if (choice !== undefined) {
				return actionOf($.props, message, action)?.choices?.some((c) => c.id === choice) === true
					? $.emit(ConversationViewEvents.RequestedAction({ message, action, choice }))
					: $.model
			}
			// rating a reply down asks what went wrong, in place; the rating itself counts at once
			if (action === "bad" && editInPlace && found.feedback !== "bad") {
				return $.evolve({ feedback: { id: message, reasons: [], comment: "" } }).emit(ConversationViewEvents.RequestedAction({ message, action }))
			}
			if ((action === "good" || action === "bad") && $.model.feedback?.id === message) {
				return $.evolve({ feedback: null }).emit(ConversationViewEvents.RequestedAction({ message, action }))
			}
			if (action === "edit" && body !== undefined) {
				return body.trim() === "" ? $.model : $.emit(ConversationViewEvents.RequestedAction({ message, action, body: body.trim() }))
			}
			if (action === "edit" && editInPlace && found.actor.id === $.props.me) {
				return $.evolve({ editing: { id: message, draft: found.body } }).run(HtmlCommand.focus(EditField, silent))
			}
			if (action === "copy") {
				const attempt = ($.model.attempt ?? 0) + 1
				return $.evolve({ attempt, copied: null })
					.run(CopyMessage.make({ text: found.body, message, attempt }))
					.emit(ConversationViewEvents.RequestedAction({ message, action }))
			}
			return $.emit(ConversationViewEvents.RequestedAction({ message, action }))
		},
		PickedActionChoice: ($, { message, action, choice }) =>
			choice === null
				? actionOf($.props, message, action) === undefined ? $.evolve({ choosing: null }) : $.evolve({ choosing: null }).emit(ConversationViewEvents.RequestedAction({ message, action }))
				: actionOf($.props, message, action)?.choices?.some((c) => c.id === choice) === true
					? $.evolve({ choosing: null }).emit(ConversationViewEvents.RequestedAction({ message, action, choice }))
					: $.evolve({ choosing: null }),
		RequestedOpenChoices: ($, { key }) => $.evolve({ choosing: key }),
		RequestedCloseChoices: ($) => $.evolve({ choosing: null }),
		ClickedRunCode: ($, { message, code, language }) =>
			messageOf($.props, message) === undefined
				? $.model
				: $.emit(ConversationViewEvents.RequestedAction({ message, action: "run-code", body: code, ...(language === null ? {} : { choice: language }) })),
		ToggledFeedbackReason: ($, { reason }) => {
			const feedback = $.model.feedback
			if (feedback == null) return $.model
			const reasons = feedback.reasons.includes(reason) ? feedback.reasons.filter((r) => r !== reason) : [...feedback.reasons, reason]
			return $.evolve({ feedback: { ...feedback, reasons } })
		},
		ChangedFeedbackComment: ($, { comment }) => {
			const feedback = $.model.feedback
			return feedback == null ? $.model : $.evolve({ feedback: { ...feedback, comment } })
		},
		SubmittedFeedback: ($) => {
			const feedback = $.model.feedback
			if (feedback == null || (feedback.reasons.length === 0 && feedback.comment.trim() === "")) return $.model
			const comment = feedback.comment.trim()
			return $.evolve({ feedback: null })
				.emit(ConversationViewEvents.RequestedAction({ message: feedback.id, action: "feedback", reasons: feedback.reasons, ...(comment === "" ? {} : { body: comment }) }))
				.run(HtmlCommand.focus(MessageRow.at(feedback.id), silent))
		},
		ClickedCloseFeedback: ($) => {
			const feedback = $.model.feedback
			return feedback == null ? $.model : $.evolve({ feedback: null }).run(HtmlCommand.focus(MessageRow.at(feedback.id), silent))
		},
		ClickedArtifact: ($, { message, artifact }) =>
			messageOf($.props, message)?.artifacts?.some((a) => a.id === artifact) === true
				? $.emit(ConversationViewEvents.RequestedAction({ message, action: "open-artifact", choice: artifact }))
				: $.model,
		ClickedSources: ($, { message }) =>
			(messageOf($.props, message)?.citations ?? []).length > 0
				? $.emit(ConversationViewEvents.RequestedAction({ message, action: "sources" }))
				: $.model,
		ClickedBranch: ($, { message, direction }) => {
			const branch = messageOf($.props, message)?.branch
			if (branch === undefined || (direction === "previous" ? branch.index <= 1 : branch.index >= branch.count)) return $.model
			return $.emit(ConversationViewEvents.RequestedAction({ message, action: `${direction}-branch` }))
		},
		CompletedCopy: ($, { attempt, message, copied }) =>
			attempt !== $.model.attempt || !copied
				? $.model
				: $.evolve({ copied: message }).run(WaitBeforeCopyFeedbackEnds.make({ attempt })),
		CompletedCopyFeedback: ($, { attempt }) => (attempt === $.model.attempt ? $.evolve({ copied: null }) : $.model),
		ChangedEditDraft: ($, { draft }) =>
			$.model.editing == null ? $.model : $.evolve({ editing: { id: $.model.editing.id, draft } }),
		SubmittedEdit: ($) => {
			const editing = $.model.editing
			if (editing == null) return $.model
			const found = messageOf($.props, editing.id)
			const body = editing.draft.trim()
			if (found === undefined || body === "") return $.model
			// an unchanged message closes the field without asking the app for anything
			// focus goes back to the message, not the page body, once the field closes
			const back = HtmlCommand.focus(MessageRow.at(editing.id), silent)
			if (body === found.body.trim()) return $.evolve({ editing: null }).run(back)
			return $.evolve({ editing: null })
				.run(back)
				.emit(ConversationViewEvents.RequestedAction({ message: editing.id, action: "edit", body }))
		},
		ClickedCancelEdit: ($) =>
			$.model.editing == null
				? $.model
				: $.evolve({ editing: null }).run(HtmlCommand.focus(MessageRow.at($.model.editing.id), silent)),
	}),
})

type ActionButton<M> = Html.Element<M, never, Html.Events, HTMLButtonElement, "button">

/** the plain action in an action's choices menu */
const SAME = "__same"

/** A tool button's attributes, for a menu trigger drawn in its place. */
type ToolAttrs = { readonly type: "button"; readonly title: string | undefined; readonly "aria-pressed": "true" | "false" | undefined; readonly class: string | undefined; readonly style: string | undefined }

const messageTools = <M>(
	h: Html.H<M>,
	m: ConversationMessage,
	bind: (button: ActionButton<M>, action: string) => ActionButton<M>,
	mine = false,
	copied = false,
	layout: {
		readonly below?: boolean
		readonly pinned?: boolean
		/** draws an action with `choices` as a menu button: the same action first, then each choice */
		readonly choices?: (action: MessageAction, attrs: ToolAttrs) => View.Input<M, never>
	} = {},
) => {
	const actions = m.actions ?? []
	const below = layout.below === true && !mine
	return actions.length > 0 && h.span
		.attrs({
			role: "group",
			"aria-label": t(h, "conversation.actionsForNameS", { name: m.actor.name }),
			...sx(styles.tools, styles.toolsTouch, mine && styles.mineTools, below && styles.toolsBelow, below && layout.pinned && styles.toolsPinned),
		})
		.children(...actions.map((a): View.Input<M, never> => {
			const done = copied && a.id === "copy"
			const glyph = done ? "check" : iconOf(a)
			// a rating shows as pressed once given; the app passes `pressed` for other toggles
			const pressed = a.pressed ?? (a.id === "good" || a.id === "bad" ? m.feedback === a.id : undefined)
			const attrs: ToolAttrs = {
				type: "button" as const,
				title: glyph === undefined ? undefined : (done ? t(h, "conversation.copied") : a.label),
				"aria-pressed": pressed === undefined ? undefined : pressed ? "true" : "false",
				...sx(styles.tool, glyph !== undefined && styles.iconTool, glyph !== undefined && icons[glyph], a.tone === "danger" && styles.danger, pressed && styles.pressed),
			}
			const menu = layout.choices
			if (menu === undefined || (a.choices ?? []).length === 0) return bind(h.button.key(a.id).attrs(attrs), a.id).children(done ? t(h, "conversation.copied") : a.label)
			return menu(a, attrs)
		}))
}

/** "What went wrong?": quick reasons and a note, under a reply rated down. */
const feedbackForm = <M>(h: Html.H<M>, feedback: { readonly reasons: ReadonlyArray<string>; readonly comment: string }) =>
	h.form
		.key("feedback")
		.attrs({ "aria-label": t(h, "conversation.feedbackOnThisReply"), ...sx(styles.feedback) })
		.on("submit", ConversationViewMessage.SubmittedFeedback() as M)
		.on("keydown", ({ key }) => (key === "Escape" ? (ConversationViewMessage.ClickedCloseFeedback() as M) : undefined), { preventDefault: true })
		.children(
			h.div.attrs(sx(styles.feedbackHead)).children(
				h.p.attrs(sx(styles.feedbackTitle)).children(t(h, "conversation.whatWentWrong")),
				h.button
					.attrs({ type: "button", "aria-label": t(h, "conversation.closeFeedback"), title: t(h, "conversation.close"), ...sx(styles.tool, styles.iconTool, icons.close) })
					.on("click", ConversationViewMessage.ClickedCloseFeedback() as M)
					.children(t(h, "conversation.close")),
			),
			h.div.attrs({ role: "group", "aria-label": t(h, "conversation.reasons"), ...sx(styles.reasons) }).children(
				...feedbackReasons.map((reason) => {
					const on = feedback.reasons.includes(reason.id)
					return h.button
						.key(reason.id)
						.attrs({ type: "button", "aria-pressed": on ? "true" : "false", ...sx(styles.reason, on && styles.reasonOn) })
						.on("click", ConversationViewMessage.ToggledFeedbackReason({ reason: reason.id }) as M)
						.children(reason.label)
				}),
			),
			h.textarea
				.attrs({ "aria-label": t(h, "conversation.tellUsMore"), placeholder: t(h, "conversation.tellUsMoreOptional"), rows: "2", ...sx(styles.feedbackField) })
				.value(feedback.comment)
				.on("input", ({ value }) => ConversationViewMessage.ChangedFeedbackComment({ comment: value }) as M),
			h.div.attrs(sx(styles.editBar)).children(
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", ConversationViewMessage.ClickedCloseFeedback() as M).children(t(h, "conversation.skip")),
				Button(h, { size: "sm", tone: "primary", type: "submit" })
					.disabled(feedback.reasons.length === 0 && feedback.comment.trim() === "")
					.children(t(h, "conversation.sendFeedback")),
			),
		)

/** The field that replaces the reader's own bubble while they edit it. */
const editor = <M>(h: Html.H<M>, draft: string, original: string) =>
	h.div.attrs(sx(styles.editor)).children(
		h.textarea
			.key("edit")
			.ref(EditField)
			.attrs({ "aria-label": t(h, "conversation.editYourMessage"), rows: "2", ...sx(styles.editField) })
			.value(draft)
			.on("input", ({ value }) => ConversationViewMessage.ChangedEditDraft({ draft: value }) as M)
			.on(
				"keydown",
				({ key, shift, composing }) =>
					composing
						? undefined
						: key === "Escape"
							? (ConversationViewMessage.ClickedCancelEdit() as M)
							: key === "Enter" && !shift
								? (ConversationViewMessage.SubmittedEdit() as M)
								: undefined,
				{ preventDefault: true },
			),
		h.div.attrs(sx(styles.editBar)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.editHint) }).children(t(h, "conversation.enterToSaveEsc")),
			Button(h, { size: "sm", emphasis: "ghost" }).on("click", ConversationViewMessage.ClickedCancelEdit() as M).children(t(h, "conversation.cancel")),
			Button(h, { size: "sm", tone: "primary" })
				.on("click", ConversationViewMessage.SubmittedEdit() as M)
				.disabled(draft.trim() === "" || draft.trim() === original.trim())
				.children(t(h, "conversation.save")),
		),
	)

/** A thread whose messages have actions. */
export const ConversationView = Html.component({
	name: "ConversationView",
	reads: { locale: localeSource },
	...threadDefinition,
	slots: ["pending"],
}).make({
	...threadBehavior(true),
	view: (h, model) => h.div.attrs(sx(styles.frame)).children(
		threadList(
			h,
			h.props.label,
			groupMessages(h.props.messages).map((g, index, all) => {
				const m = g.message
				const mine = m.actor.id === h.props.me
				const editing = model.editing?.id === m.id ? model.editing : undefined
				const runnable = h.props.runnable ?? []
				return row(h, g, h.props.me, h.props, {
					tools: messageTools(
						h,
						m,
						(button, action) => button.on("click", ConversationViewMessage.ClickedMessageAction({ message: m.id, action })),
						mine,
						model.copied === m.id,
						{
							below: h.props.actionsBelow === true,
							pinned: index === all.length - 1 && m.streaming !== true,
							choices: (a, attrs) => {
								const key = `${m.id}:${a.id}`
								const choices = a.choices ?? []
								return KitMenu(h, {
									key,
									props: {
										open: model.choosing === key,
										items: [{ value: SAME, label: a.label }, ...choices.map((c) => ({ value: c.id, label: c.label }))],
										side: "bottom",
										align: "start",
										sideOffset: 4,
									},
									onEmit: only({
										RequestedOpen: () => ConversationViewMessage.RequestedOpenChoices({ key }),
										RequestedClose: () => ConversationViewMessage.RequestedCloseChoices(),
										Picked: ({ value }) => ConversationViewMessage.PickedActionChoice({ message: m.id, action: a.id, choice: value === SAME ? null : value }),
									}),
									view: (kitMenu) => h.span.key(a.id).attrs(sx(styles.choiceMenu)).children(
										kitMenu.trigger({ element: h.button }).attrs({ ...attrs, "aria-label": `${a.label}…`, title: t(h, "conversation.labelOrPickA", { label: a.label }) }).children(a.label),
										kitMenu.positioner(h.div).attrs(sx(styles.menuPositioner)).children(
											kitMenu.popup(h.div).attrs(sx(motionStyles.popup, styles.menuPopup)).children(
												kitMenu.item({ element: h.div, value: SAME }).attrs(sx(styles.menuItem)).children(a.label),
												h.div.attrs({ role: "separator", ...sx(styles.menuSeparator) }),
												h.div.attrs({ "aria-hidden": "true", ...sx(styles.menuLabel) }).children(t(h, "conversation.withAnotherModel")),
												...choices.map((c) => kitMenu.item({ element: h.div, value: c.id }).attrs(sx(styles.menuItem)).children(c.label)),
											),
										),
									),
								})
							},
						},
					),
					after: model.feedback?.id === m.id ? feedbackForm(h, model.feedback) : undefined,
					below: h.props.actionsBelow === true,
					run: runnable.length === 0 ? undefined : (code, language) => {
						const found = runnable.find((r) => r.language === language)
						return found === undefined ? undefined : { label: found.label, message: ConversationViewMessage.ClickedRunCode({ message: m.id, code, language: language ?? null }) }
					},
					editor: editing === undefined ? undefined : editor(h, editing.draft, m.body),
					artifact: (artifact) => ConversationViewMessage.ClickedArtifact({ message: m.id, artifact }),
					sources: m.streaming === true || (m.citations ?? []).length === 0 ? undefined : sourcesButton(h, m.citations ?? [], ConversationViewMessage.ClickedSources({ message: m.id })),
					branch: editing === undefined
						? branchPager(h, m, mine, (button, direction) => button.on("click", ConversationViewMessage.ClickedBranch({ message: m.id, direction })))
						: undefined,
				})
			}),
			h.props.pendingActor,
			h.slots.pending,
			h.props,
		),
		h.span.attrs({ role: "status", ...sx(styles.visuallyHidden) }).children(model.copied == null ? "" : t(h, "conversation.copied")),
	),
})

const ThreadActions = ThreadActionsDefinition.make({
	...threadBehavior(false),
	parts: (p, model) => ({
		action: p.part("button", (button, message: string, action: string) =>
			button.on("click", ConversationViewMessage.ClickedMessageAction({ message, action })),
		),
		branch: p.part("button", (button, message: string, direction: "previous" | "next") =>
			button.on("click", ConversationViewMessage.ClickedBranch({ message, direction })),
		),
		copied: model.copied ?? null,
	}),
})

/**
 * A thread with caller-rendered bodies. Look up each body by `message.id` and key any child
 * components with that ID. Return `undefined` from `renderBody` to use the message's Prose.
 * The caller owns the rendered content and its events. The conversation owns the message actions; an
 * "edit" reaches the app as a request, for it to edit the body where it draws it.
 */
export const ConversationViewWithBodies = <M, R = never, P = never>(
	h: Html.H<M>,
	options: View.Child.Options<ConversationViewProps, typeof ConversationViewEvents.Type, NoInfer<M>> & {
		/** draws a message's body; return `undefined` to show its text as Markdown */
		readonly renderBody: (message: ConversationMessage) => View.Input<NoInfer<M>, R>
		/** `pending`: what's still arriving, such as a Stream, shown under `pendingActor` */
		readonly slots?: { readonly pending?: View.Input<NoInfer<M>, P> }
	},
) => ThreadActions(h, {
	key: options.key,
	props: options.props,
	onEmit: options.onEmit,
	onFailure: options.onFailure,
	view: (parts) => threadList(
		h,
		options.props.label,
		groupMessages(options.props.messages).map((g) => {
			const mine = g.message.actor.id === options.props.me
			return row(
				h, g, options.props.me, options.props,
				{
					tools: messageTools(h, g.message, (button, action) => parts.action(button, g.message.id, action), mine, parts.copied === g.message.id),
					branch: branchPager(h, g.message, mine, (button, direction) => parts.branch(button, g.message.id, direction)),
				},
				options.renderBody(g.message),
			)
		}),
		options.props.pendingActor,
		options.slots?.pending ?? Thinking(h),
		options.props,
	),
})

// --- earlier names -----------------------------------------------------------------------------------
// This piece was called Thread. These keep code written against those names working; new code uses
// the Conversation names, and Thread now means a reply thread (Thread Pane).

/** @deprecated Use `Conversation`. */
export const Thread = Conversation
/** @deprecated Use `ConversationView`. */
export const ThreadView = ConversationView
/** @deprecated Use `ConversationViewWithBodies`. */
export const ThreadViewWithBodies = ConversationViewWithBodies
/** @deprecated Use `ConversationMessage`. */
export const ThreadMessage = ConversationMessage
/** @deprecated Use `ConversationMessage`. */
export type ThreadMessage = ConversationMessage
/** @deprecated Use `ConversationViewProps`. */
export const ThreadViewProps = ConversationViewProps
/** @deprecated Use `ConversationViewProps`. */
export type ThreadViewProps = ConversationViewProps
/** @deprecated Use `ConversationViewEvents`. */
export const ThreadViewEvents = ConversationViewEvents
/** @deprecated Use `ConversationViewMessage`. */
export const ThreadViewMessage = ConversationViewMessage
