# Client change requests: what they mean, where they stand, and what to ask

Purpose: help you read the client's requests, see which ones are clear and which are not, and send short follow-up questions that get a yes/no or a number back.

Scope note: this covers the requests that came up in this working session (about 16 changes, listed in section 3). If the client sent others, paste their message and they can be added in the same format. For the general picture of the dashboard, read `DASHBOARD_CONTEXT.md` first.

---

## 1. The project in five lines

- A web dashboard (the Gyro Republic Weekly Business Review) for 7 restaurants. Every week an admin uploads one Excel workbook; the dashboard shows sales, reviews, delivery apps, loyalty, marketing, catering, a budget screen and a **Scorecard** that scores each location out of 100.
- Tabs: Scorecard, Overview, Revenue Channels, Reviews & Ratings, 3rd Party Delivery, Loyalty, Marketing, Catering, Budget, Admin.
- The numbers come from the uploaded workbook. When the client changes the workbook format (new tabs, new columns), the dashboard code that reads it has to change too, and **older weeks must be re-uploaded** to get any new field.
- Most of what the client asks for falls in three groups: (a) a new workbook layout, (b) new cards, columns and toggles, (c) the new composite **Scorecard**. Group (c) is where the unclear requests are.
- Everything below is built on the local copy. **Nothing is committed, pushed or deployed**, so the live site shows none of it yet.

---

## 2. Words the client uses, in plain terms

| Term | Meaning here |
|---|---|
| WBR | Weekly Business Review: this dashboard. |
| Net sales / Gross sales | Gross = sales before discounts. Net = gross minus discounts. Revenue Channels now shows gross, then Discounts and Refunds rows, then Total = gross - discounts - refunds. |
| LW / LY | Last week / last year. "Var % vs LW" = this week divided by last week, minus 1. |
| PTD / MTD / QTD / YTD | Period / month / quarter / year to date. The fiscal calendar uses 4-4-5 periods. |
| 3PD / TPD | Third party delivery: Uber Eats, DoorDash and ezCater. |
| AOV | Average order value = sales divided by orders. |
| ROAS | Return on ad spend = sales from ads divided by ad spend. |
| MQL | Marketing qualified leads (catering prospects who showed interest). |
| Opus audit | The restaurant audit score, from the workbook's `Audit` tab. |
| Composite / pillar | The Scorecard is made of 5 "pillars" (groups) that add up to 100 points; each pillar has metrics with a weight and a target. |
| Target | The value that earns the full points of a metric. Below it, a metric earns part of its points (value divided by target). |
| Denominator | The number you divide by ("out of what?"). The "i" buttons on the KPI cards explain it. |
| Rescaling | Dividing the score by the points that were actually available, so a missing metric does not drag the total down. This is what the client appears to dislike (see 4.2). |

---

## 3. Every request, its status, and how clear it is

Clarity: **Clear** = built as asked; **Assumed** = built on a guess you may want to confirm; **Unclear** = not built, or built then removed, until the client answers.

