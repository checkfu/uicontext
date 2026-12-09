import { Route } from "effect/ui"
import { Schema } from "effect"

// Every screen of the design tool has a URL: the team's files (in a folder, or the trash), a file on
// its first page, a page of a file, and the team's settings. Build links with `DesignRoute.print`, never by hand.
export const DesignRoute = Route.union({
	/** the team's files; `folder` opens a folder, or "@trash" the trash */
	Files: Route.make("/", { search: { folder: Schema.optional(Schema.String) } }),
	/** a file, on its first page */
	File: Route.make("/files/:file", { params: { file: Schema.String } }),
	/** a page of a file; `node` selects a layer and brings it into view */
	Page: Route.make("/files/:file/pages/:page", { params: { file: Schema.String, page: Schema.String }, search: { node: Schema.optional(Schema.String) } }),
	/** the team's settings, on its members */
	Settings: Route.make("/settings"),
	/** a tab of the settings: appearance, apps, clients, activity, spend */
	SettingsTab: Route.make("/settings/:tab", { params: { tab: Schema.String } }),
	NotFound: Route.make("/*"),
})
export type DesignRoute = typeof DesignRoute.Type

export const fileHref = (file: string) => DesignRoute.print(DesignRoute.File({ params: { file } }))
export const pageHref = (file: string, page: string) => DesignRoute.print(DesignRoute.Page({ params: { file, page } }))
export const filesHref = (folder?: string | null) => DesignRoute.print(DesignRoute.Files({ search: folder === undefined || folder === null ? {} : { folder } }))
export const settingsHref = (tab?: string) => DesignRoute.print(tab === undefined || tab === "members" ? DesignRoute.Settings() : DesignRoute.SettingsTab({ params: { tab } }))
