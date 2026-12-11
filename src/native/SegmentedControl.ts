import * as Animation from "@effect/ui-native/kit/Animation"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "../domain/Format.ts"
import { type Theme, themed, themeOf, themeSource, pressFeedback, nested } from "./Theme.ts"

// SegmentedControl on a phone: a row of exclusive choices, the picked one raised on a panel that
// slides to the next pick (it jumps with reduced motion). A press picks; the caller keeps `value`.
// Each segment is a radio in one group for a screen reader.
//
//   SegmentedControl(h, { label: "View", value: model.view,
//     options: [{ value: "list", label: "List" }, { value: "board", label: "Board" }],
//     onChange: (view) => Msg.ChangedView({ view }) })

export interface Segment {
	readonly value: string
	readonly label: string
	/** a short glyph before the label, such as "☰"; hidden from screen readers */
	readonly icon?: string | undefined
	/** How many it holds, after the label: "In progress 3". None shows for 0. */
	readonly count?: number | undefined
	readonly disabled?: boolean | undefined
}

/** The most segments a control lays out. */
export const MAX_SEGMENTS = 8

export interface SegmentedControlOptions<M> {
	/** names the control among others in the same view; needed for more than one */
	readonly key?: string | undefined
	/** The picked segment's value, or null for none. The caller keeps it. */
	readonly value: string | null
	/** two to eight segments */
	readonly options: ReadonlyArray<Segment>
	/** what a pick asks for: the value to store and pass back as `value` */
	readonly onChange: (value: string) => M
	/** the accessible name of the group, such as "View" */
	readonly label?: string | undefined
	/** The control's height; `md` by default. Both are a full touch target on a phone. */
	readonly size?: "sm" | "md" | undefined
	/** stretch to the container's width, up to a readable line's */
	readonly fullWidth?: boolean | undefined
	/** No segment can be picked. */
	readonly disabled?: boolean | undefined
	/** Shows the pick, but no segment can be picked. */
	readonly readOnly?: boolean | undefined
	/** names it for tests: `Locator.testId(...)`; each segment is `<testID>-<value>` */
	readonly testID?: string | undefined
}

// segments share one row's width: past this text size their words would be cut short
const SEGMENT_TEXT_MAX = 1.3

const styles = themed((t) => ({
	root: {
		flexDirection: "row",
		alignSelf: "flex-start",
		alignItems: "stretch",
		height: t.density.control,
		padding: t.space.xxs,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.control,
		backgroundColor: t.color.raised,
	},
	// fills a phone's width; on a tablet it stops at a readable line's width instead of spanning the pane
	full: { alignSelf: "stretch", maxWidth: t.density.prose },
	segment: {
		flexGrow: 1,
		flexBasis: 0,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: t.space.sm,
		minWidth: 0,
		paddingHorizontal: t.space.lg,
		borderWidth: t.stroke.hairline,
		borderColor: "transparent",
		borderRadius: nested(t.corner.control, t.space.xxs),
	},
	fit: { flexGrow: 0, flexBasis: "auto" },
	// segments that share the width center their labels in equal parts: a small inset leaves the
	// words room, so five fit across a phone uncut
	shared: { paddingHorizontal: t.space.xs },
	small: { paddingHorizontal: t.space.md },
	picked: { backgroundColor: t.color.panel, borderColor: t.color.lineStrong, ...t.shadow.control },
	// the panel under the picked segment, once the segments are measured; moved by transform only
	panel: {
		position: "absolute",
		top: 2,
		bottom: 2,
		start: 2,
		borderWidth: t.stroke.hairline,
		borderRadius: nested(t.corner.control, t.space.xxs),
		backgroundColor: t.color.panel,
		borderColor: t.color.lineStrong,
		...t.shadow.control,
	},
	pressed: { transform: [{ scale: t.motion.press }] },
	disabled: { opacity: t.state.disabled },
	text: { ...t.type.control, fontSize: t.font.sm, color: t.color.muted, flexShrink: 1 },
	textSmall: { fontSize: t.font.xs },
	textPicked: { color: t.color.fg },
	icon: { fontSize: t.font.sm, color: t.color.muted },
	count: { ...t.type.control, fontSize: t.font.sm, color: t.color.muted, fontVariant: ["tabular-nums"] },
} as const))

const Spot = Schema.Struct({ x: Schema.Number, width: Schema.Number })

const SegmentsMessage = UiSchema.TaggedEnum({
	Measured: { value: Schema.String, x: Schema.Number, width: Schema.Number },
	MeasuredPanel: { x: Schema.Number },
	Settled: {},
	Picked: { value: Schema.String },
})

const SegmentsEvents = UiSchema.TaggedEnum({ Changed: { value: Schema.String } })

const SegmentsProps = Schema.Struct({
	value: Schema.NullOr(Schema.String),
	options: Schema.Array(
		Schema.Struct({
			value: Schema.String,
			label: Schema.String,
			icon: Schema.optional(Schema.String),
			count: Schema.optional(Schema.Number),
			disabled: Schema.optional(Schema.Boolean),
		}),
	),
	label: Schema.optional(Schema.String),
	small: Schema.Boolean,
	full: Schema.Boolean,
	disabled: Schema.Boolean,
	readOnly: Schema.Boolean,
	testID: Schema.optional(Schema.String),
})

const ease = (x: number) => 1 - (1 - x) ** 3
const slide = (t: Theme): Animation.Transition => (t.motion.move === 0 ? Animation.immediate : Animation.timing({ duration: t.motion.move, easing: ease }))

