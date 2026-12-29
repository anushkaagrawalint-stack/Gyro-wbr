// @ts-nocheck
/* eslint-disable */
/* =========================================================================
   An "i" button on every KPI card: click it to read, in plain language, what the card means
   and, where the card shows a percentage or a rate, what it is out of (the denominator).
   The button is added by a watcher, so it follows every card the tabs draw (and the copies on the Scorecard).
   ========================================================================= */
const D = {
  sales: 'All the sales of the period shown. "Var% vs LW" is the change from last week: this period divided by last week, minus 1.',
  ly: 'The sales of the same period last year. "Var $" is this year minus last year. "Var%" is this year divided by last year, minus 1.',
  bud: 'The sales the budget planned for the period. "Var $" is actual minus budget. "Var%" is actual divided by budget, minus 1.',
};
// [label pattern (lower case, "(week)" removed), what it means, what it is out of (optional)]
const RULES = [
  [/^total sales \((weekly|period|month|quarter|ytd)\)$/, D.sales],
  [/^last year \(ly\)$/, D.ly],
  [/^budget \(bud\)$/, D.bud],
  [/^growth vs last year$/, 'The sales of the same period last year. "Var%" under it is this year divided by last year, minus 1.', 'Last year\'s sales of the same period.'],
  [/^sales growth vs ly/, 'How much sales grew against the same period last year. It is this year divided by last year, minus 1.', 'Last year\'s sales of the same period.'],
  [/avg rating/, 'The average star rating (1 to 5) of the reviews in the window shown. The number of reviews is under it.', 'The number of reviews: total stars divided by the number of reviews.'],
  [/^guest rating/, 'The average star rating (1 to 5) given by guests across Google, Yelp, Uber Eats and DoorDash. The number of reviews is under it.', 'The number of reviews: total stars divided by the number of reviews.'],
  [/^google rating/, 'The average star rating (1 to 5) given by guests on Google only. The number of Google reviews is under it.', 'The number of Google reviews: total Google stars divided by the number of Google reviews.'],
  [/^5-star reviews$/, 'How many reviews gave 5 stars. The percentage under it is the share of all reviews that were 5 stars.', 'All reviews of the same window.'],
  [/^1 and 2 star reviews$/, 'How many reviews gave only 1 or 2 stars (unhappy guests). The percentage under it is their share of all reviews.', 'All reviews of the same window.'],
  [/^total sales$/, 'The sales of the orders placed through this platform in the week, before the platform takes its fees. "Var%" is the change from last week.'],
  [/^number of orders$/, 'How many orders were placed through this platform in the week. "Var%" is the change from last week.'],
  [/^total net payout$/, 'The money the restaurant actually receives from the platform after its commission, fees and promotions. "Var%" is the change from last week.'],
  [/^total payout$/, 'The money the restaurant actually receives from Uber Eats and DoorDash together, after each platform\'s commission, fees and promotions. "Var%" is the change from last week.', 'Uber Eats net payout plus DoorDash net payout for the week.'],
  [/^ezcater sales$/, 'ezCater catering sales for the week (the food total of ezCater orders). "Var%" is the change from last week.', 'The food total of the week\'s ezCater orders.'],
  [/^ezcater orders$/, 'How many ezCater catering orders were placed in the week. "Var%" is the change from last week.', 'The count of ezCater orders in the week.'],
  [/^overall error rate$/, 'The share of orders that had a problem (missing or wrong items). Lower is better.', 'Orders with an error divided by all orders of the week.'],
  [/^order accuracy$/, 'The share of orders that had no reported problem (no missing or wrong items). It is 100% minus the order error rate, weighted by each app\'s orders (Uber Eats, DoorDash and ezCater). Higher is better.', 'Orders without an error divided by all orders of the week.'],
  [/^avoidable wait time$/, 'Average avoidable wait across the delivery apps, weighted by each app\'s orders: the part of the courier wait caused by the kitchen being late. Uber Eats and DoorDash only - ezCater has no wait data. Lower is better.', 'Each app\'s avoidable wait time, weighted by its order count.'],
  [/^promo roas$/, 'Return on promotions: how many dollars of sales each dollar spent on promotions brought in. 3.00× means $3 of sales for $1 spent.', 'Promotion spend: sales from promotions divided by promotion spend.'],
  [/^sponsor roas$/, 'Return on sponsored ads: how many dollars of sales each dollar spent on ads brought in. 3.00× means $3 of sales for $1 spent.', 'Ad spend: sales from sponsored ads divided by ad spend.'],
  [/^roas$/, 'Return on ad spend: how many dollars of sales each dollar spent on ads brought in. 3.00× means $3 of sales for $1 spent.', 'Ad spend: sales from the ads divided by ad spend.'],
  [/^aov$/, 'Average order value: what an average order is worth.', 'Number of orders: total sales divided by number of orders.'],
  [/^appfront sales$/, 'Sales placed through the loyalty app and online ordering (AppFront). "Var%" is the change from the prior week.', 'On the Loyalty tab the share of sales is out of the week\'s total Toast net sales.'],
  [/^total members$/, 'People who have joined the loyalty program. The line under it shows how many of the app users are members.', 'Total app users: members divided by users.'],
  [/^active members$/, 'Loyalty members who have ordered recently. The percentage under it is the share of members who are active.', 'Total members: active members divided by total members.'],
  [/^new members$/, 'Loyalty members who signed up in the week, split by app and web.'],
  [/^new via app$/, 'New loyalty members who signed up in the app. The percentage under it is their share of all new members.', 'All new members of the week.'],
  [/^new via web$/, 'New loyalty members who signed up on the web. The percentage under it is their share of all new members.', 'All new members of the week.'],
  [/^unattributed$/, 'New loyalty members that were not tagged as app or web, so we do not know where they signed up.'],
  [/^offers generated$/, 'How many loyalty offers were handed out to guests in the campaigns shown.'],
  [/^redeemed$/, 'How many of those offers guests actually used. The percentage under it is the redemption rate.', 'Offers generated: redeemed divided by offers generated.'],
  [/^discount given$/, 'The total dollars of discount guests received from the offers used.'],
  [/^sales generated$/, 'The sales of the orders that used the campaigns\' offers.'],
  [/^sales per \$1 discount$/, 'How many dollars of sales each dollar of discount brought in. 5.00× means $5 of sales for $1 of discount.', 'Discount given: sales generated divided by discount given.'],
  [/^sent & delivered$/, 'Emails sent, and under it how many of them reached an inbox (delivered).'],
  [/^opened & open rate$/, 'How many delivered emails were opened. The open rate is under it.', 'Delivered emails: opened divided by delivered.'],
  [/^replied & reply rate$/, 'How many emails got a reply. The reply rate is under it.', 'Opened emails: replied divided by opened.'],
  [/^dials \/ (week|period)$/, 'How many outbound calls the catering team made.'],
  [/^% calls connected$/, 'The share of calls where a person picked up. The number of connected calls is under it.', 'All calls made (dials): connected calls divided by dials.'],
  [/^% meaningful conversations$/, 'The share of connected calls that lasted longer than 90 seconds, a real conversation. The number of such calls is under it.', 'Connected calls: calls over 90 seconds divided by connected calls.'],
  [/^mqls$/, 'Marketing qualified leads: catering prospects who showed real interest in ordering.'],
  [/^order value$/, 'The dollar value of the paid catering orders in the week (or period).'],
  [/^no\. of orders$/, 'How many paid catering orders there were in the week.'],
  [/^top location$/, 'The location with the highest Scorecard score this week (out of 100).'],
  [/^lowest score$/, 'The location with the lowest Scorecard score this week (out of 100).'],
  [/^company score$/, 'The Scorecard score of the whole company (out of 100): each metric is the average of the locations\' values, scored the same way as a location.', 'Points earned divided by the points available for the metrics that have a figure.'],
  [/^all locations score$/, '"All Locations" here does not mean all 7 company locations - it means the locations you have been granted access to. This is their combined Scorecard score (out of 100): each metric is the average of your locations\' values, scored the same way as a single location.', 'Points earned divided by the points available for the metrics that have a figure.'],
  [/^average score$/, 'The average Scorecard score of the ranked locations.', 'The number of locations ranked.'],
  [/^net sales$/, 'The location\'s sales for the week after discounts. "Var% vs LY" compares it with the same week last year.', 'Last year\'s sales of the same week: this year divided by last year, minus 1.'],
  [/^delivery app sales$/, 'Sales through Uber Eats and DoorDash for the week, split between the two apps.'],
  [/^new loyalty members$/, 'Loyalty members who signed up in the week, with the share that signed up in the app.', 'All new members: app sign-ups divided by new members.'],
  [/^catering mqls$/, 'Marketing qualified leads: catering prospects who showed real interest in ordering. The calls made are shown under it.'],
  [/^orders$/, 'How many orders the location had through Uber Eats and DoorDash in the week.'],
  [/^average order$/, 'What an average delivery order is worth at this location.', 'Number of orders: sales divided by orders.'],
  [/ keeps$/, 'The money the location keeps from its delivery sales after the apps\' fees. The percentage is the share of delivery sales it keeps.', 'Delivery sales: payout divided by sales.'],
  [/^calls$/, 'How many outbound catering calls this location made. The line under it is its share of all locations\' calls.', 'Calls of all locations: this location\'s calls divided by all calls.'],
  [/^calls connected$/, 'The calls where a person picked up. The percentage under it is the share of calls that connected.', 'All calls made: connected calls divided by calls.'],
  [/^emails sent$/, 'How many catering emails this location sent. The percentage under it is the share that were opened.', 'Emails sent: opened divided by sent.'],
];
const clean = t => t.replace(/\s+/g, ' ').trim().toLowerCase().replace(/ \(week\)$/, '');
export const cardInfo = label => { const k = clean(label); const r = RULES.find(x => x[0].test(k)); return r ? { text: r[1], denom: r[2] || '' } : null; };
const labelOf = k => { const c = k.cloneNode(true); c.querySelectorAll('.kinfo').forEach(x => x.remove()); return c.textContent; };

