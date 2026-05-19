// Tags answer "what is the BEHAVIORAL/CONTEXTUAL nature of this transaction?" —
// never repeat what the category already says.
//
// Tag vocabulary:
//   essential          — non-negotiable need (rent, utilities, medicine)
//   fixed_cost         — predictable recurring amount
//   convenience_premium — paid extra for speed/delivery vs doing it yourself
//   fast_food          — unhealthy chain food
//   dining_out         — restaurant / sit-down meal
//   home_cooking       — groceries for cooking at home
//   ride_share         — Uber/Lyft type trip
//   public_transit     — bus, subway, train pass
//   streaming          — video/audio streaming service
//   gaming             — games / gaming platform
//   work_tool          — productivity/work software
//   skill_investment   — education / learning spend
//   health_investment  — gym / medical / wellness
//   secondhand         — thrift / used goods
//   online_purchase    — bought online (non-subscription)
//   recurring_charge   — subscription or recurring fee
//   employment_income  — salary / wages / tip
//   government_payment — tax return / government benefit
//   family_support     — money from family
//   refund_credit      — money returned from a previous purchase
//   freelance_income   — self-employment / contract / gig

interface Rule {
  pattern: RegExp
  expenseCategory: string
  incomeCategory?: string   // override category when transaction type is income
  tags: string[]
}

