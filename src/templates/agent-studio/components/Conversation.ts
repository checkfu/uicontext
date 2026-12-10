import { Component } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import type { Outcome } from "../../../domain/Outcome.ts"
import { Approval } from "../../../Approval.ts"
import { PlanReview } from "../../../PlanReview.ts"
import { ChangeSummary } from "../../../ChangeSummary.ts"
import { Prose } from "../../../Prose.ts"
import { type ToolCall, ToolCallGroup } from "../../../ToolCallGroup.ts"
import { SubagentFold } from "../../../BackgroundTasks.ts"
import { TurnFooter } from "../../../TurnFooter.ts"
import { only } from "../../../Emit.ts"
import { sx } from "../../../Sx.ts"
import { tint } from "../../../tints.stylex.ts"
import { color, corner, density, font, leading, space, stroke, weight, family } from "../../../tokens.stylex.ts"
import { formatBytes } from "../../../domain/Upload.ts"
import { agentPrompt, type Chat, findPartsOf, MAIN_CHAT, modelName, pullRequestLinksIn, relayWords, SETTING_WORDS, settingOf, type Turn, turnFiles, type TurnSetting, type Workspace } from "../domain/Workspace.ts"
import { SettingCard, type SettingSave } from "../../../SettingCard.ts"
import { PullRequestChips } from "./PullRequestChips.ts"
import { artifactHref } from "../routes.ts"
import { formatCount } from "../../../domain/Format.ts"
import { localeOf } from "../../../Locale.ts"
import { FIND_ATTR } from "../../../ChatFind.core.ts"

// A workspace's conversation: the setup that made its worktree, then each turn as the person's
// message and what the agent did, with its tool calls folded into receipts, the files it changed as
// a card, and a footer with the time, tokens and cost. A pending approval sits at the end.

// a page's card carries the whole page kit (viewer, versions, comments): it loads after the conversation
// draws, holding the row's height with the page's link meanwhile
const ArtifactCard = Component.lazy("ArtifactCard", () => import("../../../Artifact.ts").then((module) => module.ArtifactCard))

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.xxl, minWidth: 0, maxInlineSize: 760, marginInline: "auto", inlineSize: "100%" },
	turn: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	prompt: {
		alignSelf: "flex-end",
		maxInlineSize: "min(85%, 560px)",
		paddingInline: space.lg,
		paddingBlock: space.md,
		borderRadius: corner.card,
		backgroundColor: color.raised,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		fontSize: font.base,
		lineHeight: leading.body,
		color: color.fg,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
	},
	promptMeta: { display: "flex", alignItems: "center", gap: space.sm, marginBlockEnd: space.xs, fontSize: font.xs, color: color.muted },
	tag: { paddingInline: space.sm, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.semibold, backgroundColor: color.selected, color: color.muted },
	askTag: { backgroundColor: tint.infoSoft, color: color.info },
	ciTag: { backgroundColor: tint.dangerSoft, color: color.danger },
	reviewList: { margin: 0, paddingInlineStart: space.xl, fontSize: font.sm },
	reviewPath: { fontFamily: family.mono, fontSize: font.xs, color: color.muted },
	text: { fontSize: font.base, lineHeight: leading.prose, color: color.fg, minWidth: 0 },
	setup: { display: "flex", flexDirection: "column", gap: space.xs },
	setupTitle: { margin: 0, fontSize: font.meta, fontWeight: weight.medium, color: color.faint },
	gate: { minWidth: 0 },
	refs: { display: "flex", flexWrap: "wrap", gap: space.xs, marginBlockStart: space.sm, padding: 0, listStyle: "none" },
	ref: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		maxInlineSize: "100%",
		minBlockSize: density.chip,
		paddingInline: space.sm,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		color: color.fg,
		fontSize: font.xs,
		textDecoration: "none",
		cursor: "pointer",
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	refPath: { fontFamily: family.mono },
	refSize: { color: color.faint },
	pageWaiting: { display: "flex", alignItems: "center", minBlockSize: density.listRow, paddingInline: space.md, fontSize: font.sm, color: color.fg },
	asRead: { marginBlockStart: space.sm, fontSize: font.xs, color: color.muted },
	asReadSummary: {
		inlineSize: "fit-content",
		cursor: "pointer",
		borderRadius: corner.control,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	asReadText: {
		margin: 0,
		marginBlockStart: space.xs,
		padding: space.sm,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		fontFamily: family.mono,
		fontSize: font.xs,
		lineHeight: leading.body,
		color: color.fg,
		whiteSpace: "pre-wrap",
		overflowWrap: "anywhere",
	},
})


