import { FileVersion } from "../domain/FileVersion.ts"
import { formatNumber } from "../domain/Format.ts"
import { labels } from "../locale/labels.ts"
import { versionHistoryLabels } from "../locale/en/versionHistory.ts"

const { t } = labels(versionHistoryLabels)

// A file's saved versions as every host lists them, newest first: named versions stand alone, and
// runs of autosaves between them fold into one line until opened. ./VersionHistory.ts draws them in
// the browser, ../native/canvas/VersionHistory.ts on a phone.

export { FileVersion }

const minute = 60_000
const dayMs = 24 * 60 * minute

/**
 * "Just now", "12 min ago", "Yesterday, 4:10 PM", then a date after a week: in the locale's words
 * and the reader's time zone, or the ones given.
 */
export const versionTime = (
	at: string,
	now: string,
	options: { readonly locale?: string | undefined; readonly timeZone?: string | undefined; readonly from?: object } = {},
) => {
	const { locale, timeZone } = options
	const from = options.from ?? {}
	const diff = Date.parse(now) - Date.parse(at)
	const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(at))
	if (diff < minute) return t(from, "versionHistory.justNow")
	if (diff < 60 * minute) return t(from, "versionHistory.minutesAgo", { count: formatNumber(Math.floor(diff / minute), locale) })
	const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso))
	if (day(at) === day(now)) return t(from, "versionHistory.todayAt", { time })
	if (day(at) === day(new Date(Date.parse(now) - dayMs).toISOString())) return t(from, "versionHistory.yesterdayAt", { time })
	if (diff < 7 * dayMs) return t(from, "versionHistory.weekdayAt", { weekday: new Intl.DateTimeFormat(locale, { weekday: "long", timeZone }).format(new Date(at)), time })
	return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric", timeZone }).format(new Date(at))
}

/** One line of the list: a version, or a run of autosaves folded under its first. */
export type VersionItem =
	| { readonly _tag: "version"; readonly v: FileVersion; readonly latest: boolean }
	| { readonly _tag: "run"; readonly first: string; readonly items: ReadonlyArray<FileVersion> }

/** The list's lines: the newest stays on its own as the current version; autosaves after it fold. */
export const versionItems = (versions: ReadonlyArray<FileVersion>): ReadonlyArray<VersionItem> => {
	const items: Array<VersionItem> = []
	let run: Array<FileVersion> = []
	const flush = () => {
		if (run.length === 1) items.push({ _tag: "version", v: run[0]!, latest: false })
		else if (run.length > 1) items.push({ _tag: "run", first: run[0]!.id, items: run })
		run = []
	}
	versions.forEach((v, i) => {
		if (v.name === null && i > 0) run.push(v)
		else { flush(); items.push({ _tag: "version", v, latest: i === 0 }) }
	})
	flush()
	return items
}

/** A version's line: its name when it has one, else the current version or an autosave. */
export const versionName = (from: object, v: FileVersion, latest: boolean) =>
	v.name ?? (latest ? t(from, "versionHistory.currentVersion") : t(from, "versionHistory.autosave"))

/** Whether `v` is the version shown: the one picked, else the newest. */
export const isShown = (versions: ReadonlyArray<FileVersion>, current: string | null, v: FileVersion) => (current ?? versions[0]?.id) === v.id
