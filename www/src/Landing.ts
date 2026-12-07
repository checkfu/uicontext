import { Command, Component, Mount, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Queue, Schema, Stream } from "effect"
import { Popover, PopoverTrigger } from "../../src/Popover.ts"
import { blockHref } from "./BlockCatalog.ts"
import { CopyIcon } from "./Copy.ts"
import { Icon } from "./icons.ts"
import { installCommandFor } from "./Install.ts"
import { deferredStill, flagships, type LandingApp, moreApps, piecesOf, previewHref, stillHref } from "./landing/apps.ts"
import { AppIsland, preloadWhenIdle, type Wake } from "./landing/AppIsland.ts"
import { nestAppHeadings } from "./landing/headings.ts"
import { AppIcon } from "./landing/icons.ts"
import { templateRoot } from "./templateRoots.ts"
import { sx } from "../../src/Sx.ts"
import { pill } from "./controls.ts"
import { withClass } from "./prose.ts"

// The home page is the apps. A short hero, then one app live in a window with a tab per flagship,
// then every app as a live card. The server renders all of them, so the page reads complete at first
// paint; the hero's app hydrates at once and each card when it nears the viewport.

const first = flagships[0]!
const heroId = (slug: string) => `hero:${slug}`
const tabId = (slug: string) => `app-tab-${slug}`

// The first app's code starts loading with this module, so the hero hydrates as soon as it can.
if (typeof document !== "undefined") void templateRoot(first.slug).preload().catch(() => undefined)

const Message = UiSchema.TaggedEnum({
	ClickedTab: { slug: Schema.String },
	PressedTabKey: { key: Schema.String },
	PointedAtTab: { slug: Schema.String },
	ToggledPieces: { open: Schema.Boolean },
	PressedEscapeInApp: {},
})
type Message = typeof Message.Type

const FocusElement = Command.make("Landing.FocusElement", { args: { selector: Schema.String } }, ({ selector }) =>
	Effect.sync(() => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })))

/**
 * Scrolls the tab row, and only it, so the active tab is in full view: a row too wide for the screen
 * keeps the selection visible as arrows or clicks move it. No smooth scroll; the keys repeat.
 */
const RevealTab = Command.make("Landing.RevealTab", { args: { id: Schema.String } }, ({ id }) =>
	Effect.sync(() => {
		const tab = document.getElementById(id)
		const row = tab?.parentElement
		if (tab === null || row === null || row === undefined) return
		const pad = parseFloat(getComputedStyle(row).scrollPaddingInlineStart) || 0
		const box = row.getBoundingClientRect()
		const at = tab.getBoundingClientRect()
		if (at.left < box.left + pad) row.scrollLeft -= box.left + pad - at.left
		else if (at.right > box.right - pad) row.scrollLeft += at.right - (box.right - pad)
	}))

const PreloadApp = Command.make("Landing.PreloadApp", { args: { slug: Schema.String } }, ({ slug }) =>
	Effect.promise(() => templateRoot(slug).preload().catch(() => undefined)))

/** Loads every flagship's code once the browser is idle, so switching tabs never waits. */
const PreloadFlagships = Mount.make("Landing.PreloadFlagships", {}, () =>
	Effect.sync(() => preloadWhenIdle(flagships.map(({ slug }) => slug))).pipe(Effect.as(Component.noop)))

/** The apps' h1s read as level 2, under the page's title. */
const NestHeadings = Mount.makeStream("Landing.NestHeadings", {}, (node: HTMLElement) =>
	Stream.callback<Message>(() => Effect.acquireRelease(Effect.sync(() => nestAppHeadings(node)), (stop) => Effect.sync(stop))),
)

/**
 * Escape that the app didn't use (no popup or dialog open in it) hands focus back to the tabs, so a
 * keyboard can always leave the app it entered.
 */
