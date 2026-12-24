import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Badge } from "./Badge.ts"
import { dateTimeFormat } from "./domain/Format.ts"
import { type Release, type Releases, type ReleaseSchedule, releaseOfIssue, releasesIn, releaseStatus, scheduleOf, scheduleTone, stageCounts, stageOf } from "./domain/Release.ts"
import { countLabel, type CountNoun, labels, localeOf } from "./Locale.ts"
import { releasePipelineLabels } from "./locale/en/releasePipeline.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"

export {
	changeReleases, datesProblem, defaultReleaseStages, isDay, Release, ReleaseChange, ReleaseNotes, ReleasePipeline as ReleasePipelineSchema, Releases, type ReleaseSchedule,
	ReleaseStage, releaseLabel, releaseOfIssue, releasesIn, releaseStatus, scheduleOf, scheduleTone, stageCounts, stageOf,
} from "./domain/Release.ts"

const { t } = labels(releasePipelineLabels)

// Release Pipeline: one pipeline's stages with how many releases sit in each, then its releases,
// open ones first by target day, each with its stage, where it stands against its days and how many
// items ship in it. Ships In is the chip a record shows for the release it goes out in. The rules
// are src/domain/Release.ts; the app keeps the releases and runs `changeReleases`.
//
//   ReleasePipeline(h, { data, pipeline: "ios", today, href: (id) => `/releases/${id}` })
//   ShipsIn(h, { data, item: "TASK-12", today, href: (id) => `/releases/${id}` })

export interface ReleasePipelineOptions<M> {
	readonly data: Releases
	/** the pipeline's id */
	readonly pipeline: string
	/** `YYYY-MM-DD`: what "due soon" and "overdue" are measured from */
	readonly today: string
	/** the pipeline's name by default */
	readonly heading?: string | undefined
	/** the heading's level, 2 by default */
	readonly headingLevel?: 2 | 3 | 4 | undefined
	/** what a release gathers, counted per row; "item" by default */
	readonly unit?: CountNoun | undefined
	/** a release's page, so its name is a link */
	readonly href?: ((id: string) => string) | undefined
	/** without `href`, a release's name is a button that sends this */
	readonly onOpen?: ((id: string) => M) | undefined
}

