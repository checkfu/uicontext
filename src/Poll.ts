import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Clock, Effect, Schema, Stream } from "effect"
import { Checkbox } from "./Checkbox.ts"
import { formatNumber } from "./domain/Format.ts"
import { Input, Select } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { pollLabels } from "./locale/en/poll.ts"

const { t } = labels(pollLabels)

// Poll: a question with choices, to vote on and see how it went: lunch in a team channel, a date for
// the offsite, which feature next. Before voting it's a list of choices (one, or several with
// `multiple`) and Vote; after, the results as bars with the share and count, your choice ticked, and
// Change vote until it closes. A closed poll shows the result with the winner marked. Anonymous polls
// say so. PollComposer writes a new one: the question, choices to add, drop and order, and whether
// several can be picked, names are shown, and when it closes.
//
//   Poll(h, { props: { poll, counts: model.counts, mine: model.mine },
//     onEmit: { RequestedVote: ({ choices }) => Msg.Voted({ choices }), RequestedRetract: () => Msg.Retracted() } })

export const PollChoice = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String })
export type PollChoice = typeof PollChoice.Type

export const PollSpec = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	question: Schema.String,
	choices: Schema.Array(PollChoice),
	/** Pick several. */
	multiple: Schema.Boolean,
	/** Votes don't show who cast them. */
	anonymous: Schema.Boolean,
	/** ISO time it closes, or null to stay open until closed by hand. */
	closesAt: Schema.NullOr(Schema.String),
	/** Closed by hand. */
	closed: Schema.optional(Schema.Boolean),
	/** Who asked: "Priya". */
	author: Schema.optional(Schema.String),
})
export type PollSpec = typeof PollSpec.Type

/** Each choice's share of the votes, 0 to 1, and which lead; a voter who picks several counts once per choice. */
export const pollResults = (choices: ReadonlyArray<PollChoice>, counts: Readonly<Record<string, number>>) => {
	const total = choices.reduce((n, c) => n + (counts[c.id] ?? 0), 0)
	const top = Math.max(0, ...choices.map((c) => counts[c.id] ?? 0))
	return choices.map((c) => {
		const n = counts[c.id] ?? 0
		return { choice: c, count: n, share: total === 0 ? 0 : n / total, leading: top > 0 && n === top }
	})
}

/** "Closes in 2 days", "Closes in 40 minutes", "Closed": how long a poll has left. */
export const timeLeft = (closesAt: string | null, now: number, locale?: string): string | null => {
	if (closesAt === null) return null
	const ms = Date.parse(closesAt) - now
	if (ms <= 0) return "Closed"
	const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "always" })
	const minutes = Math.round(ms / 60000)
	return `Closes ${minutes < 60 ? rtf.format(Math.max(1, minutes), "minute") : minutes < 60 * 36 ? rtf.format(Math.round(minutes / 60), "hour") : rtf.format(Math.round(minutes / 1440), "day")}`
}

export const PollProps = /* @__PURE__ */ Schema.Struct({
	poll: PollSpec,
	/** Votes for each choice, yours included. */
	counts: Schema.Record(Schema.String, Schema.Number),
	/** People who voted. */
	voters: Schema.Number,
	/** Your choices, empty before you vote. */
	mine: Schema.Array(Schema.String),
	/** You asked it, so you can close it. */
	canClose: Schema.optional(Schema.Boolean),
	/** Now, in milliseconds, for the time left; the clock's by default, which the server's HTML leaves out. */
	now: Schema.optional(Schema.Number),
	locale: Schema.optional(Schema.String),
})
export type PollProps = typeof PollProps.Type

export const PollEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** Vote, or vote again, with these choices. */
	RequestedVote: { choices: Schema.Array(Schema.String) },
	/** Take the vote back. */
	RequestedRetract: {},
	/** The asker closed it. */
	RequestedClose: {},
})

const PollMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	Picked: { id: Schema.String, on: Schema.Boolean },
	ClickedVote: {},
	ClickedChange: {},
	ClickedCancel: {},
	ClickedRetract: {},
	ClickedClose: {},
	Ticked: { now: Schema.Number },
})

