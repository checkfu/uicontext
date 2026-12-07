import type { Citation, ToolCall } from "../../../Conversation.core.ts"
import { chart, component, document, type Existing, type Made, page, revise } from "./artifacts.ts"
import { lookup, research } from "./research.ts"
import { formatNumber } from "../../../domain/Format.ts"

// The sample assistant's answers, written from the prompt's own words, so a demo reads like a real
// model: a comparison gets a table, "code", "function" or "helper" gets code, a plan gets steps,
// "write" gets prose. A web page, a chart, a launch post or a component becomes an artifact that
// opens beside the chat, and a follow-up ("make it dark") writes its next version. Research
// searches, reads and cites. A quick question gets a one-line answer. A prompt it can't place gets
// its request restated and one question back, never an unrelated answer. Delete this file once a
// model answers.

/** What shape an answer takes. */
export type AnswerKind =
	| "research"
	| "revise"
	| "quick"
	| "page"
	| "chart"
	| "document"
	| "component"
	| "compare"
	| "code"
	| "plan"
	| "write"
	| "explain"
	| "debug"
	| "summarize"
	| "ideas"
	| "image"
	| "long"
	| "huge-code"
	| "clarify"

export interface Answer {
	readonly kind: AnswerKind
	/** what it says; with an artifact, what it says before it */
	readonly text: string
	/** what a reasoning model thinks first */
	readonly reasoning: string
	/** the tools it calls first, finished */
	readonly calls?: ReadonlyArray<ToolCall>
	/** the sources its `[n]` markers name */
	readonly citations?: ReadonlyArray<Citation>
	/** what it makes; `id` when it's the next version of one the chat has */
	readonly made?: Made & { readonly id?: string }
	/** what it says after the artifact */
	readonly after?: string
}

/** What the answer can see besides the prompt. */
export interface AnswerContext {
	/** research is on: search, read and cite */
	readonly research?: boolean
	/** the newest artifact in the chat, for a follow-up to revise */
	readonly artifact?: Existing
	/** the files in the chat's project, which it reads before answering */
	readonly files?: ReadonlyArray<string>
}

/** A summary drawn from the project file the prompt names, or the first one. */
const fromKnowledge = (prompt: string, files: ReadonlyArray<string>): Answer => {
	const words = prompt.toLowerCase().split(/\W+/u).filter((w) => w.length > 3)
	const file = files.find((f) => words.some((w) => f.toLowerCase().includes(w))) ?? files[0]!
	const points = /brief/iu.test(file)
		? ["**Launch:** March 3, on iOS and Android at once.", "**Goal:** 20,000 signups in the first month, 35% of them active in week two.", "**Biggest risk:** app review timing. Submit by February 20.", "**The ask:** approve the $40,000 launch budget this week."]
		: ["**What it covers:** the decisions so far, and who owns each.", "**What changed:** the scope is smaller, and the date holds.", "**Open question:** who signs off on the final copy."]
	return {
		kind: "summarize",
		text: `From **${file}**:\n\n${points.map((p) => `- ${p}`).join("\n")}\n\nWant it as a three-line message you can paste?`,
		reasoning: `They want a summary of a project file: ${file}. Lead with the date and the decision needed.`,
	}
}

const REVISE = /\b(?:make it|make the|change|update|revise|turn it|switch|add|remove|shorter|longer|darker|lighter|dark|warmer|more|less|instead|as a (?:line|bar)|redo|again|tweak|fix)\b/u

const has = (text: string, pattern: RegExp) => pattern.test(text)

