import { Pan } from "@effect/ui-native/kit/Pan"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "../domain/Format.ts"
import { localeSource } from "../locale/key.ts"
import { localeRead } from "../locale/labels.ts"
import { themed, themeOf, themeSource } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

// Slider on a phone: drag a thumb to pick a number, or two thumbs for a range. The value moves in
// steps and shows in a bubble over the thumb while it's held. A tap on the track jumps the nearest
// thumb there. A screen reader swipes up and down to
// step it. The caller keeps the value: store what `onMove` asks for, save on `onCommit`.
//
//   Slider(h, { label: "Volume", value: model.volume, onMove: (volume) => Msg.MovedVolume({ volume }) })

export interface SliderMark {
	readonly value: number
	/** Shown under the track; leave it out for a tick only. */
	readonly label?: string | undefined
}

type Range = readonly [number, number]

export interface SliderOptions<M, V extends number | Range> {
	/** Names the slider among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What it sets: "Volume", "Price". Shown above the track, and each thumb's name. */
	readonly label: string
	/** Hide the label but keep it as the name, when the slider's meaning is plain from where it sits. */
	readonly hideLabel?: boolean | undefined
	/** One number, or `[low, high]` for a range with two thumbs. The caller keeps it. */
	readonly value: V
	/** `0` by default. */
	readonly min?: number | undefined
	/** `100` by default. */
	readonly max?: number | undefined
	/** What a drag and a screen reader's swipe move by; `1` by default. */
	readonly step?: number | undefined
	/** Kept for the browser's keys; a phone steps by `step`. */
	readonly largeStep?: number | undefined
	/** For a range: the fewest steps between the two thumbs; 0 by default. */
	readonly minStepsBetween?: number | undefined
	/** Points along the track, as ticks, with a label under the ones that have one. */
	readonly marks?: ReadonlyArray<SliderMark> | undefined
	/** A value as people read it: `(n) => \`${n}%\``, `(n) => \`$${n}\``. A grouped number by default. */
	readonly format?: ((value: number) => string) | undefined
	/** The value beside the label; true by default. */
	readonly showValue?: boolean | undefined
	/** The bubble over a held thumb (`auto`), or `never`; `auto` by default. */
	readonly bubble?: "auto" | "never" | undefined
	readonly disabled?: boolean | undefined
	/** Each value the person moves to, during a drag and per step. Store it and pass it back as `value`. */
	readonly onMove: (value: V) => M
	/** The value once the person lets go or steps: save it here, not on every move. */
	readonly onCommit?: ((value: V) => M) | undefined
	/** names it for tests: `Locator.testId(...)`; each thumb is `<testID>-<index>` */
	readonly testID?: string | undefined
}

// ---- Values on a track ----------------------------------------------------------------------------

/** `value` snapped to the step from `min` and held to the range. */
export const snapped = (value: number, min: number, max: number, step: number) => {
	const n = Math.round((value - min) / step) * step + min
	const digits = Math.max(0, ...[step, min].map((x) => (Number.isInteger(x) ? 0 : (String(x).split(".")[1]?.length ?? 0))))
	return Math.min(max, Math.max(min, Number(n.toFixed(digits))))
}

/** The values with thumb `index` moved to `to`, kept `gap` apart from the other thumb. */
export const moved = (values: ReadonlyArray<number>, index: number, to: number, gap: number): ReadonlyArray<number> =>
	values.length < 2 ? [to] : index === 0 ? [Math.min(to, values[1]! - gap), values[1]!] : [values[0]!, Math.max(to, values[0]! + gap)]

// the same array every render, so it isn't resent each time
const STEPS = [{ name: "increment" }, { name: "decrement" }]

const percent = (value: number, min: number, max: number) => (max === min ? 0 : ((value - min) / (max - min)) * 100)
const at = (n: number): `${number}%` => `${n}%`

// ---- The track ------------------------------------------------------------------------------------

const TrackProps = Schema.Struct({
	label: Schema.String,
	values: Schema.Array(Schema.Number),
	texts: Schema.Array(Schema.String),
	min: Schema.Number,
	max: Schema.Number,
	step: Schema.Number,
	gap: Schema.Number,
	marks: Schema.Array(Schema.Struct({ value: Schema.Number, label: Schema.optional(Schema.String) })),
	bubble: Schema.Boolean,
	disabled: Schema.Boolean,
	testID: Schema.optional(Schema.String),
})

const TrackMessage = UiSchema.TaggedEnum({
	Measured: { width: Schema.Number },
	Grabbed: { index: Schema.Number },
	Dragged: { index: Schema.Number, dx: Schema.Number },
	Released: {},
	Stepped: { index: Schema.Number, by: Schema.Number },
	Tapped: { to: Schema.Number },
})

const TrackEvents = UiSchema.TaggedEnum({
	Moved: { values: Schema.Array(Schema.Number) },
	Committed: { values: Schema.Array(Schema.Number) },
})

const THUMB = 24
/** The most spots a tap on the track can land on; finer than a fingertip on any phone. */
const SPOTS = 60

