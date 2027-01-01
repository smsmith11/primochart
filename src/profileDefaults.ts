// Never derive a searchable handle from the email address, name or account ID.
export function automaticProfile(displayName:string) {
  const label=String(displayName || '').trim()
  const name=label && !label.includes('@') ? label.slice(0,32).replace(/[\uD800-\uDBFF]$/, '').trim() : 'LiftFolio member'
  const handle='lift_'+crypto.randomUUID().replaceAll('-','').slice(0,12)
  return {name,handle,discoverable:false}
}