/** The kind of answer a prompt gets: the first rule its words match, in this order. */
export const kindOf = (prompt: string, hasImage = false, context: AnswerContext = {}): AnswerKind => {
	const text = ` ${prompt.toLowerCase()} `
	if (hasImage) return "image"
	if (context.research === true || has(text, /^\s*(?:research|look up|dig into|investigate)\b|find sources/u)) return "research"
	if (context.artifact !== undefined && REVISE.test(text) && !has(text, /landing page|\bchart\b|announcement|component/u)) return "revise"
	if (has(text, /\bconvert\b.*\d|\d\s*°?\s*(?:f|fahrenheit|c|celsius)\s+(?:to|in)\s|tablespoons? in a cup/u)) return "quick"
	if (has(text, /\bcompare\b|\bversus\b|\bvs\.?\s|\bor\b.+\bwhich\b|which is better|difference between|pros and cons/u)) return "compare"
	if (has(text, /landing page|web ?page|website|home ?page|\bhtml\b/u)) return "page"
	if (has(text, /\bchart\b|\bgraph\b|\bplot\b|visuali[sz]e|dashboard/u)) return "chart"
	if (has(text, /\bcomponent\b.*\b(?:pricing|table|card|form|modal)|\b(?:pricing|table|card|form|modal)\b.*\bcomponent\b/u)) return "component"
	if (has(text, /launch (?:post|announcement)|announcement|blog post|press release|one-pager/u)) return "document"
	if (has(text, /500[- ]line|five hundred lines/u)) return "huge-code"
	if (has(text, /full guide|in depth|everything about|long answer/u)) return "long"
	if (has(text, /\berror\b|\bbug\b|crash|stuck|not working|doesn't work|fails?\b|failing|broken|crashloop|exception|\bdebug/u)) return "debug"
	if (has(text, /summari[sz]e|summary|tl;?dr|key points/u)) return "summarize"
	if (has(text, /\bideas?\b|questions for|brainstorm|\bnames?\s+for\b|suggest (some|a few)|\boptions for\b/u)) return "ideas"
	if (has(text, /\bplan\b|\btrip\b|itinerary|roadmap|\bsteps\b|checklist|schedule|how (do|can|should) i (get|set|start)/u)) return "plan"
	if (has(text, /\bcode\b|function|helper|\bscript\b|regex|typescript|javascript|python|\bsql\b|\bquery\b|\bclass\b|component|snippet|implement/u)) return "code"
	if (has(text, /\b(re)?write\b|\bdraft\b|\bemail\b|\breply to\b|\bpost\b|\bcopy\b|cover letter|\bmessage to\b|\bpolish\b/u)) return "write"
	if (has(text, /explain|what (is|are|does)|how does|why (is|does|do)|\bmeaning of\b|teach me/u)) return "explain"
	return "clarify"
}

// --- the prompt's words ----------------------------------------------------------------------------

const POLITE = /^(?:(?:please|hey|hi|ok|okay|so|can you|could you|would you|will you|help me|i need(?: you)? to|i want(?: you)? to|i'd like(?: you)? to|let's)[\s,]+)+/iu

/** The request without its politeness, its verb or its end punctuation. */
const subjectOf = (prompt: string, verb?: RegExp) => {
	let s = prompt.trim().split("\n")[0]!.replace(/[?.!]+$/u, "").replace(POLITE, "")
	if (verb !== undefined) s = s.replace(verb, "")
	s = s.replace(/^(?:me\s+)?(?:a|an|the|some)\s+/iu, "").trim()
	return s === "" ? prompt.trim() : s
}

const capital = (s: string) => (s === "" ? s : s[0]!.toUpperCase() + s.slice(1))

/** "parse csv rows" → "parseCsvRows" */
const camel = (words: string) => {
	const parts = words.toLowerCase().replace(/[^a-z0-9 ]/gu, " ").split(/\s+/u).filter((w) => w !== "" && !STOP.has(w)).slice(0, 3)
	return parts.length === 0 ? "handle" : parts.map((w, i) => (i === 0 ? w : capital(w))).join("")
}
const STOP = new Set(["a", "an", "the", "to", "for", "of", "in", "on", "with", "that", "and", "or", "my", "our", "your", "function", "helper", "code", "write", "some", "me", "typescript", "javascript", "python", "small", "simple", "quick"])

const languageOf = (text: string) =>
	/python/iu.test(text) ? "python" : /\bsql\b|query|window function/iu.test(text) ? "sql" : /\bgo\b|golang/iu.test(text) ? "go" : "ts"

// --- comparisons -----------------------------------------------------------------------------------

interface Side { readonly name: string; readonly cells: ReadonlyArray<string> }
interface Pair { readonly match: RegExp; readonly rows: ReadonlyArray<string>; readonly a: Side; readonly b: Side; readonly pick: (context: string) => string; readonly code?: string }

const pairs: ReadonlyArray<Pair> = [
	{
		match: /postgres|sqlite/iu,
		rows: ["Setup", "Concurrent writers", "Where it runs", "Size it handles well", "Backups"],
		a: { name: "Postgres", cells: ["A server to install, run and upgrade", "Many at once", "A separate process or a managed host", "Terabytes", "pg_dump or the host's snapshots"] },
		b: { name: "SQLite", cells: ["A library and one file", "One at a time (WAL lets readers keep going)", "Inside your app's process", "Tens of gigabytes", "Copy the file, or use the backup API"] },
		pick: (context) => /desktop|mobile|offline|embedded|local|single.user|electron|tauri/iu.test(context)
			? "For a desktop app, **SQLite** is the natural fit: it ships inside the app, needs no server, and the whole database is one file you can back up or sync."
			: /\b(small|internal|admin|five|5|few|handful)\b/iu.test(context)
				? "For a small internal tool, **SQLite** is enough: a handful of people rarely write at the same moment, there's no server to run, and backups are a copy of one file. Move to Postgres if several services need to write to it."
			: /web|server|saas|multi|users|analytics|customers/iu.test(context)
				? "For a service many people use at once, **Postgres** is the safer choice: concurrent writers, roles, and room to grow."
				: "Pick **SQLite** when one app owns the data on one machine, and **Postgres** when several processes or people write at once.",
		code: "```ts\n// SQLite: the database is a file next to the app\nimport Database from \"better-sqlite3\"\nconst db = new Database(\"app.db\")\nconst notes = db.prepare(\"select id, title from notes order by updated_at desc limit ?\").all(20)\n\n// Postgres: a pool of connections to a server\nimport { Pool } from \"pg\"\nconst pool = new Pool({ connectionString: process.env.DATABASE_URL })\nconst { rows } = await pool.query(\"select id, title from notes order by updated_at desc limit $1\", [20])\n```",
	},
	{
		match: /\brest\b|graphql/iu,
		rows: ["Shape of a request", "Caching", "Over-fetching", "Tooling", "Best for"],
		a: { name: "REST", cells: ["One URL per resource", "HTTP caching works out of the box", "Common: endpoints return fixed shapes", "Any HTTP client", "Public APIs, simple CRUD"] },
		b: { name: "GraphQL", cells: ["One endpoint, the client asks for fields", "Needs a client cache (by id)", "Rare: ask for exactly what you need", "A schema, codegen, a client library", "Apps with many screens over related data"] },
		pick: () => "If your API is public or mostly CRUD, start with **REST**. If one app needs many related shapes and you control both ends, **GraphQL** pays for its setup.",
		code: "```ts\n// REST\nconst order = await fetch(`/api/orders/${id}?include=items`).then((r) => r.json())\n\n// GraphQL\nconst { order } = await client.request(gql`query ($id: ID!) { order(id: $id) { total items { name qty } } }`, { id })\n```",
	},
]

const sidesOf = (subject: string): readonly [string, string] | undefined => {
	const m = /(.+?)\s+(?:and|vs\.?|versus|or|with)\s+(.+?)(?:\s+(?:for|in|on|when|,|with a|with an)\b.*)?$/iu.exec(subject.replace(/^(?:between\s+)/iu, ""))
	return m === null ? undefined : [capital(m[1]!.trim()), capital(m[2]!.trim())]
}

const compare = (prompt: string, variant: number): Answer => {
	const subject = subjectOf(prompt, /^(?:compare|what's the difference between|what is the difference between|difference between)\s+/iu)
	const context = / for (.+?)(?:,| with |$)/iu.exec(subject)?.[1] ?? ""
	const wantsCode = /\bcode\b|sample|example|snippet|show me how/iu.test(prompt)
	const pair = pairs.find((p) => p.match.test(prompt))
	const table = (rows: ReadonlyArray<string>, a: Side, b: Side) =>
		[`| | ${a.name} | ${b.name} |`, "|---|---|---|", ...rows.map((row, i) => `| ${row} | ${a.cells[i]} | ${b.cells[i]} |`)].join("\n")
	if (pair !== undefined) {
		const intro = variant % 2 === 0 ? `${pair.pick(prompt)}` : `Short answer: ${pair.pick(prompt).replace(/^For /u, "for ")}`
		return {
			kind: "compare",
			text: [intro, table(pair.rows, pair.a, pair.b), wantsCode && pair.code !== undefined ? `The same query in both:\n\n${pair.code}` : "", context === "" ? "" : `For ${context}, the rows that matter most are the first two.`].filter((s) => s !== "").join("\n\n"),
			reasoning: `They want ${pair.a.name} against ${pair.b.name}${context === "" ? "" : ` for ${context}`}. A table makes the trade-offs scannable${wantsCode ? ", and they asked for code too" : ""}. Lead with the recommendation.`,
		}
	}
	const [a, b] = sidesOf(subject) ?? ["Option A", "Option B"]
	const rows = ["What it's best at", "Setup effort", "Cost to run", "What to check first"]
	const side = (name: string): Side => ({ name, cells: [`Check where ${name} is strongest for you`, "Try it on one real task", "Price it at your expected volume", `A known limit of ${name} you can't live with`] })
	return {
		kind: "compare",
		text: [
			`I don't have reliable specifics on ${a} versus ${b}${context === "" ? "" : ` for ${context}`}, so here's how I'd decide between them in an afternoon:`,
			table(rows, side(a), side(b)),
			`Tell me what you'll use it for and I'll fill in the table with specifics.`,
		].join("\n\n"),
		reasoning: `Compare ${a} and ${b}. Without solid facts, give a decision table and ask for the use case.`,
	}
}

// --- code ------------------------------------------------------------------------------------------

const snippets: ReadonlyArray<{ readonly match: RegExp; readonly intro: string; readonly code: string; readonly after: string }> = [
	{
		match: /retry|backoff/iu,
		intro: "Here's a small helper with exponential backoff and jitter:",
		code: "```ts\nexport const withRetry = async <A>(\n  run: () => Promise<A>,\n  { attempts = 5, base = 250, cap = 8_000 } = {},\n): Promise<A> => {\n  for (let attempt = 1; ; attempt++) {\n    try {\n      return await run()\n    } catch (error) {\n      if (attempt >= attempts || !isRetryable(error)) throw error\n      // full jitter: a random wait up to the backoff, so clients don't retry in lockstep\n      const backoff = Math.min(cap, base * 2 ** (attempt - 1))\n      await sleep(Math.random() * backoff)\n    }\n  }\n}\n\nconst isRetryable = (error: unknown) =>\n  error instanceof HttpError ? error.status === 429 || error.status >= 500 : true\n```",
		after: "Only retry what can succeed later: a 400 fails every time, a 429 or a 503 may not.",
	},
	{
		match: /debounce/iu,
		intro: "A debounce that keeps the latest arguments and can be cancelled:",
		code: "```ts\nexport const debounce = <A extends ReadonlyArray<unknown>>(run: (...args: A) => void, wait = 250) => {\n  let timer: ReturnType<typeof setTimeout> | undefined\n  const debounced = (...args: A) => {\n    clearTimeout(timer)\n    timer = setTimeout(() => run(...args), wait)\n  }\n  debounced.cancel = () => clearTimeout(timer)\n  return debounced\n}\n```",
		after: "Call `cancel()` when the component unmounts, so a late call doesn't fire into nothing.",
	},
	{
		match: /slug/iu,
		intro: "A slug that survives accents and punctuation:",
		code: "```ts\nexport const slugify = (text: string) =>\n  text\n    .normalize(\"NFKD\")\n    .replace(/[\\u0300-\\u036f]/g, \"\")\n    .toLowerCase()\n    .replace(/[^a-z0-9]+/g, \"-\")\n    .replace(/^-|-$/g, \"\")\n```",
		after: "`slugify(\"Café déjà vu!\")` gives `cafe-deja-vu`.",
	},
	{
		match: /running total|window function|cumulative/iu,
		intro: "A running total with a window function:",
		code: "```sql\nselect\n  day,\n  revenue,\n  sum(revenue) over (order by day rows between unbounded preceding and current row) as running_total\nfrom daily_revenue\norder by day;\n```",
		after: "Add `partition by account_id` inside `over (...)` to restart the total for each account.",
	},
	{
		match: /\bcpf\b/iu,
		intro: "A pattern for CPF numbers, with or without punctuation, plus the check digits a pattern can't verify:",
		code: "```ts\nexport const CPF = /^\\d{3}\\.?\\d{3}\\.?\\d{3}-?\\d{2}$/\n\nexport const isValidCpf = (input: string) => {\n  const digits = input.replace(/\\D/g, \"\")\n  if (!CPF.test(input) || /^(\\d)\\1{10}$/.test(digits)) return false\n  const check = (length: number) => {\n    const sum = [...digits.slice(0, length)].reduce((s, d, i) => s + Number(d) * (length + 1 - i), 0)\n    return ((sum * 10) % 11) % 10\n  }\n  return check(9) === Number(digits[9]) && check(10) === Number(digits[10])\n}\n```",
		after: "The regex checks the shape; `isValidCpf` also checks the two digits at the end.",
	},
]

const code = (prompt: string, variant: number): Answer => {
	const known = snippets.find((s) => s.match.test(prompt))
	if (known !== undefined) {
		return {
			kind: "code",
			text: variant % 2 === 0 ? `${known.intro}\n\n${known.code}\n\n${known.after}` : `${known.code}\n\n${known.after} Want tests for it?`,
			reasoning: `They want code. ${known.intro} Keep it small and typed, and note the one detail that bites in production.`,
		}
	}
	const subject = subjectOf(prompt, /^(?:write|create|make|build|implement|give me|show me)\s+/iu).replace(/^(?:a|an)\s+/iu, "")
	const task = subject.replace(/^(?:function|helper|script|snippet|regex|query)\s+(?:to|that|for)\s+/iu, "")
	const name = camel(task)
	const language = languageOf(prompt)
	const body = language === "python"
		? `\`\`\`python\ndef ${name.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}(value):\n    """${capital(task)}."""\n    if value is None:\n        raise ValueError("value is required")\n    # the core of the work goes here\n    return value\n\`\`\``
		: language === "sql"
			? `\`\`\`sql\n-- ${capital(task)}\nselect *\nfrom your_table\nwhere created_at >= now() - interval '30 days'\norder by created_at desc;\n\`\`\``
			: `\`\`\`ts\n/** ${capital(task)}. */\nexport const ${name} = <A>(input: A): A => {\n  if (input === undefined || input === null) throw new TypeError("${name} needs an input")\n  // the core of the work goes here\n  return input\n}\n\`\`\``
	return {
		kind: "code",
		text: `Here's a starting point for ${task}:\n\n${body}\n\nTell me the input and the output you expect (an example of each is enough) and I'll fill in the body.`,
		reasoning: `They want code to ${task}. The details aren't clear, so give the shape and ask for an example input and output.`,
	}
}

// --- plans, prose, explanations ----------------------------------------------------------------------

const plan = (prompt: string, variant: number): Answer => {
	const subject = subjectOf(prompt, /^(?:plan|make a plan for|give me a plan for|create a plan for|what are the steps (?:to|for)|steps (?:to|for))\s+/iu)
	const weeks = Number(/(\d+)[- ]weeks?/iu.exec(prompt)?.[1] ?? /\b(six|four|eight|two|three)[- ]weeks?/iu.exec(prompt)?.[1]?.replace(/two/u, "2").replace(/three/u, "3").replace(/four/u, "4").replace(/six/u, "6").replace(/eight/u, "8") ?? 0)
	const phases = ["Decide what done looks like, in one sentence, and who signs it off", "List the work and cut everything that isn't needed for done", "Do the riskiest piece first, while there's time to change course", "Show it to the people it's for, and fix what they trip on", "Finish, write down what you learned, and tell everyone it's done"]
	const steps = weeks > 0
		? phases.map((p, i) => `**Week ${Math.max(1, Math.round(((i + 1) / phases.length) * weeks))}:** ${p}`)
		: phases.map((p, i) => `${i + 1}. ${p}`)
	return {
		kind: "plan",
		text: `${variant % 2 === 0 ? `Here's a plan for ${subject}:` : `A plan for ${subject} in ${phases.length} steps:`}\n\n${weeks > 0 ? steps.map((s) => `- ${s}`).join("\n") : steps.join("\n")}\n\nThe step that usually slips is the third one; start it early.`,
		reasoning: `A plan for ${subject}${weeks > 0 ? ` over ${weeks} weeks` : ""}. Steps in order, the risky one early.`,
	}
}

const write = (prompt: string, variant: number): Answer => {
	const subject = subjectOf(prompt, /^(?:re)?write\s+|^draft\s+|^polish\s+/iu)
	const email = /email|reply|message|note to/iu.test(prompt)
	const to = /(?:to|for)\s+([A-Z][a-z]+)/u.exec(prompt)?.[1]
	const text = email
		? `Here's a draft:\n\n> ${to === undefined ? "Hi," : `Hi ${to},`}\n>\n> A quick note about ${subject.replace(/^(?:an?\s+)?(?:email|reply|message)\s+(?:to\s+\w+\s+)?(?:about|saying|on)?\s*/iu, "")}. I wanted you to have it before the end of the day, so you can plan around it.\n>\n> If anything here doesn't match what you expected, reply and we'll sort it out.\n>\n> Thanks,\n\nWant it shorter, or warmer?`
		: `${variant % 2 === 0 ? "Here's a version you can use:" : "Another take, a little tighter:"}\n\n${capital(subject)} comes down to one thing: what the reader should do next. Lead with that, give the one reason it matters, and leave out the history unless someone asks. Short sentences, plain words, and a clear ask at the end.\n\nPaste the original if you'd like me to rewrite it line by line.`
	return { kind: "write", text, reasoning: `They want writing: ${subject}. Plain words, the ask up front.` }
}

const explain = (prompt: string): Answer => {
	if (/crdt/iu.test(prompt)) {
		return {
			kind: "explain",
			text: "A **CRDT** (conflict-free replicated data type) is a data structure that several people can edit at once, offline, and that always merges to the same result without a server deciding who wins.\n\nThe trick is to design edits so that order doesn't matter:\n\n- A **counter** keeps one number per person and sums them.\n- A **set** remembers what was added and removed, with unique tags.\n- **Text** gives every character an id between its neighbours, so two insertions at one spot both survive.\n\nThe cost is memory: a CRDT remembers more than the visible value.",
			reasoning: "Explain CRDTs without math: commutative merges, then counter, set and text.",
		}
	}
	const subject = subjectOf(prompt, /^(?:explain|what (?:is|are|does)|how does|why (?:is|does|do)|teach me(?: about)?)\s+/iu)
	return {
		kind: "explain",
		text: `**${capital(subject)}**, in plain words:\n\n- **What it is:** start from the problem it solves, not the definition.\n- **How it works:** one example you can picture, end to end.\n- **Where it breaks:** the case people get wrong the first time.\n\nWhich of these do you want first, and how much do you already know about ${subject}?`,
		reasoning: `Explain ${subject}. Their level is unclear: give the outline and ask where to start.`,
	}
}

const debug = (prompt: string): Answer => {
	if (/crashloop/iu.test(prompt)) {
		return {
			kind: "debug",
			text: "`CrashLoopBackOff` means the container starts, exits, and Kubernetes waits longer each time before restarting it. Work through it in this order:\n\n1. `kubectl logs <pod> --previous` shows why the last run died.\n2. `kubectl describe pod <pod>` shows the exit code and events (137 is out of memory, 1 is your app).\n3. Check the command and environment: a missing variable or secret is the usual cause.\n4. Check the liveness probe isn't killing a slow start.",
			reasoning: "CrashLoopBackOff: logs of the previous container first, then describe for exit code and events.",
		}
	}
	const subject = subjectOf(prompt)
	return {
		kind: "debug",
		text: `Let's narrow down ${subject.length > 80 ? "this" : `“${subject}”`}:\n\n1. **Reproduce it** with the smallest input you can, and note the exact error text.\n2. **Check what changed** since it last worked: a deploy, a dependency, a config value.\n3. **Read the first error**, not the last; later ones are usually fallout.\n4. **Bisect**: turn off half of what's involved and see which half it follows.\n\nPaste the full error and the code around it, and I'll point at the likely line.`,
		reasoning: `Something is failing: ${subject}. Give a debugging order and ask for the error text.`,
	}
}

const summarize = (prompt: string): Answer => {
	const pasted = prompt.split("\n").slice(1).join(" ").trim() || (/:\s*(.{80,})$/su.exec(prompt)?.[1] ?? "")
	if (pasted === "") {
		const subject = subjectOf(prompt, /^(?:summari[sz]e|give me a summary of|tl;?dr( of)?)\s+/iu)
		return {
			kind: "summarize",
			text: `Happy to summarize ${subject}. Paste the text (or attach the file) and tell me who the summary is for; a summary for an exec reads differently from one for the team doing the work.`,
			reasoning: "Nothing to summarize yet: ask for the text and the audience.",
		}
	}
	const sentences = pasted.split(/(?<=[.!?])\s+/u).filter((s) => s.length > 20).slice(0, 4)
	return {
		kind: "summarize",
		text: `The short version:\n\n${sentences.map((s) => `- ${s}`).join("\n")}`,
		reasoning: "Pull the sentences that carry the decisions and numbers.",
	}
}

const ideas = (prompt: string, variant: number): Answer => {
	const subject = subjectOf(prompt, /^(?:give me|suggest|brainstorm|come up with)\s+(?:some\s+|a few\s+|\d+\s+)?/iu)
	const naming = /\bnames?\b/iu.test(prompt)
	const pool = naming
		? ["Shipwright", "Dispatch", "Lighthouse", "Tugboat", "Relay", "Harbor", "Foreman", "Courier"]
		: ["Start with the smallest version you could try this week", "Borrow what works from a team that already does it", "Ask the three people closest to the problem what they'd change", "Remove a step instead of adding one", "Make it visible: a weekly number everyone can see", "Run it as a two-week experiment with a clear stop"]
	const picks = [...pool.slice(variant % 3), ...pool.slice(0, variant % 3)].slice(0, 5)
	return {
		kind: "ideas",
		text: `${naming ? `Some names for ${subject.replace(/^names?\s+for\s+/iu, "")}:` : `A few ideas for ${subject.replace(/^ideas?\s+(?:for|about)\s+/iu, "")}:`}\n\n${picks.map((p, i) => `${i + 1}. ${naming ? `**${p}**` : p}`).join("\n")}\n\nWant more in one direction? Tell me which one you like.`,
		reasoning: `Brainstorm ${subject}. Five varied options, then ask which direction to pursue.`,
	}
}

const clarify = (prompt: string): Answer => {
	const subject = subjectOf(prompt)
	const short = subject.length > 90 ? `${subject.slice(0, 87).trimEnd()}…` : subject
	return {
		kind: "clarify",
		text: `You're asking about “${short}”. I can take this a few ways, so one question first: **what do you want to end up with**, a decision, a draft, or an explanation?\n\nIf it helps, tell me who it's for and any constraint (time, budget, tools), and I'll keep the answer to what you need.`,
		reasoning: "The request is open. Restate it and ask the one question that decides the shape of the answer.",
	}
}

// --- the worst cases -------------------------------------------------------------------------------

/** A 20,000-character answer: a guide long enough to scroll for a while. */
const longGuide = (prompt: string): Answer => {
	const subject = subjectOf(prompt, /^(?:write\s+)?(?:the\s+)?(?:full guide|guide)\s+(?:to|on|for)?\s*|^everything about\s+/iu)
	const sections = ["Why teams adopt it", "Before you start", "Setting up the project", "Modelling the data", "Handling errors", "Testing", "Deploying", "Watching it in production", "Common mistakes", "Where to go next"]
	const paragraph = (n: number) =>
		`Step ${n} is where most teams either save a week or lose one. Write down what you expect to happen, run it against real data, and compare the two before moving on. When they disagree, the disagreement is the finding: it tells you which assumption was wrong, and it's cheaper to learn that now than after the first customer does. Keep the notes next to the code, so the next person reads why it's shaped this way instead of guessing.`
	let text = `# The complete guide${subject === prompt.trim() ? "" : `: ${subject}`}\n\nThis guide walks through the whole path, from an empty folder to a service you can leave running over a holiday weekend.\n\n`
	for (const [i, section] of sections.entries()) {
		text += `## ${i + 1}. ${section}\n\n`
		for (let p = 0; p < 4; p++) text += `${paragraph(i * 4 + p + 1)}\n\n`
		if (i === 3) text += `${[`| | Postgres | SQLite |`, "|---|---|---|", "| Setup | A server | One file |", "| Writers | Many | One at a time |"].join("\n")}\n\n`
		if (i === 4) text += `${snippets[0]!.code}\n\n`
	}
	return { kind: "long", text: text.trimEnd(), reasoning: "They asked for everything. Structure it in numbered sections so it scans." }
}

/** A 500-line code block: a generated lookup table, as a model writes when asked for one. */
const hugeCode = (): Answer => {
	const lines = ["```ts", "// Country calling codes, generated from the 2026 numbering plan", "export const callingCodes: ReadonlyArray<readonly [string, string]> = ["]
	for (let i = 0; i < 494; i++) lines.push(`  ["region-${String(i + 1).padStart(3, "0")}", "+${(i * 7) % 999 + 1}"], // ${["Pacific", "Atlantic", "Indian", "Arctic"][i % 4]} zone, group ${Math.floor(i / 25) + 1}`)
	lines.push("]", "```")
	return {
		kind: "huge-code",
		text: `Here's the full table, 500 lines:\n\n${lines.join("\n")}\n\nIt's sorted by region id; sort by code with \`callingCodes.toSorted(([, a], [, b]) => a.localeCompare(b))\`.`,
		reasoning: "A long generated table; keep it in one block.",
	}
}

const image = (): Answer => ({
	kind: "image",
	text: "The screenshot shows the **checkout error** \"Card declined: do_not_honor\" on the payment step.\n\nThat code comes from the card's bank, not from your app, so retrying won't help. What you can do:\n\n- Show a clearer message: *\"Your bank declined this card. Try another card or contact your bank.\"*\n- Log the decline code so support can tell it apart from a fraud block\n- Offer a second payment method right on that screen",
	reasoning: "The image is a checkout screen with a decline code do_not_honor. That's issuer-side. Suggest messaging and logging.",
})

// --- quick answers ---------------------------------------------------------------------------------

const quick = (prompt: string): Answer => {
	const f = /(-?\d+(?:\.\d+)?)\s*°?\s*f(?:ahrenheit)?\b/iu.exec(prompt)
	const c = /(-?\d+(?:\.\d+)?)\s*°?\s*c(?:elsius)?\b/iu.exec(prompt)
	if (f !== null) {
		const value = Number(f[1])
		const celsius = Math.round(((value - 32) * 5) / 9)
		return { kind: "quick", text: `**${formatNumber(celsius, "en-US")} °C.** ${value === 350 ? "Most ovens round it to 180 °C." : `(${formatNumber(value, "en-US")} °F)`}`, reasoning: "(F − 32) × 5/9." }
	}
	if (c !== null) {
		const value = Number(c[1])
		return { kind: "quick", text: `**${formatNumber(Math.round(value * 9 / 5 + 32), "en-US")} °F.**`, reasoning: "C × 9/5 + 32." }
	}
	return { kind: "quick", text: "**16 tablespoons** in a US cup.", reasoning: "A US cup is 16 tablespoons." }
}

// --- artifacts --------------------------------------------------------------------------------------

const made = (kind: AnswerKind, prompt: string): Answer => {
	switch (kind) {
		case "page":
			return { kind, text: "Here's a landing page: a hero with one ask, three plans with the middle one featured, how it works, and a footer.", made: page(prompt), after: "Want a questions section, or a dark version?", reasoning: "A landing page: one headline, plans as the core, steps to reduce doubt. Self-contained HTML so it previews." }
		case "chart":
			return { kind, text: "Here's the chart. Signups grew every month but April, and more than doubled over the year.", made: chart(prompt), after: "Hover a month for its number. I can mark a goal, or show it as a line.", reasoning: "Monthly series: a bar per month, labeled axis, the total and growth in the caption." }
		case "document":
			return { kind, text: "Here's a draft announcement: what it is, what's new, why we built it and how to get it.", made: document(prompt), after: "Tell me the tone you want (shorter, more formal, warmer) and I'll write the next version.", reasoning: "A launch post: lead with the news, three concrete benefits, one reason, one call to action." }
		default:
			return { kind: "component", text: "Here's a pricing table component with a monthly and yearly switch:", made: component(), after: "Yearly is ten months of the monthly price. Want tests for it?", reasoning: "A small component: plans as data, the billing period as state, one callback for the pick." }
	}
}

/** The answer to a prompt: the `variant`-th version, for Try again. */
export const answerTo = (prompt: string, hasImage: boolean, variant: number, context: AnswerContext = {}): Answer => {
	const kind = kindOf(prompt, hasImage, context)
	switch (kind) {
		case "research": {
			const found = research(prompt)
			return { kind, text: found.text, reasoning: found.reasoning, calls: found.calls, citations: found.citations }
		}
		case "revise": {
			const existing = context.artifact!
			const next = revise(existing, prompt)
			return { kind, text: next.said, made: { ...next.made, id: existing.id }, reasoning: `They want a change to “${existing.title}”. Keep what works, change only what they asked, and say what changed.` }
		}
		case "quick": return quick(prompt)
		case "summarize":
			return (context.files ?? []).length > 0 && !prompt.includes("\n") ? fromKnowledge(prompt, context.files ?? []) : summarize(prompt)
		case "page":
		case "chart":
		case "document":
		case "component":
			return made(kind, prompt)
		case "image": return image()
		case "huge-code": return hugeCode()
		case "long": return longGuide(prompt)
		case "compare": return compare(prompt, variant)
		case "debug": return debug(prompt)
		case "ideas": return ideas(prompt, variant)
		case "plan": return plan(prompt, variant)
		case "code": return code(prompt, variant)
		case "write": return write(prompt, variant)
		case "explain": return explain(prompt)
		case "clarify": return clarify(prompt)
	}
}
