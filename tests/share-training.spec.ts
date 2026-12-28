import {readFile} from 'node:fs/promises'
import {expect,test} from '@playwright/test'
import {createState, exportBackup, makeRoutine, makeWorkout, newDraft} from '../domain.js'
import {button,nav,signIn} from './social-fixtures'
import type {Log} from '../src/types'

test('share uses a deliberate preview and sends only that text through native, copy or download controls',async({page,request})=>{
  await signIn(page,request,'Jordan')
  const state:Log=createState()
  const draft=newDraft(['bench-press'])
  draft.name='Upper day'
  draft.notes='Do not share'
  draft.entries[0].efforts[0].values={weight:'65',reps:'25'}
  draft.entries[0].efforts[0].count=4
  state.workouts.push(makeWorkout(draft,state.exercises))
  state.routines.push(makeRoutine('Upper body',['bench-press'],state))
  await button(page,'Profile and settings').click()
  await page.locator('input[accept*="json"]').setInputFiles({
    name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(exportBackup(state))
  })
  await button(page,'Replace workout log').click()
  await expect(page.getByText('Workout log restored to your account.')).toBeVisible()
  await button(nav(page),'Home').click()
  await page.setViewportSize({width:320,height:640})
  await page.evaluate(()=>{
    const calls:unknown[]=[]
    Object.assign(window,{shareCalls:calls})
    Object.defineProperty(navigator,'share',{configurable:true,value:async (value:ShareData)=>{calls.push(value)}})
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(text:string)=>{calls.push(text)}}})
  })
  const calls=()=>page.evaluate(()=>(window as any).shareCalls)
  const preview=page.getByLabel('Share preview',{exact:true})
  await button(page,'Manage workout').click()
  await button(page,'Share workout').click()
  const share=page.getByRole('dialog',{name:'Share workout',exact:true})
  await expect(share).toBeVisible()
  const basic='LiftFolio workout · Upper day\n1. Bench press\n   4 sets · 25 reps'
  const full=basic.replace('25 reps','65 lb · 25 reps')
  await expect(preview).toHaveValue(basic)
  await share.getByLabel('Include exercise weights').check()
  await expect(preview).toHaveValue(full)
  expect(await calls()).toEqual([])
  expect(await share.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
  await button(share,'Share…').click()
  await expect.poll(calls).toEqual([{text:full}])
  await share.getByLabel('Include exercise weights').uncheck()
  await button(share,'Copy text').click()
  await expect(share.getByText('Text copied.')).toBeVisible()
  expect(await calls()).toEqual([{text:full},basic])
  await button(share,'Back to actions').click()
  await button(page.getByRole('dialog',{name:'Manage workout'}),'Close').click()

  await page.setViewportSize({width:1280,height:800})
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'share',{value:undefined})
    Object.defineProperty(navigator,'clipboard',{value:undefined})
  })
  await button(page,'Manage routine').click()
  await button(page,'Share routine').click()
  const routine=page.getByRole('dialog',{name:'Share routine',exact:true})
  const text='LiftFolio routine · Upper body\n1. Bench press'
  await expect(preview).toHaveValue(text)
  await expect(button(routine,'Share…')).toHaveCount(0)
  await button(routine,'Copy text').click()
  await expect(routine.getByRole('status')).toContainText('selected text')
  const [file]=await Promise.all([page.waitForEvent('download'),button(routine,'Download text').click()])
  expect(await readFile(await file.path(),'utf8')).toBe(text)
  expect(await calls()).toEqual([{text:full},basic])
})
