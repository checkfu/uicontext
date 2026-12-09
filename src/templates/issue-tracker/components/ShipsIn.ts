import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../Badge.ts"
import { releaseOfIssue, scheduleOf, scheduleWords, stageOf } from "../../../domain/Release.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import { releaseHref, scheduleTone } from "../domain/Releases.ts"
import { ListReleases } from "../queries/Releases.ts"
import { ShipsInLogic } from "../release.ts"
import { IssuesLive } from "../services/Issues.ts"

// The release an issue ships in, on its page: a link to it, its stage and whether it's on time.
// Nothing shows when it isn't in one.

const styles = stylex.create({
	root: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	link: { color: color.fg, fontWeight: weight.medium, textDecoration: "none", textUnderlineOffset: 3, ":hover": { textDecoration: { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
})

const ShipsInNoDeps = Html.component(ShipsInLogic).make({
	view: (h) => {
		const data = AsyncResult.getOrElse(h.queries.releases, () => undefined)
		const release = data === undefined ? undefined : releaseOfIssue(data, h.props.issue)
		if (data === undefined || release === undefined) return h.span.attrs({ hidden: "" })
		const schedule = scheduleOf(data, release, h.props.now.slice(0, 10))
		return h.p.attrs({ "data-ships-in": "", ...sx(styles.root) }).children(
			"Ships in",
			h.a.attrs({ href: releaseHref(release.id), ...sx(styles.link) }).children(release.name),
			stageOf(data, release)?.name ?? "",
			Badge(h, { tone: scheduleTone[schedule], size: "sm", dot: true }).children(scheduleWords[schedule]),
		)
	},
})

export const ShipsIn = ShipsInNoDeps.pipe(Component.provide(ListReleases.layer.pipe(Layer.provide(IssuesLive))))
