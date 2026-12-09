import { Schema } from "effect"
import { Query } from "effect/ui"
import type { Customers } from "./Customers.ts"

// Customer feedback themes: what customers keep asking for, grouped. The theme finder reads the
// requests no theme holds and proposes themes; nothing is a theme until a person confirms it, and
// they can rename one, merge it into another or dismiss it. A request that fits a confirmed theme is
// suggested for it and waits too. Themes rank by the demand behind them.

export const ThemeStage = /* @__PURE__ */ Schema.Literals(["proposed", "confirmed"])

export const FeedbackTheme = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** what customers want, in a sentence or two */
	summary: Schema.String,
	/** the requests it holds, by id */
	requests: Schema.Array(Schema.String),
	stage: ThemeStage,
})
export type FeedbackTheme = typeof FeedbackTheme.Type

/** A request the finder thinks fits a confirmed theme, waiting for a person. */
export const ThemeSuggestion = /* @__PURE__ */ Schema.Struct({ request: Schema.String, theme: Schema.String, reason: Schema.String })
export type ThemeSuggestion = typeof ThemeSuggestion.Type

export const ThemeBook = /* @__PURE__ */ Schema.Struct({
	themes: Schema.Array(FeedbackTheme),
	suggestions: Schema.Array(ThemeSuggestion),
	/** the finder's last run: how many it proposed, or that it's looking now */
	lastRun: Schema.NullOr(Schema.Struct({ finding: Schema.Boolean, proposed: Schema.Number })),
})
export type ThemeBook = typeof ThemeBook.Type

export const emptyThemeBook: ThemeBook = { themes: [], suggestions: [], lastRun: null }

/** One change a person makes to a theme or a suggestion. */
export const ThemeChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Confirm", { theme: Schema.String }),
	Schema.TaggedStruct("Rename", { theme: Schema.String, name: Schema.String, summary: Schema.String }),
	Schema.TaggedStruct("Merge", { theme: Schema.String, into: Schema.String }),
	Schema.TaggedStruct("Dismiss", { theme: Schema.String }),
	Schema.TaggedStruct("Accept", { request: Schema.String, theme: Schema.String }),
	Schema.TaggedStruct("Decline", { request: Schema.String }),
])
export type ThemeChange = typeof ThemeChange.Type

export const ThemesTag = Query.Tag("issue-tracker/themes")

/** Why a theme can't be saved under this name; null when it can. */
export const themeNameProblem = (name: string, summary: string): string | null =>
	name.trim() === "" ? "Name the theme." : name.trim().length > 80 ? "Keep the name under 80 characters." : summary.length > 600 ? "Keep the summary under 600 characters." : null

const tierWeight = { enterprise: 3, growth: 2, starter: 1 } as const

/**
 * The demand behind a theme: its requests, the customers who asked (each once), what they pay a
 * year, and a score to rank by: each customer counts by their plan, and every $50k a year adds one.
 */
export const themeDemand = (theme: Pick<FeedbackTheme, "requests">, data: Customers) => {
	const rows = data.requests.filter((r) => theme.requests.includes(r.id))
	const who = [...new Set(rows.map((r) => r.customer))].flatMap((id) => data.customers.filter((c) => c.id === id))
	const revenue = who.reduce((n, c) => n + c.revenue, 0)
	const score = who.reduce((n, c) => n + tierWeight[c.tier], 0) + Math.floor(revenue / 50_000) + rows.length
	return { requests: rows.length, customers: who.length, revenue, score }
}

/** The themes by demand, highest first, then by name. */
export const rankedThemes = (themes: ReadonlyArray<FeedbackTheme>, data: Customers) =>
	themes.map((theme) => ({ theme, demand: themeDemand(theme, data) }))
		.sort((a, b) => b.demand.score - a.demand.score || a.theme.name.localeCompare(b.theme.name))
