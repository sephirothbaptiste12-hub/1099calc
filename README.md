# 1099Calc

Free tax calculators for 1099 income (tax year 2026) — static HTML, no build step, no cookies or third-party tracking.

Live at: https://sephirothbaptiste12-hub.github.io/1099calc/

- `1099-tax-calculator/` — full estimate: income tax + self-employment tax
- `quarterly-tax-calculator/` — estimated quarterly payments
- `self-employment-tax-calculator/` — the 15.3% broken down
- `1099-nec-tax-calculator/`, `1099-vs-w2-calculator/`, `1099-k-tax-calculator/`, `mileage-deduction-calculator/`, `home-office-deduction-calculator/` — more tools
- `how-are-1099-taxes-calculated/`, `quarterly-estimated-tax-due-dates-2026/`, `self-employment-tax-explained/`, `1099-nec-vs-1099-k/`, `how-much-to-set-aside-for-taxes-1099/`, `1099-tax-deductions/` — guides
- `paycheck-calculator/`, `salary-to-hourly-calculator/`, `hourly-to-salary-calculator/` — take-home pay and pay conversion tools
- `paycheck-calculator-<state>/` — paycheck calculators for all 22 states: the nine with no income tax on wages (Texas, Florida, Washington, Nevada, Tennessee, Wyoming, South Dakota, Alaska, New Hampshire) and the 13 income-tax states (Colorado, Iowa, Illinois, Indiana, Kentucky, Louisiana, Massachusetts, Michigan, North Carolina, Ohio, Pennsylvania, California, New York) with a simplified 2026 state income tax estimate. The hub calculator has a state picker; state data and math in `state_tax.py`.
- `1099-tax-on-<amount>/` — breakdowns from $15,000 to $1,000,000 (32 core levels + 14 extra long-tail levels)
- `1099-tax-calculator-<state>-<amount>/` — 264 state x income pages: 22 states at 12 income levels ($30,000 to $400,000) with federal + state breakdown, by-status table and state comparison
- `how-much-to-set-aside-for-taxes-on-<amount>/` — set-aside plans from $20,000 to $200,000 (13 levels)
- `1099-tax-by-state/` and `1099-tax-calculator-<state>/` — state income tax on 1099 income: hub plus 22 states (all nine no-tax states, the flat-rate states, California and New York), simplified 2026 estimates. Data and math in `state_tax.py`.
- `1099-vs-w2-on-<amount>/` — W-2 vs 1099 at the same gross pay, $25,000 to $300,000 (25 levels)
- `sep-ira-solo-401k-calculator/`, `qbi-deduction-calculator/`, `s-corp-vs-sole-proprietor/`, `1099-k-threshold-2026/` — retirement, QBI, S-corp and 1099-K tools and guides
- `embed/` and `embed-widget/` — iframe embed snippet page and the standalone noindex widget (no counters run inside the iframe)
- `labs/<slug>/` — the concept lab: 35 niche mini-sites (one per profession), each with its own brand, calculator and Abacus visit counter (`1099calc-lab-<slug>`). Built by `labs_build.py`, which `site_build.py` runs automatically.
- Page counters: 21 key pages send one anonymous Abacus hit per browser session to `1099calc-p-<slug>` (aggregate counts only, no cookies; skipped for local files and automated browsers).

Figures come from IRS Rev. Proc. 2025-32 (2026 brackets, standard deduction, QBI thresholds), IRS Notice 2025-67 (2026 retirement limits), IRS Form 1099-K FAQs ($20,000 / 200 transactions) and the IRS self-employment tax rules ($184,500 Social Security wage base for 2026). State figures from Tax Foundation 2026 tables and state revenue departments. Estimates only, not tax advice.
