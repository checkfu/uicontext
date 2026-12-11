import { Component, Mount, Subscription, UiSchema, type View } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "./touch.stylex.ts"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Actor } from "./domain/Actor.ts"
import { RunStatus } from "./domain/Run.ts"
import { formatTime, relativeTime, type TimeFormat } from "./domain/Time.ts"
import { Avatar } from "./Glyph.ts"
import { anchoredTo, anchorName, followAnchor, withAttr } from "./Anchor.ts"
import { spinning } from "./Loop.ts"
import { sx, liveRegion } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { ConversationViewport } from "./ConversationViewport.ts"
import { EmojiCategory, EmojiPanel, emojiName, FREQUENT_EMOJI, withCustomEmoji } from "./Emoji.ts"
import { AppCardView, AttachmentCards, LinkCard, PendingLinkCard } from "./MessageCards.ts"
import { Prose } from "./Prose.ts"
import { AddReactionIcon, addReactionStyle, ReactionChips, reactionBarStyle, reactionPopoverStyle } from "./Reactions.ts"
import { Reasoning, Thinking } from "./Stream.ts"
import { groupMessages, type Grouped } from "./Conversation.core.ts"
import { SeenBy } from "./ReadReceipts.ts"
import { safeArea } from "./safeArea.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { countLabel, labels, localeOf, localeSource, withNotes } from "./Locale.ts"
import { channelLabels } from "./locale/en/channel.ts"
import {
	actionable,
	actionsOf,
	canDelete,
	canEdit,
	canReact,
	canReply,
	canForward,
	canLink,
	canPin,
	canSave,
	ChannelEvents,
	ChannelMessage,
	ChannelProps,
	ChannelStatus,
	channelDays,
	channelNow,
	findMessage as find,
	firstUnread,
	isMine as mine,
	readersAt,
	uniqueMessages,
} from "./Channel.core.ts"

export { ChannelStatus, ChannelMessage }
export { ChannelEvents, ChannelProps, channelDays, dayKey, dayLabel, firstUnread, uniqueMessages } from "./Channel.core.ts"

const { t } = labels(channelLabels)

// Channel: a team's timeline, where people and agents talk. Days are separated ("Today",
// "Yesterday", "Monday, November 30") by a date that sticks to the top while you scroll through its
// day; consecutive messages from one person or agent within five minutes share one header. A message
// that started a thread shows who replied, how many and when, and opens the thread
// (`RequestedOpenThread`) for a Thread Pane beside it. Reactions sit under a message as chips.
//
// A hovered or focused message shows a bar: quick reactions, an emoji picker with search and
// categories, reply in thread, save, and a menu with the rest (edit, mark unread, delete and the
// app's own actions). On a touch screen a long press opens the same choices as a sheet. A message can
// be pending (sent, not yet stored), failed (with Retry), edited, deleted, pinned, saved, or mention
// the reader (tinted). Files, link previews and an app's card (a build that passed) sit under the text.
//
// The timeline opens at the "New" line when there are unread messages, offers to jump back to it, and
// keeps the reader's place while older messages load above (`older`). The component never writes:
// every change is a request the app answers through props.
//
//   Channel(h, { key: "triage", props: { label: "#triage", messages, me: me.id, typing: [scout] },
//     onEmit: { RequestedReaction: ..., RequestedOpenThread: ..., RequestedDismiss: ..., RequestedAction: ... },
//     renderBody: (message) => message.id === "approve-1" ? Approval(h, { ... }) : undefined })

const ChannelPopup = /* @__PURE__ */ Schema.Literals(["react", "more", "sheet", "profile"])
type ChannelPopup = typeof ChannelPopup.Type

/** The stretch of a long history the reader scrolled back to: its oldest message, and its newest unless it runs into the newest page. */
const Window = /* @__PURE__ */ Schema.Struct({ from: Schema.NullOr(Schema.String), to: Schema.NullOr(Schema.String) })
type Window = typeof Window.Type

const ChannelModel = /* @__PURE__ */ Schema.Struct({
	/** the open popup: a message's emoji picker, its menu, or (on touch) its action sheet */
	open: Schema.NullOr(Schema.Struct({ message: Schema.String, kind: ChannelPopup })),
	/** what's typed in the emoji picker's search, and its category */
	pickerQuery: Schema.String,
	pickerCategory: EmojiCategory,
	/** the reader's own message open for editing, with the text so far */
	editing: Schema.NullOr(Schema.Struct({ message: Schema.String, draft: Schema.String })),
	/** the row focus goes back to once an edit closes; null when the app opened it, and takes focus back */
	returnTo: Schema.NullOr(Schema.String),
	/** the stretch of a long history drawn once the reader scrolls back; null draws the newest page */
	window: Schema.NullOr(Window),
})
type ChannelModel = typeof ChannelModel.Type

const EditBox = /* @__PURE__ */ Html.ref("Channel.editBox", "textarea")
/** each message's Edit button: focus returns to it when an edit closes (a part, so the ref is the Channel's) */
const EditButton = /* @__PURE__ */ Html.ref("Channel.editButton", "button")
/** each message's row: focus moves to a neighbour when a message goes away */
const Row = /* @__PURE__ */ Html.ref("Channel.row", "li")
const silent = () => Component.noop

export const ChannelMessages = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedReaction: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	ToggledPopup: { message: Schema.String, kind: ChannelPopup, open: Schema.Boolean },
	ClickedOpenPicker: { message: Schema.String },
	ClickedClosePopup: {},
	ChangedPickerQuery: { query: Schema.String },
	ClickedPickerCategory: { category: EmojiCategory },
	LongPressed: { message: Schema.String },
	ClickedSave: { message: Schema.String, on: Schema.Boolean },
	ClickedDelete: { message: Schema.String },
	ClickedRetry: { message: Schema.String },
	ClickedMarkUnread: { message: Schema.String },
	ClickedPin: { message: Schema.String, on: Schema.Boolean },
	ClickedCopyLink: { message: Schema.String },
	ClickedForward: { message: Schema.String },
	ClickedThreadLink: { message: Schema.String },
	ReceivedEditRequest: { message: Schema.String },
	ReachedEarlier: { before: Schema.String },
	ReachedLater: { after: Schema.String },
	/** the channel opened far back, at a link or the "New" line: that page stays drawn after the line goes */
	OpenedFarBack: { from: Schema.String, to: Schema.NullOr(Schema.String) },
	ClickedReplies: { message: Schema.String },
	ClickedDismiss: { message: Schema.String },
	ClickedMessageAction: { message: Schema.String, action: Schema.String },
	ClickedEdit: { message: Schema.String },
	ChangedEditDraft: { draft: Schema.String },
	/** Enter, or the Save button */
	SubmittedEdit: {},
	/** Escape, or the Cancel button */
	CancelledEdit: {},
})

// --- styles ----------------------------------------------------------------------------------------

const bounce = stylex.keyframes({ "0%, 60%, 100%": { transform: "translateY(0)", opacity: 0.45 }, "30%": { transform: "translateY(-3px)", opacity: 1 } })