// a minute at a time, so the time left moves on its own
const clock = (id: string) =>
	Subscription.make("poll-clock", id, () =>
		Stream.tick("1 minute").pipe(Stream.mapEffect(() => Clock.currentTimeMillis), Stream.map((now) => PollMessage.Ticked({ now }))))

const styles = stylex.create({
	card: { display: "grid", gap: space.md, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, maxInlineSize: "32rem" },
	question: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg, unicodeBidi: "plaintext" },
	meta: { margin: 0, fontSize: font.xs, color: color.muted, unicodeBidi: "plaintext" },
	fieldset: { display: "grid", gap: space.xs, margin: 0, padding: 0, borderWidth: 0 },
	choice: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":has(:checked)": color.accent },
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":has(:checked)": tint.accentWash },
		fontSize: font.sm,
		color: color.fg,
		cursor: "pointer",
		outline: { default: "none", ":has(:focus-visible)": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transitionProperty: "background-color, border-color",
		transitionDuration: motion.fast,
	},
	native: { margin: 0, accentColor: color.accent, inlineSize: 16, blockSize: 16, flexShrink: 0 },
	results: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	result: { position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: space.sm, minBlockSize: density.control, paddingInline: space.md, borderRadius: corner.control, overflow: "hidden", fontSize: font.sm, color: color.fg, isolation: "isolate" },
	fillTrack: { position: "absolute", inset: 0, zIndex: -1, backgroundColor: color.hover },
	fillBar: {
		position: "absolute",
		inset: 0,
		zIndex: -1,
		transformOrigin: { default: "left", ":dir(rtl)": "right" },
		backgroundColor: tint.accentStrong,
		transitionProperty: "transform",
		transitionDuration: motion.slow,
		transitionTimingFunction: motion.easeOut,
		"@media (prefers-reduced-motion: reduce)": { transitionDuration: "0s" },
	},
	fillLead: { backgroundColor: tint.accentEdge },
	fill: (fraction: number) => ({ transform: `scaleX(${fraction})` }),
	resultName: { display: "flex", alignItems: "center", gap: space.xs, minInlineSize: 0, overflowWrap: "anywhere" },
	resultNum: { fontVariantNumeric: "tabular-nums", color: color.muted, whiteSpace: "nowrap" },
	strong: { fontWeight: weight.semibold, color: color.fg },
	tick: { flexShrink: 0, color: color.accent },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	button: {
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.fg, ":disabled": color.muted },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	primary: { borderColor: "transparent", backgroundColor: { default: color.accent, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent }, ":disabled": color.hover }, color: { default: color.accentFg, ":disabled": color.muted } },
	link: { borderColor: "transparent", backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.muted },
	// composer
	form: { display: "grid", gap: space.md, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, maxInlineSize: "32rem" },
	label: { display: "grid", gap: space.sm, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	choiceRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto auto", gap: space.xxs, alignItems: "center" },
	icon: {
		display: "inline-grid",
		placeItems: "center",
		inlineSize: { default: density.control, "@media (pointer: coarse)": 44 },
		blockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	settings: { display: "grid", gap: space.sm },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	problem: { margin: 0, fontSize: font.xs, color: color.danger },
})

