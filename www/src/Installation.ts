import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Code, CommandBlock, DocHeader, pageNeighbors, Section } from "./Docs.ts"
import { agents } from "./agentsGuide.ts"
import { testing } from "./testingGuide.ts"
import { type Guide, type GuideBlock, guideLinks, installation, intro, updating } from "./guides.ts"
import { Icon } from "./icons.ts"
import { InstallBlock } from "./Install.ts"
import { LocaleDemo } from "./LocaleDemo.ts"

// The Introduction, Installation and Updating guides: exact commands, the files they make, and the
// code to write, one short step at a time. The words live in guides.ts, which the Markdown twins share.

/** Text with `code` spans, written as one string. */
const spans = <M>(h: Html.H<M>, text: string) =>
	text.split(/(`[^`]+`)/u).map((part) => (part.startsWith("`") ? h.code.children(part.slice(1, -1)) : part))

const Words = <M>(h: Html.H<M>, text: string): View.Content<M> => h.p.children(spans(h, text))

const Block = <M>(h: Html.H<M>, block: GuideBlock): View.Content<M> => {
	if ("words" in block) return Words(h, block.words)
	if ("command" in block) return CommandBlock(h, block.command, block.label)
	if ("code" in block) return Code(h, block.code, block.label, block.lang)
	if ("install" in block) return InstallBlock(h, { key: block.install, props: { item: block.install } })
	if ("steps" in block) {
		return h.ol.attr("class", "doc-steps").children(block.steps.map((step) =>
			h.li.key(step.title).children(h.h3.children(step.title), ...step.blocks.map((inner) => Block(h, inner)))))
	}
	if ("demo" in block) return h.div.attr("class", "preview").children(LocaleDemo(h, { key: "locale-demo" }))
	if ("terms" in block) {
		return h.dl.attr("class", "layer-list").children(block.terms.map(([term, description]) =>
			h.div.key(term).children(h.dt.children(term), h.dd.children(spans(h, description)))))
	}
	if (block.pills === true) {
		return h.div.attr("class", "inline-links").children(block.links.map(({ href, label, primary }) =>
			h.a.key(href).attrs({ href, class: primary === true ? "pill-link pill-link--primary" : "pill-link" })
				.children(label, primary === true ? Icon(h, "arrow", 14) : null)))
	}
	return h.p.children(block.links.map(({ href, label }) => h.a.key(href).attr("href", href).children(label, Icon(h, "arrow", 13))))
}

const GuidePage = <M>(h: Html.H<M>, guide: Guide): View.Content<M> => {
	const [previous, next] = pageNeighbors(guide.path)
	return h.article.attrs({ class: "doc-page", "data-copy-page": "" }).children(
		DocHeader(h, { path: guide.path, trail: guide.trail, title: guide.title, description: guide.description, previous, next }),
		...guide.sections.map((section) => Section(h, section.id, section.title, section.blocks.map((block) => Block(h, block)))),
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
export const testingLinks = guideLinks(testing)
