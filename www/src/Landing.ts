import { UiSchema } from "@effect/ui"
import type { View } from "@effect/ui"
import { Html } from "@effect/ui/html"
import { Schema } from "effect"
import { type CommandItem, CommandMenu } from "../../src/kit/CommandMenu.ts"
import { color } from "../../src/tokens.stylex.ts"
import { starters } from "../../scripts/starters.ts"
import { blockHref, blocksHref } from "./BlockCatalog.ts"
import { componentHref, componentIndex } from "./components.ts"
import { CopyIcon } from "./Copy.ts"
import { IssueBoard } from "./examples/board/demo.ts"
import { AskAgent } from "./examples/composer/demo.ts"
import { IssueDetail } from "./examples/detail/demo.ts"
import { AutomationRuns } from "./examples/runs/demo.ts"
import { IssueGrid } from "./examples/table/demo.ts"
import { ThreadWithApproval } from "./examples/thread/with-approval.ts"
import { Icon } from "./icons.ts"
import { installCommandFor } from "./Install.ts"

// The home page: what UiContext is in one sentence, then the components working together as the
// screens of real apps (live, not pictures), then the app templates built from them.

const Message = UiSchema.TaggedEnum({ RanCommand: { id: Schema.String } })

const ring = (progress: number, label: string) => ({ _tag: "Ring" as const, color: progress === 1 ? color.done : color.caution, progress, label })
const commands: ReadonlyArray<CommandItem> = [
	{ id: "status", label: "Change status…", group: "Issue", shortcut: ["S"], hint: "In Progress" },
	{ id: "status:doing", label: "In Progress", parent: "status", glyph: ring(0.5, "In Progress") },
	{ id: "status:done", label: "Done", parent: "status", glyph: ring(1, "Done") },
	{ id: "assign", label: "Assign to…", group: "Issue", shortcut: ["A"] },
	{ id: "assign:grace", label: "Grace Hopper", parent: "assign" },
	{ id: "agent", label: "Ask Scout to draft a fix", group: "Agent" },
	{ id: "run", label: "Run the release checklist", group: "Agent" },
	{ id: "inbox", label: "Go to inbox", group: "Navigation", shortcut: ["G", "I"] },
]

type PaletteRow = { readonly label: string; readonly keys: ReadonlyArray<string>; readonly hint?: string; readonly active?: boolean }
const palette: ReadonlyArray<{ readonly group: string; readonly rows: ReadonlyArray<PaletteRow> }> = [
	{
		group: "Issue",
		rows: [
			{ label: "Assign to…", keys: ["A"], hint: "Ada Lovelace", active: true },
			{ label: "Change status…", keys: ["S"], hint: "In Progress" },
		],
	},
	{
		group: "Agent",
		rows: [{ label: "Ask Scout to draft a fix", keys: ["⌘", "↵"] }],
	},
]

const templates = Object.entries(starters).map(([slug, starter]) => ({ slug, ...starter }))
const kinds = [
	["Issue trackers", "Lists, boards, triage by keyboard"],
	["Doc workspaces", "Pages, blocks, comments"],
	["Workflow builders", "Canvas, mapping, run history"],
	["Databases", "Typed grids, views, record detail"],
	["Coding agents", "Sessions, diffs, terminals"],
	["Team assistants", "Threads, approvals, inbox"],
] as const

const Tile = <M>(
	h: Html.H<M>,
	options: { readonly area: string; readonly label: string; readonly href: string; readonly children: View.Children<M, never>; readonly flush?: boolean },
): View.Content<M> =>
	h.figure.attrs({ class: `bento-tile bento-tile--${options.area}` }).children(
		h.figcaption.attr("class", "bento-caption").children(
			h.span.children(options.label),
			h.a.attrs({ href: options.href, class: "bento-link", "aria-label": `${options.label} docs` }).children(Icon(h, "arrow", 14)),
		),
		h.div.attr("class", options.flush === true ? "bento-body bento-body--flush" : "bento-body").children(options.children),
	)

