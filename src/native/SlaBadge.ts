import type * as Native from "@effect/ui-native/Native"
import { type SlaClock, slaStage, type SlaStage } from "../domain/Sla.ts"
import { labels } from "../locale/labels.ts"
import { slaLabels } from "../locale/en/sla.ts"
import { slaSentence, slaShort } from "../SlaBadge.core.ts"
import { iconPaths, PathIcon } from "./Icon.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

export { slaSentence }

// SlaBadge on a phone: a service-level clock as a pill, the browser's SlaBadge by the same rules
// (../domain/Sla.ts): the time left, colored by how close it is; "Met" or "Missed" once done.
//
//   SlaBadge(h, { clock: { start, due }, now })

const { t } = labels(slaLabels)

const styles = themed((t) => ({
	badge: {
		flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: t.space.xs, height: 22,
		paddingHorizontal: t.space.sm, borderRadius: t.corner.pill, borderWidth: 1, borderColor: t.color.line,
	},
	text: { fontSize: t.font.xs, fontWeight: t.weight.medium, fontVariant: ["tabular-nums"] },
} as const))

const ink = (t: Theme, stage: SlaStage) =>
	stage === "medium" ? t.color.caution : stage === "high" ? t.color.warning : stage === "breached" || stage === "missed" ? t.color.danger : stage === "met" ? t.color.success : t.color.muted

export interface SlaBadgeOptions {
	readonly clock: SlaClock
	readonly now: string
	readonly long?: boolean | undefined
	readonly testID?: string | undefined
}

export const SlaBadge = <M>(h: Native.H<M>, { clock, now, long, testID }: SlaBadgeOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const stage = slaStage(clock, now)
	const sentence = slaSentence(h, clock, now, stage)
	const color = ink(theme, stage)
	return h.view
		.style({ ...s.badge, borderColor: stage === "low" ? theme.color.line : color })
		.prop("accessible", true)
		.prop("accessibilityLabel", `${t(h, "sla.sla")}: ${sentence}`)
		.prop("testID", testID)
		.children(
			PathIcon(h, iconPaths.clock, { size: 12, color }),
			h.text.style({ ...s.text, color }).children(long === true ? sentence : slaShort(h, clock, now, stage)),
		)
}