const LeaveOnEscape = Mount.makeStream("Landing.LeaveOnEscape", {}, (node: HTMLElement) =>
	Stream.callback<Message>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const keydown = (event: KeyboardEvent) => {
					if (event.key !== "Escape" || event.defaultPrevented) return
					if (node.querySelector(":popover-open, dialog[open], [aria-modal=true]:not([inert])") !== null) return
					Queue.offerUnsafe(queue, Message.PressedEscapeInApp())
				}
				node.addEventListener("keydown", keydown)
				return () => node.removeEventListener("keydown", keydown)
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

/**
 * Once the page has loaded and the browser is idle, the "More templates" cards get their stills, one
 * after another. A card that already went live has no still to fill.
 */
const LoadStills = Mount.make("Landing.LoadStills", {}, (node: HTMLElement) =>
	Effect.sync(() => {
		const sheets = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'), (link) => link.outerHTML).join("")
		const fill = async () => {
			for (const host of Array.from(node.querySelectorAll<HTMLElement>("[data-app-still]"))) {
				const slug = host.dataset.appStill
				if (slug === undefined || host.shadowRoot !== null || !deferredStill(slug)) continue
				const html = await fetch(stillHref(slug)).then((response) => (response.ok ? response.text() : "")).catch(() => "")
				if (html === "" || !host.isConnected || host.shadowRoot !== null) continue
				host.attachShadow({ mode: "open" }).innerHTML = sheets + html
			}
		}
		const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(() => void fill(), { timeout: 3000 }) : setTimeout(fill, 500))
		if (document.readyState === "complete") idle()
		else addEventListener("load", idle, { once: true })
	}).pipe(Effect.as(Component.noop)))

const steps: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

const AppCard = <M>(h: Html.H<M>, app: LandingApp, heading: "h3", wake: Wake) =>
	h.li.key(app.slug).children(
		h.article.attrs({ class: "app-card", "aria-labelledby": `card-${app.slug}` }).children(
			h.a.attrs({ class: "app-card-bar", href: previewHref(app.slug) }).children(
				AppIcon(h, app.icon, 15),
				h[heading].attr("id", `card-${app.slug}`).children(app.name),
				h.span.attr("class", "app-card-open").children("Open", Icon(h, "diagonal", 13)),
			),
			h.div.attr("class", "app-card-window").children(
				h.div.attr("class", "app-card-scale").children(
					AppIsland(h, { key: `card:${app.slug}`, props: { slug: app.slug, id: `card:${app.slug}`, wake } }),
				),
			),
			h.p.attr("class", "app-card-description").children(app.template.description),
			h.a.attrs({ class: "app-card-docs", href: blockHref(app.slug), "aria-label": `${app.name} docs` }).children("Docs", Icon(h, "arrow", 13)),
		),
	)

