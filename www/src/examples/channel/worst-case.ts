import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Channel, type ChannelMessage } from "../../../../src/Channel.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner } from "../../../../src/tokens.stylex.ts"
import { aleksandra, bot, christopher, fox, j, jo, konstantin, longUrl, ngocHan, worstNow, xiuying } from "../_shared/worst-data.ts"
import { worstChannel } from "../_shared/worst-channel.ts"

const styles = stylex.create({
	frame: {
		inlineSize: "min(100%, 44rem)",
		overflow: "hidden",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
})

// 10,000 older messages over a week, so only a window of them renders
const history: ReadonlyArray<ChannelMessage> = Array.from({ length: 10_000 }, (_, i) => {
	const minute = Math.floor((i * 7 * 24 * 60) / 10_000)
	const day = 23 + Math.floor(minute / (24 * 60))
	const inDay = minute % (24 * 60)
	return {
		id: `old${i}`,
		actor: i % 3 === 0 ? konstantin : i % 3 === 1 ? ngocHan : jo,
		at: `2026-11-${String(day).padStart(2, "0")}T${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}:00Z`,
		body: `Invoice ${10_000 + i} checked.`,
	}
})

// a mention, a send that failed, a deleted message with a thread, a private answer, Arabic, a link
// with nowhere to break, and 99+ reactions from many people
const latest: ReadonlyArray<ChannelMessage> = [
	{ id: "w-rtl", actor: konstantin, at: "2026-12-01T10:00:00Z", body: "تمت مراجعة الفاتورة رقم ١٢٨٤ وإرسالها إلى العميل." },
	{
		id: "w-mention",
		actor: xiuying,
		at: "2026-12-01T10:05:00Z",
		body: `@Aleksandra Wiśniewska-Kowalczyk 请看一下 ${longUrl}`,
		mentioned: true,
		pinned: true,
		reactions: [
			{ emoji: "🎉", count: 1284, mine: true, names: [aleksandra.name, christopher.name, xiuying.name, ngocHan.name, konstantin.name] },
			{ emoji: "👍🏽", count: 1, mine: false, names: [j.name] },
			{ emoji: "🇩🇪", count: 99, mine: false, names: [konstantin.name] },
		],
	},
	{
		id: "w-deleted",
		actor: christopher,
		at: "2026-12-01T10:20:00Z",
		body: "",
		deleted: true,
		replies: { count: 1284, participants: [aleksandra, christopher, jo, j, fox, xiuying, ngocHan, konstantin], lastAt: "2026-12-01T11:58:00Z" },
	},
	{ id: "w-private", actor: bot, at: "2026-12-01T11:00:00Z", body: "Only you can see this: 0 invoices match that filter.", ephemeral: true },
	{ id: "w-failed", actor: aleksandra, at: "2026-12-01T11:59:00Z", body: "Sending the refund list now 🙏🏽", delivery: "failed" },
]

export const ChannelWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Channel(h, {
			key: "worst",
			props: {
				label: "#customer-escalations-emea-enterprise-and-strategic-accounts",
				me: aleksandra.id,
				can: ["react", "reply", "edit", "delete", "save"],
				now: worstNow,
				timeZone: "UTC",
				maxHeight: 480,
				lastRead: "old9999",
				// everyone but one has read to the end; one name has nowhere to break
				readers: [christopher, xiuying, ngocHan, konstantin, fox, jo, j, bot].map((actor) => ({ actor, lastRead: actor === jo ? "wch3" : "w-deleted" })),
				typing: [christopher, xiuying, ngocHan, konstantin, bot],
				messages: [...history, ...worstChannel, ...latest],
			},
		}),
	)

export const example = { title: "Worst case" }
