/**
 * Gate for lib/spam-filter.ts.
 *
 *   node --experimental-strip-types scripts/verify-spam-filter.mjs
 *
 * The fixtures below are SYNTHETIC. They reproduce the shape of what this form
 * actually receives — measured against the 45 most recent real submissions on
 * 2026-10-29, where 17 were cold B2B outreach and 28 were genuine enquiries —
 * without committing a single real name, email or phone number to the repo.
 *
 * The one rule that must never regress: no genuine enquiry is ever scored
 * 'spam'. A missed pitch costs an annoying email; a false positive costs a
 * custom-home enquiry worth six figures.
 */
import { scoreSubmission, failsBotChecks, MIN_FILL_MS } from '../lib/spam-filter.ts'
import { decideDelivery } from '../lib/contact-delivery.ts'

const FULL = {
  hasLot: 'Yes', timeline: '6-12 months', homeType: 'Ranch',
  bedrooms: '4', bathrooms: '2.5', idealBudget: '$500k - $600k',
}
const NONE = {}

/** Genuine enquiries — every one of these MUST be deliverable. */
const REAL = [
  { label: 'parade of homes price question', name: 'Mindy W', ...FULL,
    message: "Good afternoon! We visited the Parade of Homes house on Erie Drive this fall and would like more information on the floor plan. Are you able to share an estimate of what that house's purchase price would be?" },
  { label: 'has a lot, wants a quote', name: 'Dan R', ...FULL,
    message: 'We own a lot in Hudsonville and are looking to build a ranch with a walkout basement. Can you give us a rough estimate and timeline?' },
  { label: 'short, no dropdowns', name: 'Karen T', ...NONE,
    message: 'Do you build on your own lots or can you build on land we already own?' },
  { label: 'terse but real', name: 'Mike', ...FULL, message: 'Interested in the Conway plan. Please call.' },
  { label: 'no message at all', name: 'Sarah Jennings', ...FULL, message: '' },
  { label: 'links a plan they like, no dropdowns', name: 'Priya S', ...NONE,
    message: 'Hi, we are hoping to build a 4 bedroom home next spring. Here is a floor plan we like: https://example.com/plan-we-like — could you quote something similar on our lot?' },
  { label: 'mentions our website politely', name: 'Tom B', ...FULL,
    message: 'I saw on your website that you build in Byron Center. We have a lot there and want to talk about a custom home with a 3 stall garage.' },
]

/** Cold outreach — the campaign actually hitting this form. */
const SPAM = [
  { label: 'VA pitch, "quick question"', name: 'Darlene D', ...NONE,
    message: 'Hi, this is Darlene with Trusted Virtual Team. Quick question, are you currently looking for help with admin work so you can focus on growing your business?' },
  { label: 'VA pitch, "power of AI"', name: 'Chloe P', ...NONE,
    message: "Hi, want the power of AI without having to learn it? I'm Chloe with VAs4Hire. We give you a trained VA who runs our custom AI system for your business." },
  { label: 'VA pitch, hand everything off', name: 'Michael W', ...NONE,
    message: "Hi, what if you had one person you could hand everything off to? I'm Michael with Virtual Ease. Our team can take your back office off your plate." },
  { label: 'emoji + booking link', name: 'JadeTrade Marketplace', ...NONE,
    message: '✨\u{1F680} are you looking to get more customers online? if so grab 15 minutes here: https://cal.com/jadetrade/15min' },
  { label: 'reputation/SEO pitch, name is a phone number', name: '(229) 999-9522', ...FULL,
    message: 'Hi team, After reviewing your business profile, online reputation, and directory listings, our team found several issues hurting your ranking. See the full website audit at https://example.net/audit' },
  { label: 'rebuild-your-homepage pitch quoting our trade', name: 'Sunny G', ...NONE,
    message: 'Hey, I see you build custom homes. I rebuilt your homepage as a live, working version — not a mockup. Take a look: https://example.io/demo' },
  { label: 'software company intro', name: 'Jonah H', ...NONE,
    message: 'Hello, I run a small software company called Asterion Industries. I found North Cove Builders and thought your team could use automation for your sales. https://example.com' },
  { label: 'invoice factoring', name: 'Jennifer S', ...FULL,
    message: 'Greedy financing companies have taken a cut of contractor profits for far too long. Our invoicing platform helps you get paid faster and fixes your cash flow. https://example.org/levelcore' },
  // --- November 2026 campaigns (synthetic rewrites; they fill the dropdowns to dodge the old check) ---
  { label: 'AI-lab headset video pitch', name: 'Daniel H', ...NONE,
    message: "Hi Elisha, AI labs building robots are paying businesses each month for first-person video of their people at work like installs and framing. The rate is $10 per accepted hour. Nothing changes for your crew. Open to a 15-minute call to see what this could come to for North Cove Builders? If it's not a fit, tell me and we won't reach out again." },
  { label: 'web agency "I reviewed your website"', name: 'Peter T', ...NONE,
    message: 'I will be direct! I reviewed your website and see some serious potential to present your brand in a better light, generate more traffic, and get more conversions! Would love to set up some time to share my findings with you.' },
  { label: 'holiday lighting, dropdowns filled', name: 'Karen M', ...FULL,
    message: 'Hi, putting holiday lights up is only half the job. Someone also has to take them down in January, usually in lake-effect snow. We install holiday and permanent lighting for businesses. Want details? Respond with stop to optout.' },
  { label: 'flat roof inspection, dropdowns filled', name: 'Dominic D', ...FULL,
    message: "Hi, I was looking at your business location online and noticed you've got a flat-roofed commercial building. Are you interested in a quick, free roof inspection? Reply \"Yes\" if you're interested. Respond with stop to optout." },
  { label: 'flooring vendor, dropdowns filled', name: 'Mary S', ...FULL,
    message: 'Hi, I noticed you are based in Hudsonville. We help realtors, property managers, and builders with flooring, painting, and roofing. Would it be okay if I sent a one-page overview? Respond with stop to optout.' },
  { label: 'business line of credit', name: 'Daniela B', ...NONE,
    message: 'Hi, are you the right person at North Cove Builders who handles financing? We can approve a line of credit between $10k and $500k in about 1 to 2 days, with no personal guarantee. Call me and I will walk you through everything.' },
  { label: 'takeoff and estimating vendor', name: 'David S', ...NONE,
    message: 'Hi, we specialize in professional construction takeoff and estimating services for contractors, builders, and subcontractors. Our goal is to help you save time and win more projects. Feel free to send us the drawings.' },
]

