import { countLabel, type LabelOwner } from "./locale/labels.ts"

// A recording's time, as TranscriptPlayer and VideoPlayer write it and say it.

/** "0:07", "12:40", "1:02:05". */
export const clock = (seconds: number): string => {
	const s = Math.max(0, Math.floor(seconds))
	const h = Math.floor(s / 3600)
	const m = Math.floor((s % 3600) / 60)
	const pad = (n: number) => String(n).padStart(2, "0")
	return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

/** Spoken form of a clock, for screen readers: "1 minute 7 seconds". */
export const spokenClock = (from: LabelOwner, seconds: number) => {
	const s = Math.max(0, Math.floor(seconds))
	const m = Math.floor(s / 60)
	return m === 0 ? countLabel(from, s, "second") : s % 60 === 0 ? countLabel(from, m, "minute") : `${countLabel(from, m, "minute")} ${countLabel(from, s % 60, "second")}`
}
