// What the older sample chats asked and what they were told: written out in full, so a chat opened
// from history answers its own question. New prompts get their answers from answers.ts.

export interface WrittenTurn {
	readonly prompt: string
	readonly answer: string
	readonly reasoning: string
}

export const history: Readonly<Record<string, ReadonlyArray<WrittenTurn>>> = {
	standup: [{
		prompt: "Rewrite these standup notes for the exec update:\n\n- api: rate limiter merged, rollout tmrw\n- mobile: login crash fixed, 2.4 in store review\n- data: warehouse migration blocked on finance sign-off\n- hiring: 2 offers out",
		answer: "**This week**\n\n- **Shipped:** the API rate limiter is merged and rolls out tomorrow.\n- **Fixed:** the mobile login crash. Version 2.4 is in store review.\n- **Hiring:** two offers are out.\n\n**Needs you:** the warehouse migration is waiting on finance's sign-off. A nudge from you would unblock it this week.",
		reasoning: "Execs want outcomes and the one thing that needs them. Lead with what shipped, end with the blocker as an ask.",
	}],
	"launch-plan": [{
		prompt: "Plan a launch for our mobile app in six weeks.",
		answer: "Here's a six-week plan, working back from launch day:\n\n- **Week 1:** Freeze the feature list and pick the launch date.\n- **Week 2:** Finish the build; start the app store listings.\n- **Week 3:** Beta with 50 customers; fix what they trip on.\n- **Week 4:** Submit for app review (it can take a week). Draft the announcement.\n- **Week 5:** Brief support and sales; line up the email and social posts.\n- **Week 6:** Launch on Tuesday, watch crash reports daily, and send the follow-up email on Friday.\n\nApp review is the step that slips. Submit in week 4 even if the listing copy isn't final; you can change it later.",
		reasoning: "Six weeks, mobile: app review is the long pole, so plan backward from launch and submit early.",
	}],
	"pricing-page": [{
		prompt: "Write pricing page copy for three tiers: Free, Team at $12 a seat, and Business at $24 a seat.",
		answer: "**Free**: For trying it on your own.\nUp to 3 projects, 7 days of history.\n**Start free**\n\n**Team, $12 a seat a month**: For teams that ship together.\nUnlimited projects, a year of history, shared views and guest access.\n**Start a trial**\n\n**Business, $24 a seat a month**: For companies with security reviews.\nEverything in Team, plus SSO, audit logs and a 99.9% uptime SLA.\n**Talk to sales**\n\nOne line under the tiers: *Every plan includes unlimited viewers. Cancel any time.*",
		reasoning: "Each tier says who it's for, the two or three things that matter, and one button.",
	}],
	"heat-sources": [{
		prompt: "Find me sources on surface temperature in Phoenix for my thesis.",
		answer: "Start with these:\n\n1. **NASA Landsat 8 and 9 thermal data**: land surface temperature at 30 m, free through USGS EarthExplorer. Good for street-level maps.\n2. **Arizona State University's Urban Climate Research Center**: studies on Phoenix's heat island, including pavement and shade.\n3. **NOAA's urban heat island mapping campaigns**: a 2021 Phoenix campaign drove sensors through neighborhoods on one hot day.\n4. **Maricopa County heat deaths reports**: yearly, linking temperature to health outcomes.\n\nFor a thesis, Landsat gives you the data and ASU gives you the literature to argue with.",
		reasoning: "A thesis needs primary data and peer-reviewed work. Satellite data first, then the local research center.",
	}],
	"sql-window": [{
		prompt: "SQL window function for a running total of orders by day",
		answer: "Use `sum` as a window function, ordered by day:\n\n```sql\nselect\n  day,\n  orders,\n  sum(orders) over (order by day) as running_total\nfrom daily_orders\norder by day;\n```\n\nTo restart the total each month, add `partition by date_trunc('month', day)` inside `over`.",
		reasoning: "A running total is sum() over an ordered window.",
	}],
	flight: [{
		prompt: "Plan three days in Lisbon without a car.",
		answer: "**Day 1: Baixa, Chiado and Alfama.** Walk from Praça do Comércio up to the castle, then down through Alfama's lanes. Take tram 28 back if your legs give out.\n\n**Day 2: Belém.** Tram 15 from Praça da Figueira (25 minutes). The monastery, the tower, and pastéis de Belém. Back in the evening for dinner in Bairro Alto.\n\n**Day 3: Sintra.** Train from Rossio (40 minutes). Pena Palace in the morning before the crowds, then the Moorish Castle. Back by six.\n\nBuy a Viva Viagem card at any metro station: it covers trams, buses, metro and the Sintra train.",
		reasoning: "Three days, public transport only: the center on foot, Belém by tram, Sintra by train.",
	}],
	regex: [{
		prompt: "Regex for Brazilian CPF numbers",
		answer: "This matches a CPF with or without its dots and dash:\n\n```ts\nconst cpf = /^\\d{3}\\.?\\d{3}\\.?\\d{3}-?\\d{2}$/\n```\n\nIt checks the shape, not the check digits. To reject numbers like 111.111.111-11, also verify the two final digits with the mod-11 rule.",
		reasoning: "Shape first; the check digits need code, not a regex.",
	}],
	interview: [{
		prompt: "Interview questions for a staff designer",
		answer: "1. Walk me through a decision you made that the team disagreed with. How did it land?\n2. Tell me about a system you designed that other designers built on. What would you change now?\n3. When did you cut scope to ship, and how did you decide what went?\n4. How do you work with an engineer who thinks your design is too expensive?\n5. Show me something you shipped that didn't work. What did you learn?\n\nListen for influence without authority: staff designers change how others work, not only what they make.",
		reasoning: "Staff level is about judgment and influence across teams; ask for stories, not opinions.",
	}],
	"lit-review": [{
		prompt: "How should I structure the literature review chapter of my thesis on urban heat?",
		answer: "Organize by question, not by author:\n\n1. **How hot cities get:** measuring the urban heat island, and its limits.\n2. **Why:** surfaces, materials, lost vegetation, waste heat.\n3. **Who it hurts:** health, energy use, and which neighborhoods bear it.\n4. **What works:** trees, cool roofs, shade structures, and the evidence for each.\n5. **The gap:** what no one has measured yet. That's where your thesis comes in.\n\nEnd each section with a sentence on what it means for your study.",
		reasoning: "A literature review should build toward the gap the thesis fills.",
	}],
	budget: [{
		prompt: "Make a budget table for a two-day team offsite for 12 people.",
		answer: "| Item | Per person | Total |\n|---|---:|---:|\n| Venue, 2 days | | $2,400 |\n| Lodging, 1 night | $180 | $2,160 |\n| Meals | $120 | $1,440 |\n| Travel | $250 | $3,000 |\n| Activity | $60 | $720 |\n| **Total** | | **$9,720** |\n\nAbout $810 a person. Keep 10% back for surprises.",
		reasoning: "Twelve people, two days: venue, a night's lodging, meals, travel and one activity.",
	}],
	contract: [{
		prompt: "Summarize this vendor contract in plain language:\n\nThe Term shall commence on the Effective Date and continue for twelve (12) months, renewing automatically for successive twelve-month periods unless either party gives written notice of non-renewal at least sixty (60) days prior to the end of the then-current Term. Fees are payable annually in advance and may increase by no more than five percent (5%) upon renewal.",
		answer: "- It lasts a year and **renews itself** every year.\n- To stop it, tell them **in writing at least 60 days** before the year ends.\n- You **pay for the whole year up front**.\n- The price can go up **at most 5%** at each renewal.\n\nPut the notice deadline in your calendar now; it's the date that matters.",
		reasoning: "Plain words: how long, how it renews, how to get out, what it costs.",
	}],
	tax: [{
		prompt: "How do quarterly estimated taxes work for a sole proprietor in the US?",
		answer: "No employer withholds tax for you, so you pay it four times a year with Form 1040-ES:\n\n- **Due dates:** April 15, June 15, September 15 and January 15.\n- **How much:** to avoid a penalty, pay at least 100% of last year's total tax (110% if your income was over $150,000), split into four.\n- **What it covers:** income tax and self-employment tax (15.3% for Social Security and Medicare).\n\nPay online through IRS Direct Pay. Check your state too; most have their own estimates.",
		reasoning: "The safe-harbor rule is what most sole proprietors need: pay last year's tax in four parts.",
	}],
	onboarding: [{
		prompt: "Make an onboarding checklist for new hires",
		answer: "**Before day one**\n- Laptop shipped, accounts created\n- Buddy assigned\n\n**Day one**\n- Welcome from their manager\n- Set up laptop, email, chat\n- Lunch with their buddy\n\n**Week one**\n- Meet each person they'll work with\n- Ship one small change\n\n**Month one**\n- Agree goals for the first 90 days\n- First check-in with their manager",
		reasoning: "Group by when it happens, so the manager knows what to do each week.",
	}],
	kanji: [{
		prompt: "このメールを丁寧に書き直してください：「明日の会議、15時に変えてもいい？資料はあとで送る。」",
		answer: "件名：明日の会議時間の変更について\n\nお疲れ様です。\n明日の会議の開始時間を15時に変更させていただいてもよろしいでしょうか。\n資料は本日中にお送りいたします。\n\nご確認のほど、よろしくお願いいたします。",
		reasoning: "ビジネスメールとして、件名と挨拶、依頼の形に整える。",
	}],
}
