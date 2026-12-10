import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { FrameIcon, frame, PageBar } from "../../../../AppFrame.ts"
import { Button } from "../../../../Button.ts"
import { Callout } from "../../../../Callout.ts"
import { only } from "../../../../Emit.ts"
import { Menu } from "../../../../Menu.ts"
import { Prose } from "../../../../Prose.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, font, space, weight } from "../../../../tokens.stylex.ts"
import { DigestLogic, DigestMessage, thisWeek, writingOn } from "../../digest.ts"
import { weekLabel } from "../../domain/Digest.ts"
import { activeTeams, emptyWorkspace } from "../../domain/Workspace.ts"
import { GetCredits } from "../../queries/Credits.ts"
import { GetDigest, WriteDigest } from "../../queries/Digest.ts"
import { SIDEBAR } from "../../routes.ts"
import { CreditsLive } from "../../services/Credits.ts"
import { DigestsLive } from "../../services/Digests.ts"
import { since } from "../../../shared/clock.ts"

// `/digest`: one team's week, Monday to Sunday (UTC), written up from what it completed, started,
// filed and left open. A week written once shows again as it was; Write again replaces it. What it
// does is ../../digest.ts, shared with the phone.

const styles = stylex.create({
	body: { display: "grid", alignContent: "start", gap: space.lg, maxWidth: 720, width: "100%", marginInline: "auto", padding: space.xl, boxSizing: "border-box" },
	lead: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.55 },
	controls: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.xs },
	week: { margin: 0, marginInlineEnd: "auto", fontSize: font.base, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	meta: { margin: 0, color: color.muted, fontSize: font.sm },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
	actions: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
})

const DigestPageNoDeps = Html.component(DigestLogic).make({
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const teams = activeTeams(workspace)
		const team = teams.find((t) => t.id === model.team)
		const digest = AsyncResult.isSuccess(h.queries.digest) ? h.queries.digest.value : null
		const loading = !AsyncResult.isSuccess(h.queries.digest) && !AsyncResult.isFailure(h.queries.digest)
		const on = writingOn(h.queries.credits)
		const latest = thisWeek(model.week, h.props.now)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Weekly digest" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs({ "aria-busy": model.writing ? "true" : undefined, ...sx(styles.body) }).children(
				h.p.attrs(sx(styles.lead)).children("One team's week, Monday to Sunday (UTC): what shipped, what's in flight, and what needs attention."),
				h.div.attrs(sx(styles.controls)).children(
					h.h1.attrs({ "aria-live": "polite", ...sx(styles.week) }).children(weekLabel(model.week)),
					Menu(h, {
						key: "team",
						props: { label: team?.name ?? "Team", size: "sm", emphasis: "ghost", entries: [{ _tag: "Radio", group: "team", label: "Team", value: model.team, options: teams.map((t) => ({ value: t.id, label: t.name })) }] },
						onEmit: only({ RequestedPickRadio: ({ value }) => DigestMessage.PickedTeam({ team: value }) }),
					}),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button", "aria-label": "Previous week" }).on("click", DigestMessage.Shifted({ weeks: -1 })).children(FrameIcon(h, "back", 15)),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button", "aria-label": "Next week" }).disabled(latest).on("click", DigestMessage.Shifted({ weeks: 1 })).children(FrameIcon(h, "forward", 15)),
					!latest && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ type: "button" }).on("click", DigestMessage.Shifted({ weeks: 0 })).children("This week"),
				),
				!on && Callout(h, { tone: "warning" }, "AI writing is switched off. An admin turns it on under Settings, Credits."),
				model.error !== null && Callout(h, { tone: "danger" }, model.error),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(loading || digest !== null ? null
					: latest ? "No digest for this week yet. The week is still going: write it now, or again on Friday." : "No digest was written for this week."),
				loading ? SkeletonList(h, { label: "Loading the digest", shape: "text", count: 5 })
					: digest !== null && h.div.attrs({ "aria-label": "Weekly digest", role: "article" }).children(Prose(h, digest.text)),
				h.div.attrs(sx(styles.actions)).children(
					on && Button(h, { size: "sm", tone: digest === null ? "primary" : "neutral" })
						.attrs({ type: "button", "aria-busy": model.writing ? "true" : undefined })
						.disabled(model.writing || loading)
						.on("click", DigestMessage.PressedWrite())
						.children(model.writing ? "Writing…" : digest === null ? "Write digest" : "Write again"),
					h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.meta) }).children(digest === null ? null : `Written ${since(digest.at, h.props.now)} from this team's issues and project updates.`),
				),
			)),
		)
	},
})

export const DigestPage = DigestPageNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(GetDigest.layer, WriteDigest.layer).pipe(Layer.provide(DigestsLive)),
	GetCredits.layer.pipe(Layer.provide(CreditsLive)),
)))