let pop = null;
const closePop = () => { if (pop) { pop.remove(); pop = null; } };
function open(btn) {
  const k = btn.closest('.k'); closePop(); if (!k) return;
  const label = labelOf(k), info = cardInfo(label); if (!info) return;
  pop = document.createElement('div'); pop.className = 'kinfo-pop'; pop.setAttribute('role', 'dialog');
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  pop.innerHTML = `<b>${esc(label.trim())}</b><p>${esc(info.text)}</p>` + (info.denom ? `<p><span class="dn">Out of:</span> ${esc(info.denom)}</p>` : '');
  pop._for = btn; document.body.appendChild(pop);
  const r = btn.getBoundingClientRect(), w = pop.offsetWidth;
  pop.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left - 12)) + 'px';
  pop.style.top = Math.min(window.innerHeight - pop.offsetHeight - 8, r.bottom + 8) + 'px';
}

function addButtons() {
  document.querySelectorAll('main .kpi .k, main .lc-tile .k').forEach(k => {
    if (k.querySelector('.kinfo')) return;
    if (!cardInfo(labelOf(k))) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'kinfo'; b.textContent = 'i'; b.setAttribute('aria-label', 'What this card means');
    k.appendChild(b);
  });
}

export function initCardInfo() {
  const main = document.querySelector('main'); if (!main) return;
  addButtons();
  let t; new MutationObserver(() => { clearTimeout(t); t = setTimeout(addButtons, 40); }).observe(main, { childList: true, subtree: true });
  document.addEventListener('click', e => {
    const b = e.target.closest('.kinfo');
    if (b) { e.preventDefault(); e.stopPropagation(); const same = pop && pop._for === b; closePop(); if (!same) open(b); return; }
    if (pop && !e.target.closest('.kinfo-pop')) closePop();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
  window.addEventListener('scroll', closePop, { passive: true });
}
