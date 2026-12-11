import { Link } from "@effect/ui-native/kit/Link"
import type * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { calloutLabels } from "../locale/en/callout.ts"
import type { Tone } from "../variants.ts"
import { mix, themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(calloutLabels)

// Callout on a phone: a short message beside the content it's about: why a setting is read-only,
// that a run was refused, what an import skipped. The tone shows in a small dot; a danger callout is
// announced when it appears and draws its frame in red.
//
//   Callout(h, { tone: "danger", href: "/settings/billing", linkLabel: "Update payment" }, "The last payment failed.")

export interface CalloutOptions {
	/** A few words above the message, in bold: "Couldn't reach the ledger". */
	readonly title?: string | undefined
	/** What it means: the dot's color, and `danger` makes it an alert; `neutral`, with no dot, by default. */
	readonly tone?: Tone | undefined
	/** A page or setting that helps, linked after the message; the Router follows it. */
	readonly href?: string | undefined
	/** The link's words; "Learn more" by default. */
	readonly linkLabel?: string | undefined
	/** names it for tests: `Locator.testId(...)` */
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: {
		flexDirection: "row",
		alignItems: "flex-start",
		gap: t.space.md,
		paddingVertical: t.space.md,
		paddingHorizontal: t.space.lg,
		backgroundColor: t.color.raised,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.control,
	},
	// a refusal is a hairline card with a red edge, never a red-filled box
	danger: { backgroundColor: t.color.panel, borderColor: mix(t.color.danger, t.color.line, 0.35) },
	// centered on the first line
	dot: { width: 6, height: 6, borderRadius: t.corner.pill, marginTop: (t.type.body.lineHeight - 6) / 2, marginEnd: -t.space.xxs },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	message: { ...t.type.body, color: t.color.fg },
	link: { alignSelf: "flex-start", minHeight: t.density.control, justifyContent: "center", marginVertical: -t.space.md },
	linkText: { ...t.type.body, color: t.color.accent, textDecorationLine: "underline" },
	pressed: { opacity: t.state.pressed },
} as const))

export const Callout = <M, R = never>(h: Native.H<M>, options: CalloutOptions, content: string | Native.NoTextInput<M, R>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const tone = options.tone ?? "neutral"
	const linkLabel = options.linkLabel ?? t(h, "callout.learnMore")
	return h.view
		.style({ ...s.root, ...(tone === "danger" ? s.danger : {}) })
		.prop("role", tone === "danger" ? "alert" : "status")
		.prop("accessibilityLiveRegion", tone === "danger" ? "assertive" : "polite")
		.prop("testID", options.testID)
		.children(
			tone !== "neutral" && h.view.style({ ...s.dot, backgroundColor: theme.color[tone] }),
			h.view.style(s.text).children(
				options.title !== undefined && h.text.style(s.title).children(options.title),
				typeof content === "string" ? h.text.style(s.message).children(content) : content,
				options.href !== undefined &&
					Link(h, { href: options.href, props: { ...pressFeedback(s.pressed) } })
						.style(s.link)
						.prop("role", "link")
						.prop("accessibilityLabel", linkLabel)
						.children(h.text.style(s.linkText).children(linkLabel)),
			),
		)
}