const tickIcon = <M>(h: Html.H<M>) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true", ...sx(styles.tick) }).children(
		h.path.attrs({ d: "M3.5 8.5l3 3 6-7", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" }),
	)

/** A question to vote on, then its results as bars, with your choice marked and the time left. */
export const Poll = /* @__PURE__ */ Html.component({
	name: "Poll",
	props: PollProps,
	model: Schema.Struct({ picked: Schema.Array(Schema.String), changing: Schema.Boolean, now: Schema.NullOr(Schema.Number) }),
	message: PollMessage,
	events: PollEvents,
	reads: { locale: localeSource },
}).make({
	init: ({ props }) => ({ picked: props.mine, changing: false, now: null }),
	subscriptions: ($) => [$.props.now === undefined && $.props.poll.closesAt !== null && $.props.poll.closed !== true && clock($.props.poll.id)],
	update: {
		Ticked: ($, { now }) => $.evolve({ now }),
		Picked: ($, { id, on }) =>
			$.evolve({ picked: !$.props.poll.multiple ? [id] : on ? [...$.model.picked.filter((x) => x !== id), id] : $.model.picked.filter((x) => x !== id) }),
		ClickedVote: ($) => ($.model.picked.length === 0 ? $.model : $.evolve({ changing: false }).emit(PollEvents.RequestedVote({ choices: $.props.poll.choices.map((c) => c.id).filter((id) => $.model.picked.includes(id)) }))),
		ClickedChange: ($) => $.evolve({ changing: true, picked: $.props.mine }),
		ClickedCancel: ($) => $.evolve({ changing: false, picked: $.props.mine }),
		ClickedRetract: ($) => $.evolve({ changing: false, picked: [] }).emit(PollEvents.RequestedRetract()),
		ClickedClose: ($) => $.emit(PollEvents.RequestedClose()),
	},
	view: (h, model) => {
		const props = h.props
		const p = props.poll
		const now = props.now ?? model.now
		const left = now === null ? null : timeLeft(p.closesAt, now, localeOf(h, props.locale))
		const closed = p.closed === true || left === "Closed"
		const voted = props.mine.length > 0
		const voting = !closed && (!voted || model.changing)
		const results = pollResults(p.choices, props.counts)
		const meta = [
			p.author === undefined ? null : `Asked by ${p.author}`,
			countLabel(h, props.voters, "vote", localeOf(h, props.locale)),
			p.multiple ? "Pick any" : null,
			p.anonymous ? "Anonymous" : null,
			closed ? "Closed" : left,
		].filter((x) => x !== null).join(" · ")
		const qid = `poll-${p.id}-q`
		return h.section.attrs({ "aria-labelledby": qid, ...sx(styles.card) }).children(
			h.h3.attrs({ id: qid, ...sx(styles.question) }).children(p.question),
			h.p.attrs(sx(styles.meta)).children(meta),
			voting
				? h.fieldset.attrs({ "aria-labelledby": qid, ...sx(styles.fieldset) }).children(
					p.choices.map((c) =>
						h.label.key(c.id).attrs(sx(styles.choice)).children(
							h.input
								.attrs({ type: p.multiple ? "checkbox" : "radio", name: `poll-${p.id}`, value: c.id, ...sx(styles.native) })
								.checked(model.picked.includes(c.id))
								.on("change", ({ checked }) => PollMessage.Picked({ id: c.id, on: checked })),
							c.label,
						)),
				)
				: h.ul.attrs({ "aria-label": closed ? t(h, "poll.result") : t(h, "poll.resultsSoFar"), ...sx(styles.results) }).children(
					results.map((r) => {
						const mine = props.mine.includes(r.choice.id)
						const lead = closed && r.leading
						const pct = formatNumber(r.share, localeOf(h, props.locale), { style: "percent", maximumFractionDigits: 0 })
						return h.li.key(r.choice.id).attrs(sx(styles.result)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.fillTrack) }),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.fillBar, lead && styles.fillLead, styles.fill(r.share)) }),
							h.span.attrs(sx(styles.resultName, lead && styles.strong)).children(
								mine ? tickIcon(h) : null,
								r.choice.label,
								mine ? h.span.attrs(sx(styles.resultNum)).children(t(h, "poll.yourVote")) : null,
							),
							h.span.attrs(sx(styles.resultNum, lead && styles.strong)).children(`${pct} · ${formatNumber(r.count, localeOf(h, props.locale))}`),
						)
					}),
				),
			closed
				? null
				: h.div.attrs(sx(styles.actions)).children(
					voting
						? h.button.key("vote").attrs({ type: "button", ...sx(styles.button, styles.primary) }).disabled(model.picked.length === 0).on("click", PollMessage.ClickedVote()).children(model.changing ? t(h, "poll.saveVote") : t(h, "poll.vote"))
						: h.button.key("change").attrs({ type: "button", ...sx(styles.button) }).on("click", PollMessage.ClickedChange()).children(t(h, "poll.changeVote")),
					voting && model.changing ? h.button.key("cancel").attrs({ type: "button", ...sx(styles.button, styles.link) }).on("click", PollMessage.ClickedCancel()).children(t(h, "poll.cancel")) : null,
					!voting ? h.button.key("retract").attrs({ type: "button", ...sx(styles.button, styles.link) }).on("click", PollMessage.ClickedRetract()).children(t(h, "poll.takeBack")) : null,
					props.canClose === true ? h.button.key("close").attrs({ type: "button", ...sx(styles.button, styles.link) }).on("click", PollMessage.ClickedClose()).children(t(h, "poll.closePoll")) : null,
				),
		)
	},
})

