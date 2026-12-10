import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { dateTimeFormat } from "../domain/Format.ts"
import { type Release, type Releases, type ReleaseSchedule, releaseOfIssue, releasesIn, releaseStatus, scheduleOf, scheduleTone, stageCounts, stageOf } from "../domain/Release.ts"
import { countLabel, type CountNoun, labels, localeRead } from "../locale/labels.ts"
import { releasePipelineLabels } from "../locale/en/releasePipeline.ts"
import { Badge } from "./Badge.ts"
import { RowSeparator } from "./Separator.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

const { t: say } = labels(releasePipelineLabels)

// Release Pipeline on a phone: one pipeline's stages with how many releases sit in each, then its
// releases as rows, open ones first by target day. With `onOpen` a row opens its release. Ships In
// is the row a record shows for the release it goes out in. The rules are src/domain/Release.ts.
//
//   ReleasePipeline(h, { data, pipeline: "ios", today, onOpen: (id) => Msg.Opened({ id }) })
//   ShipsIn(h, { data, item: "TASK-12", today, onOpen: (id) => Msg.Opened({ id }) })

export interface ReleasePipelineOptions<M> {
	readonly data: Releases
	readonly pipeline: string
	/** `YYYY-MM-DD` */
	readonly today: string
	/** the pipeline's name by default */
	readonly heading?: string | undefined
	/** what a release gathers, counted per row; "item" by default */
	readonly unit?: CountNoun | undefined
	/** a release's page; a phone has no links, so rows send `onOpen` */
	readonly href?: ((id: string) => string) | undefined
	readonly onOpen?: ((id: string) => M) | undefined
	readonly testID?: string | undefined
}

export interface ShipsInOptions<M> {
	readonly data: Releases
	readonly item: string
	/** `YYYY-MM-DD` */
	readonly today: string
	readonly href?: ((id: string) => string) | undefined
	readonly onOpen?: ((id: string) => M) | undefined
}

const styles = themed((t) => ({
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingHorizontal: t.space.xs },
	stages: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	stage: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: 24, paddingHorizontal: t.space.sm, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	stageName: { ...t.type.meta, color: t.color.muted },
	stageCount: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.medium, fontVariant: ["tabular-nums"] },
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.lg, paddingVertical: t.space.sm, paddingHorizontal: t.space.lg },
	closed: { opacity: 0.7 },
	text: { flex: 1, gap: t.space.xxs },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	pressed: { backgroundColor: t.color.hover },
	empty: { ...t.type.body, color: t.color.muted },
	ships: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, borderRadius: t.corner.control },
	shipsLabel: { ...t.type.meta, color: t.color.muted },
	shipsName: { ...t.type.body, color: t.color.accent, fontWeight: t.weight.medium },
} as const))

type ScheduleKey = keyof typeof releasePipelineLabels & `releasePipeline.schedule.${string}`
const scheduleKeys: Readonly<Record<ReleaseSchedule, ScheduleKey>> = {
	unscheduled: "releasePipeline.schedule.unscheduled",
	upcoming: "releasePipeline.schedule.upcoming",
	"in-window": "releasePipeline.schedule.inWindow",
	"due-soon": "releasePipeline.schedule.dueSoon",
	overdue: "releasePipeline.schedule.overdue",
	"released-on-time": "releasePipeline.schedule.releasedOnTime",
	"released-late": "releasePipeline.schedule.releasedLate",
	canceled: "releasePipeline.schedule.canceled",
}

const dayText = (day: string, locale: string | undefined) =>
	dateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`))

export const ReleasePipeline = <M>(h: Native.H<M>, options: ReleasePipelineOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { data, today, onOpen } = options
	const locale = localeRead(h)?.locale
	const unit = options.unit ?? "item"
	const releases = releasesIn(data, options.pipeline)
	const row = (r: Release) => {
		const schedule = scheduleOf(data, r, today)
		const stage = stageOf(data, r)?.name ?? ""
		const target = r.targetDate === "" ? say(h, "releasePipeline.noTarget") : say(h, "releasePipeline.target", { day: dayText(r.targetDate, locale) })
		const meta = [r.version, stage, target, countLabel(h, r.issues.length, unit)].filter((part) => part !== "").join(" · ")
		const words = say(h, scheduleKeys[schedule])
		const body = [
			h.view.style(s.text).children(
				h.text.style(s.name).prop("numberOfLines", 1).children(r.name),
				h.text.style(s.meta).prop("numberOfLines", 1).children(meta),
			),
			Badge(h, { label: words, tone: scheduleTone[schedule], size: "sm", dot: true }),
		]
		const style = { ...s.row, ...(releaseStatus(data, r) === "open" ? {} : s.closed) }
		return onOpen === undefined
			? h.view.style(style).prop("testID", `release-${r.id}`).children(...body)
			: Pressable(h, { onPress: onOpen(r.id), props: { ...pressFeedback(s.pressed) } }).style(style).prop("role", "link").prop("testID", `release-${r.id}`)
				.prop("accessibilityLabel", `${r.name}, ${meta}, ${words}`).children(...body)
	}
	return h.view.style(s.section).prop("testID", options.testID).children(
		h.text.style(s.heading).prop("role", "heading").children(options.heading ?? data.pipelines.find((p) => p.id === options.pipeline)?.name ?? ""),
		h.view.style(s.stages).prop("accessibilityLabel", say(h, "releasePipeline.stages")).children(...stageCounts(data, options.pipeline).map(({ stage, count }) =>
			h.view.key(stage.id).style(s.stage).children(h.text.style(s.stageName).children(stage.name), h.text.style(s.stageCount).children(String(count))))),
		releases.length === 0
			? h.text.style(s.empty).children(say(h, "releasePipeline.empty"))
			: h.view.style(s.list).children(...releases.map((r, i) => h.view.key(r.id).children(row(r), i < releases.length - 1 && RowSeparator(h, { inset: theme.space.lg })))),
	)
}

/** The release a record ships in: a row with its name, stage and where it stands. Nothing when it isn't in one. */
export const ShipsIn = <M>(h: Native.H<M>, options: ShipsInOptions<M>) => {
	const s = styles(themeOf(h))
	const release = releaseOfIssue(options.data, options.item)
	if (release === undefined) return null
	const schedule = scheduleOf(options.data, release, options.today)
	const stage = stageOf(options.data, release)?.name ?? ""
	const words = say(h, scheduleKeys[schedule])
	const children = [
		h.text.style(s.shipsLabel).children(say(h, "releasePipeline.shipsIn")),
		h.text.style(s.shipsName).children(release.name),
		h.text.style(s.shipsLabel).children(stage),
		Badge(h, { label: words, tone: scheduleTone[schedule], size: "sm", dot: true }),
	]
	const label = say(h, "releasePipeline.shipsInLabel", { name: release.name, stage, schedule: words })
	return options.onOpen === undefined
		? h.view.style(s.ships).prop("accessibilityLabel", label).prop("testID", `ships-in-${release.id}`).children(...children)
		: Pressable(h, { onPress: options.onOpen(release.id), props: { ...pressFeedback(s.pressed) } }).style(s.ships).prop("role", "link")
			.prop("accessibilityLabel", label).prop("testID", `ships-in-${release.id}`).children(...children)
}
