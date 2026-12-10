import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { Outcome } from "../../../domain/Outcome.ts"
import { Approval } from "../../../Approval.ts"
import { DeliverableCard } from "../../../Deliverable.ts"
import { Bubble } from "../../../Messaging.ts"
import { PermissionRequest } from "../../../PermissionSheet.ts"
import { RunSummary } from "../../../RunSummary.ts"
import { Thinking } from "../../../Stream.ts"
import { sx, liveRegion } from "../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, family, stroke } from "../../../tokens.stylex.ts"
import { timeZone } from "../../shared/clock.ts"
import { FrameIcon } from "../../../AppFrame.ts"
import { type App, agentName, type Entry, type Task, type TaskDetail } from "../domain/Work.ts"
import { scheduledHref } from "../routes.ts"
import { localeOf } from "../../../Locale.ts"
import { EnterNew } from "../../../EnterNew.ts"

// One task's conversation: your request, the job said back, each stretch of work folded into
// "Worked for 2m 30s", the file it made, its "Done —" reply, and anything waiting on you: an app it
// wants to use, or an action with outside impact. The plan itself lives in the rail.

const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	list: { display: "flex", flexDirection: "column", gap: space.xl, margin: 0, padding: 0, listStyle: "none", width: "100%", maxWidth: 720, marginInline: "auto",
		boxSizing: "border-box", paddingTop: space.xxl, paddingBottom: space.xl, paddingInline: { default: space.xxl, "@container (max-width: 639px)": space.lg } },
	mine: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: space.xs },
	command: { color: color.faint, fontSize: font.xs, fontFamily: family.mono },
	text: { margin: 0, fontSize: font.prose, lineHeight: leading.prose, overflowWrap: "break-word", maxWidth: "65ch" },
	plan: { color: color.fg },
	working: { display: "flex", alignItems: "center", gap: space.sm, minHeight: density.chip },
	event: {
		display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: density.menuRow, paddingInline: space.sm, marginInline: `calc(-1 * ${space.sm})`, borderRadius: corner.control,
		color: color.muted, fontSize: font.sm, textDecoration: "none",
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
	},
	eventIcon: { display: "grid", flexShrink: 0, color: color.faint },
	eventText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	eventTitle: { color: color.fg },
	eventWhen: { flexShrink: 0, marginInlineStart: "auto", color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
})

export interface TranscriptOptions<M> {
	readonly task: Task
	readonly detail: TaskDetail
	readonly apps: ReadonlyArray<App>
	/** the file open in the viewer */
	readonly viewing: string | null
	/** runs the person opened or folded, by entry id; the rest show open while they work */
	readonly runs: Readonly<Record<string, boolean>>
	readonly onRun: (entry: string, open: boolean) => M
	readonly onOpenFile: (deliverable: string) => M
	readonly onDownload: (deliverable: string) => M
	readonly onAnswer: (entry: string, choice: string) => M
	readonly onGrant: (entry: string, allow: boolean) => M
	/** answers on their way, by entry id */
	readonly outcomes: Readonly<Record<string, Outcome>>
}

/** The element id of a transcript entry, so the view can open on it. */
export const entryDomId = (entry: string) => `work-entry-${entry}`

export const Transcript = <M>(h: Html.H<M>, options: TranscriptOptions<M>) => {
	const { detail, apps } = options
	const actor = { id: "work", name: agentName, kind: "agent" as const }
	const last = detail.entries.at(-1)
	const reading = last?._tag === "Person" && (options.task.state === "planning" || detail.running)
	const lastRun = detail.entries.findLast((e) => e._tag === "Run")
	// each entry is a row the conversation's view opens on, found by its id
	const item = (id: string) => h.li.key(id).attrs({ id: entryDomId(id), "data-anchor": "" })
	const row = (entry: Entry) => {
		switch (entry._tag) {
			case "Person":
				return item(entry.id).attrs(sx(styles.mine)).children(
					entry.command !== undefined && h.span.attrs(sx(styles.command)).children(`/${entry.command}`),
					Bubble(h, { mine: true, tone: "tint", text: entry.text }),
				)
			case "Plan":
				return item(entry.id).children(h.p.attrs(sx(styles.text, styles.plan)).children(entry.text))
			case "Run": {
				const open = options.runs[entry.id] ?? entry.running
				return item(entry.id).children(RunSummary(h, {
					seconds: entry.seconds, running: entry.running, receipts: entry.receipts, open,
					...(entry.current === undefined ? {} : { current: entry.current }),
					onOpenChange: (now) => options.onRun(entry.id, now),
				}))
			}
			case "Reply":
				return item(entry.id).children(h.p.attrs(sx(styles.text)).children(entry.text))
			case "Output": {
				const file = detail.deliverables.find((d) => d.id === entry.deliverable)
				return file === undefined ? null : item(entry.id).children(DeliverableCard(h, {
					name: file.name, content: file.content, open: options.viewing === file.id, generating: file.generating === true, locale: localeOf(h, undefined) ?? "en-US",
					onOpen: options.onOpenFile(file.id), onDownload: options.onDownload(file.id),
				}))
			}
			case "Permission": {
				const requested = entry.apps.flatMap((id) => {
					const app = apps.find((a) => a.id === id)
					return app === undefined ? [] : [{ id, name: app.name, mark: app.mark, scope: app.scope, ...(app.warning === undefined ? {} : { warning: app.warning }) }]
				})
				return item(entry.id).children(PermissionRequest(h, {
					agent: agentName, apps: requested, state: entry.state, answering: options.outcomes[entry.id]?._tag === "Pending",
					note: "You'll be asked again next task. Change this for good in Permissions.",
					onAllow: options.onGrant(entry.id, true), onDeny: options.onGrant(entry.id, false),
				}))
			}
			case "Ask":
				return item(entry.id).children(Approval(h, {
					key: entry.id,
					props: {
						id: entry.id, title: entry.title, fields: entry.fields, digest: entry.id, actor, choices: entry.choices,
						...(entry.tool === undefined ? {} : { tool: entry.tool }),
						can: ["answer"], state: entry.state, timeZone, locale: localeOf(h, undefined) ?? "en-US", outcome: options.outcomes[entry.id] ?? null,
					},
					onEmit: { RequestedPick: ({ choice }) => options.onAnswer(entry.id, choice) },
				}))
			case "Scheduled":
				return item(entry.id).children(h.a.attrs({ href: scheduledHref(), ...sx(styles.event) }).children(
					h.span.attrs(sx(styles.eventIcon)).children(FrameIcon(h, "clock", 16)),
					h.span.attrs(sx(styles.eventText)).children("Created scheduled task: ", h.span.attrs(sx(styles.eventTitle)).children(entry.title)),
					h.span.attrs(sx(styles.eventWhen)).children(entry.sentence),
				))
		}
	}
	return h.ol.attrs({ "aria-label": options.task.title, ...sx(styles.list) }).onMount(EnterNew({ key: options.task.id })).children(
		detail.entries.map(row),
		h.li.key("reading").attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.working) }).children((reading && lastRun === undefined) ? Thinking(h, "Reading your request…") : null),
	)
}