// ---------------------------------------------------------------------------

export const PollComposerProps = /* @__PURE__ */ Schema.Struct({
	/** Starts the ids inside it, unique on the page; "new-poll" by default. */
	id: Schema.optional(Schema.String),
	/** The most choices; 10 by default. */
	max: Schema.optional(Schema.Number),
	/** Now, in milliseconds, for when it closes; the clock's by default. */
	now: Schema.optional(Schema.Number),
})

export const PollComposerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** Post this poll. */
	RequestedCreate: { poll: PollSpec },
	RequestedCancel: {},
})

const Closes = /* @__PURE__ */ Schema.Literals(["never", "1h", "1d", "3d", "1w"])

const PollComposerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	TypedQuestion: { text: Schema.String },
	TypedChoice: { index: Schema.Number, text: Schema.String },
	PressedEnter: { index: Schema.Number },
	AddedChoice: {},
	RemovedChoice: { index: Schema.Number },
	MovedChoice: { index: Schema.Number, by: Schema.Number },
	ToggledMultiple: { on: Schema.Boolean },
	ToggledAnonymous: { on: Schema.Boolean },
	PickedCloses: { closes: Closes },
	ClickedPost: {},
	ClickedCancel: {},
	/** the clock, read as Post was pressed: it names the poll and starts its time */
	TimedPost: { now: Schema.Number },
})

const TimePost = /* @__PURE__ */ Command.make("PollComposer/TimePost", {}, () => Effect.map(Clock.currentTimeMillis, (now) => PollComposerMessage.TimedPost({ now })))

const ChoiceRef = /* @__PURE__ */ Html.ref("PollComposer.choice", "input")
const silent = () => Component.noop
const closesMs: Record<typeof Closes.Type, number> = { never: 0, "1h": 3600e3, "1d": 86400e3, "3d": 3 * 86400e3, "1w": 7 * 86400e3 }

