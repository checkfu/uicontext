import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { formatNumber } from "../domain/Format.ts"
import { themed, themeOf } from "./Theme.ts"

// SegmentedControl on a phone: a row of exclusive choices, the picked one raised on a panel. A press
// picks; the caller keeps `value`. Each segment is a radio in one group for a screen reader.
//
//   SegmentedControl(h, { label: "View", value: model.view,
//     options: [{ value: "list", label: "List" }, { value: "board", label: "Board" }],
//     onChange: (view) => Msg.ChangedView({ view }) })

export interface Segment {
	readonly value: string
	readonly label: string
	/** a short glyph before the label, such as "☰"; hidden from screen readers */
	readonly icon?: string
	/** How many it holds, after the label: "In progress 3". None shows for 0. */
	readonly count?: number
	readonly disabled?: boolean
}

/** The most segments a control lays out. */
export const MAX_SEGMENTS = 8

export interface SegmentedControlOptions<M> {
	/** names the control among others in the same view; needed for more than one */
	readonly key?: string
	/** The picked segment's value, or null for none. The caller keeps it. */
	readonly value: string | null
	/** two to eight segments */
	readonly options: ReadonlyArray<Segment>
	/** what a pick asks for: the value to store and pass back as `value` */
	readonly onChange: (value: string) => M
	/** the accessible name of the group, such as "View" */
	readonly label?: string
	/** The control's height; `md` by default. Both are a full touch target on a phone. */
	readonly size?: "sm" | "md"
	/** stretch to the container's width */
	readonly fullWidth?: boolean
	/** No segment can be picked. */
	readonly disabled?: boolean
	/** Shows the pick, but no segment can be picked. */
	readonly readOnly?: boolean
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string
}

const styles = themed((t) => ({
	root: {
		flexDirection: "row",
		alignSelf: "flex-start",
		alignItems: "stretch",
		height: t.density.control,
		padding: 2,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.control,
		backgroundColor: t.color.raised,
	},
	full: { alignSelf: "stretch" },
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
		borderRadius: t.corner.control - 2,
	},
	fit: { flexGrow: 0, flexBasis: "auto" },
	small: { paddingHorizontal: t.space.md },
	picked: { backgroundColor: t.color.panel, borderColor: t.color.lineStrong, ...t.shadow.control },
	pressed: { transform: [{ scale: t.motion.press }] },
	disabled: { opacity: 0.5 },
	text: { ...t.type.control, fontSize: t.font.sm, color: t.color.muted, flexShrink: 1 },
	textSmall: { fontSize: t.font.xs },
	textPicked: { color: t.color.fg },
	icon: { fontSize: t.font.sm, color: t.color.muted },
	count: { ...t.type.control, fontSize: t.font.sm, color: t.color.muted, fontVariant: ["tabular-nums"] },
} as const))

export const SegmentedControl = <M>(h: Native.H<M>, options: SegmentedControlOptions<M>) => {
	const s = styles(themeOf(h))
	const small = options.size === "sm"
	const full = options.fullWidth === true
	const control = h.view
		.style({ ...s.root, ...(full ? s.full : {}) })
		.prop("role", "radiogroup")
		.prop("accessibilityLabel", options.label)
		.prop("testID", options.testID)
		.children(
			options.options.slice(0, MAX_SEGMENTS).map((segment) => {
				const picked = segment.value === options.value
				const disabled = options.disabled === true || segment.disabled === true
				const inert = disabled || options.readOnly === true || picked
				const counted = segment.count !== undefined && segment.count > 0
				// a disabled Pressable would replace the state with its own, so an inert one just has no press
				return Pressable(h, inert ? {} : { onPress: options.onChange(segment.value), props: { pressedStyle: s.pressed } })
					.key(segment.value)
					.style({ ...s.segment, ...(full ? {} : s.fit), ...(small ? s.small : {}), ...(picked ? s.picked : {}), ...(disabled ? s.disabled : {}) })
					.prop("role", "radio")
					.prop("accessibilityState", disabled ? { checked: picked, disabled: true } : { checked: picked })
					.prop("accessibilityLabel", counted ? `${segment.label} ${formatNumber(segment.count!)}` : segment.label)
					.children(
						segment.icon !== undefined && h.text.style(s.icon).prop("importantForAccessibility", "no").children(segment.icon),
						h.text.style({ ...s.text, ...(small ? s.textSmall : {}), ...(picked ? s.textPicked : {}) }).prop("numberOfLines", 1).children(segment.label),
						counted && h.text.style(s.count).children(formatNumber(segment.count!)),
					)
			}),
		)
	return options.key === undefined ? control : control.key(options.key)
}
