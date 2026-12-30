import {expect, test} from '@playwright/test'
import {button, heading, signIn} from './social-fixtures'

test('large account deletion survives interruption and removes orphaned parts only after renewed confirmation', async ({page,request}) => {
  const {uid,password} = await signIn(page,request,'Casey')
  const base = 'projects/demo-primochart/databases/(default)/documents'
  const server = 'http://127.0.0.1:8080/v1/' + base
  const parent = '/users/' + uid
  const collection = parent + '/log'
  const headers = {Authorization:'Bearer owner'}
  // Orphaned records are outside the manifest but must still be removed.
  const seed = await request.post(server + ':commit', {headers, data:{
    writes:Array.from({length:16},(_,index) => ({update:{
      name:base+collection+'/cardio-'+(700+index), fields:{payload:{stringValue:'orphan'}}
    }}))
  }})
  expect(seed.ok(),await seed.text()).toBe(true)
  const records = async () => {
    const result = await request.get(server + collection + '?pageSize=100',{headers})
    expect(result.ok(),await result.text()).toBe(true)
    return (await result.json()).documents ?? []
  }
  const initial = await records()
  const sizes:number[] = []
  await page.route('http://127.0.0.1:8080/**/documents:commit*', async route => {
    const writes = route.request().postDataJSON()?.writes ?? []
    const removed = writes.filter((item:{delete?:string}) =>
      item.delete?.startsWith(base+collection+'/') && !item.delete.endsWith('/manifest'))
    if (removed.length) {
      sizes.push(removed.length)
      if (sizes.length===2) {
        await route.fulfill({status:403, json:{error:{code:403,status:'PERMISSION_DENIED',message:'Test interruption'}}})
        return
      }
    }
    await route.continue()
  })
  await button(page,'Profile and settings').click()
  await button(page,'Delete account').click()
  const dialog = page.getByRole('dialog',{name:'Delete account'})
  await dialog.getByRole('checkbox').check()
  await dialog.getByLabel('Current password',{exact:true}).fill(password)
  await button(dialog,'Delete account').click()
  await expect(heading(page,'Finish account deletion')).toBeVisible()
  expect(sizes).toHaveLength(2)
  const partial = await records()
  expect(partial).toHaveLength(initial.length - sizes[0])
  expect(partial.find((item:{name:string})=>item.name.endsWith('/manifest')).fields.revision.stringValue)
    .toBe('00000000-0000-0000-0000-000000000000')
  expect((await request.get(server+parent,{headers})).status()).toBe(404)

  await page.reload()
  await expect(heading(page,'Finish account deletion')).toBeVisible()
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await expect(page.getByLabel('Current password',{exact:true})).toHaveValue('')
  expect(await records()).toHaveLength(partial.length)
  await page.getByRole('checkbox').check()
  await page.getByLabel('Current password',{exact:true}).fill('incorrect-password')
  await button(page,'Delete account').click()
  await expect(page.getByText('The email or password is incorrect.')).toBeVisible()
  expect(await records()).toHaveLength(partial.length)
  await page.getByLabel('Current password',{exact:true}).fill(password)
  await button(page,'Delete account').click()
  await expect(heading(page,'Welcome back')).toBeVisible()
  expect(Math.max(...sizes)).toBeLessThanOrEqual(7)
  expect(await records()).toHaveLength(0)
  expect((await (await request.get(server+parent,{headers})).json()).fields.closed.booleanValue).toBe(true)
})
