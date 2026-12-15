/** Placeholder legal pages. The final Terms and Privacy Policy text must come from the business. */
export function LegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  const title = kind === 'terms' ? 'Terms of Service' : 'Privacy Policy'
  return (
    <div className="max-w-2xl mx-auto px-6 py-16 space-y-4">
      <a href="/app" className="font-display text-2xl">FormJoe</a>
      <h1 className="font-display text-4xl">{title}</h1>
      <p className="text-soft">
        {kind === 'terms'
          ? 'These terms govern the use of FormJoe by venues and their clients. The full text is being finalised.'
          : 'FormJoe processes the contact and event details you enter only to prepare and manage your event request with the venue. The full policy is being finalised.'}
      </p>
      <p className="text-soft">Questions: <a className="underline" href="mailto:hello@formjoe.com">hello@formjoe.com</a></p>
    </div>
  )
}
