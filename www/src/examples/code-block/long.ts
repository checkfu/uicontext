import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CodeBlock } from "../../../../src/CodeBlock.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 40rem)" } })

const regions = ["us-east-1", "us-west-2", "eu-central-1", "eu-west-1", "ap-southeast-1", "ap-northeast-1", "sa-east-1"]
const source = [
	"# Deploys the API to every region, one at a time, and stops at the first failure.",
	"name: deploy",
	"on:",
	"  push:",
	"    branches: [main]",
	"jobs:",
	...regions.flatMap((region) => [
		`  ${region}:`,
		"    runs-on: ubuntu-latest",
		"    steps:",
		"      - uses: actions/checkout@v4",
		`      - run: npx acme deploy --region ${region} --wait`,
	]),
].join("\n")

// a long workflow file: the first lines, and Show all for the rest
export const DeployWorkflow = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(CodeBlock(h, { props: { code: source, language: "text", filename: "ci/deploy.yml", lineNumbers: true, fold: 12 } }))

export const example = {
	title: "A long file, folded",
	description: "`fold` shows the first lines and folds the rest behind Show all. Copy still takes all of it.",
	order: 2,
}