| # | Request | Status | Clarity |
|---|---|---|---|
| 1 | Toast data now comes from tabs `weekly`, `ptd`, `mtd`, `qtd`, `ytd` (all locations in one tab, with dining option, location, net sales), plus previous-week data | Built locally | Clear |
| 2 | A **Discounts** row for each category in Revenue Channels | Built | Clear |
| 3 | Revenue Channels shows **gross** sales, with **Discounts** and **Refunds** rows above Total; Total = gross - discounts - refunds, also in All Channels | Built | Clear |
| 4 | `Weekly-LW` tab gives last week's figures; add an **LW $ column** before "Var % vs LW"; hide LW for to-date periods (also on the bar chart) | Built | Clear |
| 5 | Rename "Takeout" to "Takeout and Instore" | Done only in the local mapping file. The live data still says "Takeout" until someone saves it in Admin > Mapping | Clear, **not applied live** |
| 6 | 3rd Party Delivery: add **ezCater** to the toggle with one performance table and three cards; AOV, not ROAS, as the third metric; no reviews table | Built | Clear (the client's wording changed mid-way: ROAS became AOV) |
| 7 | Var $ / Var % **vs LW** on the delivery cards, using last week's stored data | Built | Clear |
| 8 | Colour formatting: the pill must colour only the number, not the whole cell; colour on KPI cards' Var; no colour on the main value of Error Rate and ROAS cards | Built | Clear |
| 9 | Loyalty Marketing: **location dropdown** for campaigns (from the `<Location>-AppFront Campaign` tabs), styled like the Revenue dropdowns and placed next to the toggle | Built | Clear |
| 10 | Catering KPI cards (Dials, % Calls Connected, % Meaningful Conversations, MQLs, Order Value) with the counts shown as small lines below | Built | Clear |
| 11 | Hide the Summary (Location) tab from the front end | Built | Clear |
| 12 | Five smaller items from the last round: Overview "Variance % vs LY" chart gets a dropdown (vs LY / vs LW / vs Budget); Top Eats and Most Loved trophies on Reviews & Ratings; **Accuracy** column (100% - error rate) in the delivery operations tables; "Menu Conversion Rate" renamed "Conversion Rate"; **New Signups** column in Loyalty "Sales & Activity by Location" | Built | Clear. Small judgement calls: the LW option shows only where last-week data exists; Accuracy is on both Uber Eats and DoorDash; New Signups = new members from the App vs Web data |
| 13 | An **"i" button on every KPI card** with a plain-language definition and the denominator | Built | Clear. The wording is ours: ask the client to check it |
| 14 | **The Scorecard**: first tab, five pillars, weights and targets, metric sources, company score, old scorecard kept for weeks before 2026-11-30 | Built | Mostly clear (see 4.2 for what is not) |
| 15 | **Review Score**: "stars times count, capped 282 monthly, 60 minimum, 4.7 average" (282 = the points maximum = 60 reviews x 4.7) | Built | Mostly clear (4.1) |
| 16 | **Composite always out of 100, total weight 100, company score explanation corrected, no rescaling confusion** | Not built as asked. Only a Prime Cost column (empty) and "missing Opus audit counts as 0" were added | **Unclear** (4.2) |

---

## 4. The requests that are hard to read

### 4.1 The Review Score note (request 15) - now built

What was said: *"Review score: call it a change, not a flaw. You had asked for five-star percent and reviews per 100 transactions. Change to stars times count, capped 282 monthly, 60 minimum, 4.7 average."* and later *"282 is not max number of reviews, it's the points maximum."*

How it is read and built:
- The Guest Experience pillar (25 points) used two metrics: 5-Star Review % (20) and Review Volume (5). They are replaced by **one Review Score**.
- **Score = average stars x number of reviews** (last 30 days, Google, Yelp, Uber Eats and DoorDash together), **capped at 282**.
- **282 is the maximum score, i.e. the full points.** It equals 60 reviews x a 4.7 average, which is where "60 minimum" and "4.7 average" come from. Below 282 the points scale in proportion: 40 reviews at 4.5 = 180, which is 63.8% of 25 points.
- There is no rule that counts a location with fewer than 60 reviews as having 60; 60 reviews at 4.7 is simply the point where the full 282 is reached. (An earlier version of this build read 282 as a review count; that was wrong and was replaced.)
- A location with no reviews in the window has no figure and is left out.

Still worth confirming with the client:
1. "Monthly": is the last 30 days right, or the calendar month?
2. Stars x count: is "stars" the average rating, or the total of all stars given? (Built as the average rating.)
3. Is the 25-point pillar meant to be entirely this one score?
4. Do you want the score shown as the number out of 282, or as a percentage?

### 4.2 "Composite always out of 100" (request 16)

What was said: *"Composite always out of 100, total weight 100. Company score explanation corrected accordingly, no rescaling confusion."*

How the Scorecard works today:
- The weights add to 100: Operational Excellence 35, Guest Experience 25, Retention & Loyalty 20, Growth 10, Profitability 10.
- **Prime Cost** (10 pts, Profitability) has no data yet, so it is not scored.
- Score = points earned / points available x 100, where "available" counts only metrics that have a value. With Prime Cost empty, a location that earns 72 points shows **72 / 90 = 80.0**, not 72.
- The company score averages the locations' metric values, then scores them the same way.

What the client seems to want: the score is **just the points earned out of 100**. If a metric has no data, those points are simply not earned, so with Prime Cost empty the best possible score is 90, and 72 earned points shows as 72.0. "No rescaling confusion" = no dividing by "available" points. The company score's "i" text (which currently says "points earned divided by the points available") would then be reworded.

What has been done so far: a **Prime Cost column** (10 pts) is shown, empty, so the headers add to 100. A missing **Opus audit** now counts as 0 and shows "0.0%". The scaling itself is **unchanged**, because the request was not completely clear.

Why it matters: every score would drop by about 10% (a 0.9 factor) until Prime Cost has data, and weeks with missing metrics would score lower.

Questions to send:

1. **Confirm the rule:** "Should the score always be points earned out of 100, with no scaling, so that until Prime Cost data arrives nobody can score above 90?"
2. **Other missing metrics:** "If any other metric has no value for a location (no audit, no retention row), should it earn 0 points (stays in the 100), or be left out and the rest rescaled?" (Opus is already set to 0; the client said so only for Opus.)
3. **Prime Cost timing:** "When will the `prime cost` sheet arrive, and what are its column names? What counts as the prime cost % (cost / sales), and is the target 52% or less?"
4. **Company score:** "Is the company score the average of the locations' metric values scored against the targets (as today), or the average of the 7 location scores?" (Earlier answer was the first; confirm it still applies.)
5. **Old weeks:** "Weeks before 2026-11-30 keep the old scorecard. Should the out-of-100 rule apply to them too, or only from 2026-11-30?"
6. **Wording:** "Please check the new 'How the Score Works' and Company Score wording once we change it."

---

## 5. Smaller open points worth a quick question

| Topic | What we saw | Suggested question |
|---|---|---|
| Discount and refund colour | A **drop** in discounts shows as a red negative Var %. For discounts and refunds, a drop is usually good. | "Should Discounts and Refunds Var % use reversed colours (drop = green)?" |
| Blank dining options | Toast rows with an empty dining option are skipped, so sales and orders can be slightly under-counted. | "Should rows with no dining option be counted (as 'No Dining Option'), or ignored?" |
| Period to Date last year | The `ptd` tab has no last-year columns, so PTD LY shows "-". | "Can the `ptd` tab include same-period-last-year columns?" |
| Takeout rename | Only changed locally. | "Please save the rename in Admin > Mapping, or tell us to apply it to the live data." |
| Review Volume | Shows "-" if the upload did not include `ORDER_COUNT`. | "Please confirm `ORDER_COUNT` is always in the `weekly` tab." |
| Scorecard TPD cards | The Scorecard copies the delivery cards of the **currently selected** platform only. | "Show Uber Eats, DoorDash and ezCater cards all at once on the Scorecard?" |
| ROAS variance | Uber Eats ROAS can show a 0.00x change when last week's ads data equals this week's. | "Is last week's `UE ADS` data a separate sheet from this week's?" |
| Definitions | The "i" button texts were written by us. | "Please read the KPI definitions and tell us any you would word differently." |
| Older weeks | New fields (gross, refunds, orders, audit, retention, LW) exist only for weeks uploaded after each change. | "Which earlier weeks must be re-uploaded so they show the new numbers?" |
| Go live | Nothing is pushed or deployed. | "When should this go live, and who signs off?" |

---

## 6. A short script for the follow-up message

Short version you can send as is (edit the names):

> Thanks for the changes. Most are done and ready to review. Four things we need to confirm before the Scorecard is final:
>
> 1. **Composite out of 100:** should the score always be points earned out of 100 with no scaling (so, until Prime Cost has data, the maximum is 90)? And if any metric is missing for a location, should it earn 0?
> 2. **Prime Cost:** when does the sheet arrive, with which columns, and is the target 52% or less?
> 3. **Review Score:** should it replace 5-Star % and Review Volume (25 points in total)? Is 282 the review count for full points, is "monthly" the last 30 days, and should fewer than 60 reviews count as 60? Note that under this formula 4.0 stars over 282 reviews beats 4.7 stars over 200.
> 4. **Discounts and Refunds colour:** should a drop show green?
>
> Also: please save "Takeout and Instore" in Admin > Mapping (or tell us to apply it live), and let us know which earlier weeks to re-upload.

---

## 7. Why requests get misread, and how to avoid it

- **Ask for a worked example.** "For location X this week the score should be 72, shown as 72.0 or 80.0?" removes ambiguity faster than a description.
- **Ask what happens when data is missing.** Many of the Scorecard questions are really "what if there is no value?"
- **Ask which window.** 7 days, 30 days, fiscal period or calendar month were all mentioned; they give different numbers.
- **Ask where the number comes from.** For each metric: which tab, which column, which formula.
- **Confirm before building.** For anything that changes the numbers (as opposed to layout), restate the rule in one sentence and wait for a yes.
