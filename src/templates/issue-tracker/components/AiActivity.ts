import * as stylex from "@stylexjs/stylex"
import { AsyncResult } from "effect/reactivity"
import { Html } from "effect/ui/html"
import { Button } from "../../../Button.ts"
import { Select } from "../../../FormControls.ts"
import { SettingsBody, SettingsSection } from "../../../Settings.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { formatTime } from "../../../domain/Time.ts"
import { AiActivityLogic, AiActivityMessage, featureOptions, fieldWord } from "../ai-activity.ts"
import { byline, filterRuns, openChanges, showFilters, stageWord, type HeldWrite, type ShownRun } from "../domain/AiActivity.ts"

// The AI activity log in the browser's Settings. What it does is in ../ai-activity.ts, shared with the phone.

const styles = stylex.create({
	notice: { margin: 0, fontSize: font.sm, color: color.success },
	danger: { color: color.danger },
	filters: { display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: space.sm },
	filter: { inlineSize: "auto", maxInlineSize: "12rem" },
	list: { listStyle: "none", margin: 0, padding: 0 },
	held: { display: "grid", gap: space.sm, padding: space.lg, borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderColor: color.line },
	head: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm, minWidth: 0 },
	title: { flex: 1, minWidth: "12rem", margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	meta: { margin: 0, fontSize: font.xs, color: color.muted },
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexWrap: "wrap" },
	run: { borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderColor: color.line },
	runHead: { display: "grid", gap: 2, paddingInline: space.lg, paddingBlock: space.md },
	change: {
		display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) auto", "@media (max-width: 639px)": "minmax(0, 1fr)" }, alignItems: "center", gap: space.sm,
		minHeight: density.row, paddingInline: space.lg, paddingBlock: space.xs,
		borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderColor: color.line,
	},
	what: { display: "grid", gap: 2, minWidth: 0 },
	issue: { fontSize: font.sm, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	key: { fontWeight: weight.medium, color: color.muted, marginInlineEnd: space.xs },
	shift: { fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	before: { textDecoration: "line-through" },
	stage: { fontSize: font.xs, color: color.muted, paddingInline: space.sm, paddingBlock: 2, borderRadius: corner.pill, backgroundColor: color.raised, whiteSpace: "nowrap" },
	empty: { margin: 0, padding: space.lg, fontSize: font.sm, color: color.muted },
	rate: { display: "flex", alignItems: "center", gap: space.xs, fontSize: font.xs, color: color.muted },
})

