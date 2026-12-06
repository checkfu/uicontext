// The index the server answers from: every registry item, the catalog's groups, the app templates and
// the setup guide, built once from the repository by scripts/mcp-index.ts.
import type { GuideBlock, GuideSection } from "../../../www/src/guides.ts"

/** A prop, option or event: name, type, required, default, description. */
export type ApiField = readonly [name: string, type: string, required: boolean, fallback: string | null, description: string]

export interface ApiPart {
	readonly name: string
	readonly kind: "component" | "function" | "type"
	readonly props: ReadonlyArray<ApiField>
	readonly events: ReadonlyArray<ApiField>
	readonly slots: ReadonlyArray<string>
	/** what an agent may do through the component's contract; `!` marks a step a person confirms */
	readonly agent: ReadonlyArray<readonly [name: string, description: string, consequential: boolean]>
}

export interface Piece {
	readonly name: string
	readonly title: string
	readonly description: string
	/** a component (or helper) from the catalog, a block (one screen), an app template, or a bundle */
	readonly kind: "component" | "block" | "app" | "bundle"
	readonly category: string
	readonly url: string
	readonly install: string
	/** npm packages it needs, without versions */
	readonly packages: ReadonlyArray<string>
	/** where its own files land in your project; the files of the pieces it uses install with them */
	readonly files: ReadonlyArray<string>
	/** how many files the install writes in all */
	readonly installs: number
	/** other pieces it builds on, which install with it */
	readonly uses: ReadonlyArray<string>
	/** the app templates built with it */
	readonly apps: ReadonlyArray<string>
	readonly api: ReadonlyArray<ApiPart>
	/** the smallest working example, as you'd write it in your app, and the repository file it comes from */
	readonly example: { readonly file: string; readonly code: string } | null
	/** the docs page's examples, by title */
	readonly examples: ReadonlyArray<{ readonly title: string; readonly description: string }>
	/** the token groups apps theme it by: `stylex.createTheme(group, { var: value })` around the piece */
	readonly styling?: ReadonlyArray<{ readonly name: string; readonly file: string; readonly vars: ReadonlyArray<readonly [name: string, fallback: string, description: string]> }>
	/** a block's source file, for reading after install */
	readonly source?: string
	/** an old install name: the piece it now installs */
	readonly renamedTo?: string
	/** the piece to use instead, and when */
	readonly instead?: readonly [name: string, when: string]
}

export interface App {
	readonly slug: string
	readonly title: string
	readonly description: string
	readonly flagship: boolean
	readonly url: string
	readonly preview: string
	readonly install: string
	readonly entry: string
	readonly screens: ReadonlyArray<{ readonly path: string; readonly title: string; readonly description: string }>
	readonly backend: { readonly file: string; readonly service: string; readonly sample: string }
	readonly remove: ReadonlyArray<string>
	/** the catalog pieces its files import */
	readonly pieces: ReadonlyArray<string>
	/** its own files, from the template's folder, as installed */
	readonly root: string
	readonly files: ReadonlyArray<string>
}

export interface Category {
	readonly name: string
	readonly kind: "components" | "blocks" | "apps"
	readonly description: string
	readonly pieces: ReadonlyArray<string>
}

/** A section of the Installation guide, as the docs page renders it. */
export type SetupSection = GuideSection
export type SetupBlock = GuideBlock

export interface McpIndex {
	readonly site: string
	readonly registry: string
	/** the CLI every install command runs: `npx <cli> add <registry>/<name>.json` */
	readonly cli: string
	readonly categories: ReadonlyArray<Category>
	readonly pieces: ReadonlyArray<Piece>
	readonly apps: ReadonlyArray<App>
	readonly setup: ReadonlyArray<SetupSection>
}
