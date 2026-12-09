import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { IssueRefused } from "../domain/Issue.ts"
import { ThemeBook, ThemeChange, ThemesTag } from "../domain/Themes.ts"
import { Themes } from "../services/Themes.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The feedback themes, the suggestions waiting, and the finder's last run. */
export class GetThemes extends Query.Service<GetThemes>()("issue-tracker/GetThemes", {
	args: {},
	success: ThemeBook,
	error: Unreachable,
	staleTime: "5 seconds",
	tags: [ThemesTag],
}) {
	static readonly layer = this.toLayer(Themes.useSync((themes) => () => themes.book))
}

/** Runs the theme finder over the requests no theme holds; answers how many it proposed. */
export class FindThemes extends Command.Service<FindThemes>()("issue-tracker/FindThemes", {
	args: {},
	success: Schema.Number,
	error: IssueRefused,
	invalidates: () => [ThemesTag],
}) {
	static readonly layer = this.toLayer(Themes.useSync((themes) => () => themes.find))
}

/** Confirms, renames, merges or dismisses a theme; accepts or declines a suggestion. */
export class ChangeTheme extends Command.Service<ChangeTheme>()("issue-tracker/ChangeTheme", {
	args: { change: ThemeChange },
	success: Schema.Void,
	error: IssueRefused,
	invalidates: () => [ThemesTag],
}) {
	static readonly layer = this.toLayer(Themes.useSync((themes) => ({ change }) => themes.change(change)))
}

