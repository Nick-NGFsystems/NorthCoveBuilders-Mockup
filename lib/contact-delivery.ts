/**
 * Who decides whether a contact submission is emailed: NGF, not this site.
 *
 * Until 2026-12-02 this site scored every submission itself and DROPPED the
 * worst, so a message could reach nobody, with its only trace in the Vercel
 * logs. Now every submission that passes the bot checks is relayed to the NGF
 * lead store, and NGF's screen (lib/lead-screening.ts in NGF-Systems-app)
 * decides: a submission it marks spam is saved there, shown under Spam in the
 * client portal, and not emailed. Nothing a person sent goes nowhere.
 *
 * This site's own scorer (lib/spam-filter.ts) is kept for ONE job: when NGF
 * cannot be reached, the submission is still emailed (a failed relay is never
 * spam) and the local verdict only decides whether the subject is flagged.
 *
 * Pure, no imports beyond a type, so scripts/verify-spam-filter.mjs can pin it.
 */
import type { SpamVerdict } from '@/lib/spam-filter'

/** What relayLeadToNgf returned: `ok` = saved by NGF, `spam` = NGF screened it as spam. */
export interface NgfRelayResult {
  ok: boolean
  spam: boolean
}

export interface DeliveryDecision {
  /** Send the notification email to the client. */
  email: boolean
  /** Prefix the subject with "[possible spam]". Only ever true when email is. */
  flagSubject: boolean
}

export function decideDelivery(ngf: NgfRelayResult, local: SpamVerdict): DeliveryDecision {
  // NGF saved it and screened it as spam: it is in the portal under Spam, so
  // no email. Only an explicit spam:true from a successful relay counts.
  if (ngf.ok && ngf.spam) return { email: false, flagSubject: false }

  // NGF saved it and did not call it spam: send as normal, no second opinion.
  if (ngf.ok) return { email: true, flagSubject: false }

  // NGF unreachable. Never withhold: the email is the only copy. The local
  // score may only flag it.
  return { email: true, flagSubject: local !== 'clean' }
}
