import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { Outcome } from "../../../domain/Outcome.ts"
import { formatTime } from "../../../domain/Time.ts"
import { Approval } from "../../../Approval.ts"
import { Ask } from "../../../Ask.ts"
import { AttachmentCards } from "../../../MessageCards.ts"
import { Bubble, BubbleGroup, ThreadEvent, TimeDivider } from "../../../Messaging.ts"
import { PersonaAvatar } from "../../../Persona.ts"
import { Prose } from "../../../Prose.ts"
import { Thinking } from "../../../Stream.ts"
import { TurnFooter } from "../../../TurnFooter.ts"
import { ProgressList } from "../../../WorkRail.ts"
import { buttonStyle } from "../../../Button.ts"
import { SAVE_RULE } from "../review.ts"
import { sx, liveRegion } from "../../../Sx.ts"
import { color, font, leading, space, weight } from "../../../tokens.stylex.ts"
import { FrameIcon } from "../../../AppFrame.ts"
import { askedBefore, cardFields, CONVERSATION_PAGE, expiresProp, newestFrom, planSteps, type Bot, type Entry, questionProps, type Report, timeZone, turnState, waitsOnPerson } from "../domain/Bot.ts"
import { botHref, reportHref, routineHref } from "../routes.ts"
import { ReportCard } from "./Report.ts"
import { tint } from "./tint.ts"
import { localeOf } from "../../../Locale.ts"
import { EnterNew } from "../../../EnterNew.ts"
import { previewLinks } from "../../../domain/MessageCard.ts"
import { ReplyLinks } from "./ReplyLinks.ts"

// A conversation with one bot or several, drawn like messaging a coworker: your messages in ink on
// the end side, each bot's in a wash of its own color on the start side, under its face and name
// when more than one bot talks. Reports arrive as cards you can open or follow up on, and a
// follow-up shows the report it answers. Quiet lines say what happened ("Handed to Wren"), and cards
// with outside impact wait on you. While a bot works, its face moves and one line says what it's on.