export const Landing = Html.component({
	name: "Landing",
	model: Schema.Struct({ ran: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ ran: null }),
	update: { RanCommand: ($, { id }) => $.evolve({ ran: id }) },
	view: (h, { ran }) => {
		const install = installCommandFor("npm", "board")
		return h.div.attr("class", "landing").children(
			h.section.attrs({ class: "hero", "aria-labelledby": "hero-title" }).children(
				h.h1.attr("id", "hero-title").children("Build the whole app, ", h.br, "agents included."),
				h.p.attr("class", "hero-sub").children(
					"Components and app templates for Effect UI and StyleX. They share one data model, so they fit together. The source is yours.",
				),
				h.div.attr("class", "hero-actions").children(
					h.a.attrs({ href: "/docs", class: "pill-link pill-link--primary pill-link--lg" }).children("Get started", Icon(h, "arrow", 15)),
					h.a.attrs({ href: componentIndex, class: "pill-link pill-link--lg" }).children("Browse components"),
				),
				h.div.attr("class", "hero-install").children(
					h.code.attr("translate", "no").children(h.span.attr("class", "hero-install-prompt").children("$"), install),
					CopyIcon(h, { key: "hero", props: { value: install, label: "Copy the install command" } }),
				),
			),
			h.section.attrs({ class: "bento", "aria-label": "Live components" }).children(
				Tile(h, { area: "thread", label: "Thread with an approval", href: componentHref("approval"), children: [ThreadWithApproval(h, {})] }),
				Tile(h, {
					area: "commands",
					label: "Command menu",
					href: componentHref("command-menu"),
					children: [h.div.attr("class", "bento-commands").children(
						// the palette as it looks open; the button below opens the real one
						h.div.attrs({ class: "palette", "aria-hidden": "true" }).children(
							h.div.attr("class", "palette-search").children(
								h.span.attr("class", "palette-chip").children("ENG-142"),
								h.span.attr("class", "palette-query").children("as", h.span.attr("class", "palette-caret")),
							),
							palette.map(({ group, rows }) => h.div.key(group).attr("class", "palette-group").children(
								h.div.attr("class", "palette-label").children(group),
								rows.map(({ label, keys, hint, active }) => h.div.key(label).attr("class", active === true ? "palette-row palette-row--active" : "palette-row").children(
									h.span.children(label),
									hint === undefined ? null : h.span.attr("class", "palette-hint").children(hint),
									h.span.attr("class", "palette-keys").children(keys.map((key) => h.kbd.key(key).children(key))),
								)),
							)),
							h.div.attr("class", "palette-foot").children(h.span.children("↑↓ to move"), h.span.children("↵ to run"), h.span.children("esc to close")),
						),
						h.div.attr("class", "bento-try").children(
							CommandMenu(h, {
								props: { commands, shortcut: false, trigger: "Try it", context: "ENG-142", label: "Issue commands", agentId: "landing-commands" },
								onEmit: { RequestedCommand: ({ id }) => Message.RanCommand({ id }), Searched: () => undefined, Opened: () => undefined, Closed: () => undefined },
							}),
							h.p.attrs({ class: "bento-note", role: "status" }).children(ran === null ? "Nested pages, shortcuts, and reasons for what can’t run." : `Ran “${ran}”.`),
						),
					)],
				}),
				Tile(h, { area: "composer", label: "Composer", href: componentHref("composer"), children: [AskAgent(h, {})] }),
				Tile(h, { area: "grid", label: "Data grid", href: componentHref("table"), flush: true, children: [IssueGrid(h, {})] }),
				Tile(h, { area: "detail", label: "Record detail", href: componentHref("detail"), children: [IssueDetail(h, {})] }),
				Tile(h, { area: "board", label: "Board", href: componentHref("board"), flush: true, children: [IssueBoard(h, {})] }),
				Tile(h, { area: "runs", label: "Run history", href: componentHref("runs"), flush: true, children: [AutomationRuns(h, {})] }),
			),
			h.section.attrs({ class: "landing-kinds", "aria-labelledby": "kinds-title" }).children(
				h.h2.attr("id", "kinds-title").children("One kit for every kind of app"),
				h.p.attr("class", "section-sub").children("The same records, actors and runs flow through every piece, so a board, a grid and a thread can sit side by side in one product."),
				h.ul.attr("class", "kind-grid").children(kinds.map(([title, detail]) =>
					h.li.key(title).children(h.strong.children(title), h.span.children(detail)))),
			),
			h.section.attrs({ class: "landing-templates", "aria-labelledby": "templates-title" }).children(
				h.div.attr("class", "section-head").children(
					h.div.children(
						h.h2.attr("id", "templates-title").children("Start from a working app"),
						h.p.attr("class", "section-sub").children("Templates wire the components into complete screens with sample data, ready to point at your backend."),
					),
					h.a.attrs({ href: blocksHref, class: "pill-link" }).children("All templates", Icon(h, "arrow", 14)),
				),
				h.ul.attr("class", "template-grid").children(templates.map((template, index) =>
					h.li.key(template.slug).children(
						h.a.attrs({ href: blockHref(template.slug), class: "template-card" }).children(
							h.div.attr("class", "template-image").children((["light", "dark"] as const).map((appearance) =>
								h.img.key(appearance).attrs({
									class: `when-${appearance}`,
									src: `/previews/${template.slug}-${appearance}.webp`,
									alt: "",
									width: "864",
									height: "486",
									decoding: "async",
									loading: "eager",
								}))),
							h.div.attr("class", "template-body").children(
								h.h3.children(template.title),
								h.p.children(template.description),
							),
						),
					))),
			),
		)
	},
})
