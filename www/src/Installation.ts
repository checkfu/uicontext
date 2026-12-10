import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Code, CommandBlock, ComponentReference, DocHeader, Section } from "./Docs.ts"
import { agents } from "./agentsGuide.ts"
import { testing } from "./testingGuide.ts"
import { type Guide, type GuideBlock, guideLinks, installation, intro, updating } from "./guides.ts"
import { Icon } from "./icons.ts"
import { InstallBlock } from "./Install.ts"
import { LocaleDemo } from "./LocaleDemo.ts"
import { documented } from "./generated/documented.ts"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import { color, corner, leading, weight } from "../../src/tokens.stylex.ts"
import { Paragraph, prose, spans } from "./prose.ts"
import { waitAttrs } from "./stage.ts"
import { pill } from "./controls.ts"

// The Introduction, Installation and Updating guides: exact commands, the files they make, and the
// code to write, one short step at a time. The words live in guides.ts, which the Markdown twins share.

const styles = stylex.create({
	// numbered steps: a counter in a circle, then the step's title, words and code
	steps: { display: "grid", gap: "1.75rem", margin: 0, padding: 0, listStyle: "none", counterReset: "step" },
	step: {
		position: "relative",
		display: "grid",
		gap: "0.75rem",
		minWidth: 0,
		paddingInlineStart: "2.25rem",
		counterIncrement: "step",
		"::before": {
			content: "counter(step)",
			position: "absolute",
			insetInlineStart: 0,
			top: "0.0625rem",
			display: "grid",
			placeItems: "center",
			width: "1.5rem",
			height: "1.5rem",
			borderWidth: 1,
			borderStyle: "solid",
			borderColor: color.line,
			borderRadius: corner.pill,
			backgroundColor: color.selected,
			color: color.fg,
			fontSize: "0.75rem",
			fontWeight: weight.semibold,
		},
	},
	stepTitle: { margin: 0, fontSize: "0.9375rem" },
	terms: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@media (max-width: 48rem)": "minmax(0, 1fr)" }, gap: "0.75rem", margin: 0 },
	term: { paddingBlock: "1rem", paddingInline: "1.125rem", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.raised },
	termName: { fontWeight: weight.semibold, fontSize: "0.9375rem" },
	termText: { marginTop: "0.25rem", marginInline: 0, marginBottom: 0, color: color.muted, fontSize: "0.875rem", lineHeight: leading.body },
})

const Words = <M>(h: Html.H<M>, text: string): View.Content<M> => Paragraph(h, text)

const Block = <M>(h: Html.H<M>, block: GuideBlock): View.Content<M> => {
	if ("words" in block) return Words(h, block.words)
	if ("command" in block) return CommandBlock(h, block.command, block.label)
	if ("code" in block) return Code(h, block.code, block.label, block.lang)
	if ("install" in block) return InstallBlock(h, { key: block.install, props: { item: block.install } })
	if ("reference" in block) return ComponentReference(h, { key: `${block.reference}:install`, props: { slug: block.reference, part: "install" }, fallback: wait(h) })
	if ("steps" in block) {
		return h.ol.attrs(sx(styles.steps)).children(block.steps.map((step) =>
			h.li.key(step.title).attrs(sx(styles.step)).children(h.h3.attrs(sx(styles.stepTitle)).children(step.title), ...step.blocks.map((inner) => Block(h, inner)))))
	}
	if ("demo" in block) return h.div.attr("class", "preview").children(LocaleDemo(h, { key: "locale-demo" }))
	if ("terms" in block) {
		return h.dl.attrs(sx(styles.terms)).children(block.terms.map(([term, description]) =>
			h.div.key(term).attrs(sx(styles.term)).children(h.dt.attrs(sx(styles.termName)).children(term), h.dd.attrs(sx(styles.termText)).children(spans(h, description, true)))))
	}
	if (block.pills === true) {
		return h.div.attrs(sx(pill.row)).children(block.links.map(({ href, label, primary }) =>
			h.a.key(href).attrs({ href, ...sx(pill.root, primary === true && pill.primary) })
				.children(label, primary === true ? Icon(h, "arrow", 14) : null)))
	}
	return h.p.attrs(sx(prose.paragraph)).children(block.links.map(({ href, label }) => h.a.key(href).attrs({ href, ...sx(prose.link) }).children(label, Icon(h, "arrow", 13))))
}

const wait = <M>(h: Html.H<M>) => (result: { readonly _tag: string }) =>
	h.p.attrs(waitAttrs()).children(result._tag === "Failure" ? "Couldn’t load this part of the page. Reload to retry." : "Loading…")

/** The API reference of the item a guide documents, as its own section after the guide's. */
const referenceOf = (guide: Guide) =>
	guide.sections.flatMap((section) => section.blocks).flatMap((block) => ("reference" in block && documented.has(block.reference) ? [block.reference] : []))

const GuidePage = <M>(h: Html.H<M>, guide: Guide): View.Content<M> => {
	return h.article.attrs({ "data-copy-page": "", ...sx(prose.page) }).children(
		DocHeader(h, { path: guide.path, trail: guide.trail, title: guide.title, description: guide.description }),
		...guide.sections.map((section) => Section(h, section.id, section.title, section.blocks.map((block) => Block(h, block)))),
		...referenceOf(guide).map((slug) => ComponentReference(h, { key: `${slug}:api`, props: { slug, part: "api" }, fallback: wait(h) })),
	)
}

export const Intro = <M>(h: Html.H<M>): View.Content<M> => GuidePage(h, intro)
export const introLinks = guideLinks(intro)
export const Installation = <M>(h: Html.H<M>): View.Content<M> => GuidePage(h, installation)
export const installationLinks = guideLinks(installation)
export const Updating = <M>(h: Html.H<M>): View.Content<M> => GuidePage(h, updating)
export const updatingLinks = guideLinks(updating)
export const AgentSetup = <M>(h: Html.H<M>): View.Content<M> => GuidePage(h, agents)
export const agentSetupLinks = guideLinks(agents)
export const Testing = <M>(h: Html.H<M>): View.Content<M> => GuidePage(h, testing)
/** A guide that took over an item's page: Start an app, Localization, Canvas model. */
export const ItemGuide = <M>(h: Html.H<M>, guide: Guide): View.Content<M> => GuidePage(h, guide)
/** Its table of contents, with the API reference the page adds. */
export const itemGuideLinks = (guide: Guide) => [...guideLinks(guide), ...referenceOf(guide).map(() => ["api", "API reference"] as const)]
export const testingLinks = guideLinks(testing)