const narrow = "@container (max-width: 559px)"
const styles = stylex.create({
	section: { display: "grid", gap: space.sm, minWidth: 0, containerType: "inline-size", inlineSize: "100%" },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	stages: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	stage: {
		display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: 24, paddingInline: space.sm,
		borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		fontSize: font.xs, color: color.muted, whiteSpace: "nowrap",
	},
	stageCount: { color: color.fg, fontWeight: weight.medium, fontVariantNumeric: "tabular-nums" },
	list: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", margin: 0, padding: 0, listStyle: "none", borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line },
	row: {
		position: "relative", display: "grid", alignItems: "center", gap: space.md,
		gridTemplateColumns: { default: "minmax(0, 1fr) 110px max-content 90px 80px", [narrow]: "minmax(0, 1fr) auto" },
		minHeight: `calc(${density.row} + 12px)`, paddingInline: space.md, paddingBlock: space.sm,
		borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	// a shipped or canceled release says so in quieter words, not by fading: faded text loses its contrast
	closed: { color: color.muted },
	name: { display: "grid", gap: space.xxs, minWidth: 0 },
	open: {
		justifySelf: "start", maxWidth: "100%", margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", cursor: "pointer", textAlign: "start",
		color: color.fg, fontFamily: "inherit", fontWeight: weight.medium, fontSize: font.sm, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		outline: "none", "::after": { content: '""', position: "absolute", inset: 0 }, ":focus-visible::after": { outline: `${stroke.focus} solid ${color.focusRing}`, outlineOffset: `calc(-1 * ${stroke.focusGap})`, borderRadius: corner.control },
	},
	meta: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	folded: { display: { default: "none", [narrow]: "inline" } },
	cell: { fontSize: font.sm, color: color.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontVariantNumeric: "tabular-nums", display: { default: "block", [narrow]: "none" } },
	badge: { justifySelf: { default: "start", [narrow]: "end" } },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
	ships: { margin: 0, display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	shipsName: {
		color: color.fg, fontWeight: weight.medium, textUnderlineOffset: 3, padding: 0, borderWidth: 0, backgroundColor: "transparent", fontFamily: "inherit", fontSize: "inherit", cursor: "pointer",
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
	},
})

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

/** Where a release stands, in the reader's language. */
export const scheduleText = (from: object, schedule: ReleaseSchedule) => t(from, scheduleKeys[schedule])

/** A `YYYY-MM-DD` day as "Mar 4" in the reader's language. */
export const dayText = (day: string, locale: string | undefined) =>
	dateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`))

const name = <M>(h: Html.H<M>, release: Release, style: Style, href: ((id: string) => string) | undefined, onOpen: ((id: string) => M) | undefined) =>
	href !== undefined ? h.a.attrs({ href: href(release.id), dir: "auto", ...sx(style) }).children(release.name)
	: onOpen !== undefined ? h.button.attrs({ type: "button", dir: "auto", ...sx(style) }).on("click", onOpen(release.id)).children(release.name)
	: h.span.attrs({ dir: "auto", ...sx(style) }).children(release.name)

export const ReleasePipeline = <M>(h: Html.H<M>, options: ReleasePipelineOptions<M>) => {
	const { data, today } = options
	const pipeline = data.pipelines.find((p) => p.id === options.pipeline)
	const headingId = h.id("release-pipeline")
	const tag = options.headingLevel === 3 ? h.h3 : options.headingLevel === 4 ? h.h4 : h.h2
	const locale = localeOf(h, undefined)
	const unit = options.unit ?? "item"
	const releases = releasesIn(data, options.pipeline)
	const row = (r: Release) => {
		const schedule = scheduleOf(data, r, today)
		const stage = stageOf(data, r)?.name ?? ""
		const count = countLabel(h, r.issues.length, unit)
		const closed = releaseStatus(data, r) !== "open"
		return h.li.key(r.id).attrs(sx(styles.row)).children(
			h.span.attrs(sx(styles.name)).children(
				name(h, r, [styles.open, closed && styles.closed], options.href, options.onOpen),
				// on a narrow column the stage and count fold into this line
				h.span.attrs(sx(styles.meta)).children(
					r.version,
					h.span.attrs(sx(styles.folded)).children([r.version === "" ? "" : " · ", [stage, count].filter((s) => s !== "").join(" · ")].join("")),
				),
			),
			h.span.attrs(sx(styles.cell)).children(stage),
			h.span.attrs(sx(styles.badge)).children(Badge(h, { tone: scheduleTone[schedule], size: "sm", dot: true }).children(scheduleText(h, schedule))),
			h.span.attrs(sx(styles.cell)).children(r.targetDate === "" ? t(h, "releasePipeline.noTarget") : dayText(r.targetDate, locale)),
			h.span.attrs(sx(styles.cell)).children(count),
		)
	}
	return h.section.attrs({ "aria-labelledby": headingId, ...sx(styles.section) }).children(
		tag.attrs({ id: headingId, dir: "auto", ...sx(styles.title) }).children(options.heading ?? pipeline?.name ?? ""),
		h.ol.attrs({ "aria-label": t(h, "releasePipeline.stages"), ...sx(styles.stages) }).children(...stageCounts(data, options.pipeline).map(({ stage, count }) =>
			h.li.key(stage.id).attrs({ "data-kind": stage.kind, ...sx(styles.stage) }).children(stage.name, h.span.attrs(sx(styles.stageCount)).children(String(count))))),
		releases.length === 0
			? h.p.attrs(sx(styles.empty)).children(t(h, "releasePipeline.empty"))
			: h.ul.attrs({ "aria-labelledby": headingId, ...sx(styles.list) }).children(...releases.map(row)),
	)
}

export interface ShipsInOptions<M> {
	readonly data: Releases
	/** the record's id, as a release's `issues` lists it */
	readonly item: string
	/** `YYYY-MM-DD` */
	readonly today: string
	readonly href?: ((id: string) => string) | undefined
	readonly onOpen?: ((id: string) => M) | undefined
}

/** The release a record ships in: its name, stage and where it stands. Nothing when it isn't in one. */
export const ShipsIn = <M>(h: Html.H<M>, options: ShipsInOptions<M>) => {
	const release = releaseOfIssue(options.data, options.item)
	if (release === undefined) return null
	const schedule = scheduleOf(options.data, release, options.today)
	return h.p.attrs({ "data-ships-in": "", ...sx(styles.ships) }).children(
		t(h, "releasePipeline.shipsIn"),
		name(h, release, styles.shipsName, options.href, options.onOpen),
		stageOf(options.data, release)?.name ?? "",
		Badge(h, { tone: scheduleTone[schedule], size: "sm", dot: true }).children(scheduleText(h, schedule)),
	)
}
