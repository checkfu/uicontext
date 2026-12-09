import { Command, Component } from "effect/ui"
import { Effect } from "effect"
import { GetDocument, ListDocuments } from "./Documents.ts"
import { GetIssue } from "./GetIssue.ts"
import { GetWorkspace } from "./GetWorkspace.ts"
import { ListIssues } from "./ListIssues.ts"
import { ListNotifications } from "./ListNotifications.ts"
import { ListViews } from "./ListViews.ts"
import { ListCustomers } from "./Customers.ts"
import { GetThemes } from "./Themes.ts"
import { ListFavorites } from "./Favorites.ts"
import { ListReleases } from "./Releases.ts"

/** Asks for every read again: a page's Try again after a failed load. */
export const ReloadIssues = Command.make("issue-tracker/ReloadIssues", {}, () =>
	Effect.as(Effect.all([
		ListIssues.invalidate(), ListViews.invalidate(), GetWorkspace.invalidate(), ListNotifications.invalidate(), GetIssue.invalidate(), ListDocuments.invalidate(), GetDocument.invalidate(), ListCustomers.invalidate(), GetThemes.invalidate(), ListFavorites.invalidate(), ListReleases.invalidate(),
	]), Component.noop))