/** A new poll: the question, choices to add, drop and order, one or several, names shown, and when it closes. */
export const PollComposer = /* @__PURE__ */ Html.component({
	name: "PollComposer",
	props: PollComposerProps,
	model: Schema.Struct({
		question: Schema.String,
		choices: Schema.Array(Schema.String),
		multiple: Schema.Boolean,
		anonymous: Schema.Boolean,
		closes: Closes,
		tried: Schema.Boolean,
	}),
	message: PollComposerMessage,
	events: PollComposerEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ question: "", choices: ["", ""], multiple: false, anonymous: false, closes: "1d", tried: false }),
	update: {
		TypedQuestion: ($, { text }) => $.evolve({ question: text }),
		TypedChoice: ($, { index, text }) => $.evolve({ choices: $.model.choices.map((c, i) => (i === index ? text : c)) }),
		PressedEnter: ($, { index }) => {
			// Enter goes to the next choice, adding one at the end while there's room
			const max = $.props.max ?? 10
			if (index + 1 < $.model.choices.length) return $.run(HtmlCommand.focus(ChoiceRef.at(String(index + 1)), silent))
			if ($.model.choices.length >= max || $.model.choices[index]!.trim() === "") return $.model
			return $.evolve({ choices: [...$.model.choices, ""] }).run(HtmlCommand.focus(ChoiceRef.at(String(index + 1)), silent))
		},
		AddedChoice: ($) => {
			const at = $.model.choices.length
			return at >= ($.props.max ?? 10) ? $.model : $.evolve({ choices: [...$.model.choices, ""] }).run(HtmlCommand.focus(ChoiceRef.at(String(at)), silent))
		},
		RemovedChoice: ($, { index }) => {
			const choices = $.model.choices.filter((_, i) => i !== index)
			return $.evolve({ choices }).run(HtmlCommand.focus(ChoiceRef.at(String(Math.min(index, choices.length - 1))), silent))
		},
		MovedChoice: ($, { index, by }) => {
			const j = index + by
			if (j < 0 || j >= $.model.choices.length) return $.model
			const choices = [...$.model.choices]
			const [c] = choices.splice(index, 1)
			choices.splice(j, 0, c!)
			return $.evolve({ choices }).run(HtmlCommand.focus(ChoiceRef.at(String(j)), silent))
		},
		ToggledMultiple: ($, { on }) => $.evolve({ multiple: on }),
		ToggledAnonymous: ($, { on }) => $.evolve({ anonymous: on }),
		PickedCloses: ($, { closes }) => $.evolve({ closes }),
		ClickedPost: ($) => {
			const choices = $.model.choices.map((c) => c.trim()).filter((c) => c !== "")
			const unique = new Set(choices.map((c) => c.toLocaleLowerCase()))
			if ($.model.question.trim() === "" || choices.length < 2 || unique.size !== choices.length) return $.evolve({ tried: true })
			return $.run(TimePost.make())
		},
		TimedPost: ($, { now: clock }) => {
			const choices = $.model.choices.map((c) => c.trim()).filter((c) => c !== "")
			if (choices.length < 2) return $.model
			const now = $.props.now ?? clock
			const poll: PollSpec = {
				id: `poll-${clock.toString(36)}`,
				question: $.model.question.trim(),
				choices: choices.map((label, i) => ({ id: `c${i + 1}`, label })),
				multiple: $.model.multiple,
				anonymous: $.model.anonymous,
				closesAt: $.model.closes === "never" ? null : new Date(now + closesMs[$.model.closes]).toISOString(),
			}
			return $.evolve({ question: "", choices: ["", ""], tried: false }).emit(PollComposerEvents.RequestedCreate({ poll }))
		},
		ClickedCancel: ($) => $.emit(PollComposerEvents.RequestedCancel()),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "new-poll"
		const max = props.max ?? 10
		const filled = model.choices.map((c) => c.trim()).filter((c) => c !== "")
		const lower = model.choices.map((c) => c.trim().toLocaleLowerCase())
		const dupe = (i: number) => lower[i] !== "" && lower.indexOf(lower[i]!) !== i
		const problem = !model.tried
			? null
			: model.question.trim() === "" ? "Ask a question." : filled.length < 2 ? "Give at least two choices." : lower.some((_, i) => dupe(i)) ? "Two choices say the same thing." : null
		const icon = (d: string) =>
			h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true" }).children(
				h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round" }),
			)
		return h.form
			.attrs({ "aria-labelledby": `${base}-title`, novalidate: "", ...sx(styles.form) })
			.on("submit", PollComposerMessage.ClickedPost(), { preventDefault: true })
			.children(
				h.h3.attrs({ id: `${base}-title`, ...sx(styles.question) }).children(t(h, "poll.newPoll")),
				h.label.attrs(sx(styles.label)).children(
					t(h, "poll.question"),
					Input(h, { invalid: model.tried && model.question.trim() === "" }).attrs({ type: "text", dir: "auto", placeholder: t(h, "poll.whereShouldWeEat"), maxlength: "200" }).value(model.question).on("input", ({ value }) => PollComposerMessage.TypedQuestion({ text: value })),
				),
				h.fieldset.attrs({ ...sx(styles.fieldset) }).children(
					h.legend.attrs(sx(styles.label)).children(t(h, "poll.choices")),
					model.choices.map((c, i) =>
						h.div.key(`c${i}`).attrs(sx(styles.choiceRow)).children(
							Input(h, { invalid: dupe(i) })
								.ref(ChoiceRef.at(String(i)))
								.attrs({ type: "text", dir: "auto", "aria-label": t(h, "poll.choiceN", { n: i + 1 }), placeholder: t(h, "poll.choiceN", { n: i + 1 }), maxlength: "80" })
								.value(c)
								.on("input", ({ value }) => PollComposerMessage.TypedChoice({ index: i, text: value }))
								.on("keydown", ({ key, alt }) =>
									key === "Enter" && !alt ? PollComposerMessage.PressedEnter({ index: i })
									: alt && key === "ArrowUp" ? PollComposerMessage.MovedChoice({ index: i, by: -1 })
									: alt && key === "ArrowDown" ? PollComposerMessage.MovedChoice({ index: i, by: 1 })
									: undefined, { preventDefault: true }),
							h.button.attrs({ type: "button", "aria-label": t(h, "poll.moveChoiceNUp", { n: i + 1 }), ...sx(styles.icon) }).disabled(i === 0).on("click", PollComposerMessage.MovedChoice({ index: i, by: -1 })).children(icon("M8 12V4M4.5 7.5L8 4l3.5 3.5")),
							h.button.attrs({ type: "button", "aria-label": t(h, "poll.moveChoiceNDown", { n: i + 1 }), ...sx(styles.icon) }).disabled(i === model.choices.length - 1).on("click", PollComposerMessage.MovedChoice({ index: i, by: 1 })).children(icon("M8 4v8M4.5 8.5L8 12l3.5-3.5")),
							h.button.attrs({ type: "button", "aria-label": t(h, "poll.removeChoiceN", { n: i + 1 }), ...sx(styles.icon) }).disabled(model.choices.length <= 2).on("click", PollComposerMessage.RemovedChoice({ index: i })).children(icon("M4 4l8 8M12 4l-8 8")),
						)),
					h.div.attrs(sx(styles.actions)).children(
						h.button.attrs({ type: "button", ...sx(styles.button, styles.link) }).disabled(model.choices.length >= max).on("click", PollComposerMessage.AddedChoice()).children(t(h, "poll.addAChoice")),
						h.span.attrs(sx(styles.hint)).children(t(h, "poll.lengthOfMax", { length: model.choices.length, max })),
					),
				),
				h.div.attrs(sx(styles.settings)).children(
					Checkbox(h, { key: "multiple", checked: model.multiple, label: t(h, "poll.peopleCanPickMore"), onToggle: (on) => PollComposerMessage.ToggledMultiple({ on }) }),
					Checkbox(h, { key: "anonymous", checked: model.anonymous, label: t(h, "poll.donTShowWho"), onToggle: (on) => PollComposerMessage.ToggledAnonymous({ on }) }),
					h.label.attrs(sx(styles.label)).children(
						t(h, "poll.closes"),
						Select(h, { size: "sm" })
							.value(model.closes)
							.on("change", ({ value }) => PollComposerMessage.PickedCloses({ closes: value === "never" || value === "1h" || value === "1d" || value === "3d" || value === "1w" ? value : "1d" }))
							.children(
								h.option.attrs({ value: "1h" }).children(t(h, "poll.inAnHour")),
								h.option.attrs({ value: "1d" }).children(t(h, "poll.inADay")),
								h.option.attrs({ value: "3d" }).children(t(h, "poll.inDays")),
								h.option.attrs({ value: "1w" }).children(t(h, "poll.inAWeek")),
								h.option.attrs({ value: "never" }).children(t(h, "poll.whenICloseIt")),
							),
					),
				),
				problem === null ? null : h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(problem),
				h.div.attrs(sx(styles.actions)).children(
					h.button.attrs({ type: "submit", ...sx(styles.button, styles.primary) }).children(t(h, "poll.postPoll")),
					h.button.attrs({ type: "button", ...sx(styles.button, styles.link) }).on("click", PollComposerMessage.ClickedCancel()).children(t(h, "poll.cancel")),
				),
			)
	},
})
