import {useRef, useState, type ReactNode, useEffect} from 'react'
import {CircleHelp, Copy, ExternalLink, Share, X} from 'lucide-react'
import {diagnostics} from './diagnostics'

export function Modal({title,close,children}:{title:string,close:()=>void,children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=ref.current!
    node.showModal()
    return ()=>node.close()
  },[])
  return <dialog ref={ref} aria-label={title} className="modal" onCancel={event=>{event.preventDefault();close()}}>
    <header className="row"><h2>{title}</h2><button type="button" className="icon-button" onClick={close} aria-label="Close"><X/></button></header>
    <div className="stack">{children}</div>
  </dialog>
}

export function LegalLinks() {
  const [page,setPage] = useState('')
  return <div className="legal">
    <button onClick={()=>setPage('Privacy')}>Privacy</button>
    <button onClick={()=>setPage('Terms of use')}>Terms of use</button>
    <button onClick={()=>setPage('Help')}>Help</button>
    {page && <Modal title={page} close={()=>setPage('')}>
      {page==='Privacy' && <>
        <p>LiftFolio uses Google Firebase Authentication for your sign-in and email verification. It stores your profile, workout log, routines and settings in Cloud Firestore under your account. Your log syncs to devices signed in to that account.</p>
        <p>LiftFolio accesses location or motion only when you choose live cardio tracking and grant permission. It processes coordinates and motion readings on your device. Of that sensor data, only the totals you review are saved with your workout.</p>
        <p>When you import Apple Health steps, Shortcuts reads samples on your iPhone with your permission. LiftFolio uses the count you paste for the selected workout times. Saving the cardio entry stores the reviewed count with the rest of the entry.</p>
        <p>LiftFolio reads selected health files and Bluetooth heart rate samples on your device. Your account stores the daily totals you save and each saved activity’s zone times, source type, maximum and optional average heart rate. Raw samples, device names and original files stay out of your account. Your JSON backup includes these private totals.</p>
        <p>This browser remembers your session, tutorial preferences, progress and which tips and updates you’ve seen. It keeps recent recovery copies and temporarily stores unsent workout drafts for your account until they sync or you discard them. Sign out on shared devices. Downloads, tutorial settings, progress and device recovery copies may remain after you sign out.</p>
        <p>Friends and Challenges are optional. Your social name and username are visible to friends and pending contacts. Allow friend requests to let verified users find you by exact username. Invitations share the challenge rules and selected exercise names. Joining shares your display name, daily scores and totals with participants, including people the organizer adds later. Your email and workout log stay private.</p>
        <p>Activity sharing starts off. When you share a session, only the friends you select see its date, activity type and any set or cardio totals you choose to include. They can react to the summary. Your notes, photos and measurements stay private.</p>
        <p>Use Settings to export your log or delete your account. Deletion removes your social profile, connections, scores, challenges you host, online log, sign-in and recovery copies on this device. A closed-account marker prevents old sessions from restoring your log. Backups you exported and copies on other devices are separate.</p>
        <p>GitHub Pages hosts the app. This tab keeps the time and type of up to ten recent errors for troubleshooting. A support report is shared only if you submit it. Keep personal information out of public reports.</p>
        <a href="https://firebase.google.com/support/privacy" target="_blank" rel="noreferrer">Firebase privacy information</a>
      </>}
      {page==='Terms of use' && <>
        <p>Use LiftFolio to record your own training. Keep your login private, use only accounts and data you control, and respect the availability of the service for others.</p>
        <p>You retain your workout records. LiftFolio processes them to save your log, show your progress, and synchronize your devices. Charts describe the information you enter.</p>
        <p>Availability depends on your internet connection and service limits. You can keep independent copies with Export backup and stop using the service by deleting your account.</p>
      </>}
      {page==='Help' && <Help/>}
    </Modal>}
  </div>
}