/** The values a tap on the track can jump to, evenly along it: every step, or `SPOTS` of them. */
export const spotsOf = (min: number, max: number, step: number): ReadonlyArray<number> => {
	const steps = Math.max(1, Math.round((max - min) / step))
	const n = Math.min(steps, SPOTS)
	return Array.from({ length: n + 1 }, (_, i) => snapped(min + (i / n) * (max - min), min, max, step))
}

const styles = themed((t) => ({
	root: { gap: t.space.sm, minWidth: 0, alignSelf: "stretch" },
	head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: t.space.lg },
	label: { ...t.type.control, color: t.color.fg, flexShrink: 1 },
	value: { ...t.type.control, color: t.color.muted, fontVariant: ["tabular-nums"] },
	disabled: { opacity: t.state.disabled },
	// the control is a full touch target tall; the track runs through its middle, inset by half a thumb
	control: { height: t.density.control, justifyContent: "center", marginHorizontal: THUMB / 2 },
	track: { height: 4, borderRadius: t.corner.pill, backgroundColor: t.color.selected },
	indicator: { position: "absolute", top: 0, bottom: 0, borderRadius: t.corner.pill, backgroundColor: t.color.accent },
	// one invisible cell per spot, laid out in a row so it follows the reading direction
	spots: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0, flexDirection: "row" },
	spot: { flexGrow: 1, flexBasis: 0 },
	spotEnd: { flexGrow: 0.5 },
	tick: { position: "absolute", top: -2, width: 2, height: 8, marginStart: -1, borderRadius: t.corner.pill, backgroundColor: t.color.lineStrong },
	tickIn: { backgroundColor: t.color.accentFg },
	thumb: {
		position: "absolute",
		top: 0,
		width: t.density.control,
		height: t.density.control,
		marginStart: -t.density.control / 2,
		alignItems: "center",
		justifyContent: "center",
	},
	knob: {
		width: THUMB,
		height: THUMB,
		borderRadius: t.corner.pill,
		borderWidth: 2,
		borderColor: t.color.accent,
		backgroundColor: t.color.panel,
		...t.shadow.raised,
	},
	held: { transform: [{ scale: 1.15 }] },
	bubble: {
		position: "absolute",
		bottom: t.density.control - t.space.xs,
		paddingVertical: t.space.xxs,
		paddingHorizontal: t.space.sm,
		borderRadius: t.corner.tag,
		backgroundColor: t.color.fg,
	},
	bubbleText: { ...t.type.meta, color: t.color.app, fontVariant: ["tabular-nums"] },
	marks: { height: t.type.meta.lineHeight, marginHorizontal: THUMB / 2 },
	markLabel: { ...t.type.meta, fontWeight: t.weight.regular, color: t.color.muted, position: "absolute", width: 80, marginStart: -40, textAlign: "center" },
} as const))

