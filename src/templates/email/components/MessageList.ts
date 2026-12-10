import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../../Avatar.ts"
import { sx } from "../../../Sx.ts"
import { tint } from "../../../tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { displayName, firstName, isMe, type Label, type ThreadSummary } from "../domain/Mail.ts"
import { laterTime, listTime } from "./format.ts"
import { linkMarker, rowMarker } from "./mail.stylex.ts"
import { LabelChip, MailIcon, type MailIconName } from "./parts.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { Spoken } from "../../../Spoken.ts"
import { localeOf } from "../../../Locale.ts"

/** A row's link, the element that takes focus, by thread id. */
export const MailRow = Html.ref("Mail.row", "a")

// The rows of a mailbox: who wrote, the subject and the start of the newest message, when, and
// what's attached, starred or labeled. Unread rows are heavier. One row is the cursor (j/k move it)
// and is the list's one Tab stop. A row's quick actions show under the pointer; on touch, rows
// swipe instead (see SwipeRows).

const touch = "@media (hover: none) and (pointer: coarse)"
const styles = stylex.create({
	// a day's rows sit under a filled band, as the tracker groups its rows; no lines between rows
	group: { position: "sticky", top: 0, zIndex: 2, display: "flex", alignItems: "center", minHeight: density.row, boxSizing: "border-box", marginBlock: space.xxs, marginInline: space.sm, paddingInline: space.md,
		borderRadius: corner.control, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, backgroundColor: color.raised },
	row: { position: "relative", overflow: "hidden", marginInline: space.sm, borderRadius: corner.control, contentVisibility: "auto", containIntrinsicBlockSize: "auto 88px" },
	// what shows under a row as it's swiped: snooze on the start side, archive on the end
	// a pixel inside the row and rounded with it, so its color never shows at the corners of a resting row
	under: { position: "absolute", inset: space.px, borderRadius: corner.control, overflow: "hidden", display: "grid", gridTemplateColumns: "1fr 1fr", color: color.accentFg, fontSize: font.sm, fontWeight: weight.semibold },
	underSnooze: { display: "flex", alignItems: "center", gap: space.sm, paddingInlineStart: space.xl, backgroundColor: color.caution },
	underArchive: { display: "flex", alignItems: "center", justifyContent: "end", gap: space.sm, paddingInlineEnd: space.xl, backgroundColor: color.success },
	face: { position: "relative", display: "grid", gridTemplateColumns: "36px minmax(0, 1fr) 32px", columnGap: space.md, alignItems: "start",
		paddingBlock: space.md, paddingInlineStart: space.md, paddingInlineEnd: space.xs, borderRadius: corner.control,
		// the band arrives at once and lingers as it leaves
		backgroundColor: { default: color.panel, ":active": color.pressed, ["@media (hover: hover) and (pointer: fine)"]: { default: color.panel, ":hover": color.hover, ":active": color.pressed } },
		touchAction: "pan-y", outline: { default: "none", [stylex.when.descendant(":focus-visible", linkMarker)]: `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color", transitionDuration: { default: motion.hover, ["@media (hover: hover) and (pointer: fine)"]: { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease },
	cursor: { boxShadow: `inset 2px 0 0 ${color.fg}` },
	current: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	// ticked rows wear the accent wash, a touch stronger under the pointer; over the panel, so a swipe's color stays under
	picked: { backgroundColor: { default: `color-mix(in srgb, ${color.accent} 8%, ${color.panel})`, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.accent} 14%, ${color.panel})` } } },
	lead: { position: "relative", zIndex: 1, display: "grid", placeItems: "center", width: 36, height: 36 },
	avatar: { gridRow: "1", gridColumn: "1", opacity: { default: 1, [stylex.when.ancestor(":hover", rowMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": 0 } }, transitionProperty: "opacity", transitionDuration: motion.fast },
	avatarHidden: { opacity: 0 },
	check: { gridRow: "1", gridColumn: "1", display: "grid", placeItems: "center", width: 36, height: 36, padding: 0, borderWidth: 0, borderRadius: corner.control, backgroundColor: "transparent", cursor: "pointer",
		opacity: { default: 0, ":focus-visible": 1, [stylex.when.ancestor(":hover", rowMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, transitionProperty: "opacity", transitionDuration: motion.fast },
	checkShown: { opacity: 1 },
	box: { display: "grid", placeItems: "center", width: 16, height: 16, borderRadius: corner.tag, boxShadow: `inset 0 0 0 1.5px ${color.controlLine}`, backgroundColor: color.panel, color: color.panel },
	boxOn: { backgroundColor: color.fg, boxShadow: "none" },
	link: { display: "grid", gap: space.xxs, minWidth: 0, color: color.fg, textDecoration: "none", borderRadius: corner.control,
		outline: "none",
		// the whole row is the link's target
		"::after": { content: "''", position: "absolute", inset: 0 } },
	top: { display: "flex", alignItems: "baseline", gap: space.sm, minWidth: 0 },
	who: { display: "flex", alignItems: "baseline", gap: space.xs, flexGrow: 1, minWidth: 0 },
	from: { minWidth: 0, fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	strong: { color: color.fg, fontWeight: `calc(${weight.semibold} + 50)` },
	countBadge: { flexShrink: 0, fontSize: font.meta, color: color.faint, fontVariantNumeric: "tabular-nums" },
	meta: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, color: color.faint },
	time: { fontSize: font.meta, color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	timeUnread: { color: color.fg, fontWeight: weight.semibold },
	subject: { fontSize: font.sm, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	subjectUnread: { fontWeight: `calc(${weight.semibold} + 50)` },
	snippet: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, fontSize: font.sm, color: color.muted },
	snippetText: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chips: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, maxWidth: "45%" },
	dot: { position: "absolute", insetInlineStart: 5, top: 26, width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.info },
	snoozed: { display: "inline-flex", alignItems: "center", gap: space.xs, fontSize: font.xs, color: color.caution, whiteSpace: "nowrap" },
	star: { position: "relative", zIndex: 1, display: "grid", placeItems: "center", width: 32, height: 32, marginTop: 4, padding: 0, borderWidth: 0, borderRadius: corner.control, backgroundColor: "transparent",
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, cursor: "pointer", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		opacity: { default: 0, ":focus-visible": 1, [stylex.when.ancestor(":hover", rowMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, [touch]: 1 },
		transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "opacity, transform, color", transitionDuration: motion.fast },
	starOn: { opacity: 1, color: { default: color.caution, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.caution } } },
	// over the first line only, so a press on the subject or the snippet still opens the row; a
	// narrow list keeps the row's text instead
	actions: { position: "absolute", zIndex: 1, insetInlineEnd: 40, top: space.xs, display: { default: "flex", [touch]: "none", "@container mail-list (max-width: 380px)": "none" }, gap: space.xxs, padding: space.xxs, borderRadius: corner.control,
		backgroundColor: color.panel, boxShadow: `0 0 0 ${stroke.hairline} ${color.line}`,
		opacity: { default: 0, ":focus-within": 1, [stylex.when.ancestor(":hover", rowMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 } },
		// only the buttons take presses: a press between them opens the row, as anywhere else on it
		pointerEvents: "none",
		transitionProperty: "opacity", transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
	action: { pointerEvents: { default: "none", [stylex.when.ancestor(":hover", rowMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": "auto" } }, display: "grid", placeItems: "center", width: density.control, height: density.chip, padding: 0, borderWidth: 0, borderRadius: corner.control, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, cursor: "pointer", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast },
	mark: { backgroundColor: tint.cautionStrong, color: "inherit", borderRadius: corner.tag },
})

export interface RowGroup {
	readonly key: string
	readonly label: string | null
	readonly rows: ReadonlyArray<ThreadSummary>
}

export interface MessageRowsOptions<M> {
	readonly groups: ReadonlyArray<RowGroup>
	readonly label: string
	readonly now: string
	readonly labels: ReadonlyMap<string, Label>
	readonly cursor: string | null
	readonly open: string | null
	readonly selected: ReadonlyArray<string>
	/** the box the rows are shown in: label chips for it are left off, and the quick actions fit it */
	readonly box: string
	/** words to mark in the subject and snippet */
	readonly marks: ReadonlyArray<string>
	readonly href: (id: string) => string
	readonly onFocus: (id: string) => M
	readonly onSelect: (id: string, on: boolean, range: boolean) => M
	readonly onStar: (id: string, on: boolean) => M
	readonly onAction: (id: string, action: "archive" | "delete" | "read" | "unread" | "snooze" | "inbox") => M
}

/** The list the rows go in: put them in a `ul` with this style, and its accessible name. */
export const listStyle = stylex.create({ list: { margin: 0, padding: 0, listStyle: "none" } })

/** "Jonah, me, Elif": the senders, shortest first names when there are several. */
export const sendersText = (t: ThreadSummary) => {
	if (t.senders.length === 0) return "(no sender)"
	if (t.senders.length === 1) return displayName(t.senders[0]!)
	const names = t.senders.map(firstName)
	return names.length > 3 ? `${names[0]} … ${names.slice(-2).join(", ")}` : names.join(", ")
}

/** The text with the searched words marked. */
const highlight = <M>(h: Html.H<M>, text: string, marks: ReadonlyArray<string>) => {
	if (marks.length === 0) return text
	const pattern = new RegExp(`(${marks.map((w) => w.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("|")})`, "giu")
	return h.span.children(text.split(pattern).map((part, i) => (i % 2 === 1 ? h.mark.key(`${i}`).attrs(sx(styles.mark)).children(part) : h.span.key(`${i}`).children(part))))
}

/** The row's sentence for screen readers. */
const rowLabel = (t: ThreadSummary, now: string, locale: string) => [
	t.unread ? "Unread" : null,
	sendersText(t),
	t.count > 1 ? `${t.count} messages` : null,
	t.subject.trim() === "" ? "(no subject)" : t.subject,
	t.snippet,
	listTime(t.at, now, locale),
	t.attachments ? "has attachments" : null,
	t.starred ? "starred" : null,
].filter((x) => x !== null).join(", ")

export const MessageRows = <M>(h: Html.H<M>, options: MessageRowsOptions<M>) => {
	const { now, labels, cursor, open, selected, box, marks } = options
	const selecting = selected.length > 0
	const first = options.groups.find((g) => g.rows.length > 0)?.rows[0]?.id
	const tabStop = cursor !== null && options.groups.some((g) => g.rows.some((r) => r.id === cursor)) ? cursor : open ?? first
	const away = box === "trash" || box === "spam"
	const actionButton = (id: string, action: Parameters<MessageRowsOptions<M>["onAction"]>[1], icon: MailIconName, label: string) =>
		h.button.attrs({ type: "button", tabindex: "-1", "aria-label": label, title: label, ...sx(styles.action) }).on("click", options.onAction(id, action)).children(MailIcon(h, icon, 15))
	const row = (t: ThreadSummary) => {
		const isOn = selected.includes(t.id)
		const chips = t.labels.filter((id) => `label:${id}` !== box).map((id) => labels.get(id)).filter((l): l is Label => l !== undefined)
		const snoozed = t.snoozedUntil !== null && t.snoozedUntil > now
		// the face is whoever wrote last; your own reply shows who it went to
		const face = isMe(t.last.from) ? t.last.to[0] ?? t.last.from : t.last.from
		return h.li.key(t.id).attrs({ "data-swipe-row": t.id, ...sx(styles.row) }).children(
			h.div.attrs({ "aria-hidden": "true", ...sx(styles.under) }).children(
				h.span.attrs(sx(styles.underSnooze)).children(MailIcon(h, "snooze", 18), "Snooze"),
				h.span.attrs(sx(styles.underArchive)).children("Archive", MailIcon(h, "archive", 18)),
			),
			h.div.attrs({ "data-swipe-face": "", ...sx(styles.face, rowMarker, t.id === cursor && open === null && styles.cursor, t.id === open && styles.current, isOn && styles.picked) }).children(
				t.unread && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot) }),
				h.span.attrs(sx(styles.lead)).children(
					h.span.attrs(sx(styles.avatar, selecting && styles.avatarHidden)).children(Avatar(h, { id: face.email || t.id, name: face.name || face.email || "?", size: "md", decorative: true })),
					h.button.attrs({ type: "button", role: "checkbox", tabindex: "-1", "aria-checked": `${isOn}`, "aria-label": `Select ${t.subject || "conversation"}`, ...sx(styles.check, selecting && styles.checkShown) })
						.on("click", ({ shift }) => options.onSelect(t.id, !isOn, shift))
						.children(h.span.attrs(sx(styles.box, isOn && styles.boxOn)).children(isOn && MailIcon(h, "check", 12))),
				),
				h.a.ref(MailRow.at(t.id)).attrs({
					href: options.href(t.id), "data-row": t.id, tabindex: t.id === tabStop ? "0" : "-1", "aria-current": t.id === open ? "true" : undefined,
					...sx(styles.link, linkMarker),
				}).on("focus", options.onFocus(t.id)).children(...Spoken(h, rowLabel(t, now, localeOf(h, undefined) ?? "en-US"),
					h.span.attrs(sx(styles.top)).children(
						h.span.attrs(sx(styles.who)).children(
							h.span.attrs(sx(styles.from, t.unread && styles.strong)).children(highlight(h, sendersText(t), marks)),
							t.count > 1 && h.span.attrs(sx(styles.countBadge)).children(formatNumber(t.count)),
						),
						h.span.attrs(sx(styles.meta)).children(
							t.attachments && MailIcon(h, "clip", 13),
							snoozed
								? h.span.attrs(sx(styles.snoozed)).children(MailIcon(h, "snooze", 12), laterTime(t.snoozedUntil!, now, localeOf(h, undefined) ?? "en-US"))
								: h.time.attrs({ datetime: t.at, ...sx(styles.time, t.unread && styles.timeUnread) }).children(listTime(t.at, now, localeOf(h, undefined) ?? "en-US")),
						),
					),
					h.span.attrs(sx(styles.subject, t.unread && styles.subjectUnread)).children(highlight(h, t.subject.trim() === "" ? "(no subject)" : t.subject, marks)),
					h.span.attrs(sx(styles.snippet)).children(
						h.span.attrs(sx(styles.snippetText)).children(highlight(h, t.snippet === "" ? "No text" : t.snippet, marks)),
						chips.length > 0 && h.span.attrs({ "aria-label": `Labels: ${chips.map((l) => l.name).join(", ")}`, ...sx(styles.chips) }).children(
							LabelChip(h, chips[0]!),
							chips.length > 1 && h.span.attrs(sx(styles.countBadge)).children(`+${chips.length - 1}`)),
					),
				)),
				h.button.attrs({ type: "button", tabindex: "-1", "aria-pressed": `${t.starred}`, "aria-label": t.starred ? "Remove star" : "Star", ...sx(styles.star, t.starred && styles.starOn) })
					.on("click", options.onStar(t.id, !t.starred)).children(MailIcon(h, "star", 16, t.starred)),
				h.div.attrs({ "aria-hidden": "true", ...sx(styles.actions) }).children(
					away ? actionButton(t.id, "inbox", "inbox", box === "spam" ? "Not spam" : "Move to Inbox") : actionButton(t.id, "archive", "archive", "Archive"),
					box !== "trash" && actionButton(t.id, "delete", "trash", "Delete"),
					t.unread ? actionButton(t.id, "read", "read", "Mark as read") : actionButton(t.id, "unread", "unread", "Mark as unread"),
					!away && actionButton(t.id, "snooze", "snooze", "Snooze"),
				),
			),
		)
	}
	// one flat list of keyed rows, each group's heading before its rows
	return options.groups.flatMap((g) => g.rows.length === 0 ? [] : [
		...(g.label === null ? [] : [h.li.key(`group-${g.key}`).attrs(sx(styles.group)).children(g.label)]),
		...g.rows.map(row),
	])
}