/** The row of segments: it measures them, so the panel under the pick can slide between them. */
const Segments = Native.component({
	name: "SegmentedControl",
	props: SegmentsProps,
	// `settled`: the pick the panel last came to rest on; a new pick slides, a new measure snaps
	model: Schema.Struct({ spots: Schema.Record(Schema.String, Spot), panel: Schema.NullOr(Schema.Number), settled: Schema.NullOr(Schema.String) }),
	message: SegmentsMessage,
	events: SegmentsEvents,
	reads: { theme: themeSource },
}).make({
	init: () => ({ spots: {}, panel: null, settled: null }),
	update: {
		Measured: ($, { value, x, width }) => {
			const was = $.model.spots[value]
			return was !== undefined && was.x === x && was.width === width
				? $.model
				: $.set({ ...$.model, spots: { ...$.model.spots, [value]: { x, width } }, settled: $.props.value })
		},
		MeasuredPanel: ($, { x }) => ($.model.panel === x ? $.model : $.set({ ...$.model, panel: x, settled: $.props.value })),
		Settled: ($) => ($.model.settled === $.props.value ? $.model : $.set({ ...$.model, settled: $.props.value })),
		Picked: ($, { value }) => $.emit(SegmentsEvents.Changed({ value })),
	},
	view: (h, model) => {
		const p = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const segments = p.options.slice(0, MAX_SEGMENTS)
		const measured = segments.map((segment) => model.spots[segment.value]).filter((spot) => spot !== undefined)
		const at = p.value === null ? undefined : model.spots[p.value]
		// the panel is as wide as the segments on average; scaleX fits it to the pick
		const base = measured.length === segments.length && measured.length > 0 ? measured.reduce((sum, spot) => sum + spot.width, 0) / measured.length : 0
		let panel: Native.Element<any, any, any, any, any> | null = null
		if (at !== undefined && base > 0) {
			const origin = model.panel
			const placed = origin !== null
			const move = origin === null ? 0 : at.x + at.width / 2 - (origin + base / 2)
			// hidden until it knows where it sits, so it never slides in from the side
			const target = { opacity: placed ? 1 : 0, transform: [{ translateX: move }, { scaleX: at.width / base }] }
			panel = Animation.style(
				h.view
					.key("panel")
					.style({ ...s.panel, width: base })
					.prop("importantForAccessibility", "no")
					.on("layout", ({ layout }) => SegmentsMessage.MeasuredPanel({ x: layout.x }))
					.on("animationEnd", SegmentsMessage.Settled()),
				target,
				placed && model.settled !== p.value ? slide(theme) : Animation.immediate,
				target,
			)
		}
		const sliding = panel !== null && model.panel !== null
		return h.view
			.style({ ...s.root, ...(p.full ? s.full : {}) })
			.prop("role", "radiogroup")
			.prop("accessibilityLabel", p.label)
			.prop("testID", p.testID)
			.children(
				panel,
				segments.map((segment) => {
					const picked = segment.value === p.value
					const disabled = p.disabled || segment.disabled === true
					const inert = disabled || p.readOnly || picked
					const counted = segment.count !== undefined && segment.count > 0
					// a disabled Pressable would replace the state with its own, so an inert one just has no press
					return Pressable(h, inert ? {} : { onPress: SegmentsMessage.Picked({ value: segment.value }), props: { ...pressFeedback(s.pressed) } })
						.key(segment.value)
						.style({ ...s.segment, ...(p.full ? {} : s.fit), ...(p.small ? s.small : {}), ...(p.full ? s.shared : {}), ...(picked && !sliding ? s.picked : {}), ...(disabled ? s.disabled : {}) })
						.prop("role", "radio")
						.prop("accessibilityState", disabled ? { checked: picked, disabled: true } : { checked: picked })
						.prop("accessibilityLabel", counted ? `${segment.label} ${formatNumber(segment.count!)}` : segment.label)
						.prop("testID", p.testID === undefined ? undefined : `${p.testID}-${segment.value}`)
						.on("layout", ({ layout }) => SegmentsMessage.Measured({ value: segment.value, x: layout.x, width: layout.width }))
						.children(
							segment.icon !== undefined && h.text.style(s.icon).prop("importantForAccessibility", "no").prop("maxFontSizeMultiplier", SEGMENT_TEXT_MAX).children(segment.icon),
							h.text.style({ ...s.text, ...(p.small ? s.textSmall : {}), ...(picked ? s.textPicked : {}) }).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", SEGMENT_TEXT_MAX).children(segment.label),
							counted && h.text.style(s.count).prop("maxFontSizeMultiplier", SEGMENT_TEXT_MAX).children(formatNumber(segment.count!)),
						)
				}),
			)
	},
})

export const SegmentedControl = <M>(h: Native.H<M>, options: SegmentedControlOptions<M>) =>
	Segments(h, {
		...(options.key === undefined ? {} : { key: options.key }),
		props: {
			value: options.value,
			options: options.options,
			...(options.label === undefined ? {} : { label: options.label }),
			small: options.size === "sm",
			full: options.fullWidth === true,
			disabled: options.disabled === true,
			readOnly: options.readOnly === true,
			...(options.testID === undefined ? {} : { testID: options.testID }),
		},
		onEmit: { Changed: ({ value }) => options.onChange(value) },
	})