export function InstallHelp({compact=false}:{compact?:boolean}) {
  const chrome = /CriOS\//.test(navigator.userAgent)
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone
  const install = new URL('./?install=home-screen',location.href)
  const requested = new URL(location.href).searchParams.get('install')==='home-screen'
  const [closed,setClosed]=useState(false)
  const [copy,setCopy]=useState('')
  if(standalone || closed || (compact && (!iphone || (!chrome && !requested)))) return null
  return <section className="card stack install">
    <div className="row"><h2><Share size={17}/> {iphone?'Add to Home Screen':'Install LiftFolio'}</h2>
      {compact && <button className="icon-button" aria-label="Dismiss install help" onClick={()=>setClosed(true)}><X/></button>}</div>
    <p>{iphone ? 'Open Share, choose Add to Home Screen, then tap Add.' : 'In Safari on Mac, choose File → Add to Dock. On iPhone, use Share → Add to Home Screen.'}</p>
    {chrome && location.protocol==='https:' && <div className="actions">
      <a className="button primary" href={install.href.replace(/^https:/,'x-safari-https:')}>Open in Safari</a>
      <button className="button" onClick={async()=>{
        try { await navigator.clipboard.writeText(install.href); setCopy('Link copied. Paste it in Safari.') }
        catch { setCopy(install.href) }
      }}><Copy size={16}/>Copy link</button>
      {copy && <span role="status">{copy}</span>}
    </div>}
  </section>
}

export function Diagnostics() {
  const [status,setStatus]=useState('')
  const items=diagnostics()
  if(!items.length)return null
  const report=['LiftFolio 2.0',...items].join('\n')
  return <details><summary>Recent errors on this tab</summary>
    <p>This report stays on this device. It contains the app version, times in UTC and types of errors.</p>
    <pre className="diagnostics">{report}</pre>
    <button className="button" onClick={async()=>{
      try {await navigator.clipboard.writeText(report);setStatus('Report copied.')}
      catch {setStatus('Select and copy the text above.')}
    }}><Copy/>Copy report</button>
    {status && <p role="status">{status}</p>}
  </details>
}

