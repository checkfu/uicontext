import { Subscription } from "effect/ui"
import { Clock, Context, Effect, Stream } from "effect"
import { formatRelative, formatTime, readerTimeZone } from "../../domain/Time.ts"

// Time in a template stays pure: `update` and `view` read `model.now`, never the system clock. The
// sample world runs on one clock: it reads `sampleNow` when the page loads and moves with real time
// from there. Services read it from `sampleClock`, and the `clock` subscription sends it to the root
// at once and then every 15 seconds, so relative times ("2 min ago") move on their own. So a weekday
// written into the sample data always matches its date, and a due time reads the same on every page.
// Both follow `ClockOffset`, so a host that provides 0 moves pages and services to real time.

/**
 * When the sample data was written, and the moment the sample clock starts from. A root starts its
 * `now` here; the `clock` subscription sends the real reading at once.
 */
export const sampleNow = "2026-11-30T13:45:00.000Z"

// how far the sample clock is from the real one
const offset = Date.parse(sampleNow) - Date.now()

/**
 * How far a template's clock runs from the real one, in milliseconds: the sample's offset by default.
 * A host that serves a template real data provides 0, so its pages, services and ticks read real time.
 */
export const ClockOffset: Context.Reference<number> = Context.Reference<number>("templates/ClockOffset", { defaultValue: () => offset })

/**
 * The sample time from the Effect clock, so services read the same time as the page and tests can
 * still move time with a test clock.
 */
export const sampleClock: Effect.Effect<number> = Effect.flatMap(ClockOffset, (by) => Effect.map(Clock.currentTimeMillis, (ms) => ms + by))

/** The person's time zone, read once as the page loads: times show as they'd read them. */
export const timeZone: string = readerTimeZone()

const units: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000]]

/** "2 minutes ago", "in 3 hours", "Nov 20": how far `iso` is from `now`; the date follows `locale`. */
export const since = (iso: string, now: string, locale = "en-US"): string => {
	const ms = Date.parse(iso) - Date.parse(now)
	// after a week a date reads better than a count of days
	if (Math.abs(ms) >= 7 * 86_400_000) return formatTime(iso, { locale, timeZone }, { month: "short", day: "numeric" })
	for (const [unit, size] of units) if (Math.abs(ms) >= size) return formatRelative(Math.round(ms / size), unit, "en")
	return "just now"
}

/** Sends the template's time, as an ISO string, at once and then every 15 seconds. */
export const clock = <M>(ticked: (now: string) => M) =>
	Subscription.make("template-clock", null, () =>
		Stream.tick("15 seconds").pipe(Stream.mapEffect(() => Effect.map(sampleClock, (ms) => ticked(new Date(ms).toISOString())))),
	)

/**
 * Ticks that move collaborators' cursors, every `every`. Someone who asks for less motion sees the
 * cursors stay where they are.
 */
export const presenceTicks = (every: Parameters<typeof Stream.tick>[0]): Stream.Stream<void> =>
	Stream.suspend(() => (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true ? Stream.empty : Stream.tick(every)))
