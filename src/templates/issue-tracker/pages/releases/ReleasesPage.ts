import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, FrameIcon, PageBar } from "../../../../AppFrame.ts"
import { Badge } from "../../../../Badge.ts"
import { Button } from "../../../../Button.ts"
import { DatePicker } from "../../../../DatePicker.ts"
import { isIsoDate } from "../../../../dates/DateMath.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { type Release, type Releases, releaseStatus, scheduleOf, scheduleWords, stageOf } from "../../../../domain/Release.ts"
import { FormField, Input, Select } from "../../../../FormControls.ts"
import { localeOf } from "../../../../Locale.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { EmptyState } from "../../../../States.ts"
import { liveRegion, sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { releaseHref, scheduleTone } from "../../domain/Releases.ts"
import { shortDate } from "../../domain/Workspace.ts"
import { ListReleases } from "../../queries/Releases.ts"
import { ReleasesLogic, ReleasesMessage } from "../../release.ts"
import { SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeRelease } from "../../writes.ts"

// `/releases`: what ships together. Each pipeline lists its open releases first, by target day, then
// the ones that shipped or were canceled. New release opens a short form above them.

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { width: "100%", maxWidth: 960, marginInline: "auto", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start", gap: space.xl },
	form: { display: "grid", gridTemplateColumns: { default: "minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr)", [narrow]: "minmax(0, 1fr)" }, gap: space.md, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	formActions: { gridColumnStart: "1", gridColumnEnd: "-1", display: "flex", alignItems: "center", gap: space.sm, justifyContent: "flex-end" },
	problem: { gridColumnStart: "1", gridColumnEnd: "-1", margin: 0, fontSize: font.sm, color: color.danger },
	section: { display: "grid", gap: space.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	list: { listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	row: {
		position: "relative", display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) 120px 140px 90px 80px", [narrow]: "minmax(0, 1fr) auto" }, alignItems: "center", gap: space.md,
		minHeight: `calc(${density.row} + 12px)`, paddingInline: space.md, paddingBlock: space.sm,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":active": color.hover },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
	},
	name: { display: "grid", gap: space.xxs, minWidth: 0 },
	link: {
		color: color.fg, fontWeight: weight.medium, fontSize: font.sm, textDecoration: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		outline: "none", "::after": { content: '""', position: "absolute", inset: 0 }, ":focus-visible::after": { outline: `${stroke.focus} solid ${color.focusRing}`, outlineOffset: -2, borderRadius: corner.control },
	},
	meta: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	cell: { fontSize: font.sm, color: color.muted, whiteSpace: "nowrap", display: { default: "block", [narrow]: "none" } },
	closed: { opacity: 0.7 },
	folded: { display: { default: "none", [narrow]: "inline" } },
	badge: { justifySelf: { default: "start", [narrow]: "end" } },
	pipelines: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xl },
})

/** a saved day as the picker takes it: "" is none */
export const dayValue = (day: string) => (isIsoDate(day) ? day : null)

/** open first by target day (none last), then closed, newest first */
const ordered = (data: Releases, pipeline: string) => {
	const all = data.releases.filter((r) => r.pipeline === pipeline)
	const open = all.filter((r) => releaseStatus(data, r) === "open").sort((a, b) => (a.targetDate || "9999").localeCompare(b.targetDate || "9999"))
	const closed = all.filter((r) => releaseStatus(data, r) !== "open").sort((a, b) => b.closedDay.localeCompare(a.closedDay))
	return [...open, ...closed]
}