const when = (at: string) => formatTime(at, {}, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

export const AiActivityLog = Html.component(AiActivityLogic).make({
	view: (h, model) => {
		const activity = AsyncResult.getOrElse(h.queries.activity, () => ({ runs: [], held: [] }))
		const waiting = activity.held.filter((x) => x.stage === "waiting")
		const runs = filterRuns(activity.runs, model.feature, model.show)
		const busy = (id: string) => model.busy === id

		const heldRow = (x: HeldWrite) => h.li.key(x.id).attrs(sx(styles.held)).children(
			h.div.attrs(sx(styles.head)).children(
				h.p.attrs(sx(styles.title)).children(x.summary),
				h.div.attrs(sx(styles.actions)).children(
					Button(h, { size: "sm", tone: "primary" }).disabled(model.busy !== null).attrs({ "aria-busy": busy(x.id) ? "true" : undefined })
						.on("click", AiActivityMessage.PressedAnswer({ id: x.id, approve: true })).children("Approve"),
					Button(h, { size: "sm", emphasis: "outline" }).disabled(model.busy !== null)
						.on("click", AiActivityMessage.PressedAnswer({ id: x.id, approve: false })).children("Decline"),
				),
			),
			h.p.attrs(sx(styles.meta)).children(`${x.why} · ${x.client} for ${x.asker} · ${when(x.at)}`),
			h.p.attrs(sx(styles.meta)).children(x.issues.join(", ")),
		)

		const runRow = (run: ShownRun) => {
			const open = openChanges(run)
			return h.li.key(run.id).attrs(sx(styles.run)).children(
				h.div.attrs(sx(styles.runHead)).children(
					h.div.attrs(sx(styles.head)).children(
						h.p.attrs(sx(styles.title)).children(run.summary),
						h.div.attrs(sx(styles.actions)).children(
							h.span.attrs({ role: "group", "aria-label": "Was this helpful?", ...sx(styles.rate) }).children(
								Button(h, { size: "sm", emphasis: run.rating === "up" ? "soft" : "ghost", iconOnly: true })
									.attrs({ "aria-label": "Helpful", "aria-pressed": run.rating === "up" ? "true" : "false" })
									.on("click", AiActivityMessage.PressedRate({ run: run.id, rating: run.rating === "up" ? null : "up" })).children("👍"),
								Button(h, { size: "sm", emphasis: run.rating === "down" ? "soft" : "ghost", iconOnly: true })
									.attrs({ "aria-label": "Not helpful", "aria-pressed": run.rating === "down" ? "true" : "false" })
									.on("click", AiActivityMessage.PressedRate({ run: run.id, rating: run.rating === "down" ? null : "down" })).children("👎"),
							),
							open > 1 && Button(h, { size: "sm", emphasis: "outline" }).disabled(model.busy !== null).attrs({ "aria-busy": busy(run.id) ? "true" : undefined })
								.on("click", AiActivityMessage.PressedRevert({ run: run.id, change: null })).children(`Revert all ${open}`),
						),
					),
					h.p.attrs(sx(styles.meta)).children(`${byline(run)} · ${when(run.at)}`),
				),
				h.ul.attrs({ "aria-label": `Changes: ${run.summary}`, ...sx(styles.list) }).children(
					...run.changes.map((c) => h.li.key(c.id).attrs(sx(styles.change)).children(
						h.div.attrs(sx(styles.what)).children(
							h.span.attrs(sx(styles.issue)).children(h.span.attrs(sx(styles.key)).children(c.issue), c.title),
							h.span.attrs(sx(styles.shift)).children(
								`${fieldWord(c.label)}: `,
								h.span.attrs(sx(styles.before)).children(c.from === "" ? "None" : c.from),
								` → ${c.to === "" ? "None" : c.to}`,
							),
						),
						c.stage === "applied"
							? Button(h, { size: "sm", emphasis: "ghost" }).disabled(model.busy !== null).attrs({ "aria-busy": busy(c.id) ? "true" : undefined, "aria-label": `Revert ${fieldWord(c.label)} on ${c.issue}` })
								.on("click", AiActivityMessage.PressedRevert({ run: run.id, change: c.id })).children("Revert")
							: h.span.attrs({ title: c.stage === "edited" ? "Someone changed this after the AI did, so it stays." : "", ...sx(styles.stage) }).children(stageWord(c.stage)),
					)),
				),
			)
		}

		return SettingsBody(h, {
			title: "AI activity",
			headingLevel: 1,
			lead: "What the AI changed, by the run that changed it. Put back a change or a whole run; a person’s later edit always stays.",
			children: [
				model.notice !== null && h.p.attrs({ role: model.notice.tone === "danger" ? "alert" : "status", ...sx(styles.notice, model.notice.tone === "danger" && styles.danger) }).children(model.notice.text),
				waiting.length > 0 && SettingsSection(h, {
					title: "Waiting for a person",
					description: "Writes that change many issues at once wait here until someone approves them.",
					card: "flush",
					children: h.ul.attrs({ "aria-label": "Waiting for a person", ...sx(styles.list) }).children(...waiting.map(heldRow)),
				}),
				SettingsSection(h, {
					title: "What the AI changed",
					aside: h.div.attrs(sx(styles.filters)).children(
						Select(h, { size: "sm", style: styles.filter }).attrs({ "aria-label": "Feature" }).value(model.feature)
							.on("change", ({ value }) => AiActivityMessage.PickedFeature({ value }))
							.children(featureOptions.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label))),
						Select(h, { size: "sm", style: styles.filter }).attrs({ "aria-label": "Show" }).value(model.show)
							.on("change", ({ value }) => AiActivityMessage.PickedShow({ value }))
							.children(showFilters.map((o) => h.option.key(o.value).attrs({ value: o.value }).children(o.label))),
					),
					card: "flush",
					children: runs.length === 0
						? h.p.attrs(sx(styles.empty)).children(!AsyncResult.isSuccess(h.queries.activity) ? "Loading…" : activity.runs.length === 0 ? "The AI hasn’t changed anything yet." : "Nothing matches these filters.")
						: h.ul.attrs({ "aria-label": "AI runs", ...sx(styles.list) }).children(...runs.map(runRow)),
				}),
			],
		})
	},
})