export const Landing = Html.component({
	name: "Landing",
	model: Schema.Struct({ active: Schema.String, visited: Schema.Array(Schema.String), pieces: Schema.Boolean }),
	message: Message,
	restore: (model) => ({ ...model, pieces: false }),
	// every visited flagship stays bound, so switching back finds its app as it was left
	children: ($) => ({
		heroes: Component.childMany(AppIsland, {
			keys: $.model.visited.map(heroId),
			props: (key) => ({ slug: key.slice("hero:".length), id: key, wake: "now" as const }),
		}),
	}),
}).make({
	init: () => ({ active: first.slug, visited: [first.slug], pieces: false }),
	update: {
		ClickedTab: ($, { slug }) =>
			$.evolve({ active: slug, pieces: false, visited: (visited) => (visited.includes(slug) ? visited : [...visited, slug]) })
				.run(RevealTab.make({ id: tabId(slug) }).pipe(Command.asNoop)),
		PressedTabKey: ($, { key }) => {
			if (key === "Enter" || key === " ") return $.run(FocusElement.make({ selector: `[data-app-island="${heroId($.model.active)}"]` }).pipe(Command.asNoop))
			const index = flagships.findIndex(({ slug }) => slug === $.model.active)
			const next = key === "Home" ? 0 : key === "End" ? flagships.length - 1 : (index + (steps[key] ?? 0) + flagships.length) % flagships.length
			const slug = flagships[next]!.slug
			return $.evolve({ active: slug, pieces: false, visited: (visited) => (visited.includes(slug) ? visited : [...visited, slug]) })
				.run(FocusElement.make({ selector: `#${tabId(slug)}` }).pipe(Command.asNoop))
				.run(RevealTab.make({ id: tabId(slug) }).pipe(Command.asNoop))
		},
		PointedAtTab: ($, { slug }) => $.run(PreloadApp.make({ slug }).pipe(Command.asNoop)),
		ToggledPieces: ($, { open }) => $.evolve({ pieces: open }),
		PressedEscapeInApp: ($) => $.run(FocusElement.make({ selector: `#${tabId($.model.active)}` }).pipe(Command.asNoop)),
	},
	view: (h, { active, pieces }): View.Content<Message> => {
		const app = flagships.find(({ slug }) => slug === active) ?? first
		const install = installCommandFor("npm", app.slug)
		const parts = piecesOf(app.template)
		return h.div.attr("class", "landing").onMount(NestHeadings({})).children(
			h.section.attrs({ class: "hero", "aria-labelledby": "hero-title" }).children(
				h.h1.attr("id", "hero-title").children("Start from a working app"),
				h.p.attr("class", "hero-sub").children(
					"Components and app templates for Effect UI and StyleX",
				),
				h.div.attr("class", "hero-actions").children(
					h.div.attr("class", "hero-install").children(
						h.code.attr("translate", "no").children(h.span.attr("class", "hero-install-prompt").children("$"), install),
						CopyIcon(h, { key: "hero", props: { value: install, label: "Copy the install command" } }),
					),
					h.a.attrs({ href: "/docs", ...withClass(sx(pill.root, pill.primary), "pill-link") }).children("Get started", Icon(h, "arrow", 15)),
				),
			),
			h.section.attrs({ class: "stage", "aria-label": "Live apps" }).children(
				h.div
					.attrs({ class: "stage-tabs", role: "tablist", "aria-label": "Apps" })
					.onMount(PreloadFlagships({}))
					.on("keydown", ({ key, alt, ctrl, meta }) =>
						alt || ctrl || meta || !(key in steps || key === "Home" || key === "End" || key === "Enter" || key === " ") ? undefined : Message.PressedTabKey({ key }),
					{ preventDefault: true })
					.children(flagships.map(({ slug, name, icon }) =>
						h.button.key(slug)
							.attrs({
								type: "button",
								role: "tab",
								id: tabId(slug),
								class: "stage-tab",
								"aria-selected": `${slug === active}`,
								"aria-controls": "app-stage",
								tabindex: slug === active ? "0" : "-1",
							})
							.on("click", Message.ClickedTab({ slug }))
							.on("pointerenter", Message.PointedAtTab({ slug }))
							.on("focus", Message.PointedAtTab({ slug }))
							.children(AppIcon(h, icon, 16), h.span.children(name)))),
				h.div.attrs({ id: "app-stage", class: "stage-frame", role: "tabpanel", "aria-labelledby": tabId(app.slug) }).children(
					h.div.attr("class", "stage-bar").children(
						h.div.attr("class", "stage-title").children(
							h.strong.children(app.name),
							h.span.attr("title", app.template.description).children(app.tagline),
						),
						h.div.attr("class", "stage-actions").children(
							PopoverTrigger(h, { target: "app-pieces" })
								.attrs({ class: "stage-action", "aria-expanded": `${pieces}` })
								.children("Pieces", h.span.attr("class", "stage-count").children(String(parts.length))),
							Popover(h, {
								id: "app-pieces",
								open: pieces,
								onOpenChange: (open) => Message.ToggledPieces({ open }),
								placement: "bottom-end",
								label: `What ${app.name} is built from`,
								children: [
									h.p.attr("class", "pieces-head").children(`${app.name} is built from ${parts.length} pieces`),
									h.ul.attr("class", "pieces-list").children(parts.map((piece) =>
										h.li.key(piece.slug).children(h.a.attr("href", piece.href).children(piece.title)))),
								],
							}),
							h.a.attrs({ class: "stage-action", href: blockHref(app.slug), "aria-label": `${app.name} docs` }).children("Docs"),
							h.a.attrs({ class: "stage-action stage-action--primary", href: previewHref(app.slug) }).children("Open full app", Icon(h, "diagonal", 13)),
						),
					),
					h.div.attr("class", "stage-window").onMount(LeaveOnEscape({})).children(
						h.div.attr("class", "stage-scale").children(
							h.children.heroes(heroId(app.slug)),
						),
					),
				),
				h.p.attr("class", "stage-hint").children(
					"Press ", h.kbd.children("Enter"), " on a tab to use the app with the keyboard, and ", h.kbd.children("Esc"), " to leave it.",
				),
			),
			h.section.attrs({ class: "every-app", "aria-labelledby": "every-app-title" }).children(
				h.div.attr("class", "section-head").children(
					h.div.children(
						h.h2.attr("id", "every-app-title").children("More templates"),
						h.p.attr("class", "section-sub").children("Each installs as a template: pages, sample data and agent tools."),
					),
				),
				h.ul.attrs({ class: "app-grid" }).onMount(LoadStills({})).children(moreApps.map((app) => AppCard(h, app, "h3", "still"))),
			),
		)
	},
})
