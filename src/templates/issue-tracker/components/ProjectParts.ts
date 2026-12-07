import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, weight } from "../../../tokens.stylex.ts"
import { type Health, healthLabel, shortDate } from "../domain/Workspace.ts"

export { shortDate }

// Small pieces the project screens share: a health badge and a short date.

const styles = stylex.create({
	badge: { display: "inline-flex", alignItems: "center", gap: space.xs, fontSize: font.sm, fontWeight: weight.medium, whiteSpace: "nowrap" },
	dot: { width: 8, height: 8, borderRadius: corner.pill, flexShrink: 0, backgroundColor: "currentColor" },
	onTrack: { color: color.success },
	atRisk: { color: color.warning },
	offTrack: { color: color.danger },
})

const tone = { onTrack: styles.onTrack, atRisk: styles.atRisk, offTrack: styles.offTrack } as const

/** "On track", "At risk" or "Off track", with its color. */
export const HealthBadge = <M>(h: Html.H<M>, health: Health) =>
	h.span.attrs(sx(styles.badge, tone[health])).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
		healthLabel[health],
	)