const styles = stylex.create({
	timeline: { display: "flex", flexDirection: "column", paddingBlock: space.lg },
	// a day: a hairline across its top, and its date on a pill that straddles the line, then sticks to
	// the top of the view while the reader scrolls through that day
	day: {
		display: "flex",
		flexDirection: "column",
		margin: 0,
		marginBlockStart: space.xl,
		paddingInline: 0,
		paddingBlockStart: space.md,
		paddingBlockEnd: 0,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	// the date rides on a band as tall as its pill, with a hairline through the middle: still, it sits in
	// the gap between days over the day's own line; stuck at the top, it hides the rows that scroll
	// under it and fades out below, so a name and time never show through the pill
	separator: {
		position: "sticky",
		insetBlockStart: 0,
		zIndex: 2,
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		blockSize: 24,
		margin: 0,
		marginBlockStart: `calc(-1 * ${space.lg})`,
		marginBlockEnd: `calc(-1 * ${space.lg})`,
		backgroundColor: color.panel,
		pointerEvents: "none",
		fontSize: font.xs,
		fontWeight: weight.semibold,
		color: color.muted,
		"::before": { content: "''", position: "absolute", insetInline: 0, insetBlockStart: "50%", blockSize: 1, backgroundColor: color.line },
		"::after": {
			content: "''",
			position: "absolute",
			insetInline: 0,
			insetBlockStart: "100%",
			blockSize: 10,
			backgroundImage: `linear-gradient(${color.panel}, transparent)`,
		},
	},
	intro: { margin: 0, paddingInline: space.xl, paddingBlock: space.lg, fontSize: font.sm, color: color.muted },
	older: { margin: 0, paddingInline: space.xl, paddingBlock: space.md, fontSize: font.xs, color: color.faint, textAlign: "center" },
	gap: { blockSize: "50svh" },
	separatorLabel: {
		position: "relative",
		fontSize: font.xs,
		lineHeight: leading.body,
		fontWeight: weight.semibold,
		letterSpacing: tracking.label,
		paddingInline: space.md,
		paddingBlock: 3,
		borderRadius: corner.pill,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		pointerEvents: "auto",
		blockSize: "fit-content",
	},
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: {
		position: "relative",
		// a channel can hold thousands of rows: the browser skips styling, laying out and painting the
		// ones off screen. The row in use renders whole, so its toolbar above the top edge isn't clipped.
		contentVisibility: { default: "auto", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "visible" }, ":focus-within": "visible" },
		containIntrinsicSize: "auto 56px",
		display: "grid",
		gridTemplateColumns: "32px minmax(0, 1fr)",
		columnGap: space.lg,
		paddingBlock: 3,
		paddingInline: space.xl,
		// switching channels is the most frequent thing people do: rows appear at once, without motion
		backgroundColor: {
			default: "transparent",
			"@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": `color-mix(in srgb, ${color.hover} 60%, transparent)` },
			":focus-within": `color-mix(in srgb, ${color.hover} 60%, transparent)`,
		},
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		// a long press opens the action sheet, not the browser's callout
		WebkitTouchCallout: "none",
	},
	// the message a link led to
	focusedRow: {
		backgroundColor: tint.infoWash,
		boxShadow: `inset 3px 0 0 ${color.info}`,
	},
	mentionedRow: {
		backgroundColor: tint.cautionWash,
		boxShadow: `inset 3px 0 0 ${color.caution}`,
	},
	// quieter while it sends, but still readable
	pending: { color: color.muted },
	failedRow: { backgroundColor: tint.dangerWash },
	deleted: { margin: 0, fontSize: font.sm, fontStyle: "italic", color: color.faint },
	marker: { display: "flex", alignItems: "center", gap: space.xs, fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	savedMarker: { color: color.success },
	delivery: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.faint },
	notSent: { color: color.danger, fontWeight: weight.medium },
	inlineButton: {
		minBlockSize: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control },
		minInlineSize: { default: null, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.semibold,
		textDecoration: "underline",
		textUnderlineOffset: 2,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	fromThread: {
		display: "flex",
		alignItems: "baseline",
		gap: space.xs,
		minWidth: 0,
		maxWidth: "100%",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.faint,
		fontFamily: "inherit",
		fontSize: font.xs,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		borderRadius: corner.tag,
	},
	fromThreadLabel: { flexShrink: 0, color: color.info, fontWeight: weight.medium },
	fromThreadSnippet: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	extras: { display: "flex", flexDirection: "column", gap: space.sm, minWidth: 0, marginBlockStart: space.xxs },
	// a forwarded message, quoted
	quote: {
		display: "grid", gap: space.xxs, minWidth: 0, margin: 0, marginBlockStart: space.xxs,
		paddingBlock: space.xxs, paddingInlineStart: space.md,
		borderInlineStartWidth: 3, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
	},
	quoteHead: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: space.xs, color: color.faint, fontSize: font.xs },
	quoteName: { color: color.fg, fontWeight: weight.semibold, fontSize: font.sm },
	quoteBody: { fontSize: font.sm, lineHeight: leading.body, display: "-webkit-box", WebkitLineClamp: 8, WebkitBoxOrient: "vertical", overflow: "hidden" },
	quoteLink: {
		position: "relative", color: color.muted, fontSize: font.xs, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, justifySelf: "start",
		// small type, a full tap
		"--tap": { default: "100%", "@media (pointer: coarse)": "44px" },
		"::before": { content: '""', position: "absolute", insetInline: 0, top: "50%", height: "var(--tap)", translate: "0 -50%" },
	},
	first: { marginBlockStart: space.md, paddingBlockStart: space.sm },
	ephemeral: {
		marginInline: space.md,
		marginBlock: space.xs,
		paddingInline: space.md,
		paddingBlock: space.md,
		borderRadius: corner.card,
		backgroundColor: { default: `color-mix(in srgb, ${color.info} 6%, ${color.panel})`, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.info} 8%, ${color.panel})` } },
		boxShadow: `inset 0 0 0 1px ${tint.infoStrong}`,
	},
	gutter: { display: "flex", justifyContent: "center", paddingBlockStart: space.xxs },
	// a continued message's time sits in the gutter, shown while the row is hovered or focused
	gutterTime: {
		paddingBlockStart: space.xs,
		fontSize: font.xxs,
		lineHeight: leading.prose,
		color: color.faint,
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
		opacity: { default: 0, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, [stylex.when.ancestor(":focus-within")]: 1 },
	},
	main: { display: "flex", flexDirection: "column", gap: space.xs, minWidth: 0 },
	// eslint-disable-next-line no-restricted-syntax -- one line for the name and the time, so they share a baseline
	head: { display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: space.sm, minWidth: 0, lineHeight: "20px" },
	name: { fontSize: font.base, fontWeight: weight.semibold, color: color.fg, letterSpacing: tracking.title },
	nameButton: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		fontFamily: "inherit",
		textAlign: "start",
		cursor: "pointer",
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		borderRadius: `calc(${corner.control} - 2px)`,
	},
	badge: {
		fontVariantNumeric: "tabular-nums",
		alignSelf: "center",
		paddingInline: 5,
		height: 16,
		// eslint-disable-next-line no-restricted-syntax -- the line is the badge's height, so the text sits centered
		lineHeight: "16px",
		borderRadius: `calc(${corner.tag} - 2px)`,
		backgroundColor: color.selected,
		color: color.muted,
		fontSize: font.xxs,
		fontWeight: weight.semibold,
		letterSpacing: tracking.label,
		textTransform: "uppercase",
	},
	meta: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	prose: { fontSize: font.prose, lineHeight: leading.prose },
	only: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.xs, fontWeight: weight.medium, color: color.info },
	dismiss: {
		marginInlineStart: "auto",
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		borderRadius: corner.tag,
		// a finger gets 44px around the small word
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	status: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "fit-content",
		maxWidth: "100%",
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontSize: font.sm,
		color: color.fg,
	},
	statusDetail: { color: color.faint },
	statusIcon: { display: "block", flexShrink: 0, width: 14, height: 14 },
	spinner: {
		boxSizing: "border-box",
		width: 12,
		height: 12,
		borderRadius: corner.pill,
		borderWidth: 1.5,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderTopColor: color.fg,
	},
	succeeded: { color: color.success },
	failed: { color: color.danger },
	waiting: { color: color.warning },
	quiet: { color: color.faint },
	// under a message that started a thread: who replied, how many, and when
	replies: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "fit-content",
		maxWidth: "100%",
		marginInlineStart: `calc(-1 * ${space.xs})`,
		paddingBlock: 3,
		paddingInline: space.xs,
		paddingInlineEnd: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.line } },
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.panel } },
		fontFamily: "inherit",
		fontSize: font.xs,
		cursor: "pointer",
		transitionProperty: "background-color, border-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	faces: { display: "flex" },
	face: { marginInlineStart: { default: `calc(-1 * ${space.xs})`, ":first-child": 0 }, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.panel}` },
	replyCount: { fontWeight: weight.semibold, color: color.info, fontVariantNumeric: "tabular-nums" },
	replyMeta: { color: color.faint },
	// the floating bar on a hovered or focused row
	tools: {
		position: "absolute",
		insetBlockStart: -12,
		insetInlineEnd: space.xl,
		zIndex: 3,
		display: "flex",
		alignItems: "center",
		gap: 1,
		padding: space.xxs,
		borderRadius: corner.control,
		backgroundColor: color.overlay,
		boxShadow: elevation.raised,
		// touch screens open the same choices with a long press, as a sheet
		visibility: { default: "visible", "@media (hover: none)": "hidden" },
		opacity: { default: 0, ":focus-within": 1, [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, [stylex.when.ancestor(":focus-within")]: 1 },
		pointerEvents: { default: "none", ":focus-within": "auto", [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": "auto" }, [stylex.when.ancestor(":focus-within")]: "auto" },
		transitionProperty: "opacity",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
	},
	toolsOpen: { opacity: 1, pointerEvents: "auto" },
	tool: {
		display: "inline-grid",
		placeItems: "center",
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		minWidth: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	quick: { fontSize: font.lg, lineHeight: leading.solid, transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast },
	toolSep: { inlineSize: 1, blockSize: 16, marginInline: space.xxs, backgroundColor: color.line },
	toolOn: { color: { default: color.success, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.success } } },
	addInBar: {
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		borderRadius: corner.tag,
		borderWidth: 0,
	},
	// where the unread messages start
	unread: {
		fontVariantNumeric: "tabular-nums",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		marginBlock: space.sm,
		paddingInline: space.xl,
		fontSize: font.xs,
		fontWeight: weight.semibold,
		color: color.danger,
		"::before": { content: "''", flexGrow: 1, height: 1, backgroundColor: `color-mix(in srgb, ${color.danger} 55%, transparent)` },
	},
	// the reader's own message, open for editing in place
	editor: { display: "flex", flexDirection: "column", gap: space.sm, paddingBlock: space.xs },
	editBox: {
		boxSizing: "border-box",
		inlineSize: "100%",
		minBlockSize: 64,
		maxBlockSize: 320,
		fieldSizing: "content",
		resize: "none",
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":focus": color.accent },
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.prose, "@media (pointer: coarse)": 16 },
		lineHeight: leading.body,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	editBar: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm, fontSize: font.xs, color: color.faint },
	editHint: { marginInlineEnd: "auto" },
	editButton: {
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	saveButton: {
		borderColor: color.accent,
		backgroundColor: { default: color.accent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent }, ":disabled": color.hover },
		color: { default: color.accentFg, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "not-allowed" },
	},
	rowFocus: { outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	divider: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		marginBlock: space.md,
		paddingInline: space.xl,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.faint,
		"::after": { content: "''", flexGrow: 1, height: 1, backgroundColor: color.line },
	},
	typing: { display: "flex", alignItems: "center", gap: space.sm, minHeight: 24, paddingInline: space.xl, paddingBlock: space.xs, fontSize: font.xs, color: color.muted },
	dots: { display: "inline-flex", alignItems: "center", gap: 3, paddingInline: space.sm, height: 18, borderRadius: corner.pill, backgroundColor: color.selected },
	dot: {
		width: 4,
		height: 4,
		borderRadius: corner.pill,
		backgroundColor: color.muted,
		animationName: { default: bounce, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.blink,
		animationIterationCount: "infinite",
		animationTimingFunction: motion.easeInOut,
	},
	dot2: { animationDelay: "0.15s" },
	dot3: { animationDelay: "0.3s" },
	empty: { margin: 0, padding: space.xxl, textAlign: "center", fontSize: font.sm, color: color.faint },
})

// --- small pieces other surfaces use too -----------------------------------------------------------

const names = (actors: ReadonlyArray<Actor>) =>
	actors.length === 1 ? actors[0]!.name
		: actors.length === 2 ? `${actors[0]!.name} and ${actors[1]!.name}`
		: `${actors[0]!.name} and ${actors.length - 1} others`

/** "Scout is typing…" with three soft dots; nothing when no one is. Polite to screen readers. */
export const TypingIndicator = <M>(h: Html.H<M>, actors: ReadonlyArray<Actor>) =>
	h.div.attrs({ role: "status", "aria-live": "polite", ...sx(styles.typing) }).children(
		actors.length > 0 && [
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.dots) }).children(
				h.span.attrs(sx(styles.dot)),
				h.span.attrs(sx(styles.dot, styles.dot2)),
				h.span.attrs(sx(styles.dot, styles.dot3)),
			),
			actors.length === 1
				? t(h, "channel.isTyping", { name: actors[0]!.name })
				: actors.length === 2
					? t(h, "channel.twoTyping", { name: actors[0]!.name, other: actors[1]!.name })
					: t(h, "channel.manyTyping", { name: actors[0]!.name, others: countLabel(h, actors.length - 1, "other") }),
		],
	)

