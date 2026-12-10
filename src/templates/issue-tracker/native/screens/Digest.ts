import * as Native from "@effect/ui-native/Native"
import { Component } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { Layer } from "effect"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Icon } from "../../../../native/Icon.ts"
import { LargeTitle, pageScroll } from "../../../../native/LargeTitle.ts"
import { Menu } from "../../../../native/Menu.ts"
import { Prose } from "../../../../native/Prose.ts"
import { SkeletonList } from "../../../../native/Skeleton.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { DigestLogic, DigestMessage, thisWeek, writingOn } from "../../digest.ts"
import { weekLabel } from "../../domain/Digest.ts"
import { activeTeams, emptyWorkspace } from "../../domain/Workspace.ts"
import { GetCredits } from "../../queries/Credits.ts"
import { GetDigest, WriteDigest } from "../../queries/Digest.ts"
import { CreditsLive } from "../../services/Credits.ts"
import { DigestsLive } from "../../services/Digests.ts"

// The weekly digest on a phone: the browser's (../../digest.ts) with the kit's phone pieces. The team
// and week sit in a row a thumb can reach; the digest reads as prose under them.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	scroll: { flex: 1 },
	content: { gap: t.space.lg, paddingHorizontal: t.space.lg, paddingBottom: t.space.xxl },
	lede: { ...t.type.meta, color: t.color.muted },
	controls: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	week: { ...t.type.control, color: t.color.fg, flex: 1, fontVariant: ["tabular-nums"] },
	empty: { ...t.type.body, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
} as const))

const DigestScreenNoDeps = Native.component(DigestLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const page = h.props.page
		const teams = activeTeams(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace))
		const team = teams.find((t) => t.id === model.team)
		const digest = AsyncResult.isSuccess(h.queries.digest) ? h.queries.digest.value : null
		const loading = !AsyncResult.isSuccess(h.queries.digest) && !AsyncResult.isFailure(h.queries.digest)
		const on = writingOn(h.queries.credits)
		const latest = thisWeek(model.week, h.props.now)
		return h.view.style(s.screen).prop("testID", "digest").children(
			h.scroll.style(s.scroll).pipe(pageScroll(h, page)).children(
				LargeTitle(h, page),
				h.view.style(s.content).children(
					h.text.style(s.lede).children("One team's week, Monday to Sunday (UTC): what shipped, what's in flight, and what needs attention."),
					h.view.style(s.controls).children(
						h.text.style(s.week).prop("accessibilityLiveRegion", "polite").children(weekLabel(model.week)),
						Menu(h, {
							key: "team",
							props: { label: team?.name ?? "Team", size: "sm", entries: [{ _tag: "Radio", group: "team", label: "Team", value: model.team, options: teams.map((t) => ({ value: t.id, label: t.name })) }] },
							onEmit: only({ RequestedPickRadio: ({ value }) => DigestMessage.PickedTeam({ team: value }) }),
						}),
						Button(h, { label: "Previous week", iconOnly: true, size: "sm", emphasis: "ghost", icon: Icon(h, "back", 18), onPress: DigestMessage.Shifted({ weeks: -1 }), testID: "digest-previous" }),
						Button(h, { label: "Next week", iconOnly: true, size: "sm", emphasis: "ghost", icon: Icon(h, "forward", 18), disabled: latest, onPress: DigestMessage.Shifted({ weeks: 1 }), testID: "digest-next" }),
					),
					!on && Callout(h, { tone: "warning" }, "AI writing is switched off. An admin turns it on under Settings, Credits."),
					model.error !== null && Callout(h, { tone: "danger" }, model.error),
					loading ? SkeletonList(h, { label: "Loading the digest", count: 4 })
						: digest === null ? h.text.style(s.empty).prop("role", "status").children(latest ? "No digest for this week yet. The week is still going: write it now, or again on Friday." : "No digest was written for this week.")
						: Prose(h, { key: `digest:${digest.team}:${digest.week}:${digest.at}`, props: { text: digest.text } }),
					digest !== null && h.text.style(s.meta).children(`Written ${since(digest.at, h.props.now)} from this team's issues and project updates.`),
					on && Button(h, { label: digest === null ? "Write digest" : "Write again", busy: model.writing, busyLabel: "Writing…", tone: digest === null ? "primary" : "neutral", disabled: loading, onPress: DigestMessage.PressedWrite(), testID: "digest-write" }),
				),
			),
		)
	},
})

export const DigestScreen = DigestScreenNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(GetDigest.layer, WriteDigest.layer).pipe(Layer.provide(DigestsLive)),
	GetCredits.layer.pipe(Layer.provide(CreditsLive)),
)))
