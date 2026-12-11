import type * as Native from "@effect/ui-native/Native"
import type { Tone } from "../variants.ts"
import { mix, type Theme, themed, themeOf, trackOf } from "./Theme.ts"

// Badge on a phone: a short label that marks something: "Beta", "3 new", "Admin". It isn't pressable
// and a screen reader hears only its words, so the words carry the meaning; the color adds to it.
//
//   Badge(h, { label: "Beta" })
//   Badge(h, { label: "Paid", tone: "success", emphasis: "solid" })

export type BadgeEmphasis = "soft" | "outline" | "solid"

export interface BadgeOptions {
	/** what it says */
	readonly label: string
	/** what it means; neutral by default */
	readonly tone?: Tone | undefined
	/** soft (a faint wash, the default), outline (a hairline) or solid (filled, for counts that must stand out) */
	readonly emphasis?: BadgeEmphasis | undefined
	/** The text size and padding; `md` by default. */
	readonly size?: "sm" | "md" | undefined
	/** fully rounded, for counts */
	readonly pill?: boolean | undefined
	/** a small dot before the text in the tone's color */
	readonly dot?: boolean | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

/** How far a badge's label grows with the reader's text size. */
export const BADGE_TEXT_MAX = 1.4

const styles = themed((t) => ({
	root: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "flex-start",
		gap: t.space.xs,
		flexShrink: 0,
		maxWidth: "100%",
		borderWidth: t.stroke.hairline,
		borderColor: "transparent",
		borderRadius: t.corner.tag,
	},
	// a floor, not a height: the box grows with the reader's text size instead of clipping it
	md: { minHeight: 22, paddingHorizontal: t.space.sm },
	sm: { minHeight: 18, paddingHorizontal: 5, borderRadius: t.corner.tag - 2 },
	pill: { borderRadius: t.corner.pill },
	text: { fontSize: t.font.xs, fontWeight: t.weight.medium, letterSpacing: trackOf(t, "label", t.font.xs), fontVariant: ["tabular-nums"] },
	dot: { width: 6, height: 6, borderRadius: t.corner.pill },
} as const))

/** The wash, line and ink of one tone at one emphasis. */
export const badgeLook = (t: Theme, tone: Tone, emphasis: BadgeEmphasis): { readonly box: object; readonly ink: string } => {
	const c = t.color
	const hue = tone === "neutral" ? c.fg : c[tone]
	switch (emphasis) {
		case "solid":
			return { box: { backgroundColor: hue, borderColor: hue }, ink: tone === "neutral" ? c.panel : c.accentFg }
		case "outline":
			return tone === "neutral"
				? { box: { borderColor: c.lineStrong }, ink: c.muted }
				: { box: { borderColor: mix(hue, c.line, 0.45) }, ink: hue }
		case "soft":
			return tone === "neutral"
				? { box: { backgroundColor: c.selected, borderColor: c.line }, ink: c.fg }
				: { box: { backgroundColor: mix(hue, c.panel, 0.1) }, ink: hue }
	}
}

export const Badge = <M>(h: Native.H<M>, options: BadgeOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const size = options.size ?? "md"
	const { box, ink } = badgeLook(theme, options.tone ?? "neutral", options.emphasis ?? "soft")
	return h.view
		.style({ ...s.root, ...s[size], ...(options.pill === true ? s.pill : {}), ...box })
		.prop("accessible", true)
		.prop("accessibilityLabel", options.label)
		.prop("testID", options.testID)
		.children(
			options.dot === true && h.view.style({ ...s.dot, backgroundColor: ink }),
			// a label, not prose: it grows with the text size, but less, so a row keeps room for its title
			h.text.style({ ...s.text, color: ink }).prop("numberOfLines", 1).prop("maxFontSizeMultiplier", BADGE_TEXT_MAX).children(options.label),
		)
}
