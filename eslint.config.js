import babelParser from "@babel/eslint-parser"
import stylex from "@stylexjs/eslint-plugin"

// Lints StyleX usage only: shorthands StyleX can't split safely, styles nothing uses, and what a
// `.stylex.ts` file may export. Formatting and general code rules are left to review.
//
// `valid-styles` stays off: it lags the compiler on newer CSS this kit relies on (`@starting-style`,
// `:popover-open`, `transitionBehavior`, `positionTryFallbacks`, vendor meter parts) and on
// computed keys nested in conditions, so it reports many false positives.
export default [
	{ ignores: ["node_modules/**", "www/dist/**", "public/**", "registry/**", "verification/**", ".claude/**"] },
	{
		files: ["src/**/*.ts", "www/src/**/*.ts"],
		languageOptions: {
			// a syntax-only parser: these rules don't need types
			parser: babelParser,
			parserOptions: { requireConfigFile: false, babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins: ["typescript"] } } },
		},
		plugins: { "@stylexjs": stylex },
		rules: {
			"@stylexjs/valid-shorthands": "error",
			"@stylexjs/no-unused": "error",
			"@stylexjs/enforce-extension": "error",
		},
	},
	{
		// The generated themes file also exports the color-scheme styles beside its themes; consumers
		// import both from it.
		files: ["src/themes.stylex.ts"],
		rules: { "@stylexjs/enforce-extension": "off" },
	},
]
