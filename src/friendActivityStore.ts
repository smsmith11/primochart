import {doc,runTransaction} from 'firebase/firestore'
import {active} from './auth'
import {db} from './cloud'
import {contacts} from './socialStore'
import {applyFeedChange,audienceLimit,type FeedChange} from './friendActivityData'

// Read only the viewer's side. The rules require an identical write to the
// other side in this transaction, so revocation and reactions cannot diverge.
export async function updateActivity(uid:string, recipients:string[], change:FeedChange) {
  const peers=[...new Set(recipients)]
  if (!peers.length || peers.length>audienceLimit || peers.includes(uid)) throw new Error('Check the selected friends.')
  active(uid)
  const [field,mirror]=change.action==='react'?['received','shared']:['shared','received']
  try {
    await runTransaction(db,async tx=>{
      const records=await Promise.all(peers.map(id=>tx.get(doc(contacts(db,uid),id))))
      active(uid)
      for (const record of records) {
        if (record.get('status')!=='friends') throw new Error('Your friends list changed. Review it before sharing.')
        const previous=record.get(field)??[]
        const posts=applyFeedChange(previous,change)
        if (posts===previous) continue
        tx.update(record.ref,{[field]:posts})
        tx.update(doc(contacts(db,record.id),uid),{[mirror]:posts})
      }
    })
  } catch (error) {
    if (error instanceof Error && !('code' in error)) throw error
    throw new Error(navigator.onLine?'Couldn’t update this activity. Check your friends list and try again.':'Reconnect and try again.')
  }
}