export interface ConversationOptions<M> {
	readonly workspace: Workspace
	/** the chat to show; the workspace's first when left out */
	readonly chat?: Chat
	readonly now: string
	readonly timeZone: string
	readonly gateOutcome: Outcome | null
	readonly answeredGate: (approve: boolean) => M
	readonly planOutcome?: Outcome | null
	/** the plan was approved, or sent back with a note */
	readonly answeredPlan?: (approve: boolean, note?: string) => M
	readonly openedFile: (path: string) => M
	readonly reviewed: () => M
	/** a file the prompt named with "@" was pressed: show it */
	readonly mentionedFile?: (path: string) => M
	/** a subagent's Open was pressed: follow it in the tasks pane */
	readonly openedTask?: (task: string) => M
	/** a page the agent made was pressed: open it beside the chat; it links to the Pages screen where this is left out */
	readonly openedPage?: (name: string) => M
	/** a setting an answer carries: how saving it went, the person flipping it, and why they can't; none shows where this is left out */
	readonly setting?: { readonly save: (setting: TurnSetting) => SettingSave; readonly changed: (setting: TurnSetting, on: boolean) => M; readonly locked?: string }
	/** the person's thumb on a finished turn ("none" takes it back); no thumbs where this is left out */
	readonly rated?: (turn: string, rating: "up" | "down" | "none") => M
	/** Quote under a turn: its answer goes into the composer as a quote */
	readonly quoted?: (markdown: string) => M
	/** Branch under a turn: a new chat from here */
	readonly branched?: (turn: string) => M
	/** the first turn drawn: a long chat draws its newest turns, and older ones as the reader scrolls up */
	readonly from?: number
}

/** The most turns a chat draws at first, and draws more each time the reader reaches the top. */
export const TURN_PAGE = 10

/**
 * The most rows a page of turns may draw with every tool group open: a message or a group is a row,
 * and so is each call. Ten turns of 50 calls each, every group open, drew 5,300 nodes.
 */
export const ROW_PAGE = 200

const rowsOf = (turn: Turn) => turn.items.reduce((n, item) => n + 1 + (item._tag === "Tools" ? item.calls.length : 0), 0)

/**
 * The first turn drawn: the newest page and the `pages` older ones the reader scrolled back through.
 * A page is up to ten turns, fewer when their rows pass `ROW_PAGE`, and always at least one.
 */
export const turnsFrom = (turns: ReadonlyArray<Turn>, pages: number) => {
	let at = turns.length
	for (let page = 0; page <= pages && at > 0; page++) {
		const end = at
		let rows = 0
		while (at > 0 && end - at < TURN_PAGE && (at === end || rows + rowsOf(turns[at - 1]!) <= ROW_PAGE)) rows += rowsOf(turns[--at]!)
	}
	return at
}

/** The element id of an item in a turn, so the view can open on it. */
export const itemDomId = (workspace: string, item: string) => `turn-item-${workspace}-${item}`

