import {doc, onSnapshot, runTransaction, serverTimestamp} from 'firebase/firestore'
import {active, auth} from './auth'
import {db} from './cloud'
import {chatAuthor, contacts} from './socialStore'
import {messageText, observeAuthors, previousMessages, type ChatRoom, type ChatSnapshot} from './chatData'
import type {ChatThread} from './socialTypes'

export function watchChat(uid:string, receive:(snapshot:ChatSnapshot)=>void) {
  return observeAuthors((id,author,next,fail)=>
    onSnapshot(chatAuthor(db,id,author),{includeMetadataChanges:true},snapshot=>{
      if (auth.currentUser?.uid!==uid || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
      next(snapshot.data() as ChatThread|undefined)
    }, fail),receive)
}

export async function sendMessage(uid:string, room:ChatRoom, input:string) {
  const text=messageText(input)
  active(uid)
  try {
    await runTransaction(db,async tx=>{
      active(uid)
      const own=room.kind==='direct' ? doc(contacts(db,uid),room.id) : chatAuthor(db,room.id,uid)
      const record=await tx.get(own)
      active(uid)
      const old:ChatThread|undefined=room.kind==='direct' ? record.get('outgoing') : record.data() as ChatThread|undefined
      const thread={latest:{text,at:serverTimestamp()},previous:previousMessages(old)}
      if (room.kind==='direct') {
        if (record.get('status')!=='friends') throw new Error('This friend connection is no longer available.')
        // Never read the other person's contact document. The rules check
        // that both private copies receive the identical append.
        tx.update(own,{outgoing:thread})
        tx.update(doc(contacts(db,room.id),uid),{incoming:thread})
      } else tx.set(own,thread)
    })
    active(uid)
  } catch (error) {
    if (error instanceof Error && !('code' in error)) throw error
    const code=(error as {code?:string}).code
    if (code==='permission-denied') throw new Error('This conversation is no longer available.')
    throw new Error(!navigator.onLine || code==='unavailable'
      ? 'Reconnect and try sending your message again.' : 'Couldn’t send your message. Please try again.')
  }
}
