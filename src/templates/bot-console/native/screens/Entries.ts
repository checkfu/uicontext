import { Prose } from "../../../../native/Prose.ts"
import type * as Native from "@effect/ui-native/Native"
import { formatBytes } from "../../../../domain/Upload.ts"
import { middleTruncate } from "../../../../domain/Format.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { Button } from "../../../../native/Button.ts"
import { Icon } from "../../../../native/Icon.ts"
import { PersonaAvatar } from "../../../../native/Persona.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { TurnFooter } from "../../../../native/TurnFooter.ts"
import { ProgressList } from "../../../../native/WorkRail.ts"
import { previewLinks } from "../../../../domain/MessageCard.ts"
import { ReplyLinks } from "../ReplyLinks.ts"
import { askedBefore, type Bot, type Entry, planSteps, timeZone, turnState } from "../../domain/Bot.ts"

// What a conversation says on a phone, a bot's or a group's: your messages on the end side; each reply under
// its bot's face and name, with its plan while it works, why it failed with Try again, and how the turn went;
// and what happened between them in one quiet line. Cards that wait on you are the screen's own.

const styles = themed((t) => ({
	mine: { alignSelf: "flex-end", maxWidth: "85%", backgroundColor: t.color.selected, borderRadius: t.corner.card, paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
	reply: { gap: t.space.xs },
	speaker: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	from: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	file: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	doing: { ...t.type.body, color: t.color.muted, fontStyle: "italic" },
	failed: { ...t.type.body, color: t.color.danger },
	event: { ...t.type.meta, color: t.color.faint, textAlign: "center" },
	start: { alignSelf: "flex-start" },
} as const))

export interface EntryOptions<M> {
	readonly bots: ReadonlyArray<Bot>
	/** the whole conversation, for the message a failed reply answered */
	readonly entries: ReadonlyArray<Entry>
	readonly now: string
	/** asks again with the message a failed reply answered */
	readonly retry: (text: string) => M
	/** opens a reply's report; left out, no button */
	readonly openReport?: ((bot: string, report: string) => M) | undefined
}

/** One message, reply or event; null for a card, which the screen draws itself. */
export const ConversationEntry = <M>(h: Native.H<M>, e: Entry, o: EntryOptions<M>) => {
	const s = styles(themeOf(h))
	const bot = (id: string) => o.bots.find((b) => b.id === id)
	switch (e._tag) {
		case "Person":
			return h.view.key(e.id).style(s.mine).prop("accessibilityLabel", `You: ${[e.text, ...(e.files ?? []).map((f) => f.name)].filter((x) => x !== "").join(", ")}`).children(
				e.text !== "" && h.text.style(s.body).prop("selectable", true).children(e.text),
				// cut from the middle, so a long name keeps its version, its extension and its size
				(e.files ?? []).map((f) => h.text.key(f.id).style(s.file).prop("numberOfLines", 1).children(`${middleTruncate(f.name, 28)} · ${formatBytes(f.size)}`)),
			)
		case "Reply": {
			const from = bot(e.from)
			const asked = e.failed === undefined ? undefined : askedBefore(o.entries, e.id)
			return h.view.key(e.id).style(s.reply).children(
				h.view.style(s.speaker).children(
					from !== undefined && PersonaAvatar(h, { persona: from.persona, size: "xs", state: e.status === "working" ? "working" : "idle" }),
					h.text.style(s.from).children(`${from?.name ?? "Bot"} · ${relativeTime(e.at, o.now, { timeZone, locale: "en-US" })}`),
				),
				e.text === "" && e.status === "working"
					? h.text.style(s.doing).prop("accessibilityLiveRegion", "polite").children(`${e.doing ?? "Working"}…`)
					// the bot writes Markdown: its words, lists and links read as on the web, and a link opens
					: e.text !== "" && Prose(h, { key: `${e.id}:text`, props: { text: e.text, size: "reading" } }),
				// a job of several steps shows its plan while it works
				e.status === "working" && (e.plan ?? []).length > 1 && ProgressList(h, planSteps(e), "Plan"),
				e.failed !== undefined && h.text.style(s.failed).prop("role", "alert").children(e.failed),
				asked !== undefined && h.view.style(s.start).children(Button(h, { label: "Try again", size: "sm", emphasis: "outline", testID: `retry-${e.id}`, onPress: o.retry(asked) })),
				// what the reply links to, as live cards
				e.text !== "" && e.status !== "working" && previewLinks(e.text).length > 0 && ReplyLinks(h, { key: `${e.id}:links`, props: { text: e.text } }),
				e.status !== "working" && e.model !== undefined && TurnFooter(h, {
					key: e.id,
					elapsed: e.startedAt === undefined ? 0 : Math.max(0, Date.parse(e.at) - Date.parse(e.startedAt)),
					state: turnState(e),
					model: e.fellBack === true ? `${e.model} (fallback)` : e.model,
					...(e.cost === undefined ? {} : { cost: e.cost }),
				}),
				e.report !== undefined && o.openReport !== undefined && h.view.style(s.start).children(Button(h, {
					label: "Open report", size: "sm", emphasis: "outline", icon: Icon(h, "doc", 14), onPress: o.openReport(e.from, e.report),
				})),
			)
		}
		case "Event":
			return h.view.key(e.id).children(h.text.style(s.event).children(`${e.text}${e.subject === undefined ? "" : ` ${e.subject}`}`))
		default:
			return null
	}
}
