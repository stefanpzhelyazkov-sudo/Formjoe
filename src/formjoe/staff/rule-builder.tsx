/**
 * Guided rule builder: the kinds of rules a venue usually has, each with what it does and a few
 * examples. Tap an example to add it to the text Joe turns into rules (ticked once it's used),
 * or set the rule up yourself in the form.
 */
import { useState } from 'react'
import type { Catalog, RuleEffect } from '@domain/types.ts'

export interface RuleType {
  type: RuleEffect['type'] | 'fee'
  title: string
  what: string
  examples: string[]
}

export const RULE_TYPES: RuleType[] = [
  { type: 'latest_end', title: 'Must end by', what: 'A latest finishing time. Later requests are stopped with your reason.', examples: ['Music and service end at 23:00 from Sunday to Thursday.', 'Events on the terrace must end by 22:00.'] },
  { type: 'fee', title: 'Extra charge', what: 'Late hours, cleaning, service charge. Becomes a fee you switch on in Catalog → Fees.', examples: ['€100 per hour for every hour after midnight.', '€150 cleaning fee for events over 100 guests.'] },
  { type: 'min_spend', title: 'Minimum spend', what: 'A minimum for food and drinks or the whole event. The shortfall is added to the offer.', examples: ['Minimum food and drinks spend of €1,500 on Saturdays.', 'Weddings have a minimum spend of €5,000.'] },
  { type: 'deposit', title: 'A different deposit', what: 'Replaces your standard deposit for some bookings, and prints on their offer.', examples: ['Weddings need a 30% deposit when the offer is accepted.', 'Christmas parties pay 100% within 7 days of accepting.'] },
  { type: 'lead_time', title: 'Book ahead', what: 'How many days ahead a booking must be made.', examples: ['No events can be booked less than 7 days ahead.', 'Weddings must be booked at least 60 days ahead.'] },
  { type: 'block', title: 'Not bookable', what: "Dates, days or group sizes you don't take. The client sees why.", examples: ['No events from 24 to 26 December.', 'We do not host groups under 20 guests on Saturdays.'] },
  { type: 'require_extra', title: 'Mandatory service', what: 'A service added automatically, e.g. security or cleaning.', examples: ['Groups over 100 guests need one security guard per 50 guests.'] },
  { type: 'require_fnb', title: 'Must include food', what: 'The client has to choose something from a food and drinks category.', examples: ['Every event longer than 4 hours must include a coffee break.'] },
  { type: 'terms', title: 'Offer condition', what: 'A sentence printed on the offer only when it applies.', examples: ['Cancellations less than 14 days before the event are charged in full.', 'Final guest numbers must be confirmed 5 days before the event.'] },
  { type: 'suggest', title: 'Recommend', what: 'Suggested to the client at the right step.', examples: ['Suggest the DJ for every party over 50 guests.'] },
  { type: 'guidance', title: 'Note for Joe', what: 'How Joe should talk to clients. Internal, never printed.', examples: ['Always mention our garden view for evening events.'] },
]

/** Examples already turned into rules: the text staff typed is kept on each rule. */
export function usedExamples(c: Catalog): Set<string> {
  const typed = (c.rules ?? []).map((r) => r.source?.text ?? '').join('\n')
  return new Set(RULE_TYPES.flatMap((t) => t.examples).filter((x) => typed.includes(x)))
}

export function RuleBuilder({ c, text, onAdd, onManual, onFee }: { c: Catalog; text: string; onAdd: (example: string) => void; onManual: (type: RuleEffect['type']) => void; onFee?: () => void }) {
  const used = usedExamples(c)
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {RULE_TYPES.map((t) => (
        <div key={t.type} className="rounded-[14px] border border-line bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="font-semibold">{t.title}</div>
            <button type="button" className="text-soft hover:text-ink text-sm leading-none" aria-label={`What is ${t.title}?`} onClick={() => setOpen(open === t.type ? null : t.type)}>ⓘ</button>
          </div>
          <p className={`text-[13.5px] text-soft mt-1 ${open === t.type ? '' : 'line-clamp-2'}`}>{t.what}</p>
          <div className="mt-2.5 space-y-1.5">
            {t.examples.map((x) => {
              const done = used.has(x)
              const added = !done && text.includes(x)
              return (
                <button key={x} type="button" disabled={done || added} onClick={() => onAdd(x)} className={`flex w-full items-start gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[13.5px] ${done ? 'bg-ok/10 text-ok' : added ? 'bg-accent-soft' : 'bg-voice-soft hover:bg-accent-soft'}`}>
                  <span className="mt-px w-4 shrink-0 font-bold">{done ? '✓' : added ? '•' : '+'}</span>
                  <span>{x}{done && <span className="ml-1 text-xs">(added)</span>}</span>
                </button>
              )
            })}
          </div>
          {t.type === 'fee'
            ? onFee && <button type="button" className="mt-2 text-sm text-accent-deep underline" onClick={onFee}>Set up a fee myself</button>
            : <button type="button" className="mt-2 text-sm text-accent-deep underline" onClick={() => onManual(t.type as RuleEffect['type'])}>Set it up myself</button>}
        </div>
      ))}
    </div>
  )
}