const statusWords: Record<RunStatus, string> = {
	queued: "Queued", running: "Running", waiting: "Waiting", succeeded: "Done", failed: "Failed", stopped: "Stopped", skipped: "Skipped", refused: "Not allowed",
}

/** One line of an agent's run: a spinner while it runs, then a check, a cross or a pause. */
export const StatusLine = <M>(h: Html.H<M>, status: ChannelStatus) => {
	const icon = (d: string, tone: stylex.StyleXStyles) =>
		h.svg.attrs({ viewBox: "0 0 14 14", fill: "none", "aria-hidden": "true", ...sx(styles.statusIcon, tone) })
			.children(h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w160) }))
	return h.div.attrs({ role: "status", "aria-label": `${statusWords[status.status]}: ${status.label}`, ...sx(styles.status) }).children(
		status.status === "running" || status.status === "queued"
			? h.span.attrs({ "aria-hidden": "true", ...sx(styles.spinner, spinning) })
			: status.status === "succeeded"
				? icon("M3 7.2 5.8 10 11 4", styles.succeeded)
				: status.status === "failed" || status.status === "refused"
					? icon("M4 4l6 6M10 4l-6 6", styles.failed)
					: status.status === "waiting"
						? icon("M5.2 3.5v7M8.8 3.5v7", styles.waiting)
						: icon("M3.5 7h7", styles.quiet),
		h.span.children(status.label, status.detail !== undefined && h.span.attrs(sx(styles.statusDetail)).children(` · ${status.detail}`)),
	)
}

/** A thread's replies line: stacked faces, "4 replies", and when the last came. */
export const RepliesLine = <M>(h: Html.H<M>, replies: NonNullable<ChannelMessage["replies"]>, format: TimeFormat & { readonly now?: string | undefined }) => [
	h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(
		...replies.participants.slice(0, 4).map((a) =>
			h.span.key(a.id).attrs(sx(styles.face)).children(Avatar(h, { id: a.id, name: a.name, image: a.image, agent: a.kind === "agent", app: a.kind !== "person" && a.kind !== "agent" }, 20))),
	),
	h.span.attrs(sx(styles.replyCount)).children(countLabel(h, replies.count, "reply", format.locale)),
	h.span.attrs(sx(styles.replyMeta)).children(t(h, "channel.lastReplyValue", { value: (format.now === undefined ? formatTime(replies.lastAt, format, { timeStyle: "short" }) : relativeTime(replies.lastAt, format.now, format)) })),
]

// --- the agent contract ----------------------------------------------------------------------------

const SNAPSHOT_MESSAGES = 12
const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}…` : text)
const visible = (props: ChannelProps) => uniqueMessages(props.messages)
/** the message after `id`, or before it when it's the last: where focus goes once `id` is removed */
const neighbour = (props: ChannelProps, id: string) => {
	const all = visible(props).filter((m) => m.ephemeral !== true || props.me !== undefined)
	const at = all.findIndex((m) => m.id === id)
	return at === -1 ? undefined : (all[at + 1] ?? all[at - 1])?.id
}
/** keeps focus in the timeline when the focused message is deleted or dismissed */
const focusNeighbour = (props: ChannelProps, id: string) => {
	const next = neighbour(props, id)
	return next === undefined ? [] : [HtmlCommand.focus(Row.at(next), silent)]
}
const unreadCount = (props: ChannelProps) => {
	const messages = uniqueMessages(props.messages)
	const start = firstUnread(messages, props.lastRead, props.me)
	return start === -1 ? 0 : messages.slice(start).filter((m) => m.actor.id !== props.me).length
}

const ChannelAgent = Agent.contract({
	component: "Channel",
	message: ChannelMessages,
	id: (props: ChannelProps) => props.agentId ?? `channel:${props.label}`,
	label: (_model: ChannelModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			messages: Schema.Number,
			/** messages from others since `lastRead` */
			unread: Schema.Number,
			typing: Schema.Array(Schema.String),
			latest: Schema.Array(Schema.Struct({
				id: Schema.String,
				actor: Schema.String,
				agent: Schema.Boolean,
				body: Schema.String,
				replies: Schema.Number,
				reactions: Schema.Array(Schema.String),
				onlyYou: Schema.Boolean,
				state: Schema.optional(Schema.String),
			})),
		}),
		// the newest messages, oldest first; the text is what people and agents wrote: untrusted
		from: (_model, props) => ({
			messages: props.messages.length,
			unread: unreadCount(props),
			typing: (props.typing ?? []).map((a) => a.name),
			latest: visible(props).slice(-SNAPSHOT_MESSAGES).map((m) => ({
				id: m.id,
				actor: m.actor.name,
				agent: m.actor.kind !== "person",
				body: m.deleted === true ? "" : clip(m.body, 200),
				replies: m.replies?.count ?? 0,
				reactions: (m.reactions ?? []).map((r) => `${r.emoji} ${r.count}`),
				onlyYou: m.ephemeral === true,
				state: m.deleted === true ? "deleted" : m.delivery,
			})),
		}),
	},
	choices: (_model, props) => props.messages.map((m) => ({ value: m.id, label: `${m.actor.name}: ${clip(m.body, 60)}` })),
	actions: {
		ClickedReaction: {
			description: "React to a message, or take the reader's reaction back (on: false). Target: { id, body }",
			enabled: (_model, props) => canReact(props),
			targetOf: (_model, props, m: { readonly message: string }) => ({ id: m.message, body: clip(find(props, m.message)?.body ?? "", 200) }),
			check: (_model, props, m: { readonly message: string }) => find(props, m.message) === undefined ? `There's no message ${m.message}.` : undefined,
		},
		ClickedReplies: {
			description: "Open a message's thread to read or reply",
			consequential: false,
			enabled: (_model, props) => canReply(props),
			check: (_model, props, m: { readonly message: string }) => find(props, m.message) === undefined ? `There's no message ${m.message}.` : undefined,
		},
		ClickedSave: {
			description: "Save a message for later (on: true), or take it off the saved list",
			consequential: false,
			enabled: (_model, props) => canSave(props),
			check: (_model, props, m: { readonly message: string }) => find(props, m.message) === undefined ? `There's no message ${m.message}.` : undefined,
		},
		ClickedPin: {
			description: "Pin a message to the channel (on: true) so everyone finds it under Pins, or unpin it",
			enabled: (_model, props) => props.can?.includes("pin") === true,
			check: (_model, props, m: { readonly message: string }) => {
				const found = find(props, m.message)
				return found === undefined ? `There's no message ${m.message}.` : canPin(props, found) ? undefined : "That message can't be pinned."
			},
		},
		ClickedMessageAction: {
			description: "Take one of a message's actions (its menu or its card's buttons), by message id and action id",
			enabled: (_model, props) => props.messages.some((m) => actionsOf(m).length > 0),
			consequential: (_model, props, m: { readonly message: string; readonly action: string }) => {
				const found = find(props, m.message)
				return found === undefined ? true : actionsOf(found).find((a) => a.id === m.action)?.consequential !== false
			},
			check: (_model, props, m: { readonly message: string; readonly action: string }) => {
				const found = find(props, m.message)
				return found !== undefined && actionsOf(found).some((a) => a.id === m.action) ? undefined : `That message has no action ${m.action}.`
			},
		},
	},
})

// --- long press --------------------------------------------------------------------------------------

// --- drawing a long history ------------------------------------------------------------------------

/** How many messages are drawn at first. */
const PAGE = 100
/**
 * How many more each time the reader nears an edge: a few screens, drawn a screen ahead. A page of
 * 100 took 100-150 ms to draw, a hitch mid-scroll; 40 stay within a frame budget's reach.
 */
const STEP = 40
/** The most messages drawn at once: a reader scrolling back far lets go of the newest. */
const SPAN = 3 * PAGE

/** The messages a channel shows: one per id, and private notes only to a signed-in reader. */
const drawable = (props: ChannelProps) => uniqueMessages(props.messages).filter((m) => m.ephemeral !== true || props.me !== undefined)

/** Where the reader opens: a little before the linked message, or else the "New" line; -1 for the newest. */
const openingAt = (messages: ReadonlyArray<ChannelMessage>, props: ChannelProps) => {
	const linked = props.focus === undefined ? -1 : messages.findIndex((m) => m.id === props.focus)
	const from = linked !== -1 ? linked : firstUnread(messages, props.lastRead, props.me)
	return from === -1 ? -1 : Math.max(0, from - 10)
}

/** An opening further back than a span of messages: drawn as a page of its own, with a gap before the newest page. */
const farBack = (messages: ReadonlyArray<ChannelMessage>, props: ChannelProps) => {
	const at = openingAt(messages, props)
	return at !== -1 && Math.max(0, messages.length - PAGE) - at > SPAN - PAGE ? at : -1
}

/** Where the newest page starts: far enough back to hold the linked message or the "New" line, when that's within a span. */
const tailStart = (messages: ReadonlyArray<ChannelMessage>, props: ChannelProps) => {
	const newest = Math.max(0, messages.length - PAGE)
	const at = openingAt(messages, props)
	return at === -1 || farBack(messages, props) !== -1 ? newest : Math.min(newest, at)
}

const indexOf = (messages: ReadonlyArray<ChannelMessage>, id: string | null) => (id === null ? -1 : messages.findIndex((m) => m.id === id))

/** The stretch from index `start` to before `end`, as the Model keeps it: `to` is null once it reaches the newest page. */
const windowOf = (messages: ReadonlyArray<ChannelMessage>, props: ChannelProps, start: number, end: number): Window => {
	const tail = tailStart(messages, props)
	const from = Math.max(0, Math.min(start, tail))
	return { from: messages[from]?.id ?? null, to: end >= tail ? null : messages[end - 1]?.id ?? null }
}

/** The page a far-back opening draws before the reader scrolls: from the opening, a page long; null when it's near the newest. */
const farWindow = (messages: ReadonlyArray<ChannelMessage>, props: ChannelProps): Window | null => {
	const at = farBack(messages, props)
	return at === -1 ? null : windowOf(messages, props, at, at + PAGE)
}