export const Conversation = <M>(h: Html.H<M>, o: ConversationOptions<M>) => {
	const settingCard = (turn: string, setting: TurnSetting, live: NonNullable<ConversationOptions<M>["setting"]>) => {
		const value = settingOf(o.workspace, setting)
		const locked = live.locked ?? value.locked
		return h.div.key(`setting:${setting}`).attrs({ "data-anchor": "" }).children(SettingCard(h, {
			key: `${turn}:${setting}`, ...SETTING_WORDS[setting],
			control: { _tag: "Switch", on: value.on },
			save: live.save(setting),
			...(locked === undefined ? {} : { locked }),
			onChange: (on) => live.changed(setting, on === true),
		}))
	}
	const w = o.workspace
	const setupCalls: ReadonlyArray<ToolCall> = w.setup.map((s, i) => ({
		id: `setup-${i}`, kind: "run", target: s.command,
		status: s.state === "done" ? "succeeded" : s.state === "failed" ? "stopped" : s.state === "running" ? "running" : "queued",
		...(s.duration === undefined ? {} : { duration: s.duration }),
	}))
	const chat = o.chat ?? { id: MAIN_CHAT, title: "Chat", turns: w.turns, queued: w.queued }
	const main = chat.id === MAIN_CHAT
	const lastTurn = chat.turns.at(-1)
	const rated = o.rated
	return h.div.attrs(sx(styles.root)).children(
		main && setupCalls.length > 0 && h.section.attrs({ "aria-label": "Worktree setup", ...sx(styles.setup) }).children(
			h.h2.attrs(sx(styles.setupTitle)).children(setupCalls.every((c) => c.status === "succeeded") ? "Worktree ready" : "Setting up the worktree"),
			ToolCallGroup(h, { key: `${w.id}:setup`, props: { id: `${w.id}:setup`, calls: setupCalls, agentId: `agent-studio-setup:${w.id}` } }),
		),
		(o.from === undefined || o.from === 0 ? chat.turns : chat.turns.slice(o.from)).map((turn) => {
			const files = turnFiles(turn)
			const answer = [...turn.items].reverse().find((i) => i._tag === "Text")
			const elapsed = Date.parse(turn.endedAt ?? o.now) - Date.parse(turn.startedAt)
			const last = turn === lastTurn
			return h.article.key(turn.id).attrs({ "aria-label": `Turn: ${turn.prompt.split("\n")[0]}`, ...sx(styles.turn) }).children(
				h.div.attrs({ "data-anchor": "", ...sx(styles.prompt) }).children(
					(turn.mode !== "code" || turn.comments !== undefined || turn.relay !== undefined) && h.div.attrs(sx(styles.promptMeta)).children(
						turn.relay !== undefined && h.span.attrs(sx(styles.tag, turn.relay.source === "ci" && styles.ciTag)).children(relayWords(turn.relay)),
						turn.mode === "ask" && h.span.attrs(sx(styles.tag, styles.askTag)).children("Ask"),
						turn.mode === "plan" && h.span.attrs(sx(styles.tag, styles.askTag)).children("Plan"),
						turn.comments !== undefined && h.span.attrs(sx(styles.tag)).children(`Review · ${formatCount(turn.comments, "comment")}`),
					),
					turn.comments === undefined
						? h.span.attrs({ [FIND_ATTR]: `${turn.id}:prompt` }).children(turn.prompt)
						: h.ul.attrs(sx(styles.reviewList)).children(turn.prompt.split("\n").map((line, i) => {
							const [where, ...body] = line.split(" — ")
							return h.li.key(String(i)).children(h.span.attrs(sx(styles.reviewPath)).children(where ?? ""), body.length > 0 && ` ${body.join(" — ")}`)
						})),
					// someone else's words reach the agent quoted as data; the person can see exactly how
					turn.relay !== undefined && h.details.attrs(sx(styles.asRead)).children(
						h.summary.attrs(sx(styles.asReadSummary)).children("As the agent reads it"),
						h.pre.attrs(sx(styles.asReadText)).children(agentPrompt(turn)),
					),
					((turn.mentions ?? []).length > 0 || (turn.attachments ?? []).length > 0) && h.ul.attrs({ "aria-label": "Files with this message", ...sx(styles.refs) }).children(
						(turn.mentions ?? []).map((path) => h.li.key(`m:${path}`).children(o.mentionedFile === undefined
							? h.span.attrs({ title: path, ...sx(styles.ref, styles.refPath) }).children(`@${path}`)
							: h.button.attrs({ type: "button", title: `Open ${path}`, ...sx(styles.ref, styles.refPath) }).on("click", o.mentionedFile(path)).children(`@${path}`))),
						(turn.attachments ?? []).map((a) => h.li.key(`a:${a.id}`).children(a.url === undefined
							? h.span.attrs({ title: a.name, ...sx(styles.ref) }).children(a.name, h.span.attrs(sx(styles.refSize)).children(formatBytes(a.size)))
							: h.a.attrs({ href: a.url, target: "_blank", rel: "noreferrer", title: `Open ${a.name}`, ...sx(styles.ref) }).children(a.name, h.span.attrs(sx(styles.refSize)).children(formatBytes(a.size))))),
					),
				),
				turn.items.map((item) => item._tag === "Text"
					? h.div.key(item.id).attrs({ id: itemDomId(w.id, item.id), "data-anchor": "", [FIND_ATTR]: `${turn.id}:${item.id}`, ...sx(styles.text) }).children(
						Prose(h, item.body),
						pullRequestLinksIn(item.body).length > 0 && PullRequestChips(h, { key: `${item.id}:prs`, props: { text: item.body } }),
					)
					: h.div.key(item.id).attrs({ id: itemDomId(w.id, item.id), "data-anchor": "" }).children(
						ToolCallGroup(h, { key: `${turn.id}:${item.id}`, props: { id: `${w.id}:${turn.id}:${item.id}`, calls: item.calls, agentId: `agent-studio-calls:${w.id}:${turn.id}:${item.id}` } }),
					)),
				// what each subagent did, folded to one line; its calls are its own, not the turn's
				(turn.tasks ?? []).filter((task) => task.kind === "subagent").map((task) =>
					h.div.key(`subagent:${task.id}`).attrs({ "data-anchor": "" }).children(SubagentFold(h, { id: `${w.id}:${turn.id}`, task, now: o.now, onOpen: o.openedTask }))),
				// the pages the agent made or revised in this turn
				(turn.artifacts ?? []).map((page) => h.div.key(`page:${page.name}`).attrs({ "data-anchor": "" }).children(ArtifactCard(h, {
					key: `${turn.id}:page:${page.name}`,
					props: { id: `${w.id}/${page.name}`, agentId: `agent-studio-page:${w.id}:${turn.id}:${page.name}`, kind: "page", title: page.title, ...(o.openedPage === undefined ? { href: artifactHref(w.id, page.name) } : {}), detail: `Page · version ${page.version}`, layout: "row" },
					...(o.openedPage === undefined ? {} : { onEmit: only({ RequestedOpen: () => o.openedPage?.(page.name) }) }),
					fallback: () => h.a.attrs({ href: artifactHref(w.id, page.name), ...sx(styles.pageWaiting) }).children(page.title),
				}))),
				// a setting the answer hands over, live
				turn.setting !== undefined && o.setting !== undefined && settingCard(turn.id, turn.setting, o.setting),
				last && main && w.gate !== null && h.div.attrs({ "data-anchor": "", ...sx(styles.gate) }).children(Approval(h, {
					key: `${w.id}:${w.gate.id}`,
					props: {
						id: `${w.id}:${w.gate.id}`, title: w.gate.title, tool: "shell.run", actor: { id: "agent", name: "Agent", kind: "agent" },
						fields: [{ label: "Command", value: w.gate.command, kind: "code" }, { label: "Why", value: w.gate.reason }],
						digest: `${w.id}:${w.gate.id}:${w.gate.command}`,
						choices: [{ id: "approve", label: "Run it", primary: true }, { id: "deny", label: "Don’t run", dismiss: true }],
						// a teammate's workspace you can't change: its owner answers
						can: w.locked === undefined ? ["answer"] : [], ...(w.locked === undefined ? {} : { whoMayAnswer: w.locked }),
						state: { _tag: "Pending" }, timeZone: o.timeZone, locale: localeOf(h, undefined) ?? "en-US", outcome: o.gateOutcome,
					},
					onEmit: { RequestedPick: ({ choice }) => o.answeredGate(choice === "approve") },
				})),
				turn.plan !== undefined && h.div.attrs({ "data-anchor": "", ...sx(styles.gate) }).children(PlanReview(h, {
					key: `${w.id}:${turn.id}:plan`,
					props: {
						id: `${w.id}:${turn.id}`,
						steps: turn.plan.steps,
						...(turn.plan.summary === undefined ? {} : { summary: turn.plan.summary }),
						state: turn.plan.state,
						// only the first chat's newest plan can still be answered
						can: last && main && o.answeredPlan !== undefined && w.locked === undefined ? ["answer"] : [],
						outcome: last && main ? o.planOutcome ?? null : null,
						agentId: `agent-studio-plan:${w.id}:${turn.id}`,
					},
					onEmit: only({
						RequestedApprove: () => o.answeredPlan?.(true),
						RequestedRevise: ({ note }) => o.answeredPlan?.(false, note),
					}),
				})),
				turn.state !== "running" && files.length > 0 && ChangeSummary(h, {
					key: `${turn.id}:changes`,
					props: { id: `${w.id}:${turn.id}`, files, agentId: `agent-studio-changes:${w.id}:${turn.id}` },
					onEmit: { RequestedReview: () => o.reviewed(), RequestedOpen: ({ path }) => o.openedFile(path) },
				}),
				(turn.state !== "running" || (last && (!main || w.gate === null))) && TurnFooter(h, {
					key: `${w.id}:${turn.id}`,
					elapsed: Math.max(0, elapsed),
					at: turn.endedAt ?? undefined,
					state: turn.state,
					timeZone: o.timeZone,
					model: modelName(turn.model),
					...(turn.tokens > 0 ? { tokens: turn.tokens, cost: turn.cost } : {}),
					files: turn.state === "running" ? [] : files,
					copy: answer?._tag === "Text" ? answer.body : undefined,
					openedFile: o.openedFile,
					...(o.quoted === undefined || answer?._tag !== "Text" ? {} : { quoted: o.quoted(answer.body) }),
					...(o.branched === undefined ? {} : { branched: o.branched(turn.id) }),
					...(rated === undefined ? {} : { rating: turn.feedback, rated: (rating: "up" | "down" | "none") => rated(turn.id, rating) }),
				}),
			)
		}),
	)
}
