import {test,expect} from '@playwright/test'
import {button,nav,signIn} from './social-fixtures'

test('Apple Health heart rate import clips to the selected workout and zones can be removed independently',async ({page,request})=>{
  await page.setViewportSize({width:390,height:844})
  await signIn(page,request,'Jay')
  await button(page,'Profile and settings').click()
  await button(page,'Profile and preferences').click()
  await page.getByLabel('Maximum heart rate (bpm)').fill('200')
  await button(page,'Save preferences').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(nav(page),'Home').click()
  await button(page,'Log cardio').click()
  await page.getByRole('button',{name:/^Walking/}).click()
  const day=await page.getByLabel('Date',{exact:true}).inputValue()
  await page.getByLabel('Notes',{exact:true}).fill('Riverside')
  await button(page,'Heart rate zones').click()
  const dialog=page.getByRole('dialog',{name:'Heart rate zones'})
  await expect(dialog.getByLabel('Maximum heart rate (bpm)')).toHaveValue('200')
  await button(dialog,'Import').click()
  const xml='<HealthData>'+['08:59:50','09:00:00','09:00:30','09:01:00','09:01:10'].map((t,i)=>
    '<Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" unit="count/min" startDate="'+day+
    ' '+t+' -0500" value="'+[95,125,165,100,120][i]+'"/>').join('')+'</HealthData>'
  await dialog.getByLabel('Heart rate file').setInputFiles({name:'export.xml',mimeType:'application/xml',buffer:Buffer.from(xml)})
  await dialog.getByLabel('Workout start').fill('09:00')
  await dialog.getByLabel('Workout end').fill('09:01')
  await button(dialog,'Review zone times').click()
  await expect(dialog.getByLabel('60–69% time')).toHaveValue('0:30')
  await expect(dialog.getByLabel('80%+ time')).toHaveValue('0:30')
  await button(dialog,'Monitor').click()
  await expect(dialog.getByLabel('Maximum heart rate (bpm)')).toBeDisabled()
  await button(dialog,'Manual').click()
  await button(dialog,'Use zone times').click()
  await expect(page.getByLabel('Duration')).toHaveValue('1:00')
  await button(page,'Save cardio').click()
  await expect(page.getByText('Max 200 bpm',{exact:true})).toBeVisible()
  await expect(page.getByText('145 bpm',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:/^Edit entry for Walking/}).click()
  const edit=page.getByRole('dialog',{name:'Edit Walking'})
  await button(edit,'Edit zones').click()
  await button(dialog,'Remove zones').click()
  await button(edit,'Save changes').click()
  await expect(edit).toHaveCount(0)
  await expect(page.getByText('Max 200 bpm',{exact:true})).toHaveCount(0)
  await expect(page.getByText('145 bpm',{exact:true})).toBeVisible()
  // History keeps the filtered list mounted and hidden behind the detail view.
  await expect(page.getByRole('paragraph').filter({hasText:/^Riverside$/})).toBeVisible()
})

test('heart imports keep early worker errors and let the user choose a repeated clock time',async ({page,request})=>{
  await page.setViewportSize({width:360,height:740})
  await signIn(page,request,'Robin')
  await button(page,'Log cardio').click()
  await page.getByRole('button',{name:/^Walking/}).click()
  await page.getByLabel('Date',{exact:true}).fill('2026-11-01')
  await button(page,'Heart rate zones').click()
  const dialog=page.getByRole('dialog',{name:'Heart rate zones'})
  await dialog.getByLabel('Maximum heart rate (bpm)').fill('200')
  await button(dialog,'Import').click()
  const file=dialog.getByLabel('Heart rate file')
  const samples=['01:15:00 -0400','01:15:10 -0400','01:15:00 -0500','01:15:10 -0500']
  const xml='<HealthData>'+samples.map((stamp,i)=>
    '<Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Watch" unit="count/min" startDate="2026-11-01 '+
    stamp+'" value="'+(i<2?115:165)+'"/>').join('')+'</HealthData>'
  const upload={name:'export.xml',mimeType:'application/xml',buffer:Buffer.from(xml)}
  // A second read on the page would succeed with this file and hide the worker error.
  await page.evaluate(()=>{
    class ValidationWorker {
      onmessage?: (event:MessageEvent)=>void
      postMessage() { this.onmessage?.(new MessageEvent('message',{data:{error:'File failed validation.'}})) }
      terminate() {}
    }
    Object.defineProperty(window,'Worker',{value:ValidationWorker,configurable:true})
  })
  await file.setInputFiles(upload)
  await expect(dialog.getByRole('alert')).toHaveText('File failed validation.')
  await expect(dialog.getByLabel('Workout start')).toHaveCount(0)
  await page.evaluate(()=>{Object.defineProperty(window,'Worker',{value:undefined,configurable:true})})
  await file.setInputFiles(upload)
  await dialog.getByLabel('Workout start').fill('01:15:00')
  await dialog.getByLabel('Workout end').fill('01:15:10')
  const occurrence=dialog.getByLabel('Repeated clock time')
  await expect(occurrence).toHaveValue('')
  await button(dialog,'Review zone times').click()
  await expect(dialog.getByRole('alert')).toContainText('clock change')
  await occurrence.selectOption({label:'Second · UTC−05:00 · 0:10'})
  await button(dialog,'Review zone times').click()
  await expect(dialog.getByLabel('50–59% time')).toHaveValue('')
  await expect(dialog.getByLabel('80%+ time')).toHaveValue('0:10')
  await button(dialog,'Use zone times').click()
  await expect(page.getByLabel('Duration')).toHaveValue('0:10')
})
