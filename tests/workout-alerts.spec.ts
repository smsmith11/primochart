import {expect,test} from '@playwright/test'
import {button,nav,signIn} from './social-fixtures'

test('rest alerts are optional and the screen stays awake only for running timers on Workout',async({page,request})=>{
  await signIn(page,request,'Robin')
  await page.clock.install()
  await page.evaluate(()=>{
    const events:string[]=[]
    Object.assign(window,{timerEvents:events})
    Object.defineProperties(navigator,{
      vibrate:{configurable:true,value:()=>{events.push('vibrate');return true}},
      wakeLock:{configurable:true,value:{async request(){
        events.push('wake')
        return {async release(){events.push('release')}}
      }}}
    })
    Object.defineProperty(window,'AudioContext',{value:class {
      state='running'
      currentTime=0
      createGain(){return {gain:{exponentialRampToValueAtTime(){}},connect(){}}}
      createOscillator(){return {
        frequency:{},connect:(target:unknown)=>target,
        start(){events.push('sound')},stop(){}
      }}
      async close(){this.state='closed'}
    }})
  })
  const events=()=>page.evaluate(()=>(window as any).timerEvents)
  const preferences=async()=>{
    await button(page,'Profile and settings').click()
    await button(page,'Profile and preferences').click()
  }
  await preferences()
  const vibration=page.getByLabel('Vibrate when rest ends')
  const awake=page.getByLabel('Keep screen awake during workouts')
  await expect(vibration).not.toBeChecked()
  await expect(awake).not.toBeChecked()
  await expect(page.getByLabel('Play timer sound')).toBeChecked()
  await vibration.check()
  await awake.check()
  await page.getByLabel('Rest timer (seconds)').fill('15')
  await button(page,'Save preferences').click()
  await expect(page.getByText('Preferences saved.')).toBeVisible()
  await button(nav(page),'Workout').click()
  await expect(button(page,'Start rest timer')).toBeVisible()
  expect(await events()).toEqual([])
  await button(page,'Start rest timer').click()
  await expect.poll(events).toEqual(['wake'])
  await page.clock.fastForward(16000)
  await expect(page.getByText('Rest complete. Ready for your next set.')).toBeVisible()
  await expect.poll(async()=>(await events()).sort()).toEqual(['release','sound','vibrate','wake'])
  const session=async()=>(await events()).slice(4)
  await button(page,'Start workout timer').click()
  await expect.poll(session).toEqual(['wake'])
  await button(nav(page),'Home').click()
  await expect.poll(session).toEqual(['wake','release'])
  await button(page,'Resume workout').click()
  await expect.poll(session).toEqual(['wake','release','wake'])
  await button(page,'Pause workout timer').click()
  await expect.poll(session).toEqual(['wake','release','wake','release'])

  // Saving unrelated preferences in another browser must retain both choices.
  await page.evaluate(()=>{
    Object.defineProperties(navigator,{vibrate:{value:undefined},wakeLock:{value:undefined}})
  })
  await preferences()
  await expect(vibration).toBeDisabled()
  await expect(awake).toBeDisabled()
  await page.getByLabel('Play timer sound').uncheck()
  await button(page,'Save preferences').click()
  await expect(page.getByText('Preferences saved.')).toBeVisible()
  await button(page,'Profile and preferences').click()
  await expect(vibration).toBeChecked()
  await expect(awake).toBeChecked()
  await expect(page.getByLabel('Play timer sound')).not.toBeChecked()
})
