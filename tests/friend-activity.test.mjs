import test from 'node:test'
import assert from 'node:assert/strict'
import {entryTotals} from '../src/reportData.ts'
import {activitySummary,applyFeedChange,feedRows} from '../src/friendActivityData.ts'

const day='2026-12-26'
const workout={id:'sensitive',name:'Home address',notes:'private',date:day,entries:[
  {efforts:[{count:4,values:{reps:{quantity:'25'},weight:{quantity:'50'}}}]}]}
const cardio=[{workoutId:workout.id,date:day,name:'Location',duration:300,fields:{heartRate:150},notes:'personal'},
  {date:day,duration:240,photo:'private photo',fields:{energy:123}}]
const post={id:'public',date:day,at:2,kind:'workout',sets:0,minutes:0,cheer:''}

test('feed summaries never include log identifiers, weights, notes, health fields or names',()=>{
  assert.deepEqual(activitySummary(workout,cardio,false,entryTotals),{date:day,kind:'workout',sets:0,minutes:0})
  assert.deepEqual(activitySummary(workout,cardio,true,entryTotals),{date:day,kind:'workout',sets:4,minutes:5})
  assert.deepEqual(activitySummary(cardio[1],cardio,true,entryTotals),{date:day,kind:'cardio',sets:0,minutes:4})
})
test('five recent posts per connection, reactions and retraction stay consistent with concurrent activity',()=>{
  let posts=[post]
  for (let n=0;n<5;n++) posts=applyFeedChange(posts,{action:'publish',post:{...post,id:'post'+n}})
  assert.deepEqual(posts.map(p=>p.id),['post4','post3','post2','post1','post0'])
  assert.equal(applyFeedChange(posts,{action:'publish',post:posts[0]}),posts)
  const reacted=applyFeedChange(posts,{action:'react',id:'post3',cheer:'heart'})
  assert.equal(reacted[1].cheer,'heart')
  assert.equal(posts[1].cheer,'')
  const removed=applyFeedChange(reacted,{action:'retract',id:'post3'})
  assert.throws(()=>applyFeedChange(removed,{action:'react',id:'post3',cheer:'clap'}),/no longer/)
  assert.deepEqual(removed,posts.filter(p=>p.id!=='post3'))
})
test('only active friendships populate a feed, newest first and separated by direction',()=>{
  const rows=['blocked','sent','received','friends'].map(status=>({status,received:[post]}))
  rows.push({status:'friends',received:[{...post,at:3}]})
  assert.deepEqual(feedRows(rows,'received').map(r=>r.post.at),[3,2])
  assert.deepEqual(feedRows(rows,'shared'),[])
})
