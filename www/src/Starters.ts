import { Mount, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Schema } from "effect"
import { starters, templateSource } from "../../scripts/starters.ts"
import { BlockSource, templateFiles } from "./BlockSource.ts"
import { Fixture, PreviewData, StarterSlug, blockHref, blocksHref } from "./BlockCatalog.ts"
import { BlockBack, BlockMode, BlockTabs, FullBlockPreview, HeaderInstall, PreviewBack } from "./BlockTabs.ts"
import { installCommand } from "./components.ts"
import { CodeBlock } from "./CodeBlock.ts"
import { CommandBlock } from "./Docs.ts"
import { Icon } from "./icons.ts"
import { PageActions } from "./PageActions.ts"
import { PreviewSkeleton } from "./PreviewSkeleton.ts"
import { hasTemplatePhone } from "./Phone.ts"
import { insetFree, prerenderedPreviewAttrs } from "./PreviewAttrs.ts"
import { catalog, detail, heading, source as code, standalone, template as t } from "./blockStyles.ts"
import { type Style, sx } from "../../src/Sx.ts"
import { withClass } from "./prose.ts"
import { ownBackend, workedExample } from "./ownBackend.ts"
import { waitAttrs } from "./stage.ts"
import { templateThemes } from "../../tokens/source.ts"
import { appName } from "./landing/apps.ts"
import { templateRouteAt, templateRoots } from "./templateRoots.ts"
import { PreviewTheme, previewThemes } from "./Themes.ts"

/** The design language a template starts in: its own, or the default. */
export const templateTheme = (slug: string): PreviewTheme => templateThemes[slug] ?? "default"

const starterOf = (slug: StarterSlug) => {
	const starter = starters[slug]
	const template = templateRoots[slug]
	if (starter === undefined || template === undefined) throw new Error(`No template is named ${slug}.`)
	return { ...starter, template }
}

export const preloadDemo = (slug: StarterSlug): Promise<void> => starterOf(slug).template.preload()

const Demo = <M>(h: Html.H<M>, slug: StarterSlug, key: string, fixture?: Fixture, route?: unknown): View.Content<M> => {
	// the app's frame and grey rows until its code arrives; a line if it can't
	const fallback = (result: { readonly _tag: string }) => result._tag === "Failure"
		? h.p.attrs(waitAttrs(false, t.wait)).children("Couldn’t load this preview. Reload to retry.")
		: PreviewSkeleton(h)
	const { preview, template } = starterOf(slug)
	// a template with a stress case or an empty workspace starts from the one asked for
	const props = {
		...preview?.props,
		...(fixture !== undefined && preview?.fixtures?.includes(fixture) === true ? { fixture } : {}),
		...(route === undefined ? {} : { route }),
	}
	return template(h, { key, props, fallback })
}

/** The app's box in a theme, named for the scripts that wait on it. */
const viewportAttrs = (theme: PreviewTheme, ...styles: ReadonlyArray<Style>) =>
	withClass(sx(...previewThemes[theme], insetFree, t.viewport, ...styles), "starter-viewport")