const RULES: Rule[] = [
  // ── Delivery apps ──────────────────────────────────────────────────────────
  {
    pattern: /uber eats|doordash|skip the dishes|skipthedishes|door dash|deliveroo|instacart/i,
    expenseCategory: 'food_delivery',
    tags: ['convenience_premium'],
  },
  // ── Fast food chains ───────────────────────────────────────────────────────
  {
    pattern: /mcdonald|burger king|wendy|kfc|popeyes?|harvey|five guys|a&w|tim hortons|chipotle|taco bell|pizza|shawarma|pita|falafel/i,
    expenseCategory: 'food_delivery',
    tags: ['fast_food', 'convenience_premium'],
  },
  // ── Starbucks / coffee ─────────────────────────────────────────────────────
  {
    pattern: /starbucks|second cup|tim hortons|coffee shop|blenz|coffeehouse/i,
    expenseCategory: 'food_delivery',
    tags: ['dining_out'],
  },
  // ── Restaurants / dining ───────────────────────────────────────────────────
  {
    pattern: /restaurant|cafe\b|bistro|sushi|ramen|poke|thai|indian|chinese|greek|diner|bar\b|pub\b|mexican|korean|vietnamese|japanese|italian|house\b/i,
    expenseCategory: 'food_delivery',
    tags: ['dining_out'],
  },
  // ── Groceries (in-store) ───────────────────────────────────────────────────
  {
    pattern: /grocery|superstore|costco|loblaws|metro |sobeys|whole foods|walmart|no frills|food basics|freshco|t&t|farm boy|iga\b/i,
    expenseCategory: 'food_groceries',
    tags: ['home_cooking', 'essential'],
  },
  // ── Transport: ride-share ──────────────────────────────────────────────────
  {
    pattern: /uber(?! eats)|lyft\b/i,
    expenseCategory: 'transport',
    tags: ['ride_share', 'convenience_premium'],
  },
  // ── Transport: transit / fuel ─────────────────────────────────────────────
  {
    pattern: /ttc|go train|go bus|presto|metropass|bus pass|transit|subway pass/i,
    expenseCategory: 'transport',
    tags: ['public_transit', 'essential'],
  },
  {
    pattern: /parking|fuel|gas station|shell|esso|petro.canada/i,
    expenseCategory: 'transport',
    tags: ['essential'],
  },
  // ── Streaming video ────────────────────────────────────────────────────────
  {
    pattern: /netflix|disney\+|disney plus|crave|prime video|apple tv\+|paramount\+|hbo|hulu|peacock/i,
    expenseCategory: 'subscriptions',
    tags: ['streaming', 'recurring_charge'],
  },
  // ── Streaming music ────────────────────────────────────────────────────────
  {
    pattern: /spotify|apple music|tidal|youtube premium|deezer/i,
    expenseCategory: 'subscriptions',
    tags: ['streaming', 'recurring_charge'],
  },
  // ── Gaming ────────────────────────────────────────────────────────────────
  {
    pattern: /steam|playstation|xbox|nintendo|epic games|riot games|twitch sub|gaming/i,
    expenseCategory: 'entertainment',
    tags: ['gaming'],
  },
  // ── Events / cinema ───────────────────────────────────────────────────────
  {
    pattern: /cinema|movie theatre|concert|event ticket|live show|festival/i,
    expenseCategory: 'entertainment',
    tags: ['dining_out'],
  },
  // ── Productivity / work software ──────────────────────────────────────────
  {
    pattern: /github|notion|figma|slack|zoom|adobe|microsoft 365|google workspace|openai|chatgpt|claude|anthropic|vercel|dropbox|canva|1password|linear|loom|typeform/i,
    expenseCategory: 'subscriptions',
    tags: ['work_tool', 'recurring_charge'],
  },
  // ── Creator / content platforms ───────────────────────────────────────────
  {
    pattern: /patreon|substack|ko.?fi|buy me a coffee/i,
    expenseCategory: 'subscriptions',
    tags: ['recurring_charge'],
  },
  // ── AI / SaaS tools ───────────────────────────────────────────────────────
  {
    pattern: /undetectable|jasper|copy\.ai|writesonic|midjourney|runway|elevenlabs|replicate/i,
    expenseCategory: 'subscriptions',
    tags: ['work_tool', 'recurring_charge'],
  },
  // ── Rent / housing ────────────────────────────────────────────────────────
  {
    pattern: /rent\b|mortgage|landlord|property management|lease payment/i,
    expenseCategory: 'rent',
    tags: ['essential', 'fixed_cost'],
  },
  // ── Utilities / bills ─────────────────────────────────────────────────────
  {
    pattern: /hydro|electricity|enbridge|gas bill|rogers|bell canada|telus|internet bill|phone bill|koodo|public mobile|fido|chatr|freedom mobile/i,
    expenseCategory: 'utilities',
    tags: ['essential', 'fixed_cost'],
  },
  // ── Health / medical ──────────────────────────────────────────────────────
  {
    pattern: /doctor|pharmacy|shoppers drug|london drugs|dentist|optometrist|hospital|clinic|medical|prescription|physiotherapy|massage/i,
    expenseCategory: 'health',
    tags: ['health_investment', 'essential'],
  },
  // ── Gym / fitness ─────────────────────────────────────────────────────────
  {
    pattern: /gym|goodlife|planet fitness|equinox|ymca|crossfit|yoga|pilates|anytime fitness/i,
    expenseCategory: 'fitness',
    tags: ['health_investment', 'recurring_charge'],
  },
  // ── Education ─────────────────────────────────────────────────────────────
  {
    pattern: /tuition|udemy|coursera|textbook|university fee|college|duolingo|masterclass|skillshare|linkedin learning|school/i,
    expenseCategory: 'education',
    tags: ['skill_investment'],
  },
  // ── Clothing (retail) ─────────────────────────────────────────────────────
  {
    pattern: /zara|h&m|old navy|gap\b|nike|adidas|lululemon|sport chek|winners|marshalls|primark|uniqlo|aritzia|roots|urban outfitters|forever 21/i,
    expenseCategory: 'clothing',
    tags: [],
  },
  // ── Secondhand / thrift ───────────────────────────────────────────────────
  {
    pattern: /plato.?s closet|value village|thrift|goodwill|salvation army|depop|poshmark|facebook marketplace|kijiji/i,
    expenseCategory: 'clothing',
    tags: ['secondhand'],
  },
  // ── Online retail ─────────────────────────────────────────────────────────
  {
    pattern: /amazon\b|etsy|ebay|aliexpress|wayfair|best buy|apple store/i,
    expenseCategory: 'miscellaneous',
    tags: ['online_purchase'],
  },
  // ── IKEA / home ───────────────────────────────────────────────────────────
  {
    pattern: /ikea|home depot|rona|canadian tire/i,
    expenseCategory: 'miscellaneous',
    tags: ['online_purchase'],
  },
  // ── Savings / investments ─────────────────────────────────────────────────
  {
    pattern: /savings transfer|rrsp|tfsa|wealthsimple|questrade|investment deposit/i,
    expenseCategory: 'savings',
    tags: ['fixed_cost'],
  },

  // ── INCOME PATTERNS ───────────────────────────────────────────────────────
  {
    pattern: /salary|wages?|payroll|pay stub|paycheque|paycheck|direct deposit|employment/i,
    expenseCategory: 'miscellaneous',
    incomeCategory: 'employment',
    tags: ['employment_income', 'recurring_income'],
  },
  {
    pattern: /tax return|tax refund|cra |canada revenue|cerb|ei benefit|employment insurance|oas|cpp\b|gst rebate|hst rebate|government|govt/i,
    expenseCategory: 'miscellaneous',
    incomeCategory: 'government',
    tags: ['government_payment'],
  },
  {
    pattern: /refund|reimbursement|cashback|cash back|chargeback/i,
    expenseCategory: 'miscellaneous',
    incomeCategory: 'refund',
    tags: ['refund_credit'],
  },
  {
    pattern: /freelance|contract|invoice|consulting|client payment|upwork|fiverr|gig\b/i,
    expenseCategory: 'miscellaneous',
    incomeCategory: 'freelance',
    tags: ['freelance_income'],
  },
  {
    pattern: /family|parents?|mom|dad|mum\b|sister|brother|grandma|grandpa|e.?transfer from|sent by/i,
    expenseCategory: 'miscellaneous',
    incomeCategory: 'family_support',
    tags: ['family_support'],
  },
  {
    pattern: /rent income|rental income|tenant|sublease/i,
    expenseCategory: 'rent',
    incomeCategory: 'rental',
    tags: ['recurring_income'],
  },
]

export function suggestCategory(description: string, type?: string): string | null {
  for (const rule of RULES) {
    if (rule.pattern.test(description)) {
      if (type === 'income' && rule.incomeCategory) return rule.incomeCategory
      if (type !== 'income') return rule.expenseCategory
    }
  }
  return null
}

export function autoTag(description: string, type?: string): string[] {
  const tags = new Set<string>()
  for (const rule of RULES) {
    if (rule.pattern.test(description)) {
      rule.tags.forEach(t => tags.add(t))
    }
  }
  // Add income-specific default tag if nothing matched and it's income
  if (type === 'income' && tags.size === 0) {
    tags.add('other_income')
  }
  return [...tags]
}
