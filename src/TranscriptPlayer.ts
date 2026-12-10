import { Mount, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { formatPercent } from "./domain/Format.ts"
import { Input, Select } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { choice, color, corner, density, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { transcriptPlayerLabels } from "./locale/en/transcriptPlayer.ts"

const { t } = labels(transcriptPlayerLabels)

// TranscriptPlayer: a recording and what was said in it, kept together: a meeting, a support call,
// an interview, a voice note. The line being spoken lights up as it plays and the list keeps it in
// view; pressing a line's time plays from there. Search marks every match and says how many, and
// the bar over the lines shows who talked how much. Play, back 10 seconds, speed and the position
// slider are the page's own controls, so they work by keyboard and look like the rest of the app.
//
//   TranscriptPlayer(h, { props: { label: "Standup, 4 March", src: recording.url,
//     segments: recording.transcript } })
//
// `activeSegment` and `talkTime` work on the transcript alone, for a summary or a search index.

export const TranscriptSegment = /* @__PURE__ */ Schema.Struct({
	/** seconds from the start */
	start: Schema.Number,
	end: Schema.Number,
	speaker: Schema.String,
	text: Schema.String,
})
export type TranscriptSegment = typeof TranscriptSegment.Type

/** The segment being spoken at `time`, by index; -1 between and before segments. */
export const activeSegment = (segments: ReadonlyArray<TranscriptSegment>, time: number): number =>
	segments.findIndex((s) => time >= s.start && time < s.end)

/** Each speaker's share of the talking, most first. */
export const talkTime = (segments: ReadonlyArray<TranscriptSegment>): ReadonlyArray<{ readonly speaker: string; readonly seconds: number; readonly share: number }> => {
	const by = new Map<string, number>()
	for (const s of segments) by.set(s.speaker, (by.get(s.speaker) ?? 0) + Math.max(0, s.end - s.start))
	const all = [...by.values()].reduce((a, b) => a + b, 0)
	return [...by].map(([speaker, seconds]) => ({ speaker, seconds, share: all === 0 ? 0 : seconds / all })).sort((a, b) => b.seconds - a.seconds)
}

/** "0:07", "12:40", "1:02:05". */
export const clock = (seconds: number): string => {
	const s = Math.max(0, Math.floor(seconds))
	const h = Math.floor(s / 3600)
	const m = Math.floor((s % 3600) / 60)
	const pad = (n: number) => String(n).padStart(2, "0")
	return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

/** Spoken form of a clock, for screen readers: "1 minute 7 seconds". */
const spokenClock = (from: object, seconds: number) => {
	const s = Math.max(0, Math.floor(seconds))
	const m = Math.floor(s / 60)
	return m === 0 ? countLabel(from, s, "second") : s % 60 === 0 ? countLabel(from, m, "minute") : `${countLabel(from, m, "minute")} ${countLabel(from, s % 60, "second")}`
}

export const TranscriptPlayerProps = /* @__PURE__ */ Schema.Struct({
	/** What the recording is: "Standup, 4 March". */
	label: Schema.String,
	/** The audio, or a video played for its sound. */
	src: Schema.String,
	segments: Schema.Array(TranscriptSegment),
	/** Starts the ids inside it, unique on the page; "transcript" by default. */
	id: Schema.optional(Schema.String),
	/** For counts and shares; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type TranscriptPlayerProps = typeof TranscriptPlayerProps.Type

const rates = [0.75, 1, 1.25, 1.5, 2] as const

const TranscriptPlayerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	HeardTime: { time: Schema.Number },
	HeardPlaying: { playing: Schema.Boolean },
	HeardDuration: { duration: Schema.Number },
	HeardRate: { rate: Schema.Number },
	UpdatedQuery: { query: Schema.String },
})
type TranscriptPlayerMessage = typeof TranscriptPlayerMessage.Type

/**
 * The page's controls drive the audio element directly (play, seek, skip, speed), and the model
 * follows what the element reports, so the two never disagree.
 */
const DriveAudio = /* @__PURE__ */ Mount.makeStream("TranscriptPlayer.DriveAudio", {}, (node: HTMLElement) =>
	Stream.callback<TranscriptPlayerMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const audio = node.querySelector("audio")
				if (audio === null) return () => undefined
				let shown = -1
				const follow = () => {
					// keep the spoken line in view inside the list, without moving the page
					const pane = node.querySelector<HTMLElement>("[data-transcript-pane]")
					if (pane === null || audio.paused) return
					const line = [...pane.querySelectorAll<HTMLElement>("[data-start]")].findIndex((el) => audio.currentTime >= Number(el.dataset.start) && audio.currentTime < Number(el.dataset.end))
					if (line === -1 || line === shown) return
					shown = line
					const el = pane.querySelectorAll<HTMLElement>("[data-start]")[line]!
					const top = el.offsetTop - pane.offsetTop
					if (top < pane.scrollTop || top + el.offsetHeight > pane.scrollTop + pane.clientHeight) {
						pane.scrollTo({ top: Math.max(0, top - pane.clientHeight / 3), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
					}
				}
				const time = () => {
					Queue.offerUnsafe(queue, TranscriptPlayerMessage.HeardTime({ time: audio.currentTime }))
					follow()
				}
				const playing = () => Queue.offerUnsafe(queue, TranscriptPlayerMessage.HeardPlaying({ playing: !audio.paused }))
				const duration = () => {
					if (Number.isFinite(audio.duration)) Queue.offerUnsafe(queue, TranscriptPlayerMessage.HeardDuration({ duration: audio.duration }))
				}
				const rate = () => Queue.offerUnsafe(queue, TranscriptPlayerMessage.HeardRate({ rate: audio.playbackRate }))
				const seek = (to: number) => {
					audio.currentTime = Math.min(Math.max(0, to), Number.isFinite(audio.duration) ? audio.duration : to)
					shown = -1
					time()
				}
				const click = (event: MouseEvent) => {
					const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-seek], [data-play], [data-skip]") : null
					if (target === null) return
					if (target.dataset.play !== undefined) {
						if (audio.paused) void audio.play().catch(() => undefined)
						else audio.pause()
					} else if (target.dataset.skip !== undefined) seek(audio.currentTime + Number(target.dataset.skip))
					else {
						seek(Number(target.dataset.seek))
						// a line's time starts it playing from there
						if (audio.paused) void audio.play().catch(() => undefined)
					}
				}
				const input = (event: Event) => {
					const target = event.target
					if (target instanceof HTMLInputElement && target.dataset.position !== undefined) seek(Number(target.value))
					if (target instanceof HTMLSelectElement && target.dataset.rate !== undefined) audio.playbackRate = Number(target.value)
				}
				audio.addEventListener("timeupdate", time)
				audio.addEventListener("seeked", time)
				audio.addEventListener("play", playing)
				audio.addEventListener("pause", playing)
				audio.addEventListener("ended", playing)
				audio.addEventListener("loadedmetadata", duration)
				audio.addEventListener("durationchange", duration)
				audio.addEventListener("ratechange", rate)
				node.addEventListener("click", click)
				node.addEventListener("input", input)
				node.addEventListener("change", input)
				duration()
				return () => {
					audio.pause()
					audio.removeEventListener("timeupdate", time)
					audio.removeEventListener("seeked", time)
					audio.removeEventListener("play", playing)
					audio.removeEventListener("pause", playing)
					audio.removeEventListener("ended", playing)
					audio.removeEventListener("loadedmetadata", duration)
					audio.removeEventListener("durationchange", duration)
					audio.removeEventListener("ratechange", rate)
					node.removeEventListener("click", click)
					node.removeEventListener("input", input)
					node.removeEventListener("change", input)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	))

// a hue a speaker, from the palette people pick labels from
const speakerHues = [choice.blue, choice.purple, choice.green, choice.orange, choice.red, choice.indigo] as const

// each speaker's hue
const values = stylex.create({
	part: (share: string, fill: string) => ({ inlineSize: share, backgroundColor: fill }),
	fill: (fill: string) => ({ backgroundColor: fill }),
	edge: (edge: string) => ({ borderInlineStartColor: edge }),
})

const styles = stylex.create({
	root: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr)",
		gap: space.md,
		minInlineSize: 0,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	player: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm },
	play: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		inlineSize: { default: 36, "@media (pointer: coarse)": 44 },
		blockSize: { default: 36, "@media (pointer: coarse)": 44 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: color.accent,
		color: color.accentFg,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
	},
	icon: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		inlineSize: density.control,
		blockSize: density.control,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.semibold,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	time: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", direction: "ltr", unicodeBidi: "isolate" },
	position: {
		flexGrow: 1,
		flexBasis: "10rem",
		minInlineSize: 0,
		blockSize: { default: 24, "@media (pointer: coarse)": 44 },
		margin: 0,
		accentColor: color.accent,
		cursor: "pointer",
	},
	rate: { inlineSize: "auto", minBlockSize: { default: null, "@media (pointer: coarse)": 44 } },
	talk: { display: "grid", gap: space.xs },
	talkBar: { display: "flex", blockSize: 6, borderRadius: corner.pill, overflow: "hidden", backgroundColor: color.raised },
	talkPart: { blockSize: "100%" },
	talkLegend: { display: "flex", flexWrap: "wrap", gap: space.md, margin: 0, padding: 0, listStyle: "none", fontSize: font.xs, color: color.muted },
	talkItem: { display: "inline-flex", alignItems: "center", gap: space.xs },
	dot: { inlineSize: 8, blockSize: 8, borderRadius: corner.pill, flexShrink: 0 },
	who: { color: color.fg, fontWeight: weight.medium },
	search: { display: "flex", alignItems: "center", gap: space.sm },
	searchInput: { flexGrow: 1, minInlineSize: 0 },
	matches: { fontSize: font.xs, color: color.muted, whiteSpace: "nowrap" },
	pane: {
		maxBlockSize: 360,
		overflowY: "auto",
		overscrollBehavior: "contain",
		margin: 0,
		padding: 0,
		listStyle: "none",
		display: "grid",
		gap: space.xxs,
		position: "relative",
	},
	line: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		columnGap: space.sm,
		paddingBlock: space.sm,
		paddingInline: space.sm,
		borderRadius: corner.control,
		borderInlineStartWidth: 3,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: "transparent",
		transitionProperty: "background-color, border-color",
		transitionDuration: motion.base,
	},
	lineActive: { backgroundColor: color.raised },
	lineFaded: { opacity: 0.55 },
	stamp: {
		position: "relative",
		alignSelf: "start",
		minInlineSize: "3.25rem",
		paddingBlock: space.xxs,
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.tag,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.accent,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontVariantNumeric: "tabular-nums",
		textAlign: "start",
		cursor: "pointer",
		direction: "ltr",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	body: { display: "grid", gap: space.xxs, minInlineSize: 0 },
	speaker: { display: "inline-flex", alignItems: "center", gap: space.xs, fontSize: font.xs, fontWeight: weight.semibold, color: color.fg },
	text: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.fg, overflowWrap: "anywhere" },
	mark: { backgroundColor: tint.warningEdge, color: "inherit", borderRadius: `calc(${corner.tag} / 2)` },
	audio: { display: "none" },
})

const svg = <M>(h: Html.H<M>, d: ReadonlyArray<string>, filled = false) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", fill: filled ? "currentColor" : "none", "aria-hidden": "true" }).children(
		...d.map((path) => h.path.attrs({ d: path, stroke: filled ? "none" : "currentColor", "stroke-width": "1.4", "stroke-linecap": "round", "stroke-linejoin": "round" })),
	)

const marked = <M>(h: Html.H<M>, text: string, query: string) => {
	if (query === "") return [text]
	const lower = text.toLocaleLowerCase()
	const q = query.toLocaleLowerCase()
	const out: Array<View.Content<M> | string> = []
	let at = 0
	for (let i = lower.indexOf(q); i !== -1; i = lower.indexOf(q, at)) {
		if (i > at) out.push(text.slice(at, i))
		out.push(h.mark.attrs(sx(styles.mark)).children(text.slice(i, i + q.length)))
		at = i + q.length
	}
	if (at < text.length) out.push(text.slice(at))
	return out
}

const countIn = (text: string, query: string) => {
	if (query === "") return 0
	const lower = text.toLocaleLowerCase()
	const q = query.toLocaleLowerCase()
	let n = 0
	for (let i = lower.indexOf(q); i !== -1; i = lower.indexOf(q, i + q.length)) n++
	return n
}

// The lines on their own, so a tick of the clock that doesn't change the spoken line redraws nothing here
const TranscriptLines = /* @__PURE__ */ Html.component({
	name: "TranscriptLines",
	props: Schema.Struct({ segments: Schema.Array(TranscriptSegment), active: Schema.Number, query: Schema.String, locale: Schema.optional(Schema.String) }),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { locale: localeSource },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => {
		const { segments, active, query, locale } = h.props
		const hue = new Map(talkTime(segments).map((t, i) => [t.speaker, speakerHues[i % speakerHues.length]!]))
		return h.ol.attrs({ "data-transcript-pane": "", tabindex: "0", "aria-label": t(h, "transcriptPlayer.transcriptFormatcount", { formatCount: countLabel(h, segments.length, "line", localeOf(h, locale)) }), ...sx(styles.pane) }).children(
			segments.map((s, i) => {
				const isActive = i === active
				const faded = query !== "" && countIn(s.text, query) === 0
				return h.li
					.key(`${s.start}`)
					.attrs({ "data-start": String(s.start), "data-end": String(s.end), "aria-current": isActive ? "true" : undefined, ...sx(styles.line, isActive && styles.lineActive, faded && styles.lineFaded, isActive && values.edge(hue.get(s.speaker)!)) })
					.children(
						h.button
							.attrs({ type: "button", "data-seek": String(s.start), "aria-label": t(h, "transcriptPlayer.playFromClockSpeaker", { clock: clock(s.start), speaker: s.speaker }), ...sx(styles.stamp) })
							.children(clock(s.start)),
						h.div.attrs(sx(styles.body)).children(
							h.span.attrs(sx(styles.speaker)).children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, values.fill(hue.get(s.speaker)!)) }),
								s.speaker,
							),
							h.p.attrs(sx(styles.text)).children(...marked(h, s.text, query)),
						),
					)
			}),
		)
	},
})