/** Running text with `code` spans, as a template's page sets them. */
const Text = <M>(h: Html.H<M>, words: string, style: Style = t.text): View.Content<M> =>
	h.p.attrs(sx(style)).children(words.split(/(`[^`]+`)/u).map((part) => (part.startsWith("`") && part.endsWith("`") ? h.code.attrs(sx(t.code)).children(part.slice(1, -1)) : part)))

const Message = UiSchema.TaggedEnum({ ChangedMode: { mode: BlockMode }, SelectedFile: { file: Schema.String },
	Resized: { compact: Schema.Boolean }, PickedData: { data: PreviewData } })

/** A template's files and the shared ones it installs: its root files first, then its folders, then the shared folder. */
const treeOf = (dir: string) => {
	// files at the top of the folder first, then each folder with its subfolders before its files
	const order = (a: string, b: string) => {
		const x = a.split("/")
		const y = b.split("/")
		for (let i = 0; i < Math.min(x.length, y.length); i++) {
			if (x[i] === y[i]) continue
			const xFile = i === x.length - 1
			const yFile = i === y.length - 1
			if (xFile !== yFile) return i === 0 ? (xFile ? -1 : 1) : xFile ? 1 : -1
			return x[i]!.localeCompare(y[i]!)
		}
		return x.length - y.length
	}
	return [...templateFiles(dir).sort(order), ...templateFiles("shared").sort(order).map((file) => `../shared/${file}`)]
}

/** The path under `src/templates` a tree entry names: "issue-tracker/App.ts", "shared/words.ts". */
const sourceOf = (dir: string, file: string) => (file.startsWith("../") ? `src/templates/${file.slice(3)}` : templateSource(dir, file))

const FileTree = <M>(h: Html.H<M>, options: { readonly dir: string; readonly files: ReadonlyArray<string>; readonly current: string; readonly select: (file: string) => M }) => {
	const shown = new Set<string>()
	const rows: Array<View.Content<M>> = []
	for (const file of options.files) {
		const outside = file.startsWith("../")
		const parts = file.split("/").filter((part) => part !== "..")
		// each folder on the way that hasn't had its row yet
		for (let depth = 1; depth < parts.length; depth++) {
			const folder = `${outside ? "../" : ""}${parts.slice(0, depth).join("/")}`
			if (shown.has(folder)) continue
			shown.add(folder)
			rows.push(h.li.key(`dir:${folder}`).attrs(sx(t.folder, t.indent(depth - 1)))
				.children(`${depth === 1 && outside ? "../" : ""}${parts[depth - 1]}/`))
		}
		rows.push(h.li.key(file).attrs(sx(t.indent(parts.length - 1))).children(
			h.button.attrs({ type: "button", "aria-current": file === options.current ? "true" : undefined, ...sx(t.treeFile, file === options.current && t.current) })
				.on("click", options.select(file)).children(parts.at(-1) ?? file),
		))
	}
	return h.nav.attrs({ "aria-label": "Template files", ...sx(t.tree) }).children(
		h.p.attrs(sx(t.root)).children(`${options.dir}/`),
		h.ul.attrs({ role: "list", ...sx(t.list) }).children(rows),
	)
}

export const StarterDetail = Html.component({
	name: "StarterDetail",
	props: Schema.Struct({ slug: StarterSlug }),
	model: Schema.Struct({ mode: BlockMode, file: Schema.String, compact: Schema.Boolean, data: PreviewData }),
	message: Message,
	restore: false,
}).make({
	init: ({ props }) => ({ mode: "Preview", file: "App.ts", compact: false, data: "sample" }),
	update: {
		ChangedMode: ($, { mode }) => $.evolve({ mode }),
		SelectedFile: ($, { file }) => $.evolve({ file, mode: "Code" }),
		Resized: ($, { compact }) => $.evolve({ compact }),
		PickedData: ($, { data }) => $.evolve({ data }),
	},
	view: (h, { mode, file, compact, data }) => {
		const { slug } = h.props
		const theme = templateTheme(slug)
		const { title, description, dir, entry, screens, backend, remove, preview } = starterOf(slug)
		const own = ownBackend[slug]
		const fixtures = preview?.fixtures ?? []
		const fixture = data === "sample" || !fixtures.includes(data) ? undefined : data
		const tool = (name: string, icon: "desktop" | "mobile", message: typeof Message.Type, pressed: boolean) =>
			h.button.attrs({ type: "button", "aria-label": name, title: name, "aria-pressed": `${pressed}`, ...sx(detail.button, detail.device, detail.desktopOnly, pressed && detail.pressed) })
				.on("click", message).children(Icon(h, icon, 16))
		// its phone screens are their own item, `<slug>-native`, so the tree shows what this one installs
		const all = treeOf(dir)
		const phone = all.some((path) => path.startsWith("native/"))
		const files = all.filter((path) => !path.startsWith("native/"))
		const open = (path: string) => Message.SelectedFile({ file: path })
		const fileLink = (path: string) => h.button.attrs({ type: "button", ...sx(t.fileLink) }).on("click", open(path)).children(h.code.attrs(sx(t.code)).children(path))
		return h.div.attrs(sx(catalog.shell, detail.root, detail.template)).children(
			h.header.attrs(sx(detail.header)).children(
				BlockBack(h, blocksHref, "All blocks"),
				h.div.attrs(sx(heading.intro, heading.detail)).children(
					h.div.attrs(sx(heading.text, heading.template)).children(
						h.p.attrs(sx(heading.lede, heading.kicker)).children("App template"),
						h.div.attrs(sx(heading.titleRow)).children(h.h1.attrs(sx(heading.title)).children(title), PageActions(h, blockHref(slug))),
						h.p.attrs(sx(heading.lede)).children(description),
					),
					HeaderInstall(h, slug, title, phone),
				),
			),
			BlockTabs(h, {
				mode,
				select: (mode) => Message.ChangedMode({ mode }),
				actions: h.div.attrs(sx(detail.actions)).children(
					mode === "Preview" && h.div.attrs({ role: "group", "aria-label": "Preview controls", ...sx(detail.buttons) }).children(
						tool("Desktop preview", "desktop", Message.Resized({ compact: false }), !compact),
						tool("Phone preview", "mobile", Message.Resized({ compact: true }), compact),
					),
					FullBlockPreview(h, slug, fixture),
				),
				preview: h.div.attrs({ "data-width": compact ? "phone" : "full", ...sx(t.preview) })
					.children(h.div.attrs({ ...viewportAttrs(theme, compact && t.phone), "data-theme": theme }).children(Demo(h, slug, `${slug}:${fixture ?? "sample"}`, fixture))),
				native: hasTemplatePhone(slug) ? slug : undefined,
				source: () => h.div.attrs(sx(detail.codePane, t.codeLayout)).children(
					FileTree(h, { dir, files, current: file, select: open }),
					h.div.attrs(sx(t.file)).children(BlockSource(h, { key: file, props: { path: sourceOf(dir, file), tree: true } })),
				),
			}),
			h.section.attrs({ ...sx(t.section), "aria-labelledby": "template-run" }).children(
				h.h2.attrs({ id: "template-run", ...sx(t.title) }).children("Run it"),
				h.p.attrs(sx(t.text)).children("Import ", fileLink("main.ts"), " in ", h.code.attrs(sx(t.code)).children("src/entry.ts"), ", in place of your own app: ", h.code.attrs(sx(t.code)).children(`import "./ui/uicontext/components/templates/${dir}/main.ts"`), ". It starts the app with ", h.code.attrs(sx(t.code)).children("createApp"), ". Inside an app that already routes, render ", h.code.attrs(sx(t.code)).children(entry), " instead. It brings its own router."),
			),
			h.section.attrs({ ...sx(t.section), "aria-labelledby": "template-screens" }).children(
				h.h2.attrs({ id: "template-screens", ...sx(t.title) }).children("Screens"),
				h.ul.attrs({ role: "list", ...sx(t.screens) }).children(screens.map((screen) => h.li.key(screen.path).attrs(sx(t.screen)).children(
					h.h3.attrs(sx(t.screenTitle)).children(screen.title),
					h.code.attrs(sx(t.screenPath)).children(screen.path),
					h.p.attrs(sx(t.screenText)).children(screen.description),
				))),
			),
			h.div.attrs(sx(t.columns)).children(
				h.section.attrs({ ...sx(t.section), "aria-labelledby": "template-backend" }).children(
					h.h2.attrs({ id: "template-backend", ...sx(t.title) }).children("Where your backend plugs in"),
					h.p.attrs(sx(t.text)).children("Pages never call a backend. They read through the queries in ", h.code.attrs(sx(t.code)).children("queries/"), " and write through Commands. Both go through the ", h.code.attrs(sx(t.code)).children(backend.service), " service. Implement it in ", fileLink(backend.file), ", then change one line:"),
					h.pre.attrs(sx(code.code, t.snippet)).children(h.code.attrs(sx(t.code)).children(`export const ${backend.service}Live = ${backend.service}.sample\n// becomes your Layer, such as\nexport const ${backend.service}Live = Layer.effect(${backend.service}, makeHttp${backend.service})`)),
					h.p.attrs(sx(t.text)).children("Every page shares one instance. To turn on sign-in, add ", h.code.attrs(sx(t.code)).children("auth: true"), " in ", fileLink("main.ts"), " once your backend serves the session routes."),
					h.p.attrs(sx(t.text)).children("The template's clock starts at the sample data's time. With real data, provide ", h.code.attrs(sx(t.code)).children("Layer.succeed(ClockOffset, 0)"), " from ", h.code.attrs(sx(t.code)).children("shared/clock.ts"), " beside your Layer, and pages, services and relative times run on real time."),
					slug !== workedExample && h.p.attrs(sx(t.text)).children("For a worked example, a server and a typed client, see ", h.a.attrs({ href: `${blockHref(workedExample)}#template-own-backend` }).children(`Your own backend in ${starterOf(workedExample).title}`), "."),
				),
				h.section.attrs({ ...sx(t.section), "aria-labelledby": "template-remove" }).children(
					h.h2.attrs({ id: "template-remove", ...sx(t.title) }).children("What to delete"),
					h.ul.attrs(sx(t.remove)).children(remove.map((item) => h.li.key(item).children(item))),
					h.p.attrs(sx(t.text)).children("TypeScript flags any link left behind. The sample data is in ", fileLink(backend.sample), "; the agent tools are in ", fileLink("agent.ts"), "."),
				),
			),
			own !== undefined && h.section.attrs({ ...sx(t.section), "aria-labelledby": "template-own-backend" }).children(
				h.h2.attrs({ id: "template-own-backend", ...sx(t.title) }).children("Your own backend"),
				Text(h, own.intro),
				own.depends.length > 0 && h.ul.attrs({ role: "list", ...sx(t.screens) }).children(own.depends.map((part) => h.li.key(part.name).attrs(sx(t.screen)).children(
					h.h3.attrs(sx(t.screenTitle)).children(part.name),
					h.code.attrs(sx(t.screenPath)).children(part.file),
					Text(h, part.says, t.screenText),
				))),
				own.steps?.map((step) => h.div.key(step.title).attrs(sx(t.step)).children(
					h.h3.attrs(sx(t.screenTitle)).children(step.title),
					Text(h, step.says),
					h.code.attrs(sx(t.screenPath)).children(step.file),
					CodeBlock(h, { key: step.file, props: { source: step.code, label: step.file, framed: true, fold: 0 } }),
				)),
				own.after.map((words) => Text(h, words)),
			),
		)
	},
})