/** The slider's track and thumbs: it keeps the track's width and the drag, and asks for values. */
export const SliderTrack = Native.component({
	name: "SliderTrack",
	props: TrackProps,
	model: Schema.Struct({ width: Schema.Number, held: Schema.NullOr(Schema.Number), from: Schema.Number }),
	message: TrackMessage,
	events: TrackEvents,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: () => ({ width: 0, held: null, from: 0 }),
	update: {
		Measured: ($, { width }) => $.set({ ...$.model, width }),
		Grabbed: ($, { index }) => ($.props.disabled ? $.model : $.set({ ...$.model, held: index, from: $.props.values[index] ?? $.props.min })),
		Dragged: ($, { index, dx }) => {
			const p = $.props
			if (p.disabled || $.model.held !== index || $.model.width === 0) return $.model
			const to = snapped($.model.from + (dx / $.model.width) * (p.max - p.min), p.min, p.max, p.step)
			const values = moved(p.values, index, to, p.gap * p.step)
			return values.every((v, i) => v === p.values[i]) ? $.model : $.emit(TrackEvents.Moved({ values }))
		},
		Released: ($) => ($.model.held === null ? $.model : $.set({ ...$.model, held: null }).emit(TrackEvents.Committed({ values: $.props.values }))),
		Stepped: ($, { index, by }) => {
			const p = $.props
			if (p.disabled) return $.model
			const values = moved(p.values, index, snapped((p.values[index] ?? p.min) + by * p.step, p.min, p.max, p.step), p.gap * p.step)
			return $.emit(TrackEvents.Moved({ values })).emit(TrackEvents.Committed({ values }))
		},
		Tapped: ($, { to }) => {
			const p = $.props
			if (p.disabled) return $.model
			const index = p.values.length > 1 && Math.abs(to - p.values[1]!) < Math.abs(to - p.values[0]!) ? 1 : 0
			const values = moved(p.values, index, to, p.gap * p.step)
			return values.every((v, i) => v === p.values[i]) ? $.model : $.emit(TrackEvents.Moved({ values })).emit(TrackEvents.Committed({ values }))
		},
	},
	view: (h, model) => {
		const p = h.props
		const s = styles(themeOf(h))
		const low = p.values.length > 1 ? (p.values[0] ?? p.min) : p.min
		const high = p.values[p.values.length - 1] ?? p.min
		const range = p.values.length > 1
		// a drag's dx runs left to right on screen; the track runs from the reading start
		const rtl = localeRead(h)?.direction === "rtl"
		const spots = spotsOf(p.min, p.max, p.step)
		const thumb = (value: number, index: number) => {
			const held = model.held === index
			return Pan(h, {
				props: { threshold: 0 },
				onStart: TrackMessage.Grabbed({ index }),
				onMove: (g) => TrackMessage.Dragged({ index, dx: rtl ? -g.dx : g.dx }),
				onEnd: TrackMessage.Released(),
				onCancel: TrackMessage.Released(),
			})
				.key(String(index))
				.style({ ...s.thumb, start: at(percent(value, p.min, p.max)) })
				.prop("role", "slider")
				.prop("accessibilityLabel", range ? `${p.label}, ${index === 0 ? "minimum" : "maximum"}` : p.label)
				.prop("accessibilityValue", { min: p.min, max: p.max, now: value, text: p.texts[index] ?? String(value) })
				.prop("accessibilityState", a11yState({ disabled: p.disabled }))
				.prop("accessibilityActions", STEPS)
				.prop("testID", p.testID === undefined ? undefined : `${p.testID}-${index}`)
				.on("accessibilityAction", ({ actionName }) =>
					actionName === "increment" ? TrackMessage.Stepped({ index, by: 1 }) : actionName === "decrement" ? TrackMessage.Stepped({ index, by: -1 }) : undefined,
				)
				.children(
					p.bubble && held && h.view.style(s.bubble).prop("importantForAccessibility", "no").children(h.text.style(s.bubbleText).children(p.texts[index] ?? "")),
					h.view.style({ ...s.knob, ...(held ? s.held : {}) }),
				)
		}
		return h.view.children(
			h.view
				.style({ ...s.control, ...(p.disabled ? s.disabled : {}) })
				.prop("testID", p.testID === undefined ? undefined : `${p.testID}-track`)
				.on("layout", ({ layout }) => TrackMessage.Measured({ width: layout.width }))
				.children(
					h.view.style(s.track).children(
						h.view.style({ ...s.indicator, start: at(percent(low, p.min, p.max)), width: at(percent(high, p.min, p.max) - percent(low, p.min, p.max)) }),
						p.marks.map((mark) =>
							h.view.key(`tick-${mark.value}`).style({ ...s.tick, ...(mark.value >= low && mark.value <= high ? s.tickIn : {}), start: at(percent(mark.value, p.min, p.max)) }),
						),
					),
					!p.disabled &&
						h.view.style(s.spots).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
							spots.map((to, i) =>
								Pressable(h, { onPress: TrackMessage.Tapped({ to }) })
									.key(`spot-${i}`)
									.style({ ...s.spot, ...(i === 0 || i === spots.length - 1 ? s.spotEnd : {}) })
									.prop("testID", p.testID === undefined ? undefined : `${p.testID}-at-${to}`),
							),
						),
					p.values.map(thumb),
				),
			p.marks.some((mark) => mark.label !== undefined) &&
				h.view.style(s.marks).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
					p.marks.map((mark) =>
						mark.label === undefined ? null : h.text.key(`label-${mark.value}`).style({ ...s.markLabel, start: at(percent(mark.value, p.min, p.max)) }).children(mark.label),
					),
				),
		)
	},
})

export const Slider = <M, V extends number | Range>(h: Native.H<M>, options: SliderOptions<M, V>) => {
	const s = styles(themeOf(h))
	const min = options.min ?? 0
	const max = options.max ?? 100
	const format = options.format ?? ((n: number) => formatNumber(n))
	const values: ReadonlyArray<number> = Array.isArray(options.value) ? options.value : [options.value as number]
	const range = values.length > 1
	const asValue = (next: ReadonlyArray<number>): V => (range ? [next[0] ?? min, next[1] ?? max] : (next[0] ?? min)) as V
	const shown = range ? `${format(values[0]!)} – ${format(values[1]!)}` : format(values[0]!)
	const root = h.view.style({ ...s.root, ...(options.disabled === true ? s.disabled : {}) }).children(
		(options.hideLabel !== true || options.showValue !== false) &&
			h.view.style(s.head).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
				options.hideLabel !== true && h.text.style(s.label).children(options.label),
				options.showValue !== false && h.text.style(s.value).children(shown),
			),
		SliderTrack(h, {
			...(options.key === undefined ? {} : { key: options.key }),
			props: {
				label: options.label,
				values,
				texts: values.map(format),
				min,
				max,
				step: options.step ?? 1,
				gap: options.minStepsBetween ?? 0,
				marks: options.marks ?? [],
				bubble: options.bubble !== "never",
				disabled: options.disabled === true,
				...(options.testID === undefined ? {} : { testID: options.testID }),
			},
			onEmit: {
				Moved: ({ values: next }) => options.onMove(asValue(next)),
				Committed: ({ values: next }) => (options.onCommit === undefined ? undefined : options.onCommit(asValue(next))),
			},
		}),
	)
	return options.key === undefined ? root : root.key(options.key)
}
