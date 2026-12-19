import { useEffect, useRef, useState } from 'react'
import {
  FolderPlus,
  Folder,
  Keyboard,
  Monitor,
  MousePointerClick,
  ShieldCheck,
  Type as TypeIcon,
  X,
} from 'lucide-react'
import { PageHeader, Card, Badge } from '../components/ui.jsx'
import { desktop } from '../api/desktop.js'
import { api } from '../api/client.js'
import {
  createFolder,
  deleteFolder,
  fetchActivity,
  fetchFolders,
  formatWhen,
  timeAgo,
} from '../api/data.js'
import { mergeActionHistory, mergeHistory } from '../data/derive.js'
import { useLive } from '../live/useLive.js'

/** Keys the panel can press; the Rust side maps these names to real keys. */
const KEYS = [
  ['Enter', 'Enter'],
  ['Tab', 'Tab'],
  ['Escape', 'Escape'],
  ['Backspace', 'Backspace'],
  ['Delete', 'Delete'],
  ['Space', 'Space'],
  ['ArrowUp', 'Arrow up'],
  ['ArrowDown', 'Arrow down'],
  ['ArrowLeft', 'Arrow left'],
  ['ArrowRight', 'Arrow right'],
]

const numberField =
  'w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13.5px] text-slate-800 focus:border-brand-500 focus:outline-none'
const controlButton =
  'rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13.5px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60'

/** One beat of the Live toggle: a frame at most this often. */
const LIVE_MS = 2500

/** Armed control turns itself off after this long without a use. */
const ARM_IDLE_MS = 5 * 60 * 1000

