import { IconUpload } from '@tabler/icons-react'
import { useRef, useState, type ReactNode } from 'react'
import { listSpecies } from '../../../data'
import { readFileText } from '../../../store/backupFile'
import type { FrontierData } from '../data'
import { applyRunScript, importIntoRun, makeResolver, parseRunScript, runNumberOfFileName, type ImportLine } from './importRun'
import { today } from './model'
import { trackerDocument } from './trackerStore'

type Report = { file: string; errors: string[] } | { file: string; lines: ImportLine[] }

/**
 * The tracker page's "Import run": a text script or JSON file (importRun.ts) added
 * to the tracker. All or nothing: any problem in the file shows here and writes
 * nothing. Returns the button (for the page head) and the result (under it).
 *
 * `target` is the run whose page the button is on: the file then REPLACES that run's battles. On the home page
 * a file whose NAME carries a run number ("run3") does the same for that run of the file's facility; any other
 * file is added as before.
 */
export function useRunImport(data: FrontierData, target?: string, label = 'Import run'): { button: ReactNode; report: ReactNode } {
  const input = useRef<HTMLInputElement>(null)
  const [report, setReport] = useState<Report | null>(null)

  async function onFile(file: File | undefined) {
    if (!file) return
    let text: string
    try {
      text = await readFileText(file)
    } catch {
      setReport({ file: file.name, errors: ['I could not read that file.'] })
      return
    }
    const parsed = parseRunScript(text, makeResolver(listSpecies()))
    if (!parsed.ok) {
      setReport({ file: file.name, errors: parsed.errors })
      return
    }
    const number = runNumberOfFileName(file.name)
    const result =
      target || number != null
        ? importIntoRun(trackerDocument.read(), parsed.entries, data, today(), { target, number })
        : applyRunScript(trackerDocument.read(), parsed.entries, data, today())
    const bad = result.lines.filter((l) => l.status === 'error')
    if (bad.length) {
      setReport({ file: file.name, errors: bad.map((l) => `${l.label}: ${l.detail}`) })
      return
    }
    if (result.lines.some((l) => l.status === 'added')) trackerDocument.write(result.doc)
    setReport({ file: file.name, lines: result.lines })
  }

  const button = (
    <>
      <button type="button" className="bf-ghost" data-testid="tracker-import-run" onClick={() => input.current?.click()}>
        <IconUpload size={20} stroke={1.5} aria-hidden />
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,.txt,application/json,text/plain"
        hidden
        data-testid="tracker-import-run-input"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          void onFile(f)
        }}
      />
    </>
  )

  const shown = report && (
    <div className="bf-notice" role="status" data-layout="import-report" data-testid="tracker-import-report">
      {'errors' in report ? (
        <>
          <p>
            {report.file}: nothing was imported. Fix {report.errors.length === 1 ? 'this' : 'these'} and try again:
          </p>
          <ul>
            {report.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p>{report.file}:</p>
          <ul>
            {report.lines.map((l, i) => (
              <li key={i}>
                {l.label}: {l.status === 'added' ? 'added' : 'skipped'}, {l.detail}
              </li>
            ))}
          </ul>
        </>
      )}
      <button type="button" className="bf-link" onClick={() => setReport(null)}>
        Close
      </button>
    </div>
  )

  return { button, report: shown }
}
