const hostedModes = new Set(['resetPassword', 'recoverEmail', 'verifyAndChangeEmail', 'revertSecondFactorAddition'])

// The Firebase template setting is shared across email types. Only verification
// runs here. Other actions keep the original Firebase UI and project settings.
export function emailAction(search: string, apiKey: string, hostedHandler: string) {
  const params = new URLSearchParams(search)
  if (!params.has('mode') && !params.has('oobCode')) {
    return params.get('verified') === '1' ? {kind:'continue'} as const : null
  }
  const mode = params.get('mode')
  const code = params.get('oobCode')
  if (!mode || !code?.trim() || params.getAll('mode').length !== 1 || params.getAll('oobCode').length !== 1)
    return {kind:'invalid'} as const
  if (mode === 'verifyEmail') return {kind:'verify', code} as const
  if (!hostedModes.has(mode)) return {kind:'invalid'} as const
  const target = new URL(hostedHandler)
  target.search = new URLSearchParams({mode, oobCode:code, apiKey}).toString()
  const lang = params.get('lang')
  if (lang && /^[a-zA-Z-]{2,32}$/.test(lang)) target.searchParams.set('lang',lang)
  return {kind:'hosted', url:target.href} as const
}

// A message is only a hint to recheck Firebase, never proof of verification.
export function verificationChannel() {
  try { return new BroadcastChannel('liftfolio-email-verification') }
  catch { return null } // Restricted browsers can still check on focus.
}