// A full preview can start a template from its stress case or an empty workspace:
// `/blocks/email/preview/worst`. Each is its own prerendered page, so hydration keeps it.
// A link inside an embedded template leads to a screen in this preview: `/blocks/email/preview/mail/inbox/42`
// serves the preview's own page, which hydrates as it is and then opens that screen. Until then the
// page's first screen stays hidden (index.html), so the link never flashes the wrong screen.

// the server sees only the path; the query (a page's `?block=`) is read once the page is live
const Hydrated = Mount.make("StandaloneStarter.Hydrated", {}, () => Effect.sync(() => ({ search: location.search, path: shownPath(location.pathname) })))
const StandaloneMessage = UiSchema.TaggedEnum({ Hydrated: { search: Schema.String, path: Schema.String } })

/** A path as index.html's head script compares it: without a trailing slash. */
const shownPath = (path: string) => path.replace(/\/$/u, "")

/**
 * The page a full preview's markup shows, which index.html's head script compares with the URL:
 * the server's is the preview's first screen with no query; the live one is the URL itself.
 */
export const previewAt = (slug: StarterSlug, fixture: Fixture | undefined, live?: { readonly path: string; readonly search: string }): string =>
	live !== undefined ? `${live.path}${live.search}` : `${blockHref(slug)}/preview${fixture === undefined ? "" : `/${fixture}`}`

