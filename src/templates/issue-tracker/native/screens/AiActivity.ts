import * as Native from "@effect/ui-native/Native"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Button } from "../../../../native/Button.ts"
import { Menu } from "../../../../native/Menu.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { SettingsSection } from "../../../../native/Settings.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { AiActivityLogic, AiActivityMessage, featureOptions, fieldWord } from "../../ai-activity.ts"
import { byline, filterRuns, openChanges, stageWord } from "../../domain/AiActivity.ts"

// The AI activity log on a phone, its own Settings tab. What it does is in ../../ai-activity.ts, shared with the browser.

const styles = themed((t) => ({
	notice: { ...t.type.body, color: t.color.success },
	danger: { color: t.color.danger },
	filters: { gap: t.space.sm },
	block: { gap: t.space.xs, padding: t.space.md },
	title: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm, paddingTop: t.space.xs },
	change: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, paddingVertical: t.space.xs },
	what: { flex: 1, minWidth: 0, gap: 2 },
	issue: { ...t.type.body, color: t.color.fg },
	stage: { ...t.type.meta, color: t.color.muted },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.md },
	run: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

const showOptions = [{ value: "all", label: "All" }, { value: "open", label: "Open" }, { value: "reverted", label: "Put back" }] as const
const when = (at: string) => formatTime(at, {}, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

export const AiActivityLog = Native.component(AiActivityLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const activity = AsyncResult.getOrElse(h.queries.activity, () => ({ runs: [], held: [] }))
		const waiting = activity.held.filter((x) => x.stage === "waiting")
		const runs = filterRuns(activity.runs, model.feature, model.show)
		const busy = model.busy !== null
		return h.view.prop("testID", "ai-activity").children(
			model.notice !== null && h.text.key("notice").style({ ...s.notice, ...(model.notice.tone === "danger" ? s.danger : {}) })
				.prop("role", model.notice.tone === "danger" ? "alert" : "none").children(model.notice.text),
			waiting.length > 0 && SettingsSection(h, {
				title: "Waiting for a person",
				description: "Writes that change many issues at once wait here until someone approves them.",
				card: "flush",
				children: h.view.children(waiting.map((x, i) => h.view.key(x.id).style(s.block).prop("testID", `held-${x.id}`).children(
					h.text.style(s.title).children(x.summary),
					h.text.style(s.meta).children(`${x.why} · ${x.client} for ${x.asker}`),
					h.text.style(s.meta).prop("numberOfLines", 2).children(x.issues.join(", ")),
					h.view.style(s.actions).children(
						Button(h, { label: "Approve", size: "sm", tone: "primary", disabled: busy, busy: model.busy === x.id, onPress: AiActivityMessage.PressedAnswer({ id: x.id, approve: true }), testID: `approve-${x.id}` }),
						Button(h, { label: "Decline", size: "sm", emphasis: "outline", disabled: busy, onPress: AiActivityMessage.PressedAnswer({ id: x.id, approve: false }) }),
					),
					i < waiting.length - 1 && RowSeparator(h, { inset: theme.space.md }),
				))),
			}),
			SettingsSection(h, {
				title: "What the AI changed",
				aside: Menu(h, {
					key: "ai-feature",
					props: {
						label: featureOptions.find((o) => o.value === model.feature)?.label ?? "Every feature",
						entries: [{ _tag: "Radio", group: "feature", value: model.feature, options: featureOptions.map(({ value, label }) => ({ value, label })) }],
						emphasis: "ghost", size: "sm",
					},
					onEmit: only({ RequestedPickRadio: ({ value }) => AiActivityMessage.PickedFeature({ value }) }),
				}),
				card: "flush",
				children: h.view.children(
					h.view.key("show").style({ ...s.block, borderBottomWidth: theme.stroke.hairline, borderColor: theme.color.line }).children(
						SegmentedControl(h, { key: "ai-show", label: "Show", value: model.show, fullWidth: true, options: showOptions, onChange: (value) => AiActivityMessage.PickedShow({ value }) }),
					),
					runs.length === 0
						? h.text.key("empty").style(s.empty).children(!AsyncResult.isSuccess(h.queries.activity) ? "Loading…" : activity.runs.length === 0 ? "The AI hasn’t changed anything yet." : "Nothing matches.")
						: h.view.key("runs").children(runs.map((run, i) => {
							const open = openChanges(run)
							return h.view.key(run.id).prop("testID", `run-${run.id}`).style(i === 0 ? {} : s.run).children(
								h.view.style(s.block).children(
									h.text.style(s.title).children(run.summary),
									h.text.style(s.meta).children(`${byline(run)} · ${when(run.at)}`),
									h.view.style(s.actions).children(
										Button(h, { label: "👍", size: "sm", emphasis: run.rating === "up" ? "soft" : "ghost", onPress: AiActivityMessage.PressedRate({ run: run.id, rating: run.rating === "up" ? null : "up" }), testID: `rate-up-${run.id}` }),
										Button(h, { label: "👎", size: "sm", emphasis: run.rating === "down" ? "soft" : "ghost", onPress: AiActivityMessage.PressedRate({ run: run.id, rating: run.rating === "down" ? null : "down" }) }),
										open > 1 && Button(h, { label: `Revert all ${open}`, size: "sm", emphasis: "outline", disabled: busy, busy: model.busy === run.id, onPress: AiActivityMessage.PressedRevert({ run: run.id, change: null }) }),
									),
								),
								...run.changes.map((c) => h.view.key(c.id).style(s.change).children(
									h.view.style(s.what).children(
										h.text.style(s.issue).prop("numberOfLines", 1).children(`${c.issue} ${c.title}`),
										h.text.style(s.meta).prop("numberOfLines", 2).children(`${fieldWord(c.label)}: ${c.from === "" ? "None" : c.from} → ${c.to === "" ? "None" : c.to}`),
									),
									c.stage === "applied"
										? Button(h, { label: "Revert", size: "sm", emphasis: "ghost", disabled: busy, busy: model.busy === c.id, onPress: AiActivityMessage.PressedRevert({ run: run.id, change: c.id }), testID: `revert-${c.id}` })
										: h.text.style(s.stage).children(stageWord(c.stage)),
								)),
							)
						})),
				),
			}),
		)
	},
})
