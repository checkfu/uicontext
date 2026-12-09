import { Context, Duration, Effect, Schema } from "effect"
import { addDays, type IsoDate } from "../../dates/DateMath.ts"
import { sampleClock, sampleNow } from "./clock.ts"

// What the in-memory sample services share: a little latency, so loading states and optimistic edits
// show as they will against a real backend, and the time the sample data is moved to. Tests set the
// latency to zero:
//
//   Layer.succeed(SampleLatency, 0)

// `?fixture=` in the page's URL, in development in the browser. A phone has no location, and Metro
// leaves `import.meta` unset, so the check for a location comes first. There an app launched to show
// a fixture says which with `launchWithFixture` before the services start.
let launched: string | null = null
const fixtureParam = (): string | null =>
	(typeof location !== "undefined" && import.meta.env?.DEV === true ? new URLSearchParams(location.search).get("fixture") : null) ?? launched

/**
 * On a device, where no URL can ask: the fixture the sample services start from (`worst`, `empty`,
 * `huge`, `offline`), as `?fixture=` does in the browser. Call it before the app's services start,
 * as the capture app does from its launch settings.
 */
export const launchWithFixture = (fixture: string | null): void => {
	launched = fixture
}

/**
 * Opens an app from a link such as `uicapture://team-chat?fixture=huge`: sets the fixture it names
 * and returns the first part of its path, `team-chat`. Read by hand, since React Native's
 * URLSearchParams can't `get`.
 */
export const launchFromLink = (link: string): string => {
	const [path = "", query = ""] = link.replace(/^[a-z]+:\/\//u, "").split("?")
	launchWithFixture(/(?:^|&)fixture=([^&#]+)/u.exec(query)?.[1] ?? null)
	return path.split(/[/#]/u)[0] ?? ""
}

/** Milliseconds a sample service waits before it answers: 160, or 2.5 s with `?fixture=slow` in development. */
export const SampleLatency: Context.Reference<number> = Context.Reference<number>("templates/SampleLatency", {
	defaultValue: () => (fixtureParam() === "slow" ? 2_500 : 160),
})

/** Waits the sample latency, then runs `effect`: a stand-in for a round trip to the server. */
export const roundTrip = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
	Effect.flatMap(Effect.service(SampleLatency), (ms) => (ms > 0 ? Effect.andThen(Effect.sleep(Duration.millis(ms)), effect) : effect))

/** The server didn't answer. Reads that can fail this way show it, rather than loading forever. */
export class Unreachable extends Schema.TaggedError<Unreachable>()("Unreachable", {}) {}

/**
 * In development, `?fixture=worst` (or `edge`), `?fixture=empty` or `?fixture=huge` in the page's URL (on a
 * device, `launchWithFixture`): the data a sample service starts from. `huge` is the scale check:
 * tens of thousands of records.
 */
export const sampleFixture = (): "worst" | "empty" | "huge" | undefined => {
	const fixture = fixtureParam()
	// `edge` is another name for the worst case
	return fixture === "edge" ? "worst" : fixture === "worst" || fixture === "empty" || fixture === "huge" ? fixture : undefined
}

/**
 * The query state a page hydrates. The development server renders the plain sample, since it has no
 * page URL to read `?fixture=` from, so a page asked for a fixture drops that state and loads its own
 * data. Before, it sometimes showed the plain sample instead.
 */
export const hydrationState = (state: string, search: string, dev: boolean): string =>
	dev && new URLSearchParams(search).has("fixture") ? "{}" : state

/** In development, `?fixture=huge` in the page's URL: start from the size case, for measuring long lists. */
export const sampleHuge = (): boolean => fixtureParam() === "huge"

/**
 * When true, the reads that can fail with `Unreachable` do, so tests and demos can show it. In
 * development, `?fixture=offline` in the page's URL turns it on.
 */
export const SampleOutage: Context.Reference<boolean> = Context.Reference<boolean>("templates/SampleOutage", {
	defaultValue: () => fixtureParam() === "offline",
})

/** A read over `roundTrip` that fails with `Unreachable` during a sample outage. */
export const read = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | Unreachable, R> =>
	roundTrip(Effect.flatMap(Effect.service(SampleOutage), (down): Effect.Effect<A, E | Unreachable, R> => (down ? Effect.fail(new Unreachable()) : effect)))

const DAY = 86_400_000

/**
 * Moves sample times from when the data was written (`sampleNow`) to the sample clock's time when the
 * service starts: a comment written 15 minutes before `sampleNow` reads "15 min ago", and a
 * task due two days after it is due in two days. `instant` keeps the exact distance; `day` moves a
 * calendar date (or the date of an ISO time, keeping its clock time) by whole days.
 */
export interface SampleTime {
	readonly instant: (iso: string) => string
	readonly day: (date: string) => string
}

/** The sample shift for a service that starts at `now` (milliseconds since the epoch). */
export const sampleTimeAt = (now: number): SampleTime => {
	const written = Date.parse(sampleNow)
	const days = Math.floor(now / DAY) - Math.floor(written / DAY)
	// a huge sample moves tens of thousands of times, mostly the same few thousand: each is worked out
	// once, and calendar days in whole-day steps rather than through a parsed Date
	const instants = new Map<string, string>()
	const moved = (iso: string, by: number) => new Date(Date.parse(iso) + by).toISOString()
	return {
		instant: (iso) => {
			const known = instants.get(iso)
			if (known !== undefined) return known
			const out = moved(iso, now - written)
			instants.set(iso, out)
			return out
		},
		day: (date) => (date.length === 10 ? addDays(date as IsoDate, days) : moved(date, days * DAY)),
	}
}

/** The sample shift for a service starting now, from the sample clock. */
export const sampleTime: Effect.Effect<SampleTime> = Effect.map(sampleClock, sampleTimeAt)