export const StandaloneStarter = Html.component({
	name: "StandaloneStarter",
	props: Schema.Struct({ slug: StarterSlug, fixture: Schema.optional(Fixture), at: Schema.optional(Schema.String) }),
	model: Schema.Struct({ hydrated: Schema.Boolean, search: Schema.String, path: Schema.String }),
	message: StandaloneMessage,
}).make({
	init: () => ({ hydrated: false, search: "", path: "" }),
	update: { Hydrated: ($, { search, path }) => $.evolve({ hydrated: true, search, path }) },
	view: (h, { hydrated, search, path }) => {
		const { slug, fixture, at } = h.props
		const route = hydrated && at !== undefined ? templateRouteAt(slug, `${at}${search}`) : undefined
		const key = route !== undefined ? `${slug}@${at}` : fixture === undefined ? slug : `${slug}:${fixture}`
		// the page this markup shows: a screen's link serves the preview's own page, drawn at its first
		// screen, and index.html's head script keeps that hidden until the linked screen replaces it
		const shown = previewAt(slug, fixture, hydrated ? { path, search } : undefined)
		return h.div.attrs({ "data-standalone": "", ...sx(catalog.shell, standalone.root, standalone.app) }).children(
			PreviewBack(h, blockHref(slug), appName(slug)),
			// keyed here, not only on the template: a new key on the template alone left the preview's
			// first instance, and its Router, in place, so a linked screen never opened
			h.div
				.key(key)
				.attrs({ ...prerenderedPreviewAttrs, ...viewportAttrs(templateTheme(slug), t.standalone), "data-theme": templateTheme(slug), "data-preview-at": shown })
				.onMount(Hydrated().pipe(Mount.map(StandaloneMessage.Hydrated)))
				.children(
					Demo(h, slug, key, fixture, route),
					// over the first screen index.html hides, until the linked one opens
					!hydrated && at !== undefined && h.div.attrs({ "data-preview-skeleton": "", ...sx(t.cover) }).children(PreviewSkeleton(h)),
				),
		)
	},
})
