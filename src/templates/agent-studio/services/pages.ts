import type { SampleTime } from "../../shared/sample.ts"
import type { Artifact } from "../domain/Artifact.ts"

// The sample's pages: what the agents made beside the code. One published report whose link is a
// version behind, a draft whose latest version holds a token (so it can't go live), and a teammate's
// page you can read and comment on but not publish.

const page = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>
body { font: 15px/1.55 system-ui, sans-serif; margin: 0; padding: 32px; color: #1d1d1f; background: #fff; }
h1 { font-size: 24px; margin: 0 0 8px; letter-spacing: -0.01em; }
h2 { font-size: 16px; margin: 28px 0 8px; }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid #e5e5ea; }
.muted { color: #6e6e73; }
.revision { margin-top: 24px; padding: 10px 12px; border-radius: 8px; background: #f2f2f7; }
</style></head>
<body>
<h1>${title}</h1>
${body}
</body></html>`

const benchmark = (rows: string) => page("Invoices table: paging benchmark", `<p class="muted">Time to first paint of /invoices, median of 20 loads, on the staging data.</p>
<table><tr><th>Invoices</th><th>Before</th><th>Paged</th></tr>${rows}</table>
<h2>What changed</h2>
<ul><li>The table draws 25 rows a page.</li><li>Sorting sorts every invoice, then shows page 1.</li></ul>`)

const runbook = (extra: string) => page("Audit log export: runbook", `<h2>Export a date range</h2>
<ol><li>Open Settings, then Audit log.</li><li>Pick a range of up to a year.</li><li>Press Export CSV.</li></ol>
<h2>When it is slow</h2>
<p>Ranges over 90 days use the index from migration 0042. Check it exists before you blame the export.</p>${extra}`)

/** The pages each sample workspace holds, by workspace. */
export const samplePages = (t: SampleTime): Readonly<Record<string, ReadonlyArray<Artifact>>> => ({
	"invoices-paging": [{
		name: "paging-benchmark",
		author: "Agent",
		versions: [
			{ version: 1, title: "Invoices table: paging benchmark", html: benchmark("<tr><td>200</td><td>310 ms</td><td>140 ms</td></tr><tr><td>2,000</td><td>2.4 s</td><td>150 ms</td></tr>"), at: t.instant("2026-11-30T12:20:00.000Z"), flagged: false },
			{ version: 2, title: "Invoices table: paging benchmark", html: benchmark("<tr><td>200</td><td>310 ms</td><td>140 ms</td></tr><tr><td>2,000</td><td>2.4 s</td><td>150 ms</td></tr><tr><td>20,000</td><td>21.8 s</td><td>160 ms</td></tr>"), at: t.instant("2026-11-30T12:50:00.000Z"), flagged: false },
		],
		link: { id: "paging-benchmark-1", live: 1, by: "Rohan Mehta" },
		comments: [{ id: "pc-1", version: 1, author: "Rohan Mehta", body: "Add a row for 20,000 invoices.", at: t.instant("2026-11-30T12:40:00.000Z"), relay: "sent" }],
	}],
	"audit-export": [{
		name: "audit-export-runbook",
		author: "Agent",
		versions: [
			{ version: 1, title: "Audit log export: runbook", html: runbook(""), at: t.instant("2026-11-30T13:24:00.000Z"), flagged: false },
			{ version: 2, title: "Audit log export: runbook", html: runbook("\n<h2>Call it from a script</h2>\n<pre>AUDIT_EXPORT_TOKEN=ae_live_7Hq2Xk9Lw3Pz8Rt5Vn4M curl …/audit.csv</pre>"), at: t.instant("2026-11-30T13:30:00.000Z"), flagged: true },
		],
		link: null,
		comments: [],
	}],
	"date-picker-zone": [{
		name: "time-zone-matrix",
		author: "Agent",
		versions: [{
			version: 1,
			title: "Date picker: time zone matrix",
			html: page("Date picker: time zone matrix", `<p class="muted">The day picked at 09:00 local time, before and after the fix.</p>
<table><tr><th>Zone</th><th>Before</th><th>After</th></tr><tr><td>Asia/Tokyo</td><td>Nov 28</td><td>Nov 29</td></tr><tr><td>Europe/Berlin</td><td>Nov 29</td><td>Nov 29</td></tr><tr><td>America/Los_Angeles</td><td>Nov 29</td><td>Nov 29</td></tr></table>`),
			at: t.instant("2026-11-29T16:20:00.000Z"),
			flagged: false,
		}],
		link: { id: "time-zone-matrix-1", live: 1, by: "Sam Ortiz" },
		comments: [],
	}],
})
