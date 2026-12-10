import { UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { formatTime } from "./domain/Time.ts"
import { Avatar } from "./Glyph.ts"
import { Popover } from "./Popover.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { Presence, PresenceDot } from "./ChannelSidebar.ts"
import { EmojiPicker } from "./Emoji.ts"
import { anchorName } from "./Anchor.ts"
import { labels, localeSource, timeZoneOf } from "./Locale.ts"
import { presenceLabels } from "./locale/en/presence.ts"
import { UserStatus } from "./Channel.core.ts"

export { UserStatus }

const english = presenceLabels
const { t } = labels(english)
type LabelKey = keyof typeof english

// Status and Presence: who's around and what they're up to. `StatusPicker` sets the reader's status (an emoji,
// a few words, and when to clear it, from presets or their own), switches them to away, and pauses
// notifications for a while. `ProfileCard` is what opens on a person's name: their face and presence,
// title, status, the time where they are, and buttons to message or call them.
//
//   StatusPicker(h, { props: { status, away, pausedUntil, now }, onEmit: { RequestedStatus: ..., ... } })
//   ProfileCard(h, { person, presence: "active", status, now, message: dmHref, call: (button) => button.on("click", ...) })

export const ClearAfter = /* @__PURE__ */ Schema.Literals(["never", "30m", "1h", "4h", "today", "week"])
export type ClearAfter = typeof ClearAfter.Type

export const PauseFor = /* @__PURE__ */ Schema.Literals(["30m", "1h", "2h", "tomorrow"])
export type PauseFor = typeof PauseFor.Type

/** When a status set at `now` clears, or undefined for never. Pure: give it the time. */
export const clearTime = (after: ClearAfter, now: string, timeZone?: string): string | undefined => {
	const at = Date.parse(now)
	switch (after) {
		case "never":
			return undefined
		case "30m":
			return new Date(at + 30 * 60_000).toISOString()
		case "1h":
			return new Date(at + 60 * 60_000).toISOString()
		case "4h":
			return new Date(at + 4 * 60 * 60_000).toISOString()
		case "today":
		case "week": {
			// the end of the reader's day (or of the week's Sunday) where they are
			const local = new Date(new Date(at).toLocaleString("en-US", timeZone === undefined ? {} : { timeZone }))
			const offset = new Date(at).getTime() - local.getTime()
			const end = new Date(local)
			end.setHours(23, 59, 0, 0)
			if (after === "week") end.setDate(end.getDate() + ((7 - end.getDay()) % 7))
			return new Date(end.getTime() + offset).toISOString()
		}
	}
}

const PRESETS: ReadonlyArray<{ readonly emoji: string; readonly text: LabelKey; readonly after: ClearAfter }> = [
	{ emoji: "📅", text: "presence.inAMeeting", after: "1h" },
	{ emoji: "🎧", text: "presence.headsDown", after: "4h" },
	{ emoji: "🚌", text: "presence.commuting", after: "30m" },
	{ emoji: "🤒", text: "presence.outSick", after: "today" },
	{ emoji: "🌴", text: "presence.onVacation", after: "never" },
]

const afterLabels: Record<ClearAfter, string> = { never: "Don’t clear", "30m": "30 minutes", "1h": "1 hour", "4h": "4 hours", today: "Today", week: "This week" }
const pauseLabels: Record<PauseFor, string> = { "30m": "30 minutes", "1h": "1 hour", "2h": "2 hours", tomorrow: "Until tomorrow" }

export const StatusPickerProps = /* @__PURE__ */ Schema.Struct({
	/** the reader's status now, or null */
	status: Schema.NullOr(UserStatus),
	/** the reader set themselves away */
	away: Schema.Boolean,
	/** notifications are paused until this time (ISO), or null */
	pausedUntil: Schema.NullOr(Schema.String),
	/** the time now (ISO), for "until 3:30 PM" */
	now: Schema.String,
	timeZone: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type StatusPickerProps = typeof StatusPickerProps.Type

const StatusPickerModel = /* @__PURE__ */ Schema.Struct({
	/** what the reader is writing; null until they change something */
	draft: Schema.NullOr(Schema.Struct({ emoji: Schema.String, text: Schema.String, after: ClearAfter })),
	picking: Schema.Boolean,
})
type StatusPickerModel = typeof StatusPickerModel.Type

const StatusPickerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedText: { text: Schema.String },
	PickedEmoji: { emoji: Schema.String },
	ToggledEmojiPicker: { open: Schema.Boolean },
	ChangedClearAfter: { after: Schema.String },
	ClickedPreset: { emoji: Schema.String, text: Schema.String, after: ClearAfter },
	SubmittedStatus: {},
	ClickedClear: {},
	ClickedAway: {},
	ClickedPause: { pause: PauseFor },
	ClickedResume: {},
})

export const StatusPickerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** set the reader's status; `until` is when it clears, worked out from their choice */
	RequestedStatus: { emoji: Schema.String, text: Schema.String, until: Schema.optional(Schema.String) },
	RequestedClearStatus: {},
	/** show the reader as away (or active again) */
	RequestedAway: { away: Schema.Boolean },
	/** pause notifications until `until` (ISO), or resume them (null) */
	RequestedPause: { until: Schema.NullOr(Schema.String) },
})
export type StatusPickerEvents = typeof StatusPickerEvents.Type