const styles = stylex.create({
	rule: { display: "flex", alignItems: "center", margin: 0, marginBlockStart: space.xs },
	ruleNote: { fontSize: font.sm, color: color.muted },
	list: { display: "flex", flexDirection: "column", gap: space.lg, margin: 0, padding: 0, listStyle: "none",
		width: "100%", maxWidth: 760, marginInline: "auto", boxSizing: "border-box",
		paddingTop: space.xl, paddingBottom: space.lg, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	item: { display: "flex", flexDirection: "column", minWidth: 0 },
	speaker: { display: "flex", alignItems: "center", gap: space.sm, marginBottom: space.xs, color: color.muted, fontSize: font.xs, fontWeight: weight.semibold, textDecoration: "none" },
	speakerName: { color: color.fg },
	// stretched, so a bubble's 75% is of the thread, not of a box that shrank to the bubble
	stack: { display: "flex", flexDirection: "column", alignItems: "flex-start", alignSelf: "stretch", gap: space.sm },
	working: { display: "flex", alignItems: "center", gap: space.md, minHeight: 32 },
	stopped: { margin: 0, color: color.faint, fontSize: font.sm },
	card: { width: "min(100%, 30rem)" },
	prose: { fontSize: font.prose, lineHeight: leading.body, overflowWrap: "break-word" },
	quote: { display: "flex", alignItems: "center", gap: space.xs, alignSelf: "flex-end", maxWidth: "75%", marginBottom: space.xs, color: color.muted, fontSize: font.xs,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" },
	quoteText: { overflow: "hidden", textOverflow: "ellipsis" },
	failed: { margin: 0, maxWidth: "75%", color: color.danger, fontSize: font.sm, overflowWrap: "break-word" },
	plan: { maxWidth: "min(100%, 30rem)" },
	mineStack: { display: "flex", flexDirection: "column", alignSelf: "stretch", alignItems: "flex-end" },
})

const hour = 60 * 60 * 1000

/** "Today, 8:41 AM", "Yesterday, 6:02 PM", "Tuesday, 9:00 AM", "Nov 12, 9:00 AM". */
export const dividerLabel = (at: string, now: string, locale = "en-US") => {
	const format = { timeZone, locale }
	// en-US on purpose: Date.parse reads it back
	const day = (iso: string) => formatTime(iso, { timeZone, locale: "en-US" }, { year: "numeric", month: "numeric", day: "numeric" })
	const time = formatTime(at, format, { timeStyle: "short" })
	const days = Math.round((Date.parse(day(now)) - Date.parse(day(at))) / (24 * hour))
	const when = days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? formatTime(at, format, { weekday: "long" }) : formatTime(at, format, { month: "short", day: "numeric" })
	return `${when}, ${time}`
}

type Reply = Extract<Entry, { _tag: "Reply" }>
export type Block =
	| { readonly _tag: "Divider"; readonly key: string; readonly at: string }
	| { readonly _tag: "Mine"; readonly key: string; readonly entries: ReadonlyArray<Extract<Entry, { _tag: "Person" }>> }
	| { readonly _tag: "Theirs"; readonly key: string; readonly from: string; readonly entries: ReadonlyArray<Reply> }
	| { readonly _tag: "Event"; readonly key: string; readonly entry: Extract<Entry, { _tag: "Event" }> }
	| { readonly _tag: "Action"; readonly key: string; readonly entry: Extract<Entry, { _tag: "Action" }> }
	| { readonly _tag: "Question"; readonly key: string; readonly entry: Extract<Entry, { _tag: "Question" }> }

/** Entries as blocks: a run from one speaker becomes one group, with a divider after an hour's quiet. */
export const blocksOf = (entries: ReadonlyArray<Entry>): ReadonlyArray<Block> => {
	const blocks: Array<Block> = []
	let last: number | undefined
	for (const entry of entries) {
		const at = Date.parse(entry.at)
		if (last === undefined || at - last > hour) blocks.push({ _tag: "Divider", key: `d-${entry.id}`, at: entry.at })
		last = at
		const prev = blocks.at(-1)
		if (entry._tag === "Person") {
			if (prev?._tag === "Mine" && entry.about === undefined) blocks[blocks.length - 1] = { ...prev, entries: [...prev.entries, entry] }
			else blocks.push({ _tag: "Mine", key: entry.id, entries: [entry] })
		} else if (entry._tag === "Reply") {
			if (prev?._tag === "Theirs" && prev.from === entry.from) blocks[blocks.length - 1] = { ...prev, entries: [...prev.entries, entry] }
			else blocks.push({ _tag: "Theirs", key: entry.id, from: entry.from, entries: [entry] })
		} else if (entry._tag === "Event") blocks.push({ _tag: "Event", key: entry.id, entry })
		else if (entry._tag === "Question") blocks.push({ _tag: "Question", key: entry.id, entry })
		else blocks.push({ _tag: "Action", key: entry.id, entry })
	}
	return blocks
}

/** The element id of an entry in the conversation, so the view can open on it. */
export const entryDomId = (entry: string) => `bot-entry-${entry}`

export { CONVERSATION_PAGE }

/**
 * Where the drawn messages start: the newest page and the `pages` older ones the reader scrolled back
 * through, reaching back to just before the first unread one (its element id). A history of
 * thousands draws a page at a time.
 */
export const drawnFrom = (entries: ReadonlyArray<Entry>, pages: number, unread: string | undefined): number => {
	const newest = newestFrom(entries.length, pages)
	const at = unread === undefined ? -1 : entries.findIndex((e) => entryDomId(e.id) === unread)
	return at === -1 ? newest : Math.min(newest, Math.max(0, at - 10))
}

/**
 * The blocks drawn from the entry `from` on. Blocks are grouped over the whole history first, so a
 * page drawn above leaves the blocks below, and their keys, as they were: the reader keeps their place.
 */
export const drawnBlocks = (entries: ReadonlyArray<Entry>, from: string | undefined): ReadonlyArray<Block> => {
	const all = blocksOf(entries)
	const first = from === undefined ? 0 : all.findIndex((b) => (b._tag === "Mine" || b._tag === "Theirs" ? b.entries.some((e) => e.id === from) : b._tag !== "Divider" && b.entry.id === from))
	// a divider just before the first message drawn goes with it
	const start = first <= 0 ? 0 : all[first - 1]?._tag === "Divider" ? first - 1 : first
	return all.slice(start)
}

export const Conversation = <M>(h: Html.H<M>, options: {
	readonly label: string
	readonly entries: ReadonlyArray<Entry>
	readonly bots: ReadonlyArray<Bot>
	readonly reports: ReadonlyArray<Report>
	readonly now: string
	/** several bots talk here: show each one's face and name */
	readonly group: boolean
	readonly answer?: (entry: string, choice: string) => M
	readonly followUp?: (report: string) => M
	/** the answer in flight or refused, by card */
	readonly outcomes: Readonly<Record<string, Outcome>>
	/** ⌘↵ in the composer answers Yes when one card waits: that card shows its keys without focus */
	readonly confirmFromComposer?: boolean
	/** a failed turn's Try again: the message it answered, sent once more */
	readonly retry?: (text: string) => M
	/**
	 * Draw from the message with this id on, for a long history drawn a page at a time. Messages are
	 * grouped over the whole history first, so a page drawn above leaves the groups below as they were.
	 */
	readonly from?: string | undefined
}) => {
	const botOf = (id: string) => options.bots.find((b) => b.id === id)
	const reportOf = (id: string | undefined) => (id === undefined ? undefined : options.reports.find((r) => r.id === id))
	const names = options.bots.map((b) => b.name)
	const lone = options.confirmFromComposer === true && options.entries.filter(waitsOnPerson).length === 1
	return h.ol.attrs({ "aria-label": options.label, ...sx(styles.list) }).onMount(EnterNew({ key: options.label })).children(drawnBlocks(options.entries, options.from).map((block) => {
		switch (block._tag) {
			case "Divider":
				return h.li.key(block.key).attrs({ "data-anchor": "", ...sx(styles.item) }).children(TimeDivider(h, dividerLabel(block.at, options.now, localeOf(h, undefined) ?? "en-US"), block.at))
			case "Mine": {
				const about = reportOf(block.entries[0]?.about)
				return h.li.key(block.key).attrs({ id: entryDomId(block.key), "data-anchor": "", ...sx(styles.item, styles.mineStack) }).children(
					about !== undefined && h.a.attrs({ href: reportHref(about.bot, about.id), ...sx(styles.quote) }).children(
						FrameIcon(h, "back", 12),
						h.span.attrs(sx(styles.quoteText)).children(`Re: ${about.title}`),
					),
					BubbleGroup(h, {
						mine: true,
						children: block.entries.flatMap((entry) => [
							entry.text.trim() !== "" && Bubble(h, { mine: true, text: entry.text, mentions: names }).key(entry.id),
							(entry.files ?? []).length > 0 && h.div.key(`${entry.id}-files`).children(AttachmentCards(h, entry.files ?? [])),
						]),
					}),
				)
			}
			case "Theirs": {
				const bot = botOf(block.from)
				const bubble = bot === undefined ? undefined : tint[bot.persona.color]
				return h.li.key(block.key).attrs(sx(styles.item)).children(
					options.group && bot !== undefined && h.a.attrs({ href: botHref(bot.id), ...sx(styles.speaker) }).children(
						PersonaAvatar(h, { persona: bot.persona, size: "xs" }),
						h.span.attrs(sx(styles.speakerName)).children(bot.name),
						bot.role,
					),
					BubbleGroup(h, {
						children: block.entries.map((entry) => {
							const report = reportOf(entry.report)
							return h.div.key(entry.id).attrs({ id: entryDomId(entry.id), "data-anchor": "", ...sx(styles.stack) }).children(
								entry.text !== ""
									? Bubble(h, { style: bubble, children: [Prose(h, entry.text, { style: styles.prose })] })
									: entry.status === "stopped" && h.p.attrs(sx(styles.stopped)).children("Stopped."),
								h.div.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.working) }).children(entry.text === "" && entry.status === "working" ? [
									bot !== undefined && PersonaAvatar(h, { persona: bot.persona, size: "sm", state: "working" }),
									Thinking(h, `${bot?.name ?? "Bot"} · ${entry.doing ?? "Thinking"}…`),
								] : null),
								// a job of several steps shows its plan while it works, ticking off what's done
								entry.status === "working" && (entry.plan ?? []).length > 1 && h.div.attrs(sx(styles.plan)).children(ProgressList(h, planSteps(entry), "Plan")),
								entry.text !== "" && entry.status === "stopped" && h.p.attrs(sx(styles.stopped)).children("Stopped."),
								entry.failed !== undefined && h.p.attrs({ role: "alert", ...sx(styles.failed) }).children(entry.failed),
								entry.failed !== undefined && options.retry !== undefined && askedBefore(options.entries, entry.id) !== undefined
									&& h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
										.on("click", options.retry(askedBefore(options.entries, entry.id) ?? ""))
										.children("Try again"),
								// how the turn went: how long, on what model, what it cost
								entry.status !== "working" && entry.model !== undefined && TurnFooter(h, {
									key: entry.id,
									elapsed: entry.startedAt === undefined ? 0 : Math.max(0, Date.parse(entry.at) - Date.parse(entry.startedAt)),
									state: turnState(entry),
									model: entry.fellBack === true ? `${entry.model} (fallback)` : entry.model,
									...(entry.cost === undefined ? {} : { cost: entry.cost }),
									...(entry.text === "" ? {} : { copy: entry.text }),
								}),
								// what the reply links to, as live cards
								entry.text !== "" && entry.status !== "working" && previewLinks(entry.text).length > 0 && ReplyLinks(h, { key: `${entry.id}:links`, props: { text: entry.text } }),
								report !== undefined && bot !== undefined && ReportCard(h, { report, bot: botOf(report.bot) ?? bot, now: options.now, ...(options.followUp === undefined ? {} : { onFollowUp: options.followUp(report.id) }) }),
							)
						}),
					}),
				)
			}
			case "Event": {
				const { entry } = block
				// a routine opens in its bot's panel: the bot this conversation is with
				const routineBot = entry.routine === undefined ? undefined : entry.bot ?? firstBot(options.entries)
				const href = entry.routine !== undefined && routineBot !== undefined
					? routineHref(routineBot, entry.routine)
					: entry.bot !== undefined ? botHref(entry.bot) : undefined
				return h.li.key(block.key).attrs({ id: entryDomId(entry.id), "data-anchor": "", ...sx(styles.item) }).children(ThreadEvent(h, {
					text: entry.text, icon: entry.icon,
					...(entry.subject === undefined ? {} : { subject: entry.subject }),
					...(href === undefined ? {} : { href }),
				}))
			}
			case "Question": {
				const { entry } = block
				const bot = botOf(entry.from)
				return h.li.key(block.key).attrs({ id: entryDomId(entry.id), "data-anchor": "", ...sx(styles.item, styles.card) }).children(Ask(h, {
					key: entry.id,
					props: {
						...questionProps(entry, bot),
						can: options.answer === undefined ? [] : ["answer"], outcome: options.outcomes[entry.id] ?? null,
					},
					onEmit: { RequestedAnswer: ({ value }) => options.answer?.(entry.id, value) },
				}))
			}
			case "Action": {
				const { entry } = block
				const bot = botOf(entry.from)
				return h.li.key(block.key).attrs({ id: entryDomId(entry.id), "data-anchor": "", ...sx(styles.item, styles.card) }).children(Approval(h, {
					key: entry.id,
					props: {
						id: entry.id, title: entry.title, fields: cardFields(entry), digest: entry.id, choices: entry.choices,
						...(entry.warnings === undefined ? {} : { warnings: entry.warnings }),
						...expiresProp(entry, options.now),
						actor: { id: entry.from, name: bot?.name ?? "Bot", kind: "agent" },
						...(entry.tool === undefined ? {} : { tool: entry.tool }),
						// several waiting: keycaps show on the one with focus, where the keys work
						listed: !lone,
						can: options.answer === undefined ? [] : ["answer"], state: entry.state, timeZone, locale: localeOf(h, undefined) ?? "en-US", outcome: options.outcomes[entry.id] ?? null,
					},
					onEmit: { RequestedPick: ({ choice }) => options.answer?.(entry.id, choice) },
				}),
				// after an approval: let the same action run on its own next time
				entry.rule === "offer" && options.answer !== undefined && h.div.key("rule").attrs(sx(styles.rule)).children(
					h.button.attrs({ type: "button", "aria-disabled": options.outcomes[entry.id]?._tag === "Pending" ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", options.answer(entry.id, SAVE_RULE)).children("Always allow next time"),
				),
				h.p.key("rule").attrs({ role: "status", ...sx(liveRegion.quiet, styles.rule, styles.ruleNote) }).children(entry.rule === "saved" ? "Saved to your Auto Review rules." : null),
				)
			}
		}
	}))
}

/** The bot a direct conversation is with: whoever replied first. */
const firstBot = (entries: ReadonlyArray<Entry>) => entries.find((e): e is Reply => e._tag === "Reply")?.from
