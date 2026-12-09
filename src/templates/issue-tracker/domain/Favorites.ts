import { Query } from "effect/ui"
import { Schema } from "effect"
import type { Favorite } from "../../../domain/Favorites.ts"
import type { IconName } from "../../../icons/paths.ts"
import { IssueTrackerRoute, MINE, viewHref } from "../routes.ts"

// What a person can star in the tracker, and where each leads. The list and its rules are the kit's
// (src/domain/Favorites.ts); the sample keeps one list for the signed-in person.

export const FavoritesTag = /* @__PURE__ */ Query.Tag("issue-tracker/favorites")

export const FavoriteKind = /* @__PURE__ */ Schema.Literals(["issue", "project", "cycle", "view", "initiative", "document", "team", "release"])
export type FavoriteKind = typeof FavoriteKind.Type

const KIND_NAMES: Readonly<Record<FavoriteKind, string>> = {
	issue: "Issue", project: "Project", cycle: "Cycle", view: "View", initiative: "Initiative", document: "Document", team: "Team", release: "Release",
}

const KIND_ICONS: Readonly<Record<FavoriteKind, IconName>> = {
	issue: "issues", project: "target", cycle: "clock", view: "grid", initiative: "flag", document: "doc", team: "person", release: "tag",
}

const kindOf = (kind: string): FavoriteKind | undefined => (kind in KIND_NAMES ? (kind as FavoriteKind) : undefined)

export const favoriteKindName = (kind: string) => KIND_NAMES[kindOf(kind) ?? "issue"]
export const favoriteIcon = (kind: string): IconName => KIND_ICONS[kindOf(kind) ?? "issue"]

/** Where a favorite leads. `first` is the first saved view, which has the scope's own address. */
export const favoriteHref = (favorite: Favorite, first?: string): string => {
	const { target } = favorite
	switch (kindOf(favorite.kind)) {
		case "issue": return IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: target } }))
		case "project": return IssueTrackerRoute.print(IssueTrackerRoute.Project({ params: { id: target } }))
		case "cycle": return IssueTrackerRoute.print(IssueTrackerRoute.Cycle({ params: { id: target } }))
		case "view": return target.startsWith(MINE) ? viewHref(target, first, { _tag: "Mine" }) : viewHref(target, first)
		case "initiative": return IssueTrackerRoute.print(IssueTrackerRoute.Initiative({ params: { id: target } }))
		case "document": return IssueTrackerRoute.print(IssueTrackerRoute.Document({ params: { id: target } }))
		case "team": return IssueTrackerRoute.print(IssueTrackerRoute.Team({ params: { team: target } }))
		case "release": return IssueTrackerRoute.print(IssueTrackerRoute.Release({ params: { id: target } }))
		default: return IssueTrackerRoute.print(IssueTrackerRoute.Issues())
	}
}