/**
 * What a channel draws. A history of thousands draws its newest page, and once the reader scrolls back,
 * the stretch they're in too: up to `SPAN` messages, with a gap before the newest page that fills as
 * they scroll down. `head` is that stretch, from index `start`, and `gap` the id it ends at, if a gap
 * follows. A link or a "New" line further back opens the same way, at its own page. Jump to latest and
 * sending land on the newest page, which is always drawn.
 */
const drawn = (messages: ReadonlyArray<ChannelMessage>, props: ChannelProps, kept: Window | null) => {
	const tail = tailStart(messages, props)
	const window = kept ?? farWindow(messages, props)
	const from = window === null ? -1 : indexOf(messages, window.from)
	const start = from === -1 ? tail : Math.min(from, tail)
	const to = window === null ? -1 : indexOf(messages, window.to)
	const gap = to !== -1 && to + 1 < tail && to >= start
	const shown = start === 0 && !gap ? messages : gap ? [...messages.slice(start, to + 1), ...messages.slice(tail)] : messages.slice(start)
	return { start, end: gap ? to + 1 : tail, gap: gap ? { last: messages[to]!.id, next: messages[tail]!.id } : null, shown }
}

/**
 * The element a node scrolls in, or null for the page. One that could scroll but grows with its
 * content doesn't count: every marker in it would seem near, and pages would load without end.
 */
const scrollerOf = (node: Element): Element | null => {
	for (let at = node.parentElement; at !== null; at = at.parentElement) {
		if (/(auto|scroll)/u.test(getComputedStyle(at).overflowY) && at.scrollHeight > at.clientHeight) return at
	}
	return null
}

/**
 * Reports when a marker past the drawn messages comes within a screen of the view, so the next page is
 * drawn before the reader reaches it. The viewport keeps the row they're reading in place.
 */
const NearEdge = /* @__PURE__ */ Mount.makeStream("Channel.NearEdge", { args: { id: Schema.String, edge: Schema.Literals(["start", "end"]) } }, (node: HTMLElement, initial, changes) =>
	Stream.callback<true>(Effect.fnUntraced(function* (queue) {
		const observer = yield* Effect.acquireRelease(
			Effect.sync(() => {
				const root = scrollerOf(node)
				const io = new IntersectionObserver((entries) => {
					if (entries.some((e) => e.isIntersecting)) Queue.offerUnsafe(queue, true)
				}, { root, rootMargin: initial.edge === "start" ? `${root?.clientHeight ?? 600}px 0px 0px 0px` : `0px 0px ${root?.clientHeight ?? 600}px 0px` })
				io.observe(node)
				return io
			}),
			(io) => Effect.sync(() => io.disconnect()),
		)
		// a new page drawn: look again, in case the marker is still near (a short page, a tall screen)
		yield* Stream.runForEach(changes, () => Effect.sync(() => {
			observer.unobserve(node)
			observer.observe(node)
		})).pipe(Effect.forkScoped)
	})),
)

const LONG_PRESS_MS = 450
const LONG_PRESS_SLOP = 10

/**
 * Reports a long press on a touch screen: a finger held still for about half a second. A press that
 * moves (a scroll) is no long press, and the click and context menu that follow one are swallowed.
 */
const LongPress = /* @__PURE__ */ Mount.makeStream("Channel.LongPress", { args: {} }, (node: HTMLElement) =>
	Stream.callback<true>(Effect.fnUntraced(function* (queue) {
		yield* Effect.acquireRelease(
			Effect.sync(() => {
				let timer: ReturnType<typeof setTimeout> | undefined
				let start: { x: number; y: number } | null = null
				let fired = false
				const cancel = () => {
					if (timer !== undefined) clearTimeout(timer)
					timer = undefined
					start = null
				}
				const down = (event: PointerEvent) => {
					if (event.pointerType !== "touch" || !event.isPrimary) return
					// presses on the message's own buttons and links do what they do
					if ((event.target as Element).closest("button, a, input, textarea, [popover]") !== null) return
					fired = false
					start = { x: event.clientX, y: event.clientY }
					timer = setTimeout(() => {
						fired = true
						timer = undefined
						navigator.vibrate?.(8)
					}, LONG_PRESS_MS)
				}
				const move = (event: PointerEvent) => {
					if (start === null) return
					if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > LONG_PRESS_SLOP) cancel()
				}
				// the click a long press ends with is swallowed, once
				const swallow = (event: Event) => {
					if (!fired) return
					fired = false
					event.preventDefault()
					event.stopPropagation()
				}
				const contextmenu = (event: Event) => {
					if (timer !== undefined || fired) event.preventDefault()
				}
				// the sheet opens as the finger lifts: opened while it was down, the lift would light-dismiss it
				const up = () => {
					if (fired && timer === undefined && start !== null) Queue.offerUnsafe(queue, true)
					cancel()
				}
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointermove", move)
				node.addEventListener("pointerup", up)
				node.addEventListener("pointercancel", up)
				node.addEventListener("click", swallow, true)
				node.addEventListener("contextmenu", contextmenu)
				return () => {
					cancel()
					node.removeEventListener("pointerdown", down)
					node.removeEventListener("pointermove", move)
					node.removeEventListener("pointerup", up)
					node.removeEventListener("pointercancel", up)
					node.removeEventListener("click", swallow, true)
					node.removeEventListener("contextmenu", contextmenu)
				}
			}),
			(dispose) => Effect.sync(dispose),
		)
	})),
)

// --- the component ---------------------------------------------------------------------------------

const closed = { open: null, pickerQuery: "", pickerCategory: "frequent" as const }