function LiveScreen({ onLog }) {
  const available = desktop.available()
  const inFlight = useRef(null)
  const [frame, setFrame] = useState(null)
  const [live, setLive] = useState(false)
  const [armed, setArmed] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // Bumped on every control attempt; the idle timer restarts with it.
  const [beats, setBeats] = useState(0)
  const [hint, setHint] = useState(null)
  const [error, setError] = useState(null)
  const [x, setX] = useState('480')
  const [y, setY] = useState('320')
  const [scroll, setScroll] = useState('120')
  const [text, setText] = useState('')
  const [key, setKey] = useState('Enter')

  /**
   * One frame at a time. React StrictMode runs the mount effect twice in
   * development, and a second capture would queue behind the first — so a
   * caller joins the frame already in flight instead of asking for another.
   */
  async function capture() {
    if (inFlight.current) return inFlight.current
    const run = (async () => {
      try {
        setFrame(await desktop.captureScreen())
        setError(null)
      } catch (err) {
        setError(err?.message || String(err))
      } finally {
        inFlight.current = null
      }
    })()
    inFlight.current = run
    return run
  }

  // First frame as soon as the screen opens.
  useEffect(() => {
    if (available) capture()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Live mode runs on a beat, not a fixed interval: each frame waits out the
   * rest of the 2.5s, so ticks can never pile up behind a slow capture, the
   * first frame arrives the moment the toggle goes on, and a failed frame
   * does not stop the next one.
   */
  useEffect(() => {
    if (!live || !available) return undefined
    let cancelled = false
    let timer = 0
    async function beat() {
      const began = Date.now()
      await capture()
      if (cancelled) return
      timer = setTimeout(beat, Math.max(0, LIVE_MS - (Date.now() - began)))
    }
    beat()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, available])

  /**
   * Arming is a real grant, so it asks first; once armed, five minutes
   * without a use takes it back. Every transition lands in the log.
   */
  useEffect(() => {
    if (!armed) return undefined
    const timer = setTimeout(() => {
      setArmed(false)
      setHint('Control turned itself off after 5 minutes without use.')
      onLog('Control turned itself off after 5 minutes idle', 'recorded')
    }, ARM_IDLE_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed, beats])

  /**
   * Runs one control action. Nothing reaches the machine while control is
   * off: the attempt is logged as denied, which is what the safety rule on
   * this screen promises.
   */
  async function control(label, run) {
    if (!armed) {
      setHint('Control is off — turn it on to let actions through.')
      onLog(label, 'denied')
      return
    }
    setBeats((n) => n + 1)
    try {
      await run()
      setHint(null)
      onLog(label, 'approved')
      capture()
    } catch (err) {
      const message = err?.message || String(err)
      setHint(message)
      onLog(`${label} — ${message}`, 'denied')
    }
  }

  function armOn() {
    setConfirming(false)
    setArmed(true)
    setHint(null)
    onLog('Armed control', 'recorded')
  }

  function armOff() {
    setArmed(false)
    setConfirming(false)
    setHint(null)
    onLog('Disarmed control', 'recorded')
  }

  if (!available) {
    return (
      <Card className="px-6 py-5">
        <div className="flex items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
            <Monitor size={18} />
          </span>
          <div>
            <h2 className="text-[15.5px] font-semibold text-slate-900">
              Live screen and controls
            </h2>
            <p className="mt-1.5 max-w-xl text-[13.5px] leading-relaxed text-slate-500">
              Screen, mouse and keyboard control run inside the SkyPilot
              desktop app — a browser tab cannot reach your machine. Open the
              desktop app to see your screen here and drive it.
            </p>
          </div>
        </div>
      </Card>
    )
  }

  return (
    <Card className="px-6 py-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-[15.5px] font-semibold text-slate-900">
          <Monitor size={17} className="text-brand-600" />
          Live screen
        </div>
        <div className="flex items-center gap-2">
          <button onClick={capture} className={controlButton}>
            Capture
          </button>
          <button
            onClick={() => setLive((on) => !on)}
            className={`${controlButton} ${
              live ? 'border-brand-200 bg-brand-50 text-brand-700' : ''
            }`}
          >
            {live ? 'Live · on' : 'Live · off'}
          </button>
        </div>
      </div>

      {frame ? (
        <img
          src={`data:image/png;base64,${frame.png}`}
          alt="Live view of your screen"
          className="w-full rounded-lg border border-slate-200 bg-slate-900"
        />
      ) : (
        <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 px-6 text-center text-[13.5px] text-slate-500">
          {error || 'Capturing your screen…'}
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-slate-500">
        <span>
          {frame
            ? `${frame.width} × ${frame.height} · captured ${timeAgo(frame.captured_at)}`
            : 'No frame yet'}
        </span>
        <span>Coordinates are pixels on that screen, origin top-left.</span>
      </div>

      {error && frame ? (
        <p className="mt-2 rounded-lg bg-amber-50 px-3.5 py-2 text-[12.5px] text-amber-800">
          Last capture failed, showing the previous frame — {error}
        </p>
      ) : null}

      {confirming ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-200 bg-brand-50/60 px-4 py-3">
          <div className="max-w-xl text-[13.5px] leading-snug text-slate-600">
            <span className="font-medium text-slate-800">
              Turn on mouse and keyboard control?
            </span>{' '}
            While armed, this panel moves your real mouse and types into
            whatever has focus. Control turns itself off after 5 minutes
            without use.
          </div>
          <div className="flex gap-2">
            <button
              onClick={armOn}
              className="rounded-lg border border-success/40 bg-success/10 px-3.5 py-2 text-[13px] font-medium text-success hover:bg-success/15"
            >
              Turn on control
            </button>
            <button
              onClick={() => setConfirming(false)}
              className={controlButton}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="text-[13.5px] text-slate-600">
            <span className="font-medium text-slate-800">Mouse and keyboard</span>{' '}
            — off means nothing here can touch your machine.
          </div>
          <button
            onClick={() => (armed ? armOff() : setConfirming(true))}
            role="switch"
            aria-checked={armed}
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-[13px] font-medium ${
              armed
                ? 'border-success/40 bg-success/10 text-success'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${armed ? 'bg-success' : 'bg-slate-300'}`}
            />
            {armed ? 'Control armed' : 'Control off'}
          </button>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-3">
          <MousePointerClick size={15} className="text-slate-400" />
          <label className="text-[13px] text-slate-500" htmlFor="dc-x">
            X
          </label>
          <input
            id="dc-x"
            value={x}
            onChange={(e) => setX(e.target.value)}
            inputMode="numeric"
            className={numberField}
          />
          <label className="text-[13px] text-slate-500" htmlFor="dc-y">
            Y
          </label>
          <input
            id="dc-y"
            value={y}
            onChange={(e) => setY(e.target.value)}
            inputMode="numeric"
            className={numberField}
          />
          <button
            onClick={() =>
              control(`Moved pointer to (${x}, ${y})`, () =>
                desktop.mouseMove(Number(x) || 0, Number(y) || 0),
              )
            }
            className={controlButton}
          >
            Move
          </button>
          <button
            onClick={() =>
              control(`Clicked left at (${x}, ${y})`, async () => {
                await desktop.mouseMove(Number(x) || 0, Number(y) || 0)
                await desktop.mouseClick('left')
              })
            }
            className={controlButton}
          >
            Click
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-3">
          <span className="text-[13px] text-slate-500">Scroll</span>
          <input
            value={scroll}
            onChange={(e) => setScroll(e.target.value)}
            inputMode="numeric"
            aria-label="Scroll amount"
            className={numberField}
          />
          <button
            onClick={() =>
              control(`Scrolled ${scroll} notches`, () =>
                desktop.mouseScroll(Number(scroll) || 0),
              )
            }
            className={controlButton}
          >
            Scroll
          </button>
          <span className="text-[12.5px] text-slate-400">down is positive</span>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-3">
          <TypeIcon size={15} className="text-slate-400" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Text to type at the cursor"
            aria-label="Text to type"
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13.5px] text-slate-800 focus:border-brand-500 focus:outline-none"
          />
          <button
            disabled={!text}
            onClick={() =>
              control(`Typed ${text.length} characters`, () =>
                desktop.typeText(text),
              )
            }
            className={controlButton}
          >
            Type
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-3">
          <Keyboard size={15} className="text-slate-400" />
          <select
            value={key}
            onChange={(e) => setKey(e.target.value)}
            aria-label="Key to press"
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13.5px] text-slate-800 focus:border-brand-500 focus:outline-none"
          >
            {KEYS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            onClick={() => control(`Pressed ${key}`, () => desktop.keyPress(key))}
            className={controlButton}
          >
            Press
          </button>
        </div>
      </div>

      {hint ? (
        <p className="mt-3 rounded-lg bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-800">
          {hint}
        </p>
      ) : null}
    </Card>
  )
}

export default function DesktopControl() {
  // null = still loading, array = this account's approved folders.
  const [folders, setFolders] = useState(null)
  const [folderError, setFolderError] = useState('')
  const [adding, setAdding] = useState(false)
  const [path, setPath] = useState('')
  const [access, setAccess] = useState('read')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [actions, setActions] = useState([])
  // null = still loading, array = stored Desktop control rows from the
  // audit trail (earlier sessions, other tabs).
  const [history, setHistory] = useState(null)

  function loadFolders() {
    fetchFolders()
      .then((rows) => {
        setFolders(rows)
        setFolderError('')
      })
      .catch((err) => {
        setFolders((current) => current ?? [])
        setFolderError(err?.message || 'Could not reach the backend')
      })
  }

  /**
   * The stored half of the action card: every Desktop control row the
   * backend already holds, shaped like a session row so one list can show
   * both. Rows pushed while the fetch is in flight are kept, not dropped.
   */
  function loadHistory() {
    fetchActivity()
      .then((rows) => {
        const stored = rows
          .filter((row) => row.action === 'Desktop control')
          .map((row) => ({
            id: row.id,
            target: row.target,
            result: row.result,
            at: row.created_at,
            audit: 'saved',
          }))
        setHistory((current) => mergeHistory(stored, current ?? []))
      })
      .catch(() => setHistory((current) => current ?? []))
  }

  useEffect(() => {
    loadFolders()
    loadHistory()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live: a desktop row written anywhere (this tab, another tab, the
  // desktop app) joins the card as soon as the backend announces it. The
  // push is the newest row, so it goes on top; a fetch still in flight
  // picks it up through its own merge when it lands.
  useLive((envelope) => {
    if (envelope.kind !== 'activity.created') return
    const row = envelope.data
    if (!row || row.action !== 'Desktop control') return
    const pushed = {
      id: row.id,
      target: row.target,
      result: row.result,
      at: row.created_at,
      audit: 'saved',
    }
    setHistory((current) => {
      if (current === null) return [pushed]
      if (current.some((known) => known.id === pushed.id)) return current
      return [pushed, ...current].slice(0, 12)
    })
  })

  async function submitFolder(e) {
    e.preventDefault()
    setFormError('')
    if (!path.trim()) {
      setFormError(
        'Enter the full path of a folder, for example C:\\Users\\you\\Documents.',
      )
      return
    }
    setSaving(true)
    try {
      await createFolder(path.trim(), access)
      setPath('')
      setAccess('read')
      setAdding(false)
      loadFolders()
    } catch (err) {
      setFormError(err?.message || 'Could not approve that folder')
    } finally {
      setSaving(false)
    }
  }

  async function removeFolder(folder) {
    setFolderError('')
    try {
      await deleteFolder(folder.id)
      setFolders((list) => (list ?? []).filter((f) => f.id !== folder.id))
    } catch (err) {
      setFolderError(err?.message || 'Could not remove that folder')
    }
  }

  /**
   * One row on this screen, plus the row the Activity History screen shows.
   * The local log is authoritative — a failed audit write must not block
   * control — but the row then says so instead of vanishing from history
   * without a trace.
   */
  function logAction(target, result) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setActions((list) =>
      [
        { id, target, result, at: new Date().toISOString(), audit: 'pending' },
        ...list,
      ].slice(0, 12),
    )
    api('/api/v1/activity', {
      method: 'POST',
      body: { action: 'Desktop control', target, result },
    }).then(
      (row) => markAudit(id, 'saved', row?.id),
      () => markAudit(id, 'failed'),
    )
  }

  /**
   * Stamps the audit outcome on a session row. A saved row also carries the
   * server id, which both marks it as present in the history and removes the
   * copy the live event may have delivered before the response landed.
   */
  function markAudit(id, audit, serverId) {
    setActions((list) =>
      list.map((row) =>
        row.id === id
          ? { ...row, audit, ...(serverId ? { serverId } : {}) }
          : row,
      ),
    )
    if (serverId) {
      setHistory((list) => list?.filter((row) => row.id !== serverId) ?? list)
    }
  }

  // Session rows (with their audit markers) over stored history.
  const recent = mergeActionHistory(actions, history ?? [])

  return (
    <div className="px-8 py-7">
      <PageHeader
        breadcrumb={['Computer Agent', 'Desktop Control']}
        title="Desktop Control"
        subtitle="The desktop app may only read and write inside folders you choose here."
        actions={
          <button
            onClick={() => setAdding((open) => !open)}
            className="flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <FolderPlus size={16} />
            {adding ? 'Close' : 'Add folder'}
          </button>
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        <div className="space-y-6">
          <LiveScreen onLog={logAction} />

          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Approved folders
            </h2>

            {adding ? (
              <form
                onSubmit={submitFolder}
                className="mb-5 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3.5"
              >
                <label className="min-w-[300px] flex-1">
                  <span className="mb-1.5 block text-[13px] font-medium text-slate-600">
                    Folder path on this computer
                  </span>
                  <input
                    value={path}
                    onChange={(e) => setPath(e.target.value)}
                    placeholder="C:\Users\you\Documents\SkyPilot"
                    autoFocus
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none"
                  />
                </label>
                <label>
                  <span className="mb-1.5 block text-[13px] font-medium text-slate-600">
                    Access
                  </span>
                  <select
                    value={access}
                    onChange={(e) => setAccess(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] text-slate-800 focus:border-brand-500 focus:outline-none"
                  >
                    <option value="read">Read only</option>
                    <option value="write">Read and write</option>
                  </select>
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-brand-600 px-4 py-2.5 text-[14px] font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
                >
                  {saving ? 'Approving…' : 'Approve folder'}
                </button>
                {formError ? (
                  <p className="w-full text-[13px] font-medium text-danger">
                    {formError}
                  </p>
                ) : null}
              </form>
            ) : null}

            {folders === null ? (
              <p className="text-[13.5px] text-slate-500">Loading folders…</p>
            ) : folders.length === 0 ? (
              <p className="text-[13.5px] text-slate-500">
                No folders approved yet — approve one and agents may read or
                write inside it. Everything else stays off limits.
              </p>
            ) : (
              <ul className="space-y-3">
                {folders.map((folder) => (
                  <li
                    key={folder.id}
                    className="flex items-center gap-4 rounded-lg border border-slate-200 px-4 py-3"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                      <Folder size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px] font-medium text-slate-800">
                        {folder.path}
                      </div>
                      <div className="text-[12.5px] text-slate-500">
                        Added {formatWhen(folder.created_at)}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[12.5px] font-medium ${
                        folder.access === 'read'
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-success/10 text-success'
                      }`}
                    >
                      {folder.access === 'write' ? 'Read and write' : 'Read only'}
                    </span>
                    <button
                      onClick={() => removeFolder(folder)}
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-red-50 hover:text-danger"
                      title="Remove folder access"
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {folderError ? (
              <p className="mt-3 rounded-lg bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-800">
                {folderError}
              </p>
            ) : null}
            <p className="mt-4 text-[13px] text-slate-500">
              Paths outside this list are neither readable nor writable by any
              agent.
            </p>
          </Card>

          <Card className="px-6 py-5">
            <h2 className="mb-4 text-[15.5px] font-semibold text-slate-900">
              Recent desktop actions
            </h2>
            {actions.length === 0 && history === null ? (
              <p className="text-[13.5px] text-slate-500">
                Loading recent actions…
              </p>
            ) : recent.length === 0 ? (
              <p className="text-[13.5px] text-slate-500">
                Nothing yet — arming the control and every move, click,
                keystroke and typed line you allow shows up here, and stays
                in your activity history.
              </p>
            ) : (
              <ul className="space-y-3.5">
                {recent.map((action) => (
                  <li
                    key={action.id}
                    className="flex items-center gap-4"
                  >
                    <Badge
                      tone={
                        action.result === 'recorded' ? 'neutral' : action.result
                      }
                    >
                      {action.result === 'approved'
                        ? 'Approved'
                        : action.result === 'denied'
                          ? 'Denied'
                          : 'Recorded'}
                    </Badge>
                    <span className="min-w-0 flex-1 truncate text-[14px] text-slate-700">
                      {action.target}
                    </span>
                    {action.audit === 'failed' ? (
                      <span
                        className="shrink-0 text-[12.5px] text-warning"
                        title="The activity history could not be written; this row exists only in this session."
                      >
                        not in history
                      </span>
                    ) : null}
                    <span className="shrink-0 text-[13px] text-slate-500">
                      {timeAgo(action.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card className="px-6 py-5">
          <div className="mb-3 flex items-center gap-2 text-[15.5px] font-semibold text-slate-900">
            <ShieldCheck size={17} className="text-success" />
            Safety rules
          </div>
          <ul className="space-y-3 text-[13.5px] leading-snug text-slate-600">
            <li>• Deleting files always asks for your approval.</li>
            <li>• Payments and form submissions always ask for approval.</li>
            <li>• Screen, mouse and keyboard control arrive after file operations.</li>
            <li>• Every action is written to the activity history.</li>
          </ul>
          <div className="mt-5 border-t border-slate-100 pt-4 text-[13.5px]">
            <div className="flex justify-between">
              <span className="text-slate-500">Folders approved</span>
              <span className="font-semibold text-slate-900">
                {folders === null ? '…' : folders.length}
              </span>
            </div>
            <div className="mt-2.5 flex justify-between">
              <span className="text-slate-500">Actions this session</span>
              <span className="font-semibold text-slate-900">
                {actions.length}
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
