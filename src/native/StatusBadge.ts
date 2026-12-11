import { BADGE_TEXT_MAX } from "./Badge.ts"
import type * as Native from "@effect/ui-native/Native"
import type { Tone } from "../variants.ts"
import { themed, themeOf } from "./Theme.ts"

// A status on a phone: a hairline pill with a colored dot: "Running", "Paused", "Failed". The pill
// stays neutral and the tone shows in the dot, so the word carries the meaning.
//
//   StatusBadge(h, { tone: "success", label: "Running" })

export interface StatusBadgeOptions {
	/** The dot's color, for what the status means. */
	readonly tone: Tone
	/** The status in a word or two. */
	readonly label: string
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "flex-start",
		gap: t.space.xs,
		flexShrink: 0,
		minHeight: 20,
		paddingHorizontal: t.space.sm,
		borderRadius: t.corner.pill,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
	},
	text: { fontSize: t.font.xs, fontWeight: t.weight.medium, fontVariant: ["tabular-nums"] },
	dot: { width: 6, height: 6, borderRadius: t.corner.pill },
} as const))

export const StatusBadge = <M>(h: Native.H<M>, options: StatusBadgeOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const c = theme.color
	const neutral = options.tone === "neutral"
	return h.view
		.style(s.root)
		.prop("accessible", true)
		.prop("accessibilityLabel", options.label)
		.prop("testID", options.testID)
		.children(
			h.view.style({ ...s.dot, backgroundColor: neutral ? c.muted : c[options.tone] }),
			h.text.style({ ...s.text, color: neutral ? c.muted : c.fg }).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", BADGE_TEXT_MAX).children(options.label),
		)
}