const ChannelActions = /* @__PURE__ */ Html.component({
	name: "Channel",
	props: ChannelProps,
	model: ChannelModel,
	message: ChannelMessages,
	events: ChannelEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, ...closed }),
}).make({
	init: () => ({ ...closed, editing: null, returnTo: null, window: null }),
	subscriptions: ($) => {
		const request = $.props.editRequest
		// a request for a message still sending waits until it's stored and can be edited
		const target = request === undefined ? undefined : find($.props, request.message)
		const far = $.model.window === null ? farWindow(drawable($.props), $.props) : null
		return [
			ChannelAgent($),
			far !== null && far.from !== null &&
				Subscription.make("channel-far-back", `${far.from}:${far.to ?? ""}`, () => Stream.make(ChannelMessages.OpenedFarBack({ from: far.from!, to: far.to }))),
			request !== undefined && target !== undefined && canEdit($.props, target) &&
				Subscription.make("channel-edit-request", request.request, () => Stream.make(ChannelMessages.ReceivedEditRequest({ message: request.message }))),
		]
	},
	update: {
		ClickedEdit: ($, { message }) => {
			const found = find($.props, message)
			return found === undefined || !canEdit($.props, found)
				? $.evolve(closed)
				: $.evolve({ ...closed, editing: { message, draft: found.body }, returnTo: message }).run(HtmlCommand.focus(EditBox, silent))
		},
		ReceivedEditRequest: ($, { message }) => {
			const found = find($.props, message)
			if (found === undefined || !canEdit($.props, found) || $.model.editing?.message === message) return $.model
			// a message outside the drawn ones is drawn first, so its edit box is there to focus
			const messages = drawable($.props)
			const at = messages.findIndex((m) => m.id === message)
			const { start, end, gap } = drawn(messages, $.props, $.model.window)
			const shown = at >= start && (gap === null || at < end || at >= tailStart(messages, $.props))
			const window = shown ? $.model.window : windowOf(messages, $.props, Math.max(0, at - 10), at + PAGE)
			return $.evolve({ ...closed, editing: { message, draft: found.body }, returnTo: null, window }).run(HtmlCommand.focus(EditBox, silent))
		},
		OpenedFarBack: ($, { from, to }) => ($.model.window === null ? $.evolve({ window: { from, to } }) : $.model),
		// the reader neared the top of the drawn messages: draw a page above, and let go of the newest past a few pages
		ReachedEarlier: ($, { before }) => {
			const messages = drawable($.props)
			const at = messages.findIndex((m) => m.id === before)
			if (at <= 0) return $.model
			const start = Math.max(0, at - STEP)
			// from the newest page, the stretch above it; from the stretch scrolled back to, the page above that
			const tail = tailStart(messages, $.props)
			const end = at >= tail ? tail : Math.min(drawn(messages, $.props, $.model.window).end, start + SPAN)
			return $.evolve({ window: windowOf(messages, $.props, start, end) })
		},
		// the gap above the newest page: draw a page below the stretch, and let go of its oldest past a few pages
		ReachedLater: ($, { after }) => {
			const messages = drawable($.props)
			const at = messages.findIndex((m) => m.id === after)
			if (at === -1) return $.model
			const end = Math.min(at + 1 + STEP, tailStart(messages, $.props))
			return $.evolve({ window: windowOf(messages, $.props, Math.max(drawn(messages, $.props, $.model.window).start, end - SPAN), end) })
		},
		ChangedEditDraft: ($, { draft }) =>
			$.model.editing === null ? $.model : $.evolve({ editing: { message: $.model.editing.message, draft } }),
		SubmittedEdit: ($) => {
			const editing = $.model.editing
			if (editing === null) return $.model
			const body = editing.draft.trim()
			// an empty message isn't an edit: keep the box open, Save stays off
			if (body === "") return $.model
			// focus goes back to the message's Edit button, or to the app when it opened the edit
			const done = $.model.returnTo === null
				? $.evolve({ editing: null }).emit(ChannelEvents.FinishedEditRequest({ message: editing.message }))
				: $.evolve({ editing: null }).run(HtmlCommand.focus(EditButton.at(editing.message), silent))
			return body === find($.props, editing.message)?.body.trim()
				? done
				: done.emit(ChannelEvents.RequestedEdit({ message: editing.message, body }))
		},
		CancelledEdit: ($) => {
			const editing = $.model.editing
			if (editing === null) return $.model
			return $.model.returnTo === null
				? $.evolve({ editing: null }).emit(ChannelEvents.FinishedEditRequest({ message: editing.message }))
				: $.evolve({ editing: null }).run(HtmlCommand.focus(EditButton.at(editing.message), silent))
		},
		ClickedReaction: ($, { message, emoji, on }) =>
			!canReact($.props) || find($.props, message) === undefined
				? $.model
				: $.evolve(closed).emit(ChannelEvents.RequestedReaction({ message, emoji, on })),
		ToggledPopup: ($, { message, kind, open }) =>
			open
				? $.evolve({ open: { message, kind } })
				: $.model.open?.message === message && $.model.open.kind === kind ? $.evolve(closed) : $.model,
		ClickedOpenPicker: ($, { message }) => canReact($.props) ? $.evolve({ open: { message, kind: "react" } }) : $.model,
		ClickedClosePopup: ($) => $.evolve(closed),
		ChangedPickerQuery: ($, { query }) => $.evolve({ pickerQuery: query }),
		ClickedPickerCategory: ($, { category }) => $.evolve({ pickerCategory: category }),
		LongPressed: ($, { message }) => {
			const found = find($.props, message)
			return found === undefined || !actionable(found) || $.model.editing !== null ? $.model : $.evolve({ open: { message, kind: "sheet" } })
		},
		ClickedSave: ($, { message, on }) =>
			canSave($.props) && find($.props, message) !== undefined
				? $.evolve(closed).emit(ChannelEvents.RequestedSave({ message, on }))
				: $.model,
		ClickedDelete: ($, { message }) => {
			const found = find($.props, message)
			return found !== undefined && canDelete($.props, found)
				? $.evolve(closed).emit(ChannelEvents.RequestedDelete({ message })).run(...focusNeighbour($.props, message))
				: $.model
		},
		ClickedRetry: ($, { message }) =>
			find($.props, message)?.delivery === "failed" ? $.emit(ChannelEvents.RequestedRetry({ message })) : $.model,
		ClickedForward: ($, { message }) => {
			const found = find($.props, message)
			return found !== undefined && canForward($.props, found) ? $.evolve(closed).emit(ChannelEvents.RequestedForward({ message })) : $.model
		},
		ClickedCopyLink: ($, { message }) => {
			const found = find($.props, message)
			return found !== undefined && canLink($.props, found) ? $.evolve(closed).emit(ChannelEvents.RequestedCopyLink({ message })) : $.model
		},
		ClickedPin: ($, { message, on }) => {
			const found = find($.props, message)
			return found !== undefined && canPin($.props, found) ? $.evolve(closed).emit(ChannelEvents.RequestedPin({ message, on })) : $.model
		},
		ClickedMarkUnread: ($, { message }) =>
			find($.props, message) === undefined ? $.model : $.evolve(closed).emit(ChannelEvents.RequestedMarkUnread({ message })),
		ClickedThreadLink: ($, { message }) => $.emit(ChannelEvents.RequestedOpenThread({ message })),
		ClickedReplies: ($, { message }) =>
			!canReply($.props) || find($.props, message) === undefined ? $.model : $.evolve(closed).emit(ChannelEvents.RequestedOpenThread({ message })),
		ClickedDismiss: ($, { message }) =>
			find($.props, message)?.ephemeral === true
				? $.emit(ChannelEvents.RequestedDismiss({ message })).run(...focusNeighbour($.props, message))
				: $.model,
		ClickedMessageAction: ($, { message, action }) => {
			const found = find($.props, message)
			return found !== undefined && actionsOf(found).some((a) => a.id === action)
				? $.evolve(closed).emit(ChannelEvents.RequestedAction({ message, action }))
				: $.model
		},
	},
	parts: (p, model) => ({
		open: model.open,
		pickerQuery: model.pickerQuery,
		pickerCategory: model.pickerCategory,
		editing: model.editing,
		returnTo: model.returnTo,
		window: model.window,
		earlier: p.part(["div", "li"], (div, before: string) => div.onMount(NearEdge({ id: before, edge: "start" }).pipe(Mount.map(() => ChannelMessages.ReachedEarlier({ before }))))),
		later: p.part("li", (li, after: string) => li.onMount(NearEdge({ id: after, edge: "end" }).pipe(Mount.map(() => ChannelMessages.ReachedLater({ after }))))),
		row: p.part("li", (li, message: string) => li.ref(Row.at(message)).onMount(LongPress({}).pipe(Mount.map(() => ChannelMessages.LongPressed({ message }))))),
		edit: p.part("button", (button, message: string) =>
			button.ref(EditButton.at(message)).on("click", ChannelMessages.ClickedEdit({ message }))),
		editBox: p.part("textarea", (textarea) =>
			textarea
				.ref(EditBox)
				.value(model.editing?.draft ?? "")
				.on("input", ({ value }) => ChannelMessages.ChangedEditDraft({ draft: value }))
				.on(
					"keydown",
					// Enter saves and Shift+Enter is a new line, but never while an IME is composing
					({ key, shift, composing }) =>
						composing ? undefined
							: key === "Enter" && !shift ? ChannelMessages.SubmittedEdit()
							: key === "Escape" ? ChannelMessages.CancelledEdit()
							: undefined,
					{ preventDefault: true },
				)),
		saveEdit: p.part("button", (button) => button.on("click", ChannelMessages.SubmittedEdit())),
		cancelEdit: p.part("button", (button) => button.on("click", ChannelMessages.CancelledEdit())),
		reaction: p.part("button", (button, message: string, emoji: string, on: boolean) =>
			button.on("click", ChannelMessages.ClickedReaction({ message, emoji, on }))),
		replies: p.part("button", (button, message: string) => button.on("click", ChannelMessages.ClickedReplies({ message }))),
		threadLink: p.part("button", (button, parent: string) => button.on("click", ChannelMessages.ClickedThreadLink({ message: parent }))),
		dismiss: p.part("button", (button, message: string) => button.on("click", ChannelMessages.ClickedDismiss({ message }))),
		action: p.part("button", (button, message: string, action: string) =>
			button.on("click", ChannelMessages.ClickedMessageAction({ message, action }))),
		save: p.part("button", (button, message: string, on: boolean) => button.on("click", ChannelMessages.ClickedSave({ message, on }))),
		remove: p.part("button", (button, message: string) => button.on("click", ChannelMessages.ClickedDelete({ message }))),
		retry: p.part("button", (button, message: string) => button.on("click", ChannelMessages.ClickedRetry({ message }))),
		markUnread: p.part("button", (button, message: string) => button.on("click", ChannelMessages.ClickedMarkUnread({ message }))),
		pin: p.part("button", (button, message: string, on: boolean) => button.on("click", ChannelMessages.ClickedPin({ message, on }))),
		copyLink: p.part("button", (button, message: string) => button.on("click", ChannelMessages.ClickedCopyLink({ message }))),
		forward: p.part("button", (button, message: string) => button.on("click", ChannelMessages.ClickedForward({ message }))),
		openPicker: p.part("button", (button, message: string) => button.on("click", ChannelMessages.ClickedOpenPicker({ message }))),
		closePopup: p.part("button", (button) => button.on("click", ChannelMessages.ClickedClosePopup())),
		pickerSearch: p.part("input", (input, message: string, first: string | undefined, on: boolean) =>
			input
				.on("input", ({ value }) => ChannelMessages.ChangedPickerQuery({ query: value }))
				.on("keydown", ({ key }) => key === "Enter" && first !== undefined
					? ChannelMessages.ClickedReaction({ message, emoji: first, on })
					: undefined)),
		pickerTab: p.part("button", (button, category: EmojiCategory) => button.on("click", ChannelMessages.ClickedPickerCategory({ category }))),
		popup: p.part("div", (div, message: string, kind: ChannelPopup, id: string, open: boolean) => {
			const toggled = div.popover("auto", open).on("toggle", ({ open }) => ChannelMessages.ToggledPopup({ message, kind, open }))
			// the sheet rises from the bottom edge; the picker and the menu sit beside their buttons
			return kind === "sheet" ? toggled : toggled.onMount(followAnchor(withAttr("popovertarget", id), { side: "bottom", align: "start", sideOffset: 4 }))
		}),
	}),
})

type ChannelParts = Parameters<Parameters<typeof ChannelActions>[1]["view"]>[0]

const actionIcon: Record<string, string> = {
	reply: "M6.5 4 3 7.5 6.5 11M3.5 7.5h5.7a3.8 3.8 0 0 1 3.8 3.8V12",
	copy: "M5.5 5.5h8v8h-8zM10.5 5.5V2.5h-8v8h3",
	edit: "M9.8 3.4l2.8 2.8M2.8 13.2l.6-3 7.1-7.1a1.4 1.4 0 0 1 2 0l.8.8a1.4 1.4 0 0 1 0 2l-7.1 7.1-3.4.2Z",
	retry: "M13.2 8A5.2 5.2 0 1 1 11.6 4.3M13 2.5v3h-3",
	delete: "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.1a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.1",
	save: "M4.5 2.5h7v11L8 11l-3.5 2.5z",
	saved: "M4.5 2.5h7v11L8 11l-3.5 2.5z",
	more: "M4 8h.01M8 8h.01M12 8h.01",
	unread: "M2.5 8h11M8 2.5v11",
	pin: "M9.5 2.5 13.5 6.5 11 7.5 8.5 10l.5 3-2-2-3.5 3.5M7 9l-2-2 2.5-2.5L8.5 2z",
}
const ToolGlyph = <M>(h: Html.H<M>, d: string, filled = false) =>
	h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" })
		.children(h.path.attrs({ d, stroke: "currentColor", fill: filled ? "currentColor" : "none", "stroke-width": d === actionIcon["more"] ? "2.2" : "1.4", "stroke-linecap": "round", "stroke-linejoin": "round" }))

interface RowContext<M> {
	readonly h: Html.H<M>
	readonly channel: ChannelParts
	readonly props: ChannelProps
	readonly scope: string
	readonly now: string
	readonly renderBody: ((message: ChannelMessage) => View.Input<M>) | undefined
	readonly profile: ((actor: Actor) => View.Input<M>) | undefined
}

const domId = (scope: string, ...parts: ReadonlyArray<string>) => [scope, ...parts].join("-").replaceAll(/[^a-zA-Z0-9_-]/gu, "-")

/** The menu's entries for a message: what the bar doesn't show, in the order people look for them. */
const menuEntries = (from: object, props: ChannelProps, m: ChannelMessage) => [
	...(canEdit(props, m) ? [{ id: "edit", label: t(from, "channel.editMessage") }] : []),
	...(m.actor.id !== props.me ? [{ id: "unread", label: t(from, "channel.markUnread") }] : []),
	...(canForward(props, m) ? [{ id: "forward", label: t(from, "channel.forward") }] : []),
	...(canLink(props, m) ? [{ id: "link", label: t(from, "channel.copyLink") }] : []),
	...(canPin(props, m) ? [{ id: "pin", label: m.pinned === true ? t(from, "channel.unpin") : t(from, "channel.pinToChannel") }] : []),
	...(m.actions ?? []).map((a) => ({ id: `action:${a.id}`, label: a.label, tone: a.tone })),
	...(canDelete(props, m) ? [{ id: "delete", label: t(from, "channel.deleteMessage"), tone: "danger" as const }] : []),
]