const draftOf = (model: StatusPickerModel, props: StatusPickerProps) =>
	model.draft ?? { emoji: props.status?.emoji ?? "💬", text: props.status?.text ?? "", after: "today" as ClearAfter }

const pauseUntil = (pause: PauseFor, now: string, timeZone?: string) => {
	if (pause !== "tomorrow") return new Date(Date.parse(now) + { "30m": 30, "1h": 60, "2h": 120 }[pause] * 60_000).toISOString()
	// 9 AM tomorrow where the reader is
	const end = clearTime("today", now, timeZone)!
	return new Date(Date.parse(end) + 9 * 60 * 60_000 + 60_000).toISOString()
}

const StatusAgent = Agent.contract({
	component: "StatusPicker",
	message: StatusPickerMessage,
	id: (props: StatusPickerProps) => props.agentId ?? "status-picker",
	label: () => "Status",
	snapshot: {
		schema: Schema.Struct({ status: Schema.NullOr(Schema.String), away: Schema.Boolean, pausedUntil: Schema.NullOr(Schema.String) }),
		from: (_model: StatusPickerModel, props) => ({
			status: props.status === null ? null : `${props.status.emoji} ${props.status.text}`,
			away: props.away,
			pausedUntil: props.pausedUntil,
		}),
	},
	actions: {
		ClickedPreset: { description: "Fill in a status: emoji, text and when it clears (never, 30m, 1h, 4h, today, week)", consequential: false },
		SubmittedStatus: { description: "Save the status being written", consequential: false },
		ClickedClear: { description: "Clear the reader's status", consequential: false },
		ClickedPause: { description: "Pause notifications: 30m, 1h, 2h or tomorrow", consequential: false },
	},
})

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, inlineSize: "min(100%, 22rem)", minWidth: 0 },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	field: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		minWidth: 0,
		paddingInlineStart: space.xs,
		paddingInlineEnd: space.xs,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.lineStrong, ":focus-within": color.controlLine },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		outline: { default: "none", ":focus-within": "2px solid transparent" },
	},
	emojiButton: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: density.control,
		blockSize: density.control,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		// fixed shape: an emoji drawn as the button's picture
		fontSize: 18,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	input: {
		flexGrow: 1,
		minWidth: 0,
		blockSize: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 },
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	presets: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	preset: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		minBlockSize: { default: 32, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	presetAfter: { marginInlineStart: "auto", color: color.faint, fontSize: font.xs },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	label: { fontSize: font.sm, color: color.muted },
	select: {
		blockSize: density.control,
		paddingInline: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
	},
	buttons: { display: "flex", justifyContent: "flex-end", gap: space.sm },
	button: {
		minBlockSize: density.control,
		paddingInline: space.lg,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	primary: { borderColor: color.accent, backgroundColor: { default: color.accent, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } }, color: color.accentFg },
	section: { display: "grid", gap: space.sm, paddingBlockStart: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	sectionTitle: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	chip: {
		minBlockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	popover: { padding: 0 },
	// the profile card
	card: { display: "grid", gap: space.md, inlineSize: "min(18rem, calc(100vw - 32px))", padding: space.lg },
	cardHead: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	face: { position: "relative", flexShrink: 0 },
	cardDot: { inlineSize: 14, blockSize: 14, insetInlineEnd: 0, insetBlockEnd: 0, boxShadow: `0 0 0 3px ${color.overlay}` },
	who: { display: "grid", gap: space.xxs, minWidth: 0 },
	name: { margin: 0, fontSize: font.lg, fontWeight: `calc(${weight.semibold} + 50)`, color: color.fg, overflowWrap: "anywhere" },
	meta: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	statusLine: { display: "flex", alignItems: "baseline", gap: space.sm, margin: 0, fontSize: font.sm, color: color.fg },
	statusText: { minWidth: 0, overflowWrap: "anywhere" },
	until: { whiteSpace: "nowrap" },
	time: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	cardButtons: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: space.sm },
	cardButton: { display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none" },
})

export const StatusPicker = /* @__PURE__ */ Html.component({
	name: "StatusPicker",
	props: StatusPickerProps,
	model: StatusPickerModel,
	message: StatusPickerMessage,
	events: StatusPickerEvents,
	reads: { locale: localeSource },
	restore: () => ({ draft: null, picking: false }),
}).make({
	init: () => ({ draft: null, picking: false }),
	subscriptions: ($) => [StatusAgent($)],
	update: {
		UpdatedText: ($, { text }) => $.evolve({ draft: { ...draftOf($.model, $.props), text } }),
		PickedEmoji: ($, { emoji }) => $.evolve({ draft: { ...draftOf($.model, $.props), emoji }, picking: false }),
		ToggledEmojiPicker: ($, { open }) => $.evolve({ picking: open }),
		ChangedClearAfter: ($, { after }) => {
			const choice = ClearAfter.literals.find((l) => l === after)
			return choice === undefined ? $.model : $.evolve({ draft: { ...draftOf($.model, $.props), after: choice } })
		},
		ClickedPreset: ($, { emoji, text, after }) => $.evolve({ draft: { emoji, text, after } }),
		SubmittedStatus: ($) => {
			const draft = draftOf($.model, $.props)
			const text = draft.text.trim()
			if (text === "") return $.model
			const until = clearTime(draft.after, $.props.now, timeZoneOf($, $.props.timeZone))
			return $.evolve({ draft: null }).emit(StatusPickerEvents.RequestedStatus({ emoji: draft.emoji, text, ...(until === undefined ? {} : { until }) }))
		},
		ClickedClear: ($) => $.evolve({ draft: null }).emit(StatusPickerEvents.RequestedClearStatus()),
		ClickedAway: ($) => $.emit(StatusPickerEvents.RequestedAway({ away: !$.props.away })),
		ClickedPause: ($, { pause }) => $.emit(StatusPickerEvents.RequestedPause({ until: pauseUntil(pause, $.props.now, timeZoneOf($, $.props.timeZone)) })),
		ClickedResume: ($) => $.emit(StatusPickerEvents.RequestedPause({ until: null })),
	},
	view: (h, model) => {
		const props = h.props
		const draft = draftOf(model, props)
		const pickerId = h.id("emoji")
		const format = { timeZone: timeZoneOf(h, props.timeZone) }
		const paused = props.pausedUntil !== null && Date.parse(props.pausedUntil) > Date.parse(props.now)
		return h.div.attrs(sx(styles.root)).children(
			h.form.attrs({ "aria-label": t(h, "presence.status"), ...sx(styles.root) }).on("submit", StatusPickerMessage.SubmittedStatus()).children(
				h.h3.attrs(sx(styles.heading)).children(t(h, "presence.setAStatus")),
				h.div.attrs(sx(styles.field)).children(
					h.button.attrs({ type: "button", popovertarget: pickerId, "aria-label": t(h, "presence.statusEmojiEmoji", { emoji: draft.emoji }), ...sx(styles.emojiButton, anchorName(pickerId)) }).children(draft.emoji),
					Popover(h, {
						id: pickerId,
						open: model.picking,
						onOpenChange: (open) => StatusPickerMessage.ToggledEmojiPicker({ open }),
						label: t(h, "presence.pickAStatusEmoji"),
						style: styles.popover,
						children: [model.picking && EmojiPicker(h, { props: {}, onEmit: { RequestedChange: ({ emoji }) => StatusPickerMessage.PickedEmoji({ emoji }) } })],
					}),
					h.input.attrs({ type: "text", "aria-label": t(h, "presence.status"), placeholder: t(h, "presence.whatSYourStatus"), maxlength: "100", ...sx(styles.input) })
						.value(draft.text)
						.on("input", ({ value }) => StatusPickerMessage.UpdatedText({ text: value })),
				),
				draft.text === "" && h.ul.attrs({ "aria-label": t(h, "presence.suggestions"), ...sx(styles.presets) }).children(
					...PRESETS.map((p) => h.li.key(p.text).children(
						h.button.attrs({ type: "button", ...sx(styles.preset) })
							.on("click", StatusPickerMessage.ClickedPreset({ emoji: p.emoji, text: t(h, p.text), after: p.after }))
							.children(h.span.attrs({ "aria-hidden": "true" }).children(p.emoji), t(h, p.text), h.span.attrs(sx(styles.presetAfter)).children(afterLabels[p.after])),
					)),
				),
				h.label.attrs(sx(styles.row)).children(
					h.span.attrs(sx(styles.label)).children(t(h, "presence.clearAfter")),
					h.select.attrs(sx(styles.select))
						.value(draft.after)
						.on("change", ({ value }) => StatusPickerMessage.ChangedClearAfter({ after: value }))
						.children(...ClearAfter.literals.map((l) => h.option.attrs({ value: l }).children(afterLabels[l]))),
				),
				h.div.attrs(sx(styles.buttons)).children(
					props.status !== null && h.button.attrs({ type: "button", ...sx(styles.button) }).on("click", StatusPickerMessage.ClickedClear()).children(t(h, "presence.clearStatus")),
					h.button.attrs({ type: "submit", ...sx(styles.button, styles.primary) }).disabled(draft.text.trim() === "").children(t(h, "presence.save")),
				),
			),
			h.section.attrs({ "aria-label": t(h, "presence.availability"), ...sx(styles.section) }).children(
				h.h4.attrs(sx(styles.sectionTitle)).children(t(h, "presence.availability")),
				h.button.attrs({ type: "button", "aria-pressed": `${props.away}`, ...sx(styles.button) }).on("click", StatusPickerMessage.ClickedAway())
					.children(props.away ? t(h, "presence.setYourselfAsActive") : t(h, "presence.setYourselfAsAway")),
				paused
					? h.div.attrs(sx(styles.row)).children(
						h.p.attrs({ role: "status", ...sx(styles.note) }).children(t(h, "presence.notificationsPausedUntilFormattime", { formatTime: formatTime(props.pausedUntil!, format, { timeStyle: "short" }) })),
						h.button.attrs({ type: "button", ...sx(styles.chip) }).on("click", StatusPickerMessage.ClickedResume()).children(t(h, "presence.resume")),
					)
					: h.div.attrs({ role: "group", "aria-label": t(h, "presence.pauseNotifications"), ...sx(styles.row) }).children(
						h.span.attrs(sx(styles.label)).children(t(h, "presence.pauseNotifications")),
						...PauseFor.literals.map((p) => h.button.key(p).attrs({ type: "button", ...sx(styles.chip) })
							.on("click", StatusPickerMessage.ClickedPause({ pause: p })).children(pauseLabels[p])),
					),
			),
		)
	},
})

// --- the profile card ------------------------------------------------------------------------------

const presenceText: Record<Presence, string> = { active: "Active", away: "Away", dnd: "Notifications paused", offline: "Offline" }

type ButtonBuilder<M> = Html.Element<M, never, Html.Events, HTMLButtonElement, "button">

export interface ProfileCardOptions<M> {
	readonly person: { readonly id: string; readonly name: string; readonly title?: string | undefined; readonly agent?: boolean | undefined }
	readonly presence?: Presence | undefined
	readonly status?: UserStatus | null | undefined
	/** the person's time zone (IANA): the card shows their local time */
	readonly timeZone?: string | undefined
	/** the time now, ISO */
	readonly now: string
	/** a printed route to their DM */
	readonly message?: string | undefined
	/** binds the Call button's press; no button without it */
	readonly call?: ((button: ButtonBuilder<M>) => ButtonBuilder<M>) | undefined
	readonly extra?: View.Input<M>
}

/** A person's card: face, presence, title, status, local time, and Message and Call. */
export const ProfileCard = <M>(h: Html.H<M>, options: ProfileCardOptions<M>) => {
	const { person } = options
	const local = timeZoneOf(h, options.timeZone) === undefined ? null : formatTime(options.now, { timeZone: timeZoneOf(h, options.timeZone) }, { timeStyle: "short" })
	const zone = timeZoneOf(h, options.timeZone) === undefined ? null : new Intl.DateTimeFormat("en-US", { timeZone: timeZoneOf(h, options.timeZone), timeZoneName: "short" })
		.formatToParts(new Date(options.now)).find((p) => p.type === "timeZoneName")?.value
	return h.div.attrs({ "aria-label": person.name, ...sx(styles.card) }).children(
		h.div.attrs(sx(styles.cardHead)).children(
			h.span.attrs(sx(styles.face)).children(
				Avatar(h, { id: person.id, name: person.name, agent: person.agent === true }, 52),
				options.presence !== undefined && PresenceDot(h, options.presence, styles.cardDot),
			),
			h.div.attrs(sx(styles.who)).children(
				h.p.attrs(sx(styles.name)).children(person.name),
				person.title !== undefined && h.span.attrs(sx(styles.meta)).children(person.title),
				options.presence !== undefined && h.span.attrs(sx(styles.meta)).children(presenceText[options.presence]),
			),
		),
		options.status != null && h.p.attrs(sx(styles.statusLine)).children(
			h.span.attrs({ "aria-hidden": "true" }).children(options.status.emoji),
			// one run of text, so "until 6:45 AM" wraps with the status instead of becoming a column
			h.span.attrs(sx(styles.statusText)).children(
				options.status.text,
				options.status.until !== undefined && h.span.attrs(sx(styles.meta, styles.until)).children(t(h, "presence.untilFormattime", { formatTime: formatTime(options.status.until, { timeZone: timeZoneOf(h, options.timeZone) }, { timeStyle: "short" }) })),
			),
		),
		local !== null && h.span.attrs(sx(styles.time)).children(t(h, "presence.localLocalTimeValue", { local, value: (zone === undefined ? "" : ` (${zone})`) })),
		options.extra,
		(options.message !== undefined || options.call !== undefined) && h.div.attrs(sx(styles.cardButtons)).children(
			options.message !== undefined && h.a.attrs({ href: options.message, ...sx(styles.button, styles.cardButton) }).children(t(h, "presence.message")),
			options.call !== undefined && options.call(h.button.attrs({ type: "button", ...sx(styles.button, styles.cardButton) })).children(t(h, "presence.call")),
		),
	)
}