/** Ambiguous senders we deliberately do NOT drop: cannot be told apart from a real enquiry by wording alone. */
const AMBIGUOUS = [
  { label: 'first-home folder of sketches', name: 'Anita M', hasLot: 'No', homeType: 'Not Sure Yet', timeline: 'Just exploring',
    message: 'We are planning to build our first home. I have a folder containing our design concepts, sketches, and layout ideas. Could you review the materials and provide a preliminary quote, estimated timeline, and details on next steps?' },
  { label: 'garage builder wanted, urgent', name: 'Hannah M', ...FULL,
    message: 'We are looking for an experienced, reliable garage builder to take on detached multi-bay garages as soon as possible. We already have architectural blueprints ready. Can I send over the drawings?' },
]

let failures = 0
const fail = (msg) => { console.log('  FAIL ' + msg); failures++ }

console.log('=== genuine enquiries must never be dropped ===')
for (const c of REAL) {
  const { label, ...payload } = c
  const r = scoreSubmission(payload)
  if (r.verdict === 'spam') fail(`"${label}" was DROPPED (score ${r.score}: ${r.reasons.join(', ')})`)
  else console.log(`  ok   ${r.verdict.padEnd(7)} score ${String(r.score).padStart(2)}  ${label}`)
}

console.log('')
console.log('=== cold outreach should be caught (spam, or at least flagged) ===')
let dropped = 0
for (const c of SPAM) {
  const { label, ...payload } = c
  const r = scoreSubmission(payload)
  if (r.verdict === 'spam') dropped++
  if (r.verdict === 'clean') fail(`"${label}" scored CLEAN (${r.score}) — not even flagged`)
  else console.log(`  ok   ${r.verdict.padEnd(7)} score ${String(r.score).padStart(2)}  ${label}`)
}

console.log('')
console.log('=== ambiguous senders must be DELIVERED (never dropped) ===')
for (const c of AMBIGUOUS) {
  const { label, ...payload } = c
  const r = scoreSubmission(payload)
  if (r.verdict === 'spam') fail(`ambiguous "${label}" was DROPPED (score ${r.score}: ${r.reasons.join(', ')})`)
  else console.log(`  ok   ${r.verdict.padEnd(7)} score ${String(r.score).padStart(2)}  ${label}`)
}

console.log('')
console.log('=== bot checks ===')
if (failsBotChecks('i-am-a-bot', Date.now() - 60000) === null) fail('a filled honeypot was allowed')
else console.log('  ok   filled honeypot is rejected')

if (failsBotChecks('', Date.now() - 500) === null) fail(`a ${500}ms submit was allowed`)
else console.log(`  ok   sub-${MIN_FILL_MS}ms submit is rejected`)

if (failsBotChecks('', Date.now() - 60000) !== null) fail('a normal 60s submit was rejected')
else console.log('  ok   normal submit passes')

if (failsBotChecks('', undefined) !== null) fail('a missing timestamp was rejected')
else console.log('  ok   missing timestamp is tolerated (advisory only)')

if (failsBotChecks('', Date.now() + 90000) !== null) fail('a future timestamp was rejected')
else console.log('  ok   clock-skewed future timestamp is tolerated')

console.log('')
console.log('=== who emails: NGF decides (lib/contact-delivery.ts) ===')
const eq = (label, got, want) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`)
  else console.log(`  ok   ${label}`)
}
eq('NGF saved it and screened it as spam: no email', decideDelivery({ ok: true, spam: true }, 'clean'), { email: false, flagSubject: false })
eq('NGF spam wins over a clean local score', decideDelivery({ ok: true, spam: true }, 'clean').email, false)
eq('NGF saved it, not spam: emailed unflagged, even if the local score is high', decideDelivery({ ok: true, spam: false }, 'spam'), { email: true, flagSubject: false })
eq('NGF unreachable, local clean: emailed unflagged', decideDelivery({ ok: false, spam: false }, 'clean'), { email: true, flagSubject: false })
eq('NGF unreachable, local suspect: emailed, flagged', decideDelivery({ ok: false, spam: false }, 'suspect'), { email: true, flagSubject: true })
eq('NGF unreachable, local spam: STILL emailed (never withheld), flagged', decideDelivery({ ok: false, spam: false }, 'spam'), { email: true, flagSubject: true })
eq('a failed relay can never withhold, whatever spam says', decideDelivery({ ok: false, spam: true }, 'spam').email, true)

console.log('')
console.log(`local scorer would have dropped ${dropped}/${SPAM.length} outreach fixtures; it no longer drops anything, it only flags if NGF is unreachable`)
console.log(failures === 0 ? 'PASS — no genuine enquiry dropped' : `FAILED with ${failures} problem(s)`)
process.exit(failures === 0 ? 0 : 1)
