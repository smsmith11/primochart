import {useEffect, useMemo, useRef, useState} from 'react'
import {today} from '../domain.js'
import {chatRooms, conversations, type ChatRoom, type ChatSnapshot} from './chatData'
import {sendMessage, watchChat} from './chatStore'
import type {Social} from './socialTypes'

export type {ChatRoom, ChatMessage} from './chatData'
export type Chat = {
  rooms:ChatRoom[], send:(key:string,text:string)=>Promise<void>, error:string, retry:()=>void
}
const empty:ChatSnapshot={threads:new Map(),failed:false}

export function useChat(social:Social):Chat {
  const {uid,profile,contacts,challenges,error}=social
  const day=today()
  const sources=useMemo(()=>conversations({uid,profile,contacts,challenges,error},day),
    [uid,profile,contacts,challenges,error,day])
  const [latest,setLatest]=useState<{uid:string,snapshot:ChatSnapshot}>()
  const watcher=useRef<ReturnType<typeof watchChat>|null>(null)
  useEffect(()=>{
    const current=watchChat(uid,snapshot=>setLatest({uid,snapshot}))
    watcher.current=current
    setLatest(undefined)
    return ()=>{current.stop(); watcher.current=null}
  },[uid])
  useEffect(()=>{
    watcher.current?.update(sources)
    // Revoked listeners terminate in Firestore. When a block is lifted on
    // another device, recheck only those listeners as this app resumes.
    const retry=()=>watcher.current?.update(sources,true)
    window.addEventListener('focus',retry)
    return ()=>window.removeEventListener('focus',retry)
  },[sources])
  const {threads,failed}=latest?.uid===uid ? latest.snapshot : empty
  const rooms=useMemo(()=>chatRooms(sources,threads),[sources,threads])
  async function send(key:string,text:string) {
    const room=rooms.find(room=>room.key===key)
    if (!room) throw new Error('This conversation is no longer available.')
    await sendMessage(uid,room,text)
  }
  return {rooms,send,error:failed?'Couldn’t load some messages. Check your connection and try again.':'',
    retry:()=>watcher.current?.update(sources,true)}
}
