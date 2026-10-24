import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Users
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import { Link } from 'react-router-dom'
import api from '../services/api'

const riskStyles = {
  Critical: 'border-rose-200 bg-rose-50 text-rose-800',
  High: 'border-orange-200 bg-orange-50 text-orange-800',
  Moderate: 'border-amber-200 bg-amber-50 text-amber-900',
  Low: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  Unavailable: 'border-slate-200 bg-slate-50 text-slate-600'
}

function dateAfter(days) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function dateLabel(value) {
  if (!value) return 'Not recorded'
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
    ? new Date(`${value}T12:00:00`)
    : new Date(value)
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleDateString()
}

function SummaryCard({ title, value, detail, icon: Icon }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between text-sm text-slate-500">
        {title}<Icon size={18} className="text-indigo-600" />
      </div>
      <div className="mt-2 text-2xl font-bold text-slate-900">{value}</div>
      {detail && <div className="mt-1 text-xs text-slate-500">{detail}</div>}
    </div>
  )
}

function FollowUpForm({ intervention, onSave, saving }) {
  const [status, setStatus] = useState(intervention.status || 'Open')
  const [outcomeAssessment, setOutcomeAssessment] = useState(intervention.outcomeAssessment || 'Not Yet Reviewed')
  const [outcomeRiskScore, setOutcomeRiskScore] = useState(intervention.outcomeRiskScore ?? '')
  const [studentResponse, setStudentResponse] = useState(intervention.studentResponse || '')
  const [error, setError] = useState('')

  const submit = (event) => {
    event.preventDefault()
    if (outcomeAssessment !== 'Not Yet Reviewed' && outcomeRiskScore === '') {
      setError('Record the current support indicator before reviewing an outcome.')
      return
    }
    setError('')
    onSave(intervention, {
      status,
      outcomeAssessment,
      ...(outcomeRiskScore !== '' ? { outcomeRiskScore: Number(outcomeRiskScore) } : {}),
      studentResponse
    })
  }

  return (
    <form onSubmit={submit} className="mt-3 grid gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 sm:grid-cols-2">
      <label className="text-xs font-semibold text-slate-600">
        Follow-up status
        <select value={status} onChange={(event) => setStatus(event.target.value)} className="mt-1 block w-full rounded-lg border-slate-300 text-sm">
          <option value="Open">Pending</option>
          <option>In Progress</option>
          <option>Completed</option>
          <option value="Escalated">Escalated</option>
        </select>
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Human-reviewed outcome
        <select value={outcomeAssessment} onChange={(event) => setOutcomeAssessment(event.target.value)} className="mt-1 block w-full rounded-lg border-slate-300 text-sm">
          {['Not Yet Reviewed', 'Improved', 'No Change', 'Needs More Support'].map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Current support indicator (0–100)
        <input type="number" min="0" max="100" value={outcomeRiskScore} onChange={(event) => setOutcomeRiskScore(event.target.value)} className="mt-1 block w-full rounded-lg border-slate-300 text-sm" />
      </label>
      <label className="text-xs font-semibold text-slate-600">
        Student response or follow-up note
        <input maxLength="1000" value={studentResponse} onChange={(event) => setStudentResponse(event.target.value)} className="mt-1 block w-full rounded-lg border-slate-300 text-sm" />
      </label>
      {error && <p role="alert" className="text-xs text-rose-700 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <button disabled={saving} className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
          {saving ? 'Saving…' : 'Save follow-up'}
        </button>
      </div>
    </form>
  )
}

export default function PredictiveDashboardPage() {
  const [payload, setPayload] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [branch, setBranch] = useState('all')
  const [academicYear, setAcademicYear] = useState('all')
  const [riskCategory, setRiskCategory] = useState('all')
  const [page, setPage] = useState(1)
  const [savingKey, setSavingKey] = useState('')
  const [editingIntervention, setEditingIntervention] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const response = await api.get('/risk-intelligence')
      setPayload(response.data)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Predictive support insights could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const assessments = payload?.assessments || []
  const branches = useMemo(() => [...new Set(assessments.map((item) => item.student.department).filter(Boolean))].sort(), [assessments])
  const years = useMemo(() => [...new Set(assessments.map((item) => item.student.year).filter(Boolean))].sort((a, b) => a - b), [assessments])
  const visibleAssessments = useMemo(() => assessments.filter((item) => {
    const query = search.trim().toLowerCase()
    const matchesSearch = !query || `${item.student.name} ${item.student.studentId} ${item.student.department}`.toLowerCase().includes(query)
    const matchesRisk = filter === 'all'
      || (filter === 'attention' && (item.riskScore >= 40 || item.metrics.subjectWarnings.length > 0))
      || (filter === 'improving' && item.trend.label === 'Improving')
      || (filter === 'worsening' && ['Increasing', 'Rapidly Increasing'].includes(item.trend.label))
    const matchesBranch = branch === 'all' || item.student.department === branch
    const matchesYear = academicYear === 'all' || String(item.student.year) === academicYear
    const matchesCategory = riskCategory === 'all' || item.riskCategory === riskCategory
    return matchesSearch && matchesRisk && matchesBranch && matchesYear && matchesCategory
  }), [assessments, filter, search, branch, academicYear, riskCategory])
  const pageSize = 20
  const pageCount = Math.max(1, Math.ceil(visibleAssessments.length / pageSize))
  const pageAssessments = visibleAssessments.slice((page - 1) * pageSize, page * pageSize)

  useEffect(() => { setPage(1) }, [filter, search, branch, academicYear, riskCategory])
  useEffect(() => {
    if (page > pageCount) setPage(pageCount)
  }, [page, pageCount])

  const saveIntervention = async (assessment, recommendation) => {
    const key = `${assessment.student.studentId}-${recommendation.category}`
    setSavingKey(key)
    setError('')
    try {
      await api.post(`/risk-intelligence/${encodeURIComponent(assessment.student.studentId)}/interventions`, {
        riskType: recommendation.category,
        priority: recommendation.priorityLevel,
        recommendation: recommendation.action,
        dueDate: dateAfter(recommendation.targetDays),
        successIndicator: recommendation.successIndicator
      })
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The intervention could not be recorded.')
    } finally {
      setSavingKey('')
    }
  }

  const updateIntervention = async (intervention, update) => {
    const id = intervention.id || intervention._id
    setSavingKey(id)
    setError('')
    try {
      await api.patch(`/risk-intelligence/interventions/${encodeURIComponent(id)}`, update)
      setEditingIntervention('')
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The follow-up could not be saved.')
    } finally {
      setSavingKey('')
    }
  }

  const recordAssessment = async (assessment) => {
    const studentId = assessment.student.studentId
    setSavingKey(`${studentId}-assessment`)
    setError('')
    try {
      await api.post(`/risk-intelligence/assessments/${encodeURIComponent(studentId)}`)
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The follow-up assessment could not be recorded.')
    } finally {
      setSavingKey('')
    }
  }

  if (loading) return <div role="status" className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-600">Loading predictive support insights…</div>
  if (error && !payload) return (
    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6" role="alert">
      <p className="font-semibold text-rose-800">{error}</p>
      <button onClick={() => { setLoading(true); load() }} className="mt-3 rounded-lg bg-rose-700 px-3 py-2 text-sm font-semibold text-white">Try again</button>
    </div>
  )

  const summary = payload?.summary
  const supportCount = assessments.filter((item) => item.riskScore >= 40 || item.metrics.subjectWarnings.length > 0).length
  const improvingCount = assessments.filter((item) => item.trend.label === 'Improving').length
  const worseningCount = assessments.filter((item) => ['Increasing', 'Rapidly Increasing'].includes(item.trend.label)).length
  const underServedCount = assessments.filter((item) =>
    item.dataCoverage.availableCategories < Math.ceil(item.dataCoverage.totalCategories / 2)
  ).length
  const segmentAssessments = visibleAssessments
  const segmentSupportCount = segmentAssessments.filter((item) =>
    item.riskScore >= 40 || item.metrics.subjectWarnings.length > 0
  ).length
  const segmentWorseningCount = segmentAssessments.filter((item) =>
    ['Increasing', 'Rapidly Increasing'].includes(item.trend.label)
  ).length
  const segmentUnderServedCount = segmentAssessments.filter((item) =>
    item.dataCoverage.availableCategories < Math.ceil(item.dataCoverage.totalCategories / 2)
  ).length
  const priorityStudents = segmentAssessments
    .filter((item) => item.failureProximity.urgent || item.riskScore >= 40)
    .sort((left, right) =>
      Number(right.failureProximity.urgent) - Number(left.failureProximity.urgent)
      || right.riskScore - left.riskScore
    )
    .slice(0, 3)
  const priorityActions = [...new Set(priorityStudents.flatMap((item) =>
    item.recommendations.slice(0, 1).map((recommendation) => recommendation.action)
  ))].slice(0, 3)

  return (
    <main className="space-y-6">
      <header className="rounded-3xl bg-gradient-to-r from-indigo-950 via-indigo-800 to-blue-700 p-6 text-white shadow-soft sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.15em] text-indigo-200"><Sparkles size={17} /> Explainable early intervention</div>
            <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Predictive Student Success</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-indigo-100">Spot support needs early, see the recorded evidence, and coordinate practical next steps with each student.</p>
          </div>
          <button onClick={() => { setLoading(true); load() }} aria-label="Refresh insights" className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold hover:bg-white/25"><RefreshCw size={16} /> Refresh</button>
        </div>
      </header>

      {payload?.dataSource === 'synthetic-demo' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Demonstration records are synthetic; do not use these results for real student decisions. {payload.persistence === 'session-only' ? 'Changes are temporary and reset when the server restarts.' : 'Changes are stored in the configured demo database.'} Connect verified institutional data before operational use.
        </div>
      )}
      {payload?.dataSource === 'unverified' && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Some existing student records do not identify whether they are synthetic or institutional. Verify their provenance before making student-support decisions; records with demo markers are excluded from this view.
        </div>
      )}
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm leading-5 text-blue-900">
        These are transparent, rule-based support outlooks—not trained machine-learning predictions, validated probabilities, or guaranteed outcomes. No prediction confidence is shown because an outcome model has not been validated. Signal coverage and dated history are disclosed separately. Missing information is not treated as a negative signal; faculty should verify context with the student.
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm leading-5 text-slate-700">
        Subject screening uses a {assessments[0]?.failureProximity?.screeningPassMark.passMark ?? 40}% pass mark ({assessments[0]?.failureProximity?.screeningPassMark.source ?? 'provisional default; confirm institutional rule'}). Configure <code>STUDENT_PASS_MARK_PERCENT</code> to match institutional policy; confirm official marks with the course instructor before escalating. Raw internal marks are compared only when a maximum mark is recorded.
      </div>
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6" aria-label="Predictive support summary">
        <SummaryCard title="Students in view" value={summary?.assessedStudents ?? assessments.length} detail="With at least one recorded indicator" icon={Users} />
        <SummaryCard title="May need support" value={supportCount} detail="Elevated indicators or subject near/below pass mark" icon={ShieldAlert} />
        <SummaryCard title="High risk" value={assessments.filter((item) => item.riskCategory === 'High' || item.failureProximity.urgent).length} detail="Prioritize human check-in" icon={ShieldAlert} />
        <SummaryCard title="Improving indicators" value={improvingCount} detail="Compared with prior dated assessment" icon={ArrowDownRight} />
        <SummaryCard title="Worsening indicators" value={worseningCount} detail="Compared with prior dated assessment" icon={ArrowUpRight} />
        <SummaryCard title="Under-served data" value={underServedCount} detail="Fewer than half of signals recorded" icon={ClipboardList} />
      </section>

      {summary && (
        <section className="grid gap-5 xl:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Risk distribution</h2>
            <p className="mt-1 text-xs text-slate-500">Rule-based support categories, not predicted probabilities.</p>
            {summary.riskDistribution?.length ? (
              <div className="mt-4 h-56" role="img" aria-label="Student counts by support risk category">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.riskDistribution} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="riskCategory" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="students" name="Students" fill="#4f46e5" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="mt-3 text-sm text-slate-500">No risk category data is available.</p>}
          </div>
          {[['Branch-wise insight', summary.departments, 'department'], ['Year-wise insight', summary.years, 'year']].map(([title, rows, label]) => (
            <div key={title} className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-slate-900">{title}</h2>
              {rows?.length ? (
                <div className="mt-4 h-56" role="img" aria-label={`${title} average support indicators`}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey={label} tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="averageRisk" name="Average indicator" fill="#4f46e5" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="mt-3 text-sm text-slate-500">No cohort data is available yet.</p>}
              {rows?.length > 0 && (
                <ul className="mt-3 space-y-1 text-xs text-slate-600">
                  {rows.map((row) => <li key={row[label]}>{row[label]}: {row.nearFailure} students have a subject mark near or below the screening pass mark.</li>)}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-5" aria-labelledby="executive-summary">
        <div className="flex items-center gap-2"><Sparkles size={18} className="text-indigo-700" /><h2 id="executive-summary" className="text-lg font-bold text-slate-900">Executive decision brief</h2></div>
        <p className="mt-1 text-xs text-slate-600">Scope: {branch === 'all' ? 'all branches' : branch}, {academicYear === 'all' ? 'all academic years' : `year ${academicYear}`}, {riskCategory === 'all' ? 'all risk categories' : `${riskCategory} risk`}, {filter === 'all' ? 'all trends' : filter}, {search.trim() ? `matching “${search.trim()}”` : 'all students'}.</p>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">What is happening?</h3>
            <p className="mt-1 text-sm leading-6 text-slate-700">{segmentSupportCount} of {segmentAssessments.length} students in this selected segment have elevated indicators or a subject close to the configured pass mark; {segmentWorseningCount} show worsening dated risk trends and {segmentUnderServedCount} have limited recorded signal coverage.</p>
            <h3 className="mt-3 text-sm font-semibold text-slate-800">Who should be checked first?</h3>
            {priorityStudents.length
              ? <ul className="mt-1 space-y-1 text-sm text-slate-700">{priorityStudents.map((item) => <li key={item.student.studentId}>{item.student.name} ({item.student.studentId}) — {item.failureProximity.urgent ? `below screening pass mark in ${item.failureProximity.belowPassMarkSubjects.join(', ')}` : `${item.riskCategory} support indicator (${item.riskScore}/100)`}.</li>)}</ul>
              : <p className="mt-1 text-sm text-slate-700">No elevated support indicators or below-pass-mark cases are identified in the current view.</p>}
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-800">What if warning signals remain unresolved?</h3>
            <p className="mt-1 text-sm leading-6 text-slate-700">Hypothetical scenario only: current subject, attendance, or coursework difficulties may continue into the next review period. The system cannot estimate the chance of failure from the available unvalidated rules.</p>
            <h3 className="mt-3 text-sm font-semibold text-slate-800">Actions and success measures</h3>
            {priorityActions.length
              ? <ul className="mt-1 space-y-1 text-sm text-slate-700">{priorityActions.map((action) => <li key={action}>• {action}</li>)}</ul>
              : <p className="mt-1 text-sm text-slate-700">Offer a routine student check-in and review progress after new verified data is recorded.</p>}
            <p className="mt-2 text-xs leading-5 text-slate-600">Measure success by subject practice-test results, attendance against institutional rules, assignment completion, and a dated follow-up assessment. These are monitoring targets—not guaranteed intervention outcomes.</p>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Students who may need attention</h2>
            <p className="mt-1 text-sm text-slate-500">Assessments are limited to your authorized scope.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a student" aria-label="Search students" className="rounded-xl border-slate-300 pl-9 text-sm" />
            </label>
            <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter students" className="rounded-xl border-slate-300 text-sm">
              <option value="all">All indicators</option><option value="attention">Needs support</option><option value="worsening">Worsening</option><option value="improving">Improving</option>
            </select>
            <select value={branch} onChange={(event) => setBranch(event.target.value)} aria-label="Filter by branch" className="rounded-xl border-slate-300 text-sm">
              <option value="all">All branches</option>{branches.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <select value={academicYear} onChange={(event) => setAcademicYear(event.target.value)} aria-label="Filter by academic year" className="rounded-xl border-slate-300 text-sm">
              <option value="all">All years</option>{years.map((value) => <option key={value} value={value}>Year {value}</option>)}
            </select>
            <select value={riskCategory} onChange={(event) => setRiskCategory(event.target.value)} aria-label="Filter by risk category" className="rounded-xl border-slate-300 text-sm">
              <option value="all">All risk categories</option>{['Low', 'Moderate', 'High'].map((value) => <option key={value}>{value}</option>)}
            </select>
          </div>
        </div>

        {visibleAssessments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <ClipboardList className="mx-auto text-slate-400" size={30} />
            <h3 className="mt-3 font-semibold text-slate-800">{assessments.length ? 'No students match this filter' : 'No student records are in your view'}</h3>
            <p className="mt-1 text-sm text-slate-500">{assessments.length ? 'Try another search or filter.' : 'New insights appear when authorized student records and relevant signals are available.'}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {pageAssessments.map((item) => {
              const trend = item.trend.label
              const TrendIcon = trend === 'Improving' ? ArrowDownRight : ['Increasing', 'Rapidly Increasing'].includes(trend) ? ArrowUpRight : Activity
              const nearFailure = item.failureProximity?.urgent
              const subjectAttention = item.failureProximity?.status !== 'No immediate subject warning'
              return (
                <article key={item.student.studentId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="grid gap-5 p-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-lg font-bold text-slate-900">
                            <Link to={`/students/${encodeURIComponent(item.student.studentId)}`} className="hover:text-indigo-700 hover:underline">
                              {item.student.name || item.student.studentId}
                            </Link>
                          </h3>
                          <p className="mt-1 text-sm text-slate-500">{item.student.studentId} · {item.student.department || 'Branch not recorded'} · Year {item.student.year || '—'}</p>
                        </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`rounded-full border px-3 py-1 text-xs font-bold ${riskStyles[item.riskLevel] || riskStyles.Unavailable}`}>
                              {item.riskLevel === 'Unavailable' ? 'Insufficient data' : `${item.riskLevel} support indicator${item.riskScore == null ? '' : ` · ${item.riskScore}/100`}`}
                            </span>
                            {subjectAttention && <span className={`rounded-full border px-3 py-1 text-xs font-bold ${nearFailure ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                              {nearFailure ? 'Below screening pass mark' : 'Near screening pass mark'}
                            </span>}
                            <button disabled={item.riskScore == null || savingKey === `${item.student.studentId}-assessment`} onClick={() => recordAssessment(item)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                              {savingKey === `${item.student.studentId}-assessment` ? 'Recording…' : 'Record follow-up assessment'}
                            </button>
                          </div>
                        </div>
                      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1"><TrendIcon size={15} /> {trend}{item.trend.change == null ? '' : ` (${item.trend.change > 0 ? '+' : ''}${item.trend.change})`}</span>
                        <span>Recorded signals: {item.prediction.signalCoverage.available}/{item.prediction.signalCoverage.total}</span>
                        <span>Dated assessments: {item.prediction.historicalAssessments}</span>
                        <span>Horizon: next {item.prediction.horizonDays} days</span>
                        {item.student.successScore != null && <span>Recorded success score: {item.student.successScore}</span>}
                      </div>

                      <div className="mt-4 rounded-xl bg-slate-50 p-4">
                        <h4 className="text-sm font-semibold text-slate-800">What may happen next?</h4>
                        {item.failureProximity?.status !== 'No immediate subject warning' && <p className={`mt-2 text-sm font-semibold ${nearFailure ? 'text-rose-800' : 'text-amber-800'}`}>{item.failureProximity.status}: {item.failureProximity.belowPassMarkSubjects?.join(', ') || item.metrics.subjectWarnings.map((subject) => subject.subject).join(', ')}.</p>}
                        {item.possibleOutcomes?.length ? (
                          <ul className="mt-2 space-y-1 text-sm text-slate-700">{item.possibleOutcomes.map((outcome) => <li key={outcome}>• {outcome}</li>)}</ul>
                        ) : <p className="mt-2 text-sm text-slate-600">No elevated rule-based 30-day outlook is indicated by the recorded signals.</p>}
                        <p className="mt-2 text-xs leading-5 text-slate-500">{item.prediction.explanation}</p>
                      </div>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <div>
                          <h4 className="text-sm font-semibold text-slate-800">Why this outlook?</h4>
                          {item.reasons.length ? <ul className="mt-2 space-y-1 text-sm text-slate-600">{item.reasons.map((reason) => <li key={reason}>• {reason}</li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No specific warning factor is recorded.</p>}
                          <h4 className="mt-3 text-sm font-semibold text-slate-800">Protective factors</h4>
                          {item.protectiveFactors.length ? <ul className="mt-2 space-y-1 text-sm text-emerald-800">{item.protectiveFactors.map((factor) => <li key={factor.name}>• {factor.name}: {factor.value} — {factor.reason}</li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No protective factor is currently recorded.</p>}
                        </div>
                        <div>
                          <h4 className="text-sm font-semibold text-slate-800">Before-and-after history</h4>
                          <p className="mt-2 text-xs text-slate-500">Current academic signal {item.metrics.academic == null ? 'not recorded' : `${item.metrics.academic.toFixed(0)}%`} · attendance {item.metrics.attendance == null ? 'not recorded' : `${item.metrics.attendance.toFixed(0)}%`}</p>
                          {item.history.length ? <ul className="mt-2 space-y-1 text-sm text-slate-600">{item.history.map((point) => {
                            const academic = point.categories.academic == null ? null : 100 - point.categories.academic
                            const attendance = point.categories.attendance == null ? null : 100 - point.categories.attendance
                            return <li key={point.assessedAt}>{dateLabel(point.assessedAt)} · indicator {point.riskScore}/100 · academic {academic == null ? '—' : `${academic.toFixed(0)}%`} · attendance {attendance == null ? '—' : `${attendance.toFixed(0)}%`}</li>
                          })}</ul> : <p className="mt-2 text-sm text-slate-500">Record follow-up assessments over time to establish a trend.</p>}
                        </div>
                      </div>
                      {item.dataCoverage.missingCategories.length > 0 && <p className="mt-3 text-xs text-slate-500">Unavailable signals: {item.dataCoverage.missingCategories.join(', ')}.</p>}
                    </div>

                    <div className="rounded-xl border border-slate-200 p-4">
                      <h4 className="flex items-center gap-2 font-semibold text-slate-900"><CalendarClock size={17} className="text-indigo-600" /> Recommended next steps</h4>
                      {item.recommendations.length ? (
                        <ul className="mt-3 space-y-3">
                          {item.recommendations.map((recommendation) => {
                            const key = `${item.student.studentId}-${recommendation.category}`
                            const exists = item.interventions.some((intervention) =>
                              String(intervention.riskType || '').toLowerCase() === recommendation.category
                              && intervention.status !== 'Completed'
                            )
                            return (
                              <li key={key} className="rounded-xl bg-slate-50 p-3">
                                <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">Priority {recommendation.priorityLevel}</p>
                                <p className="mt-1 text-sm leading-5 text-slate-700">{recommendation.action}</p>
                                <p className="mt-2 text-xs text-slate-500">Suggested owner: {recommendation.responsibleRole} · Target: {dateLabel(dateAfter(recommendation.targetDays))}</p>
                                <p className="mt-1 text-xs text-slate-500">Success indicator: {recommendation.successIndicator}</p>
                                <button disabled={exists || savingKey === key} onClick={() => saveIntervention(item, recommendation)} className="mt-2 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50">
                                  {exists ? 'Active plan recorded' : savingKey === key ? 'Recording…' : 'Create intervention plan'}
                                </button>
                              </li>
                            )
                          })}
                          {pageCount > 1 && (
                            <nav aria-label="Student result pages" className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3">
                              <span className="text-sm text-slate-600">Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, visibleAssessments.length)} of {visibleAssessments.length}</span>
                              <div className="flex gap-2">
                                <button disabled={page === 1} onClick={() => setPage((current) => current - 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50">Previous</button>
                                <span className="px-2 py-1.5 text-sm text-slate-600">Page {page} of {pageCount}</span>
                                <button disabled={page === pageCount} onClick={() => setPage((current) => current + 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50">Next</button>
                              </div>
                            </nav>
                          )}
                        </ul>
                      ) : <p className="mt-3 text-sm text-slate-500">No intervention is recommended from the available signals.</p>}
                    </div>
                  </div>

                  <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><CheckCircle2 size={16} className="text-emerald-600" /> Intervention follow-up and outcome tracking</div>
                    {item.interventions.length ? (
                      <div className="mt-3 grid gap-3 lg:grid-cols-2">
                        {item.interventions.map((intervention) => {
                          const id = intervention.id || intervention._id
                          return (
                            <div key={id} className="rounded-xl border border-slate-200 bg-white p-3">
                              <div className="flex flex-wrap justify-between gap-2">
                                <p className="text-sm font-semibold text-slate-800">{intervention.recommendation || intervention.riskType}</p>
                                <span className="text-xs text-slate-500">{intervention.status === 'Open' ? 'Pending' : intervention.status} · target {dateLabel(intervention.dueDate)}</span>
                              </div>
                              <p className="mt-1 text-xs text-slate-500">Owner: {intervention.assignedFaculty || 'Not recorded'} · Success indicator: {intervention.successIndicator || 'Not recorded'}</p>
                              {intervention.lastFollowUpAt && <p className="mt-1 text-xs text-slate-500">Last follow-up: {dateLabel(intervention.lastFollowUpAt)} by {intervention.followedUpBy || 'staff member'}{intervention.outcomeReviewedAt ? ` · outcome reviewed by ${intervention.outcomeReviewedBy || 'staff member'}` : ''}</p>}
                              {intervention.riskBeforeIntervention != null && intervention.outcomeRiskScore != null && <p className="mt-1 text-xs text-slate-600">Indicator before {intervention.riskBeforeIntervention} · after {intervention.outcomeRiskScore} · {intervention.effectiveness}</p>}
                              <button onClick={() => setEditingIntervention(editingIntervention === id ? '' : id)} className="mt-2 text-xs font-semibold text-indigo-700 hover:underline">Record follow-up</button>
                              {editingIntervention === id && <FollowUpForm intervention={intervention} saving={savingKey === id} onSave={updateIntervention} />}
                            </div>
                          )
                        })}
                      </div>
                    ) : <p className="mt-2 text-sm text-slate-500">No support actions have been recorded yet.</p>}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </main>
  )
}
