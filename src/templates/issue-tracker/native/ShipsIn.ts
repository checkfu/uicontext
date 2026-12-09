import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { releaseOfIssue, scheduleOf, scheduleWords, stageOf } from "../../../domain/Release.ts"
import { Badge } from "../../../native/Badge.ts"
import { pressFeedback, themed, themeOf } from "../../../native/Theme.ts"
import { scheduleTone } from "../domain/Releases.ts"
import { ListReleases } from "../queries/Releases.ts"
import { ShipsInLogic, ShipsInMessage } from "../release.ts"
import { IssuesLive } from "../services/Issues.ts"

// The release an issue ships in, on its screen: a row that opens it. Nothing shows when it isn't in one.

const styles = themed((t) => ({
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, borderRadius: t.corner.control },
	label: { ...t.type.meta, color: t.color.muted },
	name: { ...t.type.body, color: t.color.accent, fontWeight: t.weight.medium },
	pressed: { backgroundColor: t.color.hover },
} as const))

const ShipsInNoDeps = Native.component(ShipsInLogic).make({
	view: (h) => {
		const s = styles(themeOf(h))
		const data = AsyncResult.getOrElse(h.queries.releases, () => undefined)
		const release = data === undefined ? undefined : releaseOfIssue(data, h.props.issue)
		if (data === undefined || release === undefined) return h.view
		const schedule = scheduleOf(data, release, h.props.now.slice(0, 10))
		const stage = stageOf(data, release)?.name ?? ""
		return Pressable(h, { onPress: ShipsInMessage.PressedRelease({ id: release.id }), props: { ...pressFeedback(s.pressed) } })
			.style(s.row).prop("role", "link").prop("testID", `ships-in-${release.id}`)
			.prop("accessibilityLabel", `Ships in ${release.name}, ${stage}, ${scheduleWords[schedule]}`)
			.children(
				h.text.style(s.label).children("Ships in"),
				h.text.style(s.name).children(release.name),
				h.text.style(s.label).children(stage),
				Badge(h, { label: scheduleWords[schedule], tone: scheduleTone[schedule], size: "sm", dot: true }),
			)
	},
})

export const ShipsIn = ShipsInNoDeps.pipe(Component.provide(ListReleases.layer.pipe(Layer.provide(IssuesLive))))
