import { Context, Effect, Layer, Ref } from "effect"
import { read, roundTrip, type Unreachable } from "../../shared/sample.ts"
import { emptyCustomers } from "../domain/Customers.ts"
import { IssueRefused, me } from "../domain/Issue.ts"
import { Credits, CreditsLive } from "./Credits.ts"
import { type FeedbackTheme, type ThemeBook, type ThemeChange, themeNameProblem, type ThemeSuggestion } from "../domain/Themes.ts"
import { Issues, IssuesLive } from "./Issues.ts"

// Customer feedback themes, as a backend keeps them: the finder proposes themes over the requests no
// theme holds, and each change waits for a person. Implement `Themes` over your backend (the finder
// is a model's job there) and point `ThemesLive` at it.

export class Themes extends Context.Service<Themes, {
	/** the themes, the suggestions waiting, and the finder's last run */
	readonly book: Effect.Effect<ThemeBook, Unreachable>
	/** looks for themes in the requests no theme holds; answers how many it proposed */
	readonly find: Effect.Effect<number, IssueRefused>
	readonly change: (change: ThemeChange) => Effect.Effect<void, IssueRefused>
}>()("issue-tracker/Themes") {
	/**
	 * In memory, over the sample's requests. Its finder groups requests by what they ask about (rate
	 * limits and retries, expired cards at checkout, printing invoices) and proposes a theme where two
	 * or more agree; a request alone stays out. A request in no theme that fits a confirmed one is
	 * suggested for it.
	 */
	static readonly sample = Layer.effect(Themes, Effect.gen(function* () {
		const issues = yield* Issues
		const credits = yield* Credits
		const state = yield* Ref.make<{ readonly themes: ReadonlyArray<FeedbackTheme>; readonly declined: ReadonlyArray<string>; readonly lastRun: ThemeBook["lastRun"]; readonly n: number }>({ themes: [], declined: [], lastRun: null, n: 0 })
		const requests = issues.customers.pipe(Effect.orElseSucceed(() => emptyCustomers), Effect.map((c) => c.requests))
		const held = (themes: ReadonlyArray<FeedbackTheme>) => new Set(themes.flatMap((t) => t.requests))
		const suggestionsOf = (s: { readonly themes: ReadonlyArray<FeedbackTheme>; readonly declined: ReadonlyArray<string> }, all: ReadonlyArray<{ readonly id: string; readonly body: string }>): ReadonlyArray<ThemeSuggestion> => {
			const taken = held(s.themes)
			return all.filter((r) => !taken.has(r.id) && !s.declined.includes(r.id)).flatMap((r) => {
				const fits = s.themes.find((t) => t.stage === "confirmed" && clusterOf(t)?.match.test(r.body) === true)
				return fits === undefined ? [] : [{ request: r.id, theme: fits.id, reason: `It asks about ${clusterOf(fits)?.about ?? fits.name.toLowerCase()}.` }]
			})
		}
		// a theme renamed keeps what it was found for
		const clusterOf = (t: FeedbackTheme) => clusters.find((c) => c.id === t.id.replace(/-\d+$/u, ""))
		const theme = (id: string) => Effect.flatMap(Ref.get(state), (s) => {
			const found = s.themes.find((t) => t.id === id)
			return found === undefined ? Effect.fail(new IssueRefused({ reason: "That theme is gone." })) : Effect.succeed(found)
		})
		const set = (f: (themes: ReadonlyArray<FeedbackTheme>) => ReadonlyArray<FeedbackTheme>) => Ref.update(state, (s) => ({ ...s, themes: f(s.themes) }))
		return {
			book: read(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				return { themes: s.themes, suggestions: suggestionsOf(s, yield* requests), lastRun: s.lastRun }
			})),
			find: roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				if (s.lastRun?.finding === true) return yield* new IssueRefused({ reason: "The finder is already looking." })
				yield* credits.spend({ feature: "theme_finder", person: me.id })
				yield* Ref.update(state, (x) => ({ ...x, lastRun: { finding: true, proposed: 0 } }))
				yield* Effect.sleep("1200 millis")
				const all = yield* requests
				const now = yield* Ref.get(state)
				const free = all.filter((r) => !held(now.themes).has(r.id))
				const found = clusters.flatMap((c) => {
					const rows = free.filter((r) => c.match.test(r.body))
					const taken = now.themes.some((t) => clusterOf(t)?.id === c.id)
					return rows.length < 2 || taken ? [] : [{ id: `${c.id}-${now.n + 1}`, name: c.name, summary: c.summary, requests: rows.map((r) => r.id), stage: "proposed" as const }]
				})
				yield* Ref.update(state, (x) => ({ ...x, n: x.n + 1, themes: [...x.themes, ...found], lastRun: { finding: false, proposed: found.length } }))
				return found.length
			})),
			change: (change) => roundTrip(Effect.gen(function* () {
				switch (change._tag) {
					case "Confirm": {
						yield* theme(change.theme)
						return yield* set((all) => all.map((t) => (t.id === change.theme ? { ...t, stage: "confirmed" as const } : t)))
					}
					case "Rename": {
						yield* theme(change.theme)
						const problem = themeNameProblem(change.name, change.summary)
						if (problem !== null) return yield* new IssueRefused({ reason: problem })
						return yield* set((all) => all.map((t) => (t.id === change.theme ? { ...t, name: change.name.trim(), summary: change.summary.trim() } : t)))
					}
					case "Merge": {
						const from = yield* theme(change.theme)
						const into = yield* theme(change.into)
						if (from.id === into.id) return yield* new IssueRefused({ reason: "Pick another theme to merge into." })
						return yield* set((all) => all.filter((t) => t.id !== from.id).map((t) => (t.id === into.id ? { ...t, requests: [...t.requests, ...from.requests.filter((r) => !t.requests.includes(r))] } : t)))
					}
					case "Dismiss": {
						yield* theme(change.theme)
						return yield* set((all) => all.filter((t) => t.id !== change.theme))
					}
					case "Accept": {
						const into = yield* theme(change.theme)
						if (into.stage !== "confirmed") return yield* new IssueRefused({ reason: "Confirm the theme first." })
						return yield* set((all) => all.map((t) => (t.id === into.id ? { ...t, requests: [...t.requests.filter((r) => r !== change.request), change.request] } : t)))
					}
					case "Decline":
						return yield* Ref.update(state, (s) => ({ ...s, declined: [...s.declined, change.request] }))
				}
			})),
		}
	}))
}

/** What the sample's finder knows to look for. */
const clusters: ReadonlyArray<{ readonly id: string; readonly name: string; readonly about: string; readonly summary: string; readonly match: RegExp }> = [
	{ id: "limits", name: "Rate limits and retries", about: "limits and retrying", summary: "Integrations and apps need to know when to try again, and to retry on their own after a failure.", match: /limit|retry|back off|wait|signal|upload/iu },
	{ id: "cards", name: "Expired cards at checkout", about: "cards failing at checkout", summary: "Buyers with an expired card get stuck at checkout without being told why.", match: /card|checkout|orders?\b/iu },
	{ id: "printing", name: "Printing invoices", about: "printed invoices", summary: "Printed invoices lose their header and totals.", match: /print|invoice/iu },
]

export const ThemesLive = Themes.sample.pipe(Layer.provide(Layer.mergeAll(IssuesLive, CreditsLive)))