/** A recording and its transcript together: the spoken line lit, any line's time plays from there. */
export const TranscriptPlayer = /* @__PURE__ */ Html.component({
	name: "TranscriptPlayer",
	props: TranscriptPlayerProps,
	model: Schema.Struct({ time: Schema.Number, playing: Schema.Boolean, duration: Schema.NullOr(Schema.Number), rate: Schema.Number, query: Schema.String }),
	message: TranscriptPlayerMessage,
	reads: { locale: localeSource },
}).make({
	init: () => ({ time: 0, playing: false, duration: null, rate: 1, query: "" }),
	update: {
		HeardTime: ($, { time }) => $.evolve({ time }),
		HeardPlaying: ($, { playing }) => $.evolve({ playing }),
		HeardDuration: ($, { duration }) => $.evolve({ duration }),
		HeardRate: ($, { rate }) => $.evolve({ rate }),
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "transcript"
		const segments = props.segments
		const duration = model.duration ?? segments.at(-1)?.end ?? 0
		const active = activeSegment(segments, model.time)
		const talk = talkTime(segments)
		const hue = new Map(talk.map((t, i) => [t.speaker, speakerHues[i % speakerHues.length]!]))
		const query = model.query.trim()
		const hits = segments.reduce((n, s) => n + countIn(s.text, query), 0)
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).onMount(DriveAudio({})).children(
			h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
			h.audio.attrs({ src: props.src, preload: "metadata", ...sx(styles.audio) }),
			h.div.attrs({ role: "group", "aria-label": t(h, "transcriptPlayer.player"), ...sx(styles.player) }).children(
				h.button
					.attrs({ type: "button", "data-play": "", "aria-label": model.playing ? t(h, "transcriptPlayer.pause") : t(h, "transcriptPlayer.play"), ...sx(styles.play) })
					.children(model.playing ? svg(h, ["M4.5 3h2.5v10H4.5zM9 3h2.5v10H9z"], true) : svg(h, ["M5 3l8 5-8 5z"], true)),
				h.button
					.attrs({ type: "button", "data-skip": "-10", "aria-label": t(h, "transcriptPlayer.backSeconds"), title: t(h, "transcriptPlayer.backSeconds"), ...sx(styles.icon) })
					.children(svg(h, ["M3 8a5 5 0 1 0 1.5-3.5", "M3 2.5v2.5h2.5"])),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.time) }).children(`${clock(model.time)} / ${clock(duration)}`),
				h.input.attrs({
					type: "range",
					"data-position": "",
					min: "0",
					max: String(Math.max(duration, 0.1)),
					step: "0.1",
					value: String(Math.min(model.time, duration)),
					"aria-label": t(h, "transcriptPlayer.position"),
					"aria-valuetext": t(h, "transcriptPlayer.spokenclockOfSpokenclock", { spokenClock: spokenClock(h, model.time), spokenClock2: spokenClock(h, duration) }),
					...sx(styles.position),
				}),
				Select(h, { size: "sm", style: styles.rate })
					.attrs({ "data-rate": "", "aria-label": t(h, "transcriptPlayer.speed") })
					.value(String(model.rate))
					.children(rates.map((r) => h.option.key(String(r)).attrs({ value: String(r) }).children(`${r}×`))),
			),
			h.div.attrs(sx(styles.talk)).children(
				h.div.attrs({ "aria-hidden": "true", ...sx(styles.talkBar) }).children(
					talk.map((t) => h.span.key(t.speaker).attrs(sx(styles.talkPart, values.part(`${(t.share * 100).toFixed(2)}%`, hue.get(t.speaker)!)))),
				),
				h.ul.attrs({ "aria-label": t(h, "transcriptPlayer.whoTalkedHowMuch"), ...sx(styles.talkLegend) }).children(
					talk.map((t) =>
						h.li.key(t.speaker).attrs(sx(styles.talkItem)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, values.fill(hue.get(t.speaker)!)) }),
							h.span.attrs(sx(styles.who)).children(t.speaker),
							formatPercent(t.share, 0, {}, localeOf(h, props.locale)),
						)),
				),
			),
			h.div.attrs({ role: "search", ...sx(styles.search) }).children(
				Input(h, { size: "sm", style: styles.searchInput })
					.attrs({ type: "search", "aria-label": t(h, "transcriptPlayer.searchLabel", { label: props.label }), placeholder: t(h, "transcriptPlayer.searchTheTranscript"), autocomplete: "off" })
					.value(model.query)
					.on("input", ({ value }) => TranscriptPlayerMessage.UpdatedQuery({ query: value })),
				h.span.attrs({ role: "status", ...sx(styles.matches) }).children(query === "" ? "" : (hits === 0 ? t(h, "transcriptPlayer.noMatches") : countLabel(h, hits, "match", localeOf(h, props.locale)))),
			),
			TranscriptLines(h, { key: "lines", props: { segments, active, query, ...(props.locale !== undefined && { locale: props.locale }) } }),
		)
	},
})