export function Help() {
  return <>
    <details><summary>Sign-in and verification</summary><p>Open the link in your email and tap <strong>Continue</strong> after verification. If it opens in another browser, return to your signup tab or sign in with the same account. For older links without a button, return to LiftFolio and tap <strong>I verified my email</strong> if needed. Check spam or resend the email if it hasn’t arrived. Choose Forgot password to reset access.</p></details>
    <details><summary>Log your first workout</summary><p>Choose Workout and add exercises. Drag the handle beside an exercise or use the arrows to change its position. Choose Save routine to use the same order next time.</p>
      <p>Enter your weight and reps and check off the set. <strong>Add set</strong> repeats those values so you can edit them. Tap <strong>Previous</strong> to copy that set from your last session. If you remove a set by mistake, tap Undo.</p>
      <p>When you finish, LiftFolio keeps notes from skipped exercises in your workout notes. Choose <strong>Continue logging</strong> to add a set before saving.</p>
      <p>Tap the workout timer to start it when you’re ready. Only time the workout clock spends running counts toward your workout duration.</p>
      <p>Choose <strong>Discard Workout</strong> to remove the unfinished workout, or <strong>Keep workout</strong> to return to it. Completed workouts stay in History.</p></details>
    <details><summary>Plan a workout</summary>
      <p>Choose <strong>New routine</strong> on Home, name it and add exercises. You can set targets for sets, reps, weight and rest. Leave any field blank to decide during your workout.</p>
      <p>Choose <strong>Superset or circuit</strong> to group exercises. If automatic rest is on, the countdown starts after the last set in each round.</p>
      <p>Save the routine and choose <strong>Schedule routine</strong>. Pick a date or turn on <strong>Repeat weekly</strong> and select training days. You can also schedule from the Home or Progress calendar.</p>
      <p>Choose <strong>Start Workout</strong> on Home when you’re ready. Adjust each set as needed and check it off. Untouched targets stay out of History. To move a missed session, open <strong>Missed workouts</strong> on Home and choose <strong>Reschedule</strong>.</p>
    </details>
    <details><summary>Adjust your rest timer</summary>
      <p>Tap the time under <strong>Rest</strong> in the top bar. Pick a preset, enter minutes and seconds or adjust by 15 seconds. Choose <strong>Set time</strong> for your next rest or <strong>Start rest</strong> to begin now. Select <strong>Use as my default rest time</strong> to use that duration for future rests.</p>
      <p>Use play or pause beside the time to control the countdown. On Workout, tap −15s or +15s to adjust the time. Choose <strong>Reset rest</strong> to return to your default duration or open the editor and choose <strong>End rest</strong>.</p>
      <p>Rest can start automatically when you check off a set. To start it yourself every time, turn off <strong>Start rest after each set</strong> in Profile and preferences.</p></details>
    <details><summary>Browse your workout calendar</summary>
      <p>Home, History and Progress share your selected date. Choose <strong>Week</strong>, <strong>Month</strong> or <strong>Year</strong> on Home or Progress and the other screen follows. Weekly goals show the week containing your selected date.</p>
      <p>Use the arrows to move between periods or tap the year to jump. Choose a month, then a day to see its workouts. Tap <strong>Today</strong> to return to the current date. From Year, this opens the current month.</p>
      <p>History opens in Month view. Pick a day to filter the list and choose <strong>Show all dates</strong> to see the full list again.</p>
    </details>
    <details><summary>Correct a completed workout</summary>
      <p>In History, tap the pencil beside an exercise. Choose <strong>Edit by set</strong> to change one set in a group of matching sets. If you remove a row by mistake, use <strong>Undo</strong> before saving. Other edits stay in place.</p>
      <p>Open the workout and choose <strong>Edit workout</strong> to correct the date, duration, name or notes. Enter 45 for 45 minutes or 45:30 for 45 minutes and 30 seconds. Clear the duration to mark the workout untimed. Moving a workout changes the date of its linked cardio activities too.</p>
      <p>Choose <strong>Save changes</strong> to keep your corrections. <strong>Cancel</strong> leaves the saved entry unchanged.</p>
    </details>
    <details><summary>Create a variation of an exercise</summary>
      <p>In Exercises, open the settings beside an exercise and choose <strong>Duplicate exercise</strong>. Give the copy a distinct name and adjust its measurements or groups before saving. It starts with an empty history. Exercise-specific challenges can count both exercises if they have the same name.</p>
      <p>When you filter the library by group, <strong>New exercise</strong> starts with that group checked. You can change it before saving.</p>
    </details>
    <details><summary>Organize exercises into groups</summary>
      <p>Choose Create/Edit Groups in Exercises or while adding or editing an exercise. Tap New group or the pencil beside a group. Check the exercises you want, then choose Create group or Save changes.</p>
      <p>When you create a group from New exercise, it’s checked for you. Uncheck it to leave the exercise out of that group.</p>
      <p>Search for exercises and tap Select results to add all matches. Choose Selected to review your choices. An exercise can belong to several groups.</p>
    </details>
    <details><summary>Recover unsaved sets</summary><p>If the app closes before your workout saves, reopen it on the same device and sign in to the same account. Review the device draft and choose which copy to keep. If a new routine didn’t finish saving, choose <strong>Recover without routine</strong> to restore the workout. You can save the routine again later. Your completed history stays intact.</p></details>
    <details><summary>Track cardio on your phone</summary><p>Open Log cardio and choose an activity. Select <strong>Track outdoors</strong> for GPS distance and time or <strong>Count steps</strong> for an estimate from your phone’s motion sensors. Keep LiftFolio visible during tracking. Locking your screen or switching apps pauses sensor updates. Choose <strong>Use tracked totals</strong>, review the entry, then save.</p></details>
    <details><summary>Import steps from Apple Health</summary><p>After unlocking your iPhone, choose <strong>Import Steps</strong> in the cardio form. Enter the workout start and end times, run the shortcut, and paste its result back into the form. Review the step count before saving. If the steps start on a different day, check the times before confirming. For a standalone activity, you can change its date to match the steps. <a href="./shortcuts/setup.html" target="_blank" rel="noreferrer">Shortcut setup</a></p></details>
    <details><summary>Track heart rate and earn points</summary>
      <p>Choose a cardio activity, then <strong>Heart rate zones</strong>. Enter your personal maximum or set a default in Profile and preferences. Type times from your watch, import a file or choose Monitor to connect a compatible Bluetooth heart rate sensor. Keep LiftFolio visible during live recording. If your browser can’t connect, you can still import or type times.</p>
      <p>Choose <strong>Use zone times</strong> and save the activity. In a workout, finish and save the workout too. Open Progress to see the day’s zones. An average heart rate alone can’t tell us how much time you spent in a zone.</p>
      <p>In Challenges, set What counts to Heart rate. Review the four rates before creating or joining. Time at 80% and above uses one rate. Each second counts toward your points. The schedule stays fixed for everyone. Start a rematch to change the rates.</p>
    </details>
    <details><summary>Import Apple Health and review daily activity</summary>
      <p>In Health on iPhone, tap your profile picture and Export All Health Data. Save the export to Files. In LiftFolio, open Progress → Daily activity, select a day and add or edit totals. Choose export.zip or export.xml, choose a single source, review the totals and save. A daily total replaces the matching number from cardio for that date. It does not create a workout or affect challenges.</p>
      <p>To import heart rate for one activity, set the cardio date, choose Heart rate zones → Import and pick the export. Select your workout’s start and end on that day. LiftFolio counts only gaps of 30 seconds or less between readings. Use your watch’s zone totals if the readings are too far apart.</p>
    </details>
    <details><summary>Read your training insights</summary>
      <p>In <strong>Progress → Training insights</strong>, choose <strong>Weekly</strong> or <strong>Monthly</strong>. The arrows move the calendar and report together. In the current period, totals include only completed sessions through today.</p>
      <p><strong>Exercise trends</strong> compares the set used for progress with the previous workout for that exercise. Select the exercise to see its chart and open either of the last two workouts. Three or more training days with the same result may indicate a plateau. That can also be intentional.</p>
      <p><strong>Group frequency</strong> counts distinct training days and completed sets using your current strength groups. A 14-day gap appears only for a group you’ve trained before while another group has been active. Changing an exercise’s groups updates past totals too.</p>
      <p>Turn on <strong>Show progression ideas</strong> for optional next steps. This preference syncs with your account. You always choose your own weight and assistance.</p>
    </details>
    <details><summary>Set weekly goals</summary>
      <p>On Progress, select <strong>Edit goals</strong> to set weekly targets for workouts, sets and cardio minutes. Save goals applies your targets to every week. Use the arrows to check previous weeks.</p>
      <p>Weeks start on Monday. A workout with attached cardio counts once. Its cardio time still counts toward your goal.</p>
    </details>
    <details><summary>Understand your charts</summary>
      <p>In <strong>Exercise comparison</strong>, select exercise names and a measurement. Tap or drag across the chart to inspect a week. Gaps mean you have no matching log for that week.</p>
      <p>Weight shows your heaviest set. Reps shows the most reps in one set. Less assistance is better. Volume adds up the weight lifted across all reps and sets.</p>
      <p>Tap a <strong>Personal record</strong> to review earlier bests or compare that exercise. Records use all eligible sets. A volume record is for one session, while the chart adds up the whole week.</p>
      <p>Below the dashboard, search for an individual chart to compare representative efforts under matching conditions. A change of load starts a new reps comparison. A training break starts a new phase.</p>
    </details>
    <details><summary>Restore a backup</summary><p>In Settings, choose Import backup or select a recovery copy. Compare the incoming draft and record counts before replacing your log. Running timers restore paused at the time the copy was saved.</p>
      <p>If a damaged log prevents startup, choose a backup on the recovery screen. Download the damaged copy for reference, keep it private and confirm only after checking the incoming log.</p></details>
    <details><summary>Find my previous workouts</summary><p>On the device that saved your workouts, use Settings → Data and backups to review an existing device log or a JSON backup. Sign in to the same account on your other devices.</p></details>
    <InstallHelp/>
    <Diagnostics/>
    <div className="stack"><h3><CircleHelp size={17}/> Feedback and support</h3><p>Reports on GitHub are public. Leave out account details, workout data and passwords.</p>
      <a className="button" href="https://github.com/smsmith11/primochart/issues/new" target="_blank" rel="noreferrer">Report an issue or suggest a feature <ExternalLink size={16}/></a></div>
  </>
}