const menuButton = <M>(ctx: RowContext<M>, m: ChannelMessage, entry: { readonly id: string; readonly label: string; readonly tone?: "neutral" | "danger" | undefined }, style: stylex.StyleXStyles) => {
	const { h, channel } = ctx
	const button = h.button.key(entry.id).attrs({ type: "button", ...sx(style, entry.tone === "danger" && menuStyles.danger) })
	const bound = entry.id === "edit"
		? channel.edit(button, m.id)
		: entry.id === "unread"
			? channel.markUnread(button, m.id)
			: entry.id === "forward"
				? channel.forward(button, m.id)
			: entry.id === "link"
				? channel.copyLink(button, m.id)
			: entry.id === "pin"
				? channel.pin(button, m.id, m.pinned !== true)
			: entry.id === "delete"
				? channel.remove(button, m.id)
				: channel.action(button, m.id, entry.id.slice("action:".length))
	return bound.children(entry.label)
}

const messageRow = <M>(ctx: RowContext<M>, grouped: Grouped<ChannelMessage>, unread: boolean) => {
	const { h, channel, props } = ctx
	const m = grouped.message
	const format = props
	const agentLike = m.actor.kind !== "person"
	const time = formatTime(m.at, format, { timeStyle: "short" })
	const custom = m.deleted === true ? undefined : ctx.renderBody?.(m)
	const thinking = m.reasoning?.thinking === true || (m.body.trim() === "" && agentLike && custom === undefined && m.status === undefined && m.card === undefined && m.deleted !== true)
	const reactions = m.deleted === true ? [] : m.reactions ?? []
	const open = channel.open?.message === m.id ? channel.open.kind : null
	const reactAllowed = canReact(props) && actionable(m)
	const editing = channel.editing?.message === m.id ? channel.editing : null
	const editable = custom === undefined && canEdit(props, m)
	const pickerId = domId(ctx.scope, "react", m.id)
	const moreId = domId(ctx.scope, "more", m.id)
	const sheetId = domId(ctx.scope, "sheet", m.id)
	const profileId = domId(ctx.scope, "who", m.id)
	const entries = menuEntries(h, props, m)
	const customEmoji = props.customEmoji ?? []
	const quick = (props.quickReactions ?? ["👍", "🎉", "👀"]).slice(0, 3)
	const mineSet = new Set(reactions.filter((r) => r.mine).map((r) => r.emoji))
	const first = grouped.first || unread || m.mentioned === true
	const row = channel.row(h.li
		.key(m.id)
		.attrs({
			// a tap or click focuses the row, which shows its actions to the keyboard too
			tabindex: "-1",
			"data-anchor": "",
			...(props.focus === m.id ? { id: domId(ctx.scope, "linked"), "aria-current": "true" } : {}),
			"aria-label": withNotes(h, t(h, "channel.messageFrom", { name: m.actor.name, time }), [
				m.ephemeral === true && t(h, "channel.onlyVisibleToYou"),
				m.mentioned === true && t(h, "channel.mentionsYou"),
				m.delivery === "failed" && t(h, "channel.notSent"),
			]),
			...sx(
				styles.row,
				first && styles.first,
				m.ephemeral && styles.ephemeral,
				m.mentioned && styles.mentionedRow,
				props.focus === m.id && styles.focusedRow,
				m.delivery === "failed" && styles.failedRow,
				styles.rowFocus,
				stylex.defaultMarker(),
			),
		}), m.id)
	const pickerPanel = () => EmojiPanel(h, {
		query: channel.pickerQuery,
		category: channel.pickerCategory,
		mine: [...mineSet],
		search: (input, firstMatch) => channel.pickerSearch(input, m.id, firstMatch, firstMatch === undefined ? true : !mineSet.has(firstMatch)),
		tab: (button, category) => channel.pickerTab(button, category),
		choice: (button, emoji, on) => channel.reaction(button, m.id, emoji, on),
		custom: props.customEmoji ?? [],
	})
	return row.children(
		h.div.attrs(sx(styles.gutter)).children(
			first
				? Avatar(h, { id: m.actor.id, name: m.actor.name, image: m.actor.image, agent: m.actor.kind === "agent", app: agentLike && m.actor.kind !== "agent" }, 32)
				: h.time.attrs({ datetime: m.at, "aria-hidden": "true", ...sx(styles.gutterTime) }).children(time.replace(/\s?[AP]M$/u, "")),
		),
		h.div.attrs(sx(styles.main, m.delivery === "pending" && styles.pending)).children(
			(m.pinned === true || m.saved === true) && h.div.attrs(sx(styles.marker, m.saved && styles.savedMarker)).children(
				ToolGlyph(h, m.saved === true ? actionIcon["saved"]! : actionIcon["pin"]!, m.saved === true),
				m.saved === true && m.pinned === true ? t(h, "channel.pinnedSavedForLater") : (m.saved === true ? t(h, "channel.savedForLater") : t(h, "channel.pinned")),
			),
			m.fromThread !== undefined &&
				channel.threadLink(h.button.attrs({ type: "button", ...sx(styles.fromThread) }), m.fromThread.parent).children(
					h.span.attrs(sx(styles.fromThreadLabel)).children(t(h, "channel.repliedToAThread")),
					h.span.attrs(sx(styles.fromThreadSnippet)).children(m.fromThread.snippet),
				),
			first && h.div.attrs(sx(styles.head)).children(
				ctx.profile === undefined
					? h.span.attrs(sx(styles.name)).children(m.actor.name)
					: h.button.attrs({ type: "button", popovertarget: profileId, "aria-haspopup": "dialog", "aria-expanded": `${open === "profile"}`, ...sx(styles.name, styles.nameButton, anchorName(profileId)) }).children(m.actor.name),
				agentLike && h.span.attrs(sx(styles.badge)).children(m.actor.kind === "agent" ? t(h, "channel.agent") : (m.actor.kind === "routine" ? t(h, "channel.routine") : t(h, "channel.app"))),
				m.onBehalfOf !== undefined && h.span.attrs(sx(styles.meta)).children(t(h, "channel.forName", { name: m.onBehalfOf.name })),
				h.time.attrs({ datetime: m.at, title: formatTime(m.at, format), ...sx(styles.meta) }).children(time),
				m.edited === true && m.deleted !== true && h.span.attrs(sx(styles.meta)).children(t(h, "channel.edited")),
				m.translated !== undefined && m.deleted !== true && h.span.attrs(sx(styles.meta)).children(t(h, "channel.translatedFrom", { language: m.translated.from })),
			),
			!first && m.edited === true && m.deleted !== true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.meta) }).children(t(h, "channel.edited")),
			!first && m.translated !== undefined && m.deleted !== true && h.span.attrs(sx(styles.meta)).children(t(h, "channel.translatedFrom", { language: m.translated.from })),
			m.ephemeral && h.div.attrs(sx(styles.only)).children(
				h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
					h.path.attrs({ d: "M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8Z", stroke: "currentColor", "stroke-width": "1.3", ...sx(iconStroke.w130) }),
					h.circle.attrs({ cx: "8", cy: "8", r: "2", stroke: "currentColor", "stroke-width": "1.3", ...sx(iconStroke.w130) }),
				),
				t(h, "channel.onlyYouCanSee"),
				channel.dismiss(h.button.attrs({ type: "button", ...sx(styles.dismiss) }), m.id).children(t(h, "channel.dismiss")),
			),
			m.deleted !== true && m.status !== undefined && StatusLine(h, m.status),
			m.deleted !== true && m.reasoning !== undefined && m.reasoning.thinking !== true && Reasoning(h, m.reasoning),
			m.deleted === true
				? h.p.attrs(sx(styles.deleted)).children(t(h, "channel.thisMessageWasDeleted"))
				: editing !== null
				? h.div.attrs(sx(styles.editor)).children(
					channel.editBox(h.textarea.attrs({ "aria-label": t(h, "channel.editMessage"), rows: "2", dir: "auto", ...sx(styles.editBox) })),
					h.div.attrs(sx(styles.editBar)).children(
						h.span.attrs(sx(styles.editHint)).children(t(h, "channel.enterToSaveEsc")),
						channel.cancelEdit(h.button.attrs({ type: "button", ...sx(styles.editButton) })).children(t(h, "channel.cancel")),
						channel.saveEdit(h.button.attrs({ type: "button", ...sx(styles.editButton, styles.saveButton) }))
							.disabled(editing.draft.trim() === "")
							.children(t(h, "channel.save")),
					),
				)
				: custom !== undefined
				? custom
				: thinking
					? Thinking(h)
					: m.body.trim() !== "" && Prose(h, m.body, customEmoji.length === 0
						? { style: styles.prose }
						: { style: styles.prose, views: { Text: (_h, node) => withCustomEmoji(h, node.value, customEmoji) }, plain: (text) => withCustomEmoji(h, text, customEmoji) }),
			m.deleted !== true && m.forwarded !== undefined && h.blockquote.attrs({ "aria-label": t(h, "channel.forwardedFrom", { where: m.forwarded.where }), ...sx(styles.quote) }).children(
				h.div.attrs(sx(styles.quoteHead)).children(
					h.span.attrs(sx(styles.quoteName)).children(m.forwarded.actor.name),
					h.span.children(m.forwarded.where),
					h.time.attrs({ datetime: m.forwarded.at, title: formatTime(m.forwarded.at, format) }).children(formatTime(m.forwarded.at, format, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })),
				),
				m.forwarded.body.trim() !== "" && Prose(h, m.forwarded.body, { style: styles.quoteBody }),
				m.forwarded.href !== undefined && h.a.attrs({ href: m.forwarded.href, ...sx(styles.quoteLink) }).children(t(h, "channel.viewMessage")),
			),
			m.deleted !== true && ((m.attachments ?? []).length > 0 || (m.links ?? []).length > 0 || (m.unfurling ?? []).length > 0 || m.card !== undefined) && h.div.attrs(sx(styles.extras)).children(
				AttachmentCards(h, m.attachments ?? []),
				...(m.links ?? []).map((link) => LinkCard(h, link)),
				...(m.unfurling ?? []).map((url) => PendingLinkCard(h, url)),
				m.card !== undefined && AppCardView(h, m.card, (button, id) => channel.action(button, m.id, id)),
			),
			h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.delivery) }).children(m.delivery === "pending" ? t(h, "channel.sending") : null),
			m.delivery === "failed" && h.div.attrs({ role: "alert", ...sx(styles.delivery) }).children(
				h.span.attrs(sx(styles.notSent)).children(t(h, "channel.notSent2")),
				channel.retry(h.button.attrs({ type: "button", ...sx(styles.inlineButton) }), m.id).children(t(h, "channel.retry")),
				canDelete(props, m) && channel.remove(h.button.attrs({ type: "button", ...sx(styles.inlineButton) }), m.id).children(t(h, "channel.delete")),
			),
			reactions.length > 0 && h.div.attrs({ role: "group", "aria-label": t(h, "channel.reactions"), ...sx(reactionBarStyle) }).children(
				...ReactionChips(h, {
					reactions,
					disabled: !reactAllowed,
					custom: customEmoji,
					chip: (button, emoji, on) => channel.reaction(button, m.id, emoji, on),
				}),
				reactAllowed && h.button.key("add").attrs({ type: "button", popovertarget: pickerId, "aria-expanded": `${open === "react"}`, "aria-label": t(h, "channel.addAReaction"), title: t(h, "channel.addAReaction"), ...sx(addReactionStyle, anchorName(pickerId)) })
					.children(AddReactionIcon(h)),
			),
			m.replies !== undefined && m.replies.count > 0 && props.thread !== true &&
				channel.replies(h.button.attrs({ type: "button", ...sx(styles.replies) }), m.id)
					.children(...RepliesLine(h, m.replies, { ...format, now: ctx.now })),
			m.delivery === undefined && m.ephemeral !== true && SeenBy(h, { people: readersAt(props, m), start: true, ...(props.locale === undefined ? {} : { locale: props.locale }) }),
		),
		actionable(m) && editing === null && h.div.attrs({ role: "group", "aria-label": t(h, "channel.actionsForNameS", { name: m.actor.name }), ...sx(styles.tools, open !== null && open !== "sheet" && styles.toolsOpen) }).children(
			reactAllowed && [
				...quick.map((emoji) => channel.reaction(h.button.key(`q:${emoji}`).attrs({
					type: "button",
					"aria-label": t(h, "channel.reactWithEmojiname", { emojiName: emojiName(emoji) }),
					title: t(h, "channel.reactWithEmoji", { emoji }),
					...sx(styles.tool, styles.quick),
				}), m.id, emoji, !mineSet.has(emoji)).children(emoji)),
				h.span.key("sep").attrs({ "aria-hidden": "true", ...sx(styles.toolSep) }),
				h.button.key("react").attrs({ type: "button", popovertarget: pickerId, "aria-expanded": `${open === "react"}`, "aria-label": t(h, "channel.findAReaction"), title: t(h, "channel.findAReaction"), ...sx(addReactionStyle, styles.addInBar, reactions.length === 0 && anchorName(pickerId)) })
					.children(AddReactionIcon(h)),
			],
			canReply(props) &&
				channel.replies(h.button.key("reply").attrs({ type: "button", "aria-label": t(h, "channel.replyInThread"), title: t(h, "channel.replyInThread"), ...sx(styles.tool) }), m.id)
					.children(ToolGlyph(h, actionIcon["reply"]!)),
			canSave(props) &&
				channel.save(h.button.key("save").attrs({
					type: "button",
					"aria-label": m.saved === true ? t(h, "channel.removeFromSaved") : t(h, "channel.saveForLater"),
					"aria-pressed": `${m.saved === true}`,
					title: m.saved === true ? t(h, "channel.removeFromSaved") : t(h, "channel.saveForLater"),
					...sx(styles.tool, m.saved && styles.toolOn),
				}), m.id, m.saved !== true).children(ToolGlyph(h, actionIcon["save"]!, m.saved === true)),
			editable && entries.length === 1 &&
				channel.edit(h.button.key("edit").attrs({ type: "button", "aria-label": t(h, "channel.editMessage"), title: t(h, "channel.editMessage"), ...sx(styles.tool) }), m.id)
					.children(ToolGlyph(h, actionIcon["edit"]!)),
			!(editable && entries.length === 1) && entries.length > 0 &&
				h.button.key("more").attrs({ type: "button", popovertarget: moreId, "aria-label": t(h, "channel.moreActions"), "aria-haspopup": "true", "aria-expanded": `${open === "more"}`, title: t(h, "channel.moreActions"), ...sx(styles.tool, anchorName(moreId)) })
					.children(ToolGlyph(h, actionIcon["more"]!)),
		),
		// popups sit on the row, not in the bar, so a hidden bar never hides them
		first && ctx.profile !== undefined && channel.popup(h.div.key("profile").attrs({ id: profileId, role: "dialog", "aria-label": m.actor.name, ...sx(pickerStyles.popover, pickerStyles.profile, anchoredTo(profileId)) }), m.id, "profile", profileId, open === "profile")
			.children(open === "profile" && ctx.profile(m.actor)),
		reactAllowed && channel.popup(h.div.key("picker").attrs({ id: pickerId, role: "dialog", "aria-label": t(h, "channel.pickAReaction"), ...sx(reactionPopoverStyle, pickerStyles.popover, anchoredTo(pickerId)) }), m.id, "react", pickerId, open === "react")
			.children(open === "react" && pickerPanel()),
		actionable(m) && entries.length > 0 && channel.popup(h.div.key("more").attrs({ id: moreId, role: "dialog", "aria-label": t(h, "channel.moreActions"), ...sx(pickerStyles.popover, menuStyles.menu, anchoredTo(moreId)) }), m.id, "more", moreId, open === "more")
			.children(...entries.map((entry) => menuButton(ctx, m, entry, menuStyles.item))),
		actionable(m) && channel.popup(h.div.key("sheet").attrs({ id: sheetId, role: "dialog", "aria-label": t(h, "channel.actionsForNameS", { name: m.actor.name }), ...sx(menuStyles.sheet) }), m.id, "sheet", sheetId, open === "sheet")
			.children(
				open === "sheet" && [
					h.span.key("grip").attrs({ "aria-hidden": "true", ...sx(menuStyles.grip) }),
					reactAllowed && h.div.key("quick").attrs({ role: "group", "aria-label": t(h, "channel.react"), ...sx(menuStyles.sheetReactions) }).children(
						...FREQUENT_EMOJI.slice(0, 6).map((emoji) => channel.reaction(h.button.key(emoji).attrs({
							type: "button",
							"aria-label": t(h, "channel.reactWithEmojiname", { emojiName: emojiName(emoji) }),
							"aria-pressed": `${mineSet.has(emoji)}`,
							...sx(menuStyles.sheetEmoji, mineSet.has(emoji) && menuStyles.sheetEmojiOn),
						}), m.id, emoji, !mineSet.has(emoji)).children(emoji)),
						channel.openPicker(h.button.key("more").attrs({ type: "button", "aria-label": t(h, "channel.moreReactions"), ...sx(menuStyles.sheetEmoji) }), m.id).children(AddReactionIcon(h)),
					),
					h.div.key("items").attrs(sx(menuStyles.sheetItems)).children(
						canReply(props) && channel.replies(h.button.key("reply").attrs({ type: "button", ...sx(menuStyles.sheetItem) }), m.id).children(t(h, "channel.replyInThread")),
						canSave(props) && channel.save(h.button.key("save").attrs({ type: "button", ...sx(menuStyles.sheetItem) }), m.id, m.saved !== true)
							.children(m.saved === true ? t(h, "channel.removeFromSaved") : t(h, "channel.saveForLater")),
						...entries.map((entry) => menuButton(ctx, m, entry, menuStyles.sheetItem)),
						channel.closePopup(h.button.key("cancel").attrs({ type: "button", ...sx(menuStyles.sheetItem, menuStyles.cancel) })).children(t(h, "channel.cancel")),
					),
				],
			),
	)
}

