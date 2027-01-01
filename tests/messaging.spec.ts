import {expect,test,type Locator,type Page} from '@playwright/test'
import {button,editProfile,handle,heading,nav,signIn} from './social-fixtures'

const dialog=(page:Page,name:string)=>page.getByRole('dialog',{name,exact:true})
const inbox=(page:Page)=>dialog(page,'Notifications')
const bell=(page:Page)=>button(page,'Notifications')
const log=(chat:Locator)=>chat.getByRole('log',{name:'Conversation'})

async function send(chat:Locator,text:string) {
  const input=chat.getByRole('textbox',{name:'Message',exact:true})
  await input.fill(text)
  await button(chat,'Send').click()
  await expect(input).toHaveValue('')
  await expect(log(chat).getByText(text,{exact:true})).toBeVisible()
}

async function messages(page:Page) {
  await bell(page).click()
  await button(inbox(page),'Messages').click()
  return dialog(page,'Messages')
}

async function phoneFriends(phone:Page) {
  await button(phone,'Open shortcuts menu').click()
  await button(phone.getByRole('navigation',{name:'Shortcuts'}),'Friends').click()
  await expect(button(phone,'Edit profile')).toBeVisible()
}

test('friends exchange messages and joined participants can chat on desktop and a narrow phone',async({
  page,browser,request,baseURL
})=>{
  test.setTimeout(120_000)
  const mobile=await browser.newContext({baseURL,serviceWorkers:'block',viewport:{width:320,height:660}})
  try {
    const phone=await mobile.newPage()
    const username=handle()
    const title='Morning miles'
    const desktopChat=dialog(page,'Blair')
    const phoneChat=dialog(phone,'Avery')
    const greeting='Meet at the track?'
    const reply='Yes, I can make it at seven.'
    const groupText='Let’s meet by the gate.'
    const connect=async()=>{
      await button(page,'Find friends').click()
      const find=dialog(page,'Find friends')
      await find.getByLabel('Find by username').fill(username)
      await button(find,'Search').click()
      await button(find,'Send request').click()
      await expect(heading(page,'Sent requests (1)')).toBeVisible()
      await expect(button(phone,'Accept')).toBeVisible()
      await expect(button(phone,'Message Avery')).toHaveCount(0)
      await button(phone,'Accept').click()
      await expect(button(page,'Message Blair')).toBeVisible()
      await expect(button(phone,'Message Avery')).toBeVisible()
    }

    await test.step('A request alone does not allow messaging',async()=>{
      await Promise.all([signIn(page,request,'Avery'),signIn(phone,request,'Blair')])
      await button(nav(page),'Friends').click()
      await phoneFriends(phone)
      await editProfile(phone,'Blair',username)
      await button(phone,'Edit profile').click()
      await phone.getByLabel('Allow friend requests').check()
      await button(phone,'Save changes').click()
      await expect(phone.getByText(/Friends can find you by your exact username/)).toBeVisible()
      await connect()
    })

    await test.step('The bell opens the right chat and visible replies clear the unread badge',async()=>{
      await button(page,'Message Blair').click()
      await desktopChat.getByRole('textbox',{name:'Message',exact:true}).fill('   ')
      await expect(button(desktopChat,'Send')).toBeDisabled()
      await send(desktopChat,greeting)
      await phone.bringToFront()
      await expect(bell(phone)).toHaveAttribute('data-unread','true')
      await bell(phone).click()
      await inbox(phone).getByRole('button',{name:/Sent you a message/}).click()
      await expect(log(phoneChat)).toContainText(greeting)
      await send(phoneChat,reply)
      await expect(log(desktopChat)).toContainText(reply)
      await send(desktopChat,'See you there!')
      await expect(log(phoneChat).getByText('See you there!')).toBeInViewport()
      // The modal makes the toolbar inert. Wait for the visibility observer
      // to mark the second message read before dismissing the chat.
      await expect(phone.locator('button[aria-label="Notifications"][data-unread]')).toHaveAttribute('data-unread','false')
      expect(await phoneChat.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
      await button(phoneChat,'Close').click()
      await expect(bell(phone)).toHaveAttribute('data-unread','false')
      await button(desktopChat,'Close').click()
      await phone.reload()
      const list=await messages(phone)
      await list.getByRole('button',{name:/Avery/}).click()
      await expect(log(phoneChat)).toContainText(greeting)
      await expect(log(phoneChat)).toContainText(reply)
      await button(phoneChat,'Close').click()
    })

    await test.step('Invitees see no chat until joining, then can read and reply',async()=>{
      await button(nav(page),'Challenges').click()
      await button(page,'New challenge').click()
      await page.getByLabel('Challenge name').fill(title)
      await page.getByRole('checkbox',{name:'Blair'}).check()
      await button(page,'Review challenge').click()
      await button(dialog(page,'Review challenge'),'Create challenge').click()
      await button(page,'Group chat').click()
      await send(dialog(page,title),groupText)
      await button(dialog(page,title),'Close').click()
      await button(phone,'Invitation · '+title).click()
      await expect(button(phone,'Accept invitation')).toBeVisible()
      await expect(button(phone,'Group chat')).toHaveCount(0)
      const list=await messages(phone)
      await expect(list.getByRole('button',{name:/Avery/})).toBeVisible()
      await expect(list).not.toContainText(title)
      await expect(list).not.toContainText(groupText)
      await button(list,'Close').click()
      await button(phone,'Accept invitation').click()
      await button(phone,'Group chat').click()
      await expect(log(dialog(phone,title))).toContainText(groupText)
      await send(dialog(phone,title),'I’ll bring water.')
      await button(dialog(phone,title),'Close').click()
      await bell(page).click()
      await inbox(page).getByRole('button',{name:/sent a group message/}).click()
      await expect(log(dialog(page,title))).toContainText('I’ll bring water.')
      await button(dialog(page,title),'Close').click()
    })

    await test.step('Blocking revokes an open chat and reconnecting starts with a clean history',async()=>{
      await button(nav(page),'Friends').click()
      await phoneFriends(phone)
      await button(page,'Message Blair').click()
      await expect(log(desktopChat)).toContainText(reply)
      await button(phone,'Manage Avery').click()
      await button(dialog(phone,'Manage connection'),'Block').click()
      await button(dialog(phone,'Block?'),'Block').click()
      await expect(dialog(page,'Messages')).toContainText('This conversation is unavailable.')
      await expect(page.getByRole('textbox',{name:'Message',exact:true})).toHaveCount(0)
      await button(dialog(page,'Messages'),'Close').click()
      await expect(heading(page,'Your friends (0)')).toBeVisible()
      await phone.getByText('Blocked (1)',{exact:true}).click()
      await button(phone,'Unblock').click()
      await expect(phone.getByText('Blocked (1)',{exact:true})).toHaveCount(0)
      await connect()
      await button(page,'Message Blair').click()
      await expect(log(desktopChat)).toContainText('Start the conversation')
      await expect(log(desktopChat)).not.toContainText(reply)
      await send(desktopChat,'Welcome back!')
      await button(phone,'Message Avery').click()
      await expect(log(phoneChat)).toContainText('Welcome back!')
      await expect(log(phoneChat)).not.toContainText(greeting)
    })
  } finally { await mobile.close() }
})
