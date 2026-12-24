import { type SlaClock, slaLeft, slaSpan, slaStage, type SlaStage } from "./domain/Sla.ts"
import { labels, type LabelOwner } from "./locale/labels.ts"
import { slaLabels } from "./locale/en/sla.ts"

const { t } = labels(slaLabels)

// SLA Badge's words, on any host. The browser draws them in ./SlaBadge.ts, a phone in ./native/SlaBadge.ts.

/** The clock in words: "Due in 3h 05m", "Overdue by 12m", "Met with 2h to spare", "Missed by 1d 2h". */
export const slaSentence = (from: LabelOwner, clock: SlaClock, now: string, stage: SlaStage = slaStage(clock, now)) => {
	const time = slaSpan(slaLeft(clock, now))
	switch (stage) {
		case "met": return t(from, "sla.metEarly", { time })
		case "missed": return t(from, "sla.missedBy", { time })
		case "breached": return t(from, "sla.overdueBy", { time })
		default: return t(from, "sla.dueIn", { time })
	}
}

/** The badge's own text: the time left, "−12m" once breached, "Met" or "Missed". */
export const slaShort = (from: LabelOwner, clock: SlaClock, now: string, stage: SlaStage = slaStage(clock, now)) =>
	stage === "met" ? t(from, "sla.met") : stage === "missed" ? t(from, "sla.missed") : `${stage === "breached" ? "−" : ""}${slaSpan(slaLeft(clock, now))}`