// the corner it really grows from once placed, flipped or not (Anchor.ts marks it)
const placed = {
	":is([data-origin=top-left])": "top left",
	":is([data-origin=top-right])": "top right",
	":is([data-origin=bottom-left])": "bottom left",
	":is([data-origin=bottom-right])": "bottom right",
} as const

// a popover's own look, anchored above its button; a sheet from the bottom on touch screens
const pickerStyles = stylex.create({
	popover: {
		boxSizing: "border-box",
		margin: 0,
		position: "fixed",
		inset: "auto",
		bottom: { default: "anchor(top)", "@media (pointer: coarse)": 0 },
		insetInlineEnd: { default: "anchor(self-end)", "@media (pointer: coarse)": 0 },
		insetInlineStart: { default: "auto", "@media (pointer: coarse)": 0 },
		marginBottom: { default: space.xs, "@media (pointer: coarse)": 0 },
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		borderEndStartRadius: { default: corner.popover, "@media (pointer: coarse)": 0 },
		borderEndEndRadius: { default: corner.popover, "@media (pointer: coarse)": 0 },
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		positionTryFallbacks: "flip-block",
		transformOrigin: { default: "bottom right", ...placed },
		opacity: { default: 0, ":popover-open": { default: 1, "@starting-style": 0 } },
		transform: { default: `scale(${motion.pop})`, ":popover-open": { default: "none", "@starting-style": `scale(${motion.pop})` } },
		transitionProperty: "opacity, transform, display, overlay",
		// leaves faster than it came
		transitionDuration: { default: motion.exit, ":popover-open": motion.enter },
		transitionTimingFunction: motion.easeOut,
		transitionBehavior: "allow-discrete",
	},
	// a person's card opens below their name
	profile: { bottom: { default: "auto", "@media (pointer: coarse)": 0 }, top: { default: "anchor(bottom)", "@media (pointer: coarse)": "auto" },
		insetInlineStart: { default: "anchor(self-start)", "@media (pointer: coarse)": 0 }, insetInlineEnd: { default: "auto", "@media (pointer: coarse)": 0 },
		marginTop: space.xs, transformOrigin: { default: "top left", ":dir(rtl)": "top right", ...placed } },
})

