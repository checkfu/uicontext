import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Badge } from "../../../Badge.ts"
import { browserClipboardLayer } from "../../../BrowserClipboard.ts"
import { Button } from "../../../Button.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import { since } from "../../shared/clock.ts"
import { IssueAutomationsLogic, IssueAutomationsMessage } from "../loops.ts"
import { ChangeLoop, ListIssueLoops } from "../queries/Loops.ts"
import { IssueTrackerRoute } from "../routes.ts"
import { LoopsLive } from "../services/Loops.ts"

// The issue page's Automations section in the browser: its git branch to copy, the loops that ran on
// it (a failed run can run again) and the ones watching it. The behavior is ../loops.ts.

const styles = stylex.create({
	section: { display: "grid", gap: space.sm, paddingTop: space.lg },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	copied: { margin: 0, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	list: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	run: { display: "grid", gap: 2, fontSize: font.sm },
	runHead: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	name: { fontWeight: weight.medium, color: color.fg },
	meta: { color: color.muted, fontSize: font.sm },
	note: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	refused: { margin: 0, color: color.danger, fontSize: font.sm },
	link: { color: color.muted, fontSize: font.sm, textUnderlineOffset: 3 },
})

const loopsHref = IssueTrackerRoute.print(IssueTrackerRoute.Loops())

const IssueAutomationsNoDeps = Html.component(IssueAutomationsLogic).make({
	view: (h, model) => {
		const issue = h.props.issue
		const headingId = `issue-${issue}-automations`
		const data = AsyncResult.getOrElse(h.queries.loops, () => null)
		const outcome = model.outcome
		return h.section.attrs({ "aria-labelledby": headingId, "data-automations": "", ...sx(styles.section) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs({ id: headingId, ...sx(styles.heading) }).children("Automations"),
				Button(h, { size: "sm", emphasis: "ghost" }).on("click", IssueAutomationsMessage.PressedCopy()).children("Copy branch name"),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.copied) }).children(model.copied === null ? null : model.copied.copied ? `Copied ${model.copied.name}` : model.copied.name),
			data !== null && data.runs.length > 0 && h.ul.attrs({ "aria-label": "Loop runs on this issue", ...sx(styles.list) }).children(
				...data.runs.map(({ run, name }) => {
					const request = `retry:${run.id}`
					return h.li.key(run.id).attrs(sx(styles.run)).children(
						h.div.attrs(sx(styles.runHead)).children(
							h.span.attrs(sx(styles.name)).children(name),
							run.status === "failed" && Badge(h, { tone: "danger", size: "sm" }).children("Failed"),
							h.span.attrs(sx(styles.meta)).children(since(run.at, h.props.now)),
							run.status === "failed" && Button(h, { size: "sm", emphasis: "ghost" })
								.attrs({ "aria-busy": outcome?._tag === "Pending" && outcome.request === request ? "true" : undefined })
								.on("click", IssueAutomationsMessage.PressedRetry({ run: run.id }))
								.children("Run again"),
						),
						h.p.attrs(sx(styles.note)).children(run.note),
						outcome?._tag === "Refused" && outcome.request === request && h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(outcome.reason),
					)
				}),
			),
			data !== null && data.watching.length > 0 && h.p.attrs(sx(styles.note)).children(
				`${data.watching.map((w) => w.name).join(", ")} ${data.watching.length === 1 ? "watches" : "watch"} issues like this. `,
				h.a.attrs({ href: loopsHref, ...sx(styles.link) }).children("Loops"),
			),
		)
	},
})

export const IssueAutomations = IssueAutomationsNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(ListIssueLoops.layer, ChangeLoop.layer).pipe(Layer.provide(LoopsLive)),
	browserClipboardLayer,
)))