const ReleasesPageNoDeps = Html.component(ReleasesLogic).make({
	view: (h, model) => {
		const { now } = h.props
		const today = now.slice(0, 10)
		const locale = localeOf(h, undefined) ?? "en-US"
		const data = AsyncResult.getOrElse(h.queries.releases, () => ({ pipelines: [], releases: [] }))
		const draft = model.draft
		const row = (r: Release) => {
			const schedule = scheduleOf(data, r, today)
			return h.li.key(r.id).attrs(sx(styles.row, releaseStatus(data, r) !== "open" && styles.closed)).children(
				h.span.attrs(sx(styles.name)).children(
					h.a.attrs({ href: releaseHref(r.id), ...sx(styles.link) }).children(r.name),
					// on a narrow page the columns fold into this line
					h.span.attrs(sx(styles.meta)).children(
						r.version,
						h.span.attrs(sx(styles.folded)).children([r.version === "" ? "" : " · ", [stageOf(data, r)?.name, formatCount(r.issues.length, "issue")].filter(Boolean).join(" · ")].join("")),
					),
				),
				h.span.attrs(sx(styles.cell)).children(stageOf(data, r)?.name ?? ""),
				h.span.attrs(sx(styles.badge)).children(Badge(h, { tone: scheduleTone[schedule], size: "sm", dot: true }).children(scheduleWords[schedule])),
				h.span.attrs(sx(styles.cell)).children(r.targetDate === "" ? "No target" : shortDate(r.targetDate, now, locale)),
				h.span.attrs(sx(styles.cell)).children(formatCount(r.issues.length, "issue")),
			)
		}
		const day = (field: "start" | "target", label: string) => FormField(h, { id: `new-release-${field}`, label }, (attrs) => DatePicker(h, {
			key: `new-${field}`,
			props: { label, hideLabel: true, id: attrs.id, today, locale, value: dayValue(field === "start" ? draft.startDate : draft.targetDate) },
			onEmit: { RequestedChange: ({ value }) => ReleasesMessage.PickedDay({ field, value }) },
		}))
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, {
				sidebarId: SIDEBAR, trail: [{ label: "Releases" }],
				actions: [Button(h, { tone: "primary", size: "sm" }).attrs({ type: "button", "aria-expanded": model.creating ? "true" : "false" }).on("click", ReleasesMessage.PressedNew({ open: !model.creating })).children(FrameIcon(h, "plus"), "New release")],
			}),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				model.creating && h.form.attrs({ "aria-label": "New release", novalidate: "", ...sx(styles.form) }).on("submit", ReleasesMessage.PressedCreate(), { preventDefault: true }).children(
					FormField(h, { id: "new-release-name", label: "Name", required: true }, (attrs) => Input(h).attrs({ ...attrs, placeholder: "Web 2.6", autocomplete: "off", autofocus: "" }).value(draft.name).on("input", ({ value }) => ReleasesMessage.EditedName({ text: value }))),
					FormField(h, { id: "new-release-version", label: "Version", optional: true }, (attrs) => Input(h).attrs({ ...attrs, placeholder: "2.6.0", autocomplete: "off" }).value(draft.version).on("input", ({ value }) => ReleasesMessage.EditedVersion({ text: value }))),
					FormField(h, { id: "new-release-pipeline", label: "Pipeline" }, (attrs) => Select(h).attrs(attrs).on("change", ({ value }) => ReleasesMessage.PickedPipeline({ pipeline: value })).children(
						...data.pipelines.map((p) => h.option.key(p.id).attrs({ value: p.id, selected: (draft.pipeline ?? data.pipelines[0]?.id) === p.id ? "" : undefined }).children(p.name)),
					)),
					day("start", "Start"),
					day("target", "Target"),
					h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(model.problem),
					h.div.attrs(sx(styles.formActions)).children(
						Button(h, { emphasis: "ghost", size: "sm" }).attrs({ type: "button" }).on("click", ReleasesMessage.PressedNew({ open: false })).children("Cancel"),
						Button(h, { tone: "primary", size: "sm", type: "submit" }).attrs({ "aria-disabled": model.busy ? "true" : undefined }).children(model.busy ? "Creating…" : "Create release"),
					),
				),
				QueryView(h, h.queries.releases, {
					label: "Loading releases",
					loading: () => SkeletonList(h, { label: "Loading releases", shape: "rows", count: 4 }),
					isEmpty: () => data.releases.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No releases yet", hint: "A release gathers the issues that ship together, with its days and notes." }),
					copy: { Unreachable: "Couldn’t load the releases." },
					retry: ReleasesMessage.PressedRetry(),
					ready: () => h.div.attrs(sx(styles.pipelines)).children(...data.pipelines.map((p) =>
						h.section.key(p.id).attrs({ "aria-labelledby": `pipeline-${p.id}`, ...sx(styles.section) }).children(
							h.h2.attrs({ id: `pipeline-${p.id}`, ...sx(styles.heading) }).children(p.name),
							h.ul.attrs({ "aria-label": p.name, ...sx(styles.list) }).children(...ordered(data, p.id).map(row)),
						))),
				}),
			)),
		)
	},
})

export const ReleasesPage = ReleasesPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListReleases.layer, ChangeRelease.layer).pipe(Layer.provide(IssuesLive))))