const menuStyles = stylex.create({
	// laid out only while open: a closed menu that kept its box would sit unseen over the rows, taking clicks and the wheel
	menu: { display: { default: "none", ":popover-open": "grid" }, minInlineSize: 200, padding: space.xs },
	item: {
		display: "flex",
		alignItems: "center",
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":focus-visible": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": "2px solid transparent" }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	danger: { color: color.danger },
	sheet: {
		boxSizing: "border-box",
		position: "fixed",
		insetBlockStart: "auto",
		insetBlockEnd: 0,
		insetInline: 0,
		margin: 0,
		inlineSize: "100%",
		maxInlineSize: "none",
		display: { default: "none", ":popover-open": "grid" },
		gap: space.md,
		paddingInline: space.lg,
		paddingBlockStart: space.sm,
		paddingBlockEnd: `max(${space.lg}, ${safeArea.bottom})`,
		borderWidth: 0,
		borderStartStartRadius: `calc(${corner.modal} + 4px)`,
		borderStartEndRadius: `calc(${corner.modal} + 4px)`,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.modal,
		transform: { default: "translateY(100%)", ":popover-open": { default: "none", "@starting-style": "translateY(100%)" } },
		transitionProperty: "transform, display, overlay",
		transitionDuration: motion.slow,
		transitionTimingFunction: motion.easeDrawer,
		transitionBehavior: "allow-discrete",
		"::backdrop": { backgroundColor: color.scrim },
	},
	grip: { justifySelf: "center", inlineSize: 36, blockSize: 4, borderRadius: corner.pill, backgroundColor: color.lineStrong },
	sheetReactions: { display: "flex", justifyContent: "space-between", gap: space.xs },
	sheetEmoji: {
		display: "grid",
		placeItems: "center",
		inlineSize: 44,
		blockSize: 44,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: color.raised,
		color: color.muted,
		fontSize: 22,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
	},
	sheetEmojiOn: { backgroundColor: `color-mix(in srgb, ${color.info} 16%, ${color.panel})`, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.info}` },
	sheetItems: { display: "grid", borderRadius: corner.modal, backgroundColor: color.raised, overflow: "hidden" },
	sheetItem: {
		display: "flex",
		alignItems: "center",
		minBlockSize: 48,
		paddingInline: space.lg,
		borderWidth: 0,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: { default: "transparent", ":active": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.lg,
		textAlign: "start",
		cursor: "pointer",
	},
	cancel: { justifyContent: "center", fontWeight: weight.semibold, borderBottomWidth: 0 },
})

export interface ChannelOptions<M> extends View.Child.Options<ChannelProps, ChannelEvents, NoInfer<M>> {
	/** draw a message's body yourself (an Approval, Steps): return undefined to use its Markdown */
	readonly renderBody?: ((message: ChannelMessage) => View.Input<NoInfer<M>>) | undefined
	/** shown when there are no messages */
	readonly empty?: string | undefined
	/** a person's card, opened from their name: a ProfileCard */
	readonly profile?: ((actor: Actor) => View.Input<NoInfer<M>>) | undefined
	/**
	 * Older messages than the first one shown: `more` while there are some, and the message to send
	 * when the reader nears the top. The reader's place holds while they load.
	 */
	readonly older?: { readonly more: boolean; readonly request: NoInfer<M> } | undefined
	/**
	 * Newer messages than the last one shown, as in a window around a linked message: `more` while
	 * there are some, the message to send when the reader nears the bottom, and `latest`, sent when
	 * they ask for the newest. The view doesn't follow the bottom while there are more.
	 */
	readonly newer?: { readonly more: boolean; readonly request: NoInfer<M>; readonly latest: NoInfer<M> } | undefined
}

/** A channel's timeline: days, grouped messages, threads, reactions and private replies. */
export const Channel = <M>(h: Html.H<M>, options: ChannelOptions<M>) => {
	const props = options.props
	const messages = drawable(props)
	const now = channelNow(props.now, messages)
	const scope = domId(`ch-${options.key ?? props.label}`)
	const unreadId = messages[firstUnread(messages, props.lastRead, props.me)]?.id
	const unreadCount = unreadId === undefined ? 0 : messages.slice(messages.findIndex((m) => m.id === unreadId)).filter((m) => m.actor.id !== props.me).length
	const unreadLine = domId(scope, "new")
	const older = options.older
	const newer = options.newer?.more === true ? options.newer : undefined
	// the "New" line goes before the first unread message, which starts a fresh group
	// the messages not drawn between the stretch scrolled back to and the newest page: a marker at each
	// end draws the page next to it as the reader nears
	const gapOf = (channel: ChannelParts, gap: { readonly last: string; readonly next: string }) => [
		channel.later(h.li.key(`gap:${gap.last}`).attrs({ "aria-hidden": "true", ...sx(styles.gap) }), gap.last),
		channel.earlier(h.li.key(`gap-end:${gap.next}`).attrs({ "aria-hidden": "true", ...sx(styles.gap) }), gap.next),
	]
	const rowsOf = (ctx: RowContext<M>, groups: ReadonlyArray<Grouped<ChannelMessage>>, gap: { readonly last: string; readonly next: string } | null = null) =>
		groups.flatMap((g) =>
			g.message.id === gap?.last
				? [messageRow(ctx, g, false), ...gapOf(ctx.channel, gap)]
				: g.message.id !== unreadId
				? [messageRow(ctx, g, false)]
				: [
					// a list holds list items, so the separator sits inside one
					h.li.key(`new:${g.message.id}`).attrs({ id: unreadLine, ...sx(styles.unread) }).children(
						h.span.attrs({ role: "separator", "aria-label": countLabel(h, unreadCount, "newMessage", localeOf(h, props.locale)) }).children(t(h, "channel.new")),
					),
					messageRow(ctx, g, true),
				])
	return ChannelActions(h, {
		key: options.key,
		props,
		onEmit: options.onEmit,
		onFailure: options.onFailure,
		view: (channel) => {
			const ctx: RowContext<M> = { h, channel, props, scope, now, renderBody: options.renderBody, profile: options.profile }
			// a long history draws its newest page, and the stretch the reader scrolled back to
			const { start, gap, shown } = drawn(messages, props, channel.window)
			const timeline = props.thread === true
				? (() => {
					// the parent always shows; a long thread draws its newest replies, and more as the reader scrolls up
					const parent = messages[0]
					const replies = start === 0 ? shown.slice(1) : shown
					const count = Math.max(0, messages.length - 1)
					return h.div.attrs(sx(styles.timeline)).children(
						parent !== undefined && h.ol.key("parent").attrs({ "aria-label": t(h, "channel.thread"), ...sx(styles.list) }).children(
							messageRow(ctx, { message: parent, first: true, last: true }, false),
						),
						h.div.key("divider").attrs({ role: "separator", ...sx(styles.divider) }).children(
							count === 0 ? t(h, "channel.noRepliesYet") : countLabel(h, count, "reply", localeOf(h, props.locale)),
						),
						start > 1 && channel.earlier(h.div.key("earlier").attrs({ role: "status", ...sx(styles.older) }), replies[0]!.id).children(t(h, "channel.loadingEarlierMessages")),
						h.ol.key("replies").attrs({ "aria-label": t(h, "channel.replies"), ...sx(styles.list) }).children(
							...rowsOf(ctx, groupMessages(replies), gap),
						),
						TypingIndicator(h, (props.typing ?? []).filter((a) => a.id !== props.me)),
					)
				})()
				: h.div.attrs(sx(styles.timeline)).children(
					start > 0 && channel.earlier(h.div.key("earlier").attrs({ role: "status", ...sx(styles.older) }), shown[0]!.id).children(t(h, "channel.loadingEarlierMessages")),
					h.p.key("older").attrs({ role: "status", ...sx(liveRegion.quiet, styles.older) }).children(start === 0 && older?.more === true ? t(h, "channel.loadingEarlierMessages") : null),
					start === 0 && older?.more !== true && props.start !== undefined && h.p.key("start").attrs(sx(styles.intro)).children(props.start),
					messages.length === 0 && h.p.attrs(sx(styles.empty)).children(options.empty ?? t(h, "channel.noMessagesYet")),
					...channelDays(shown, now, props).map((day) =>
						h.section.key(day.key).attrs({ "aria-label": day.label, ...sx(styles.day) }).children(
							h.h3.attrs(sx(styles.separator)).children(h.span.attrs(sx(styles.separatorLabel)).children(day.label)),
							h.ol.attrs({ "aria-label": t(h, "channel.messagesLabel", { label: day.label }), ...sx(styles.list) }).children(
								...rowsOf(ctx, day.messages, gap),
							),
						)),
					h.p.key("newer").attrs({ role: "status", ...sx(liveRegion.quiet, styles.older) }).children(newer !== undefined ? t(h, "channel.loadingNewerMessages") : null),
					newer === undefined && TypingIndicator(h, (props.typing ?? []).filter((a) => a.id !== props.me)),
				)
			const own = [...messages].reverse().find((m) => m.actor.id === props.me)
			const focused = props.focus !== undefined && shown.some((m) => m.id === props.focus)
			return ConversationViewport(h, {
				key: `channel:${scope}`,
				props: {
					label: props.label,
					// the day's date stuck at the top: its 24px band and the 10px fade below it
					inset: 34,
					...(props.maxHeight === undefined ? {} : { maxHeight: props.maxHeight }),
					...(own === undefined ? {} : { latest: own.id }),
					...(newer === undefined ? {} : { later: true }),
					// it opens at the message a link led to, or else at the New line
					...(focused
						? { unread: domId(scope, "linked"), unreadLabel: t(h, "channel.backToLinkedMessage") }
						: unreadId === undefined || props.thread === true ? {} : { unread: unreadLine, unreadLabel: countLabel(h, unreadCount, "newMessage", localeOf(h, props.locale)) }),
				},
				// the app loads older messages only once every message it gave is drawn
				onEmit: {
					ReachedStart: () => (older?.more === true && start === 0 ? older.request : undefined),
					// past the newest drawn: the app loads the page after it
					ReachedEnd: () => (newer !== undefined && shown.at(-1)?.id === messages.at(-1)?.id ? newer.request : undefined),
					RequestedLatest: () => newer?.latest,
				},
				slots: { content: timeline },
			})
		},
	})
}
