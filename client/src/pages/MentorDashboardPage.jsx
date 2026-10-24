import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, BookOpen, CalendarDays, CheckCircle2, ClipboardList, Mail, Phone, Plus, UserRound } from 'lucide-react'
import api from '../services/api'

const recordTypes = ['Alert', 'Feedback', 'Note', 'Task', 'Goal', 'Session', 'Message']
const blankStudent = { name: '', studentId: '', email: '', phone: '', department: '', year: '1', password: '' }

export default function MentorDashboardPage() {
  const [students, setStudents] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('All departments')
  const [requestDepartment, setRequestDepartment] = useState('')
  const [sendingFeedbackRequest, setSendingFeedbackRequest] = useState(false)
  const [feedbackRequestNotice, setFeedbackRequestNotice] = useState('')
  const [feedbackRequestError, setFeedbackRequestError] = useState('')
  const [records, setRecords] = useState([])
  const [feedbackReports, setFeedbackReports] = useState([])
  const [feedbackLoading, setFeedbackLoading] = useState(true)
  const [feedbackError, setFeedbackError] = useState('')
  const [form, setForm] = useState({ type: 'Feedback', title: '', message: '', dueDate: '' })
  const [studentForm, setStudentForm] = useState(blankStudent)
  const [creatingStudent, setCreatingStudent] = useState(false)
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadStudents = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await api.get('/management/mentoring/students')
      setStudents(response.data || [])
      setSelectedId((current) => response.data.some((student) => student.studentId === current)
        ? current
        : response.data[0]?.studentId || '')
    } catch (requestError) {
      setStudents([])
      setError(requestError.response?.data?.message || 'Assigned students could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  const loadRecords = async (studentId) => {
    if (!studentId) {
      setRecords([])
      return
    }
    try {
      const response = await api.get(`/management/mentoring/students/${encodeURIComponent(studentId)}/records`)
      setRecords(response.data || [])
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Mentoring history could not be loaded.')
    }
  }

  useEffect(() => { loadStudents() }, [])
  useEffect(() => { loadRecords(selectedId) }, [selectedId])
  useEffect(() => {
    let active = true
    api.get('/feedback')
      .then((response) => {
        if (active) setFeedbackReports(response.data.data || [])
      })
      .catch((requestError) => {
        if (active) setFeedbackError(requestError.response?.data?.message || 'Student feedback could not be loaded.')
      })
      .finally(() => { if (active) setFeedbackLoading(false) })
    return () => { active = false }
  }, [])

  const createRecord = async (event) => {
    event.preventDefault()
    if (!selectedId || saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await api.post(`/management/mentoring/students/${encodeURIComponent(selectedId)}/records`, form)
      setForm({ type: 'Feedback', title: '', message: '', dueDate: '' })
      setNotice(form.type === 'Alert' ? 'Risk alert sent to the student notifications.' : `${form.type} shared with the student.`)
      await loadRecords(selectedId)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Your mentoring update could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const prepareRiskAlert = (student) => {
    setSelectedId(student.studentId)
    const attendance = student.attendance == null ? 'not recorded' : `${student.attendance}%`
    const risk = student.riskLevel ? student.riskLevel.toLowerCase() : 'not calculated'
    const score = student.successScore == null ? 'not recorded' : `${student.successScore}/100`
    setForm({
      type: 'Alert',
      title: 'Attendance and risk check-in',
      message: `Your current student record shows ${attendance} attendance, a ${risk} support risk level, and a success score of ${score}. Please contact me so we can review the latest information together and discuss what support would help.`
    })
    setError('')
    setNotice('')
  }

  const createStudent = async (event) => {
    event.preventDefault()
    if (creatingStudent) return
    setCreatingStudent(true)
    setError('')
    setNotice('')
    setTemporaryPassword('')
    try {
      const response = await api.post('/management/students', {
        ...studentForm,
        studentId: studentForm.studentId.trim().toUpperCase(),
        year: Number(studentForm.year)
      })
      setStudentForm(blankStudent)
      setTemporaryPassword(response.data.temporaryPassword)
      setNotice(`${response.data.student.name} was added to your students.`)
      await loadStudents()
      setSelectedId(response.data.student.studentId)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Student account could not be created.')
    } finally {
      setCreatingStudent(false)
    }
  }

  const departments = [...new Set(students.map((student) => student.department?.trim()).filter(Boolean))]
  const visibleStudents = departmentFilter === 'All departments'
    ? students
    : students.filter((student) => student.department?.trim() === departmentFilter)
  const visibleStudentIds = new Set(visibleStudents.map((student) => student.studentId))
  const selectedStudent = visibleStudents.find((student) => student.studentId === selectedId)
  const selectedFeedback = feedbackReports.filter((report) => report.studentId === selectedId)
  const departmentFeedback = feedbackReports.filter((report) => visibleStudentIds.has(report.studentId))

  const sendDepartmentFeedbackRequest = async (event) => {
    event.preventDefault()
    if (!requestDepartment || sendingFeedbackRequest) return
    setSendingFeedbackRequest(true)
    setFeedbackRequestError('')
    setFeedbackRequestNotice('')
    try {
      const response = await api.post('/feedback/requests', { department: requestDepartment })
      setFeedbackRequestNotice(`Feedback form sent to ${response.data.recipientCount} assigned ${requestDepartment} student${response.data.recipientCount === 1 ? '' : 's'}.`)
    } catch (requestError) {
      setFeedbackRequestError(requestError.response?.data?.message || 'Department feedback forms could not be sent.')
    } finally {
      setSendingFeedbackRequest(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-gradient-to-r from-indigo-700 to-violet-700 p-6 text-white shadow-soft">
        <div className="flex items-center gap-3 text-indigo-100"><UserRound size={20} /> Mentor workspace</div>
        <h1 className="mt-2 text-3xl font-bold">My assigned students</h1>
        <p className="mt-2 text-indigo-100">Student records are limited to the students assigned to your mentor account.</p>
      </div>
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      {temporaryPassword && (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Student login password (share securely; shown only now): <strong>{temporaryPassword}</strong>
        </div>
      )}
      {students.length > 0 && (
        <section className="chart-panel space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Request department subject feedback</h2>
            <p className="mt-1 text-sm text-slate-500">Only your active assigned students in the selected department receive the form. Students can choose only subjects recorded on their own profile.</p>
          </div>
          <form onSubmit={sendDepartmentFeedbackRequest} className="flex flex-wrap items-center gap-3">
            <select aria-label="Feedback request department" required value={requestDepartment} onChange={(event) => setRequestDepartment(event.target.value)}>
              <option value="">Choose a department</option>
              {departments.map((department) => <option key={department} value={department}>{department}</option>)}
            </select>
            <button type="submit" disabled={sendingFeedbackRequest || !requestDepartment} className="glass-btn disabled:opacity-50">
              {sendingFeedbackRequest ? 'Sending forms…' : 'Send subject feedback form'}
            </button>
          </form>
          {feedbackRequestNotice && <p role="status" className="text-sm text-emerald-700">{feedbackRequestNotice}</p>}
          {feedbackRequestError && <p role="alert" className="text-sm text-rose-700">{feedbackRequestError}</p>}
        </section>
      )}
      <form onSubmit={createStudent} className="chart-panel space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><Plus size={18} /> Add student to my roster</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input required maxLength={120} aria-label="Student name" placeholder="Student name" value={studentForm.name} onChange={(event) => setStudentForm({ ...studentForm, name: event.target.value })} />
          <input required maxLength={32} aria-label="Student ID" placeholder="Student ID" value={studentForm.studentId} onChange={(event) => setStudentForm({ ...studentForm, studentId: event.target.value.toUpperCase() })} />
          <input required type="email" aria-label="Student email" placeholder="Student email" value={studentForm.email} onChange={(event) => setStudentForm({ ...studentForm, email: event.target.value })} />
          <input type="tel" maxLength={40} aria-label="Student phone" placeholder="Phone (optional)" value={studentForm.phone} onChange={(event) => setStudentForm({ ...studentForm, phone: event.target.value })} />
          <input maxLength={120} aria-label="Student department" placeholder="Department (optional)" value={studentForm.department} onChange={(event) => setStudentForm({ ...studentForm, department: event.target.value })} />
          <select aria-label="Student year" value={studentForm.year} onChange={(event) => setStudentForm({ ...studentForm, year: event.target.value })}>
            {[1, 2, 3, 4].map((year) => <option key={year} value={year}>Year {year}</option>)}
          </select>
        </div>
        <input type="password" minLength={8} autoComplete="new-password" aria-label="Student password" placeholder="Set password (optional; generated if blank)" value={studentForm.password} onChange={(event) => setStudentForm({ ...studentForm, password: event.target.value })} />
        <p className="text-xs text-slate-500">The student is automatically assigned to your account. If you leave the password blank, a temporary password will be generated.</p>
        <button type="submit" disabled={creatingStudent} className="glass-btn gap-2 disabled:opacity-50">
          <Plus size={16} /> {creatingStudent ? 'Creating student…' : 'Create student account'}
        </button>
      </form>
      {loading ? (
        <div className="chart-panel py-10 text-center text-slate-500">Loading your assigned students…</div>
      ) : students.length === 0 ? (
        <div className="chart-panel py-10 text-center text-slate-600">No active students are on your roster yet. Add a student above to get started.</div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[0.9fr,1.1fr]">
          <section className="space-y-3">
            <select
              aria-label="Filter assigned students by department"
              value={departmentFilter}
              onChange={(event) => {
                const nextDepartment = event.target.value
                const nextStudents = nextDepartment === 'All departments'
                  ? students
                  : students.filter((student) => student.department?.trim() === nextDepartment)
                setDepartmentFilter(nextDepartment)
                if (!nextStudents.some((student) => student.studentId === selectedId)) {
                  setSelectedId(nextStudents[0]?.studentId || '')
                }
              }}
            >
              <option>All departments</option>
              {departments.map((department) => <option key={department}>{department}</option>)}
            </select>
            {visibleStudents.map((student) => (
              <article
                key={student.studentId}
                className={`w-full rounded-2xl border p-4 text-left transition ${selectedId === student.studentId ? 'border-indigo-300 bg-indigo-50 shadow-sm' : 'border-slate-200 bg-white hover:border-indigo-200'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">{student.name}</div>
                    <div className="mt-1 text-xs text-slate-500">{student.studentId} · {student.department} · Year {student.year}</div>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                      {student.email && <a href={`mailto:${student.email}`} className="inline-flex items-center gap-1 hover:text-indigo-700"><Mail size={12} />{student.email}</a>}
                      {student.phone && <a href={`tel:${student.phone}`} className="inline-flex items-center gap-1 hover:text-indigo-700"><Phone size={12} />{student.phone}</a>}
                    </div>
                  </div>
                  <span className={`rounded-full px-2 py-1 text-xs font-semibold ${student.riskLevel === 'HIGH' ? 'bg-rose-100 text-rose-700' : student.riskLevel === 'MEDIUM' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>{student.riskLevel}</span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-slate-600">
                  <span><BookOpen size={13} className="mr-1 inline" />CGPA {student.cgpa ?? '—'}</span>
                  <span><CalendarDays size={13} className="mr-1 inline" />{student.attendance ?? '—'}% attendance</span>
                  <span><AlertTriangle size={13} className="mr-1 inline" />Success {student.successScore ?? '—'}/100</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-3">
                  <button type="button" onClick={() => setSelectedId(student.studentId)} className="text-xs font-semibold text-indigo-700 underline">Manage support</button>
                  <Link to={`/students/${encodeURIComponent(student.studentId)}`} className="text-xs font-semibold text-indigo-700 underline">View assigned student profile</Link>
                  <button type="button" onClick={() => prepareRiskAlert(student)} className="text-xs font-semibold text-rose-700 underline">Prepare risk alert</button>
                </div>
              </article>
            ))}
          </section>

          <section className="chart-panel space-y-3">
            <div>
              <h2 className="font-semibold text-slate-900">
                {departmentFilter === 'All departments' ? 'Feedback from my assigned students' : `${departmentFilter} student feedback`}
              </h2>
              <p className="mt-1 text-xs text-slate-500">Feedback is grouped only from students assigned to your mentor account.</p>
            </div>
            {feedbackLoading ? <p className="text-sm text-slate-500">Loading student feedback…</p>
              : feedbackError ? <p role="alert" className="text-sm text-rose-700">{feedbackError}</p>
                : departmentFeedback.length === 0 ? <p className="text-sm text-slate-500">No subject feedback has been submitted by your assigned students in this view.</p>
                  : departmentFeedback.map((report) => {
                    const feedbackStudent = students.find((student) => student.studentId === report.studentId)
                    return (
                      <article key={report.id || report._id} className="rounded-xl border border-slate-100 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-medium text-slate-800">{feedbackStudent?.name || report.studentId} · {report.subject}</h3>
                          <span className="rounded-full bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700">{report.understanding}/5 · {report.understandingLabel}</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">{report.studentId} · {feedbackStudent?.department || 'Department not recorded'}</p>
                        {report.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{report.notes}</p>}
                        <p className="mt-2 text-xs text-slate-400">{report.createdAt ? new Date(report.createdAt).toLocaleString() : ''}</p>
                      </article>
                    )
                  })}
          </section>

          {selectedStudent && (
            <section className="space-y-4">
              <div className="chart-panel flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-semibold text-slate-900">{selectedStudent.name} · {selectedStudent.studentId}</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    CGPA {selectedStudent.cgpa ?? 'Not recorded'} · Attendance {selectedStudent.attendance == null ? 'Not recorded' : `${selectedStudent.attendance}%`} · Risk {selectedStudent.riskLevel || 'Not calculated'} · Success score {selectedStudent.successScore ?? 'Not recorded'}/100
                  </p>
                </div>
                <Link to={`/early-success/${encodeURIComponent(selectedStudent.studentId)}`} className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">
                  <AlertTriangle size={16} /> Check & send support alert
                </Link>
              </div>
              <div className="chart-panel space-y-3">
                <h2 className="font-semibold text-slate-900">Student feedback · {selectedStudent.name}</h2>
                {feedbackLoading ? <p className="text-sm text-slate-500">Loading student feedback…</p>
                  : feedbackError ? <p role="alert" className="text-sm text-rose-700">{feedbackError}</p>
                    : selectedFeedback.length === 0 ? <p className="text-sm text-slate-500">No subject feedback has been submitted by this student yet.</p>
                      : selectedFeedback.map((report) => (
                        <article key={report.id || report._id} className="rounded-xl border border-slate-100 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="font-medium text-slate-800">{report.subject}</h3>
                            <span className="rounded-full bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700">{report.understanding}/5 · {report.understandingLabel}</span>
                          </div>
                          {report.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{report.notes}</p>}
                          <p className="mt-2 text-xs text-slate-400">{report.createdAt ? new Date(report.createdAt).toLocaleString() : ''}</p>
                        </article>
                      ))}
              </div>
              <form onSubmit={createRecord} className="chart-panel space-y-3">
                <div className="flex items-center gap-2 text-lg font-semibold text-slate-900"><ClipboardList size={19} /> Add student support</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <select aria-label="Mentoring record type" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
                    {recordTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                  {['Task', 'Goal', 'Session'].includes(form.type) && <input aria-label={form.type === 'Session' ? 'Session date' : `${form.type} due date`} type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />}
                </div>
                <input aria-label="Record title" required maxLength={120} placeholder={form.type === 'Alert' ? 'Alert title' : 'Title'} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
                <textarea aria-label="Record message" required maxLength={form.type === 'Alert' ? 850 : 3000} rows={3} placeholder={form.type === 'Alert' ? 'Explain the attendance or risk concern and the supportive next step…' : 'Write supportive, actionable guidance…'} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} />
                <button type="submit" disabled={saving} className="glass-btn disabled:opacity-50">{saving ? 'Saving…' : form.type === 'Alert' ? 'Send alert notification' : `Share ${form.type.toLowerCase()}`}</button>
              </form>
              <div className="chart-panel space-y-3">
                <h2 className="font-semibold text-slate-900">Mentoring history · {selectedStudent.name}</h2>
                {records.length === 0 ? <p className="text-sm text-slate-500">No notes, tasks, feedback, or sessions recorded yet.</p> : records.map((record) => (
                  <article key={record._id || record.id} className="rounded-xl border border-slate-100 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-slate-800">{record.title}</div>
                      <span className="rounded-full bg-indigo-50 px-2 py-1 text-xs text-indigo-700">{record.type}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{record.message}</p>
                    {record.dueDate && <div className="mt-2 text-xs text-slate-500">{record.type === 'Session' ? 'Scheduled' : 'Due'} {new Date(record.dueDate).toLocaleDateString()}</div>}
                    {['Task', 'Goal'].includes(record.type) && (
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        {record.status === 'Completed' ? <span className="text-emerald-700"><CheckCircle2 size={14} className="mr-1 inline" />Completed</span> : <span className="text-amber-700">{record.status}</span>}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
