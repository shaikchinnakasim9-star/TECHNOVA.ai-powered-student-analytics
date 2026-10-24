import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, BookOpen, CheckCircle2, ClipboardCheck, LoaderCircle, Send, Users } from 'lucide-react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'

const today = () => new Date().toISOString().slice(0, 10)
const tabs = ['Overview', 'Students', 'Attendance', 'Assignments', 'Marks']
const defaultAttendance = { subject: '', date: today(), className: '', period: '1' }
const defaultAssignment = { title: '', subject: '', description: '', assignedDate: today(), dueDate: '', maxMarks: '100', className: '' }
const defaultMarks = { studentId: '', subject: '', assessmentName: '', obtainedMarks: '', maxMarks: '100', assessmentDate: today(), feedback: '' }
const defaultNotification = { title: '', message: '' }
const defaultSubject = { name: '', department: '', year: '1', className: '', facultyId: '' }

function statusStyle(status) {
  if (status === 'At Risk' || status === 'Absent' || status === 'Late') return 'bg-rose-100 text-rose-700'
  if (status === 'Needs Improvement' || status === 'Pending') return 'bg-amber-100 text-amber-700'
  return 'bg-emerald-100 text-emerald-700'
}

function formatPercentage(value) {
  return Number.isFinite(Number(value)) ? `${Number(Number(value).toFixed(2))}%` : '—'
}

export default function AcademicManagementPage() {
  const { auth } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState(() => searchParams.get('tab') === 'students' ? 'Students' : 'Overview')
  const [data, setData] = useState({ summary: {}, thresholds: {}, students: [], attention: [] })
  const [subjects, setSubjects] = useState([])
  const [attendance, setAttendance] = useState([])
  const [assignments, setAssignments] = useState([])
  const [assessments, setAssessments] = useState([])
  const [selection, setSelection] = useState([])
  const [filters, setFilters] = useState({ search: '', department: '', year: '', subject: '', attendance: '', risk: '' })
  const [modal, setModal] = useState('')
  const [attendanceForm, setAttendanceForm] = useState(defaultAttendance)
  const [attendanceStatuses, setAttendanceStatuses] = useState({})
  const [assignmentForm, setAssignmentForm] = useState(defaultAssignment)
  const [marksForm, setMarksForm] = useState(defaultMarks)
  const [notificationForm, setNotificationForm] = useState(defaultNotification)
  const [subjectForm, setSubjectForm] = useState(defaultSubject)
  const [faculty, setFaculty] = useState([])
  const [editingAssessment, setEditingAssessment] = useState('')
  const [thresholdForm, setThresholdForm] = useState({ attendanceThreshold: '75', marksThreshold: '60' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const [dashboardResponse, subjectsResponse, attendanceResponse, assignmentsResponse, assessmentsResponse, settingsResponse, facultyResponse] = await Promise.all([
        api.get('/academic/dashboard'),
        api.get('/academic/subjects'),
        api.get('/academic/attendance'),
        api.get('/academic/assignments'),
        api.get('/academic/assessments'),
        api.get('/academic/settings'),
        auth?.user?.role === 'Admin' ? api.get('/management/mentors') : Promise.resolve({ data: [] })
      ])
      setData(dashboardResponse.data)
      setSubjects(subjectsResponse.data.subjects || [])
      setAttendance(attendanceResponse.data.records || [])
      setAssignments(assignmentsResponse.data.assignments || [])
      setAssessments(assessmentsResponse.data.assessments || [])
      setFaculty(facultyResponse.data || [])
      setThresholdForm({
        attendanceThreshold: String(settingsResponse.data.attendanceThreshold),
        marksThreshold: String(settingsResponse.data.marksThreshold)
      })
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Academic records could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [auth?.user?.id, auth?.user?.role])

  const students = data.students || []
  const classOptions = [...new Set([...students.map((student) => student.className), ...(subjects || []).map((subject) => subject.className)].filter(Boolean))]
  const subjectOptions = useMemo(() => [...new Set([
    ...subjects.map((subject) => subject.name),
    ...students.flatMap((student) => (student.subjectAttendance || []).map((item) => item.subject)),
    ...assessments.map((assessment) => assessment.subject)
  ])], [subjects, students, assessments])
  const filteredStudents = students.filter((student) => {
    const search = filters.search.trim().toLowerCase()
    const matchesSearch = !search || `${student.name} ${student.studentId} ${student.department}`.toLowerCase().includes(search)
    const matchesSubject = !filters.subject || (student.subjectAttendance || []).some((item) => item.subject === filters.subject)
      || student.latestAssessment?.subject === filters.subject
    const matchesAttendance = !filters.attendance
      || (filters.attendance === 'below' ? student.attendance != null && student.attendance < data.thresholds.attendance
        : student.attendance != null && student.attendance >= data.thresholds.attendance)
    const matchesRisk = !filters.risk
      || (filters.risk === 'At Risk' ? student.riskStatus === 'At Risk'
        : filters.risk === 'Good' ? student.riskStatus === 'Good'
          : student.riskStatus === 'Needs Improvement')
    return matchesSearch
      && (!filters.department || student.department === filters.department)
      && (!filters.year || String(student.year) === filters.year)
      && matchesSubject && matchesAttendance && matchesRisk
  })
  const selectedStudents = students.filter((student) => selection.includes(student.studentId))
  const setField = (setter, field) => (event) => setter((current) => ({ ...current, [field]: event.target.value }))
  const toggleStudent = (studentId) => setSelection((current) => current.includes(studentId)
    ? current.filter((id) => id !== studentId)
    : [...current, studentId])
  const selectAll = (checked) => setSelection(checked ? filteredStudents.map((student) => student.studentId) : [])
  const showModal = (name) => {
    if (!selection.length && !['assignment', 'subject'].includes(name)) {
      setError('Select at least one student first.')
      return
    }
    setError('')
    setModal(name)
    if (name === 'attendance') {
      setAttendanceStatuses(Object.fromEntries(selection.map((id) => [id, 'Present'])))
      setAttendanceForm((current) => ({ ...current, className: selectedStudents[0]?.className || '' }))
    }
    if (name === 'marks') setMarksForm((current) => ({ ...current, studentId: selection[0] }))
    if (name === 'subject') {
      setSubjectForm((current) => ({
        ...current,
        department: selectedStudents[0]?.department || '',
        year: String(selectedStudents[0]?.year || 1),
        className: selectedStudents[0]?.className || ''
      }))
    }
  }

  const saveAttendance = async (event) => {
    event.preventDefault()
    const records = selection.map((studentId) => ({ studentId, status: attendanceStatuses[studentId] || 'Present' }))
    if (!window.confirm(`Save attendance for ${records.length} student(s) in ${attendanceForm.subject}?`)) return
    setSaving(true)
    setError('')
    try {
      await api.post('/academic/attendance', { ...attendanceForm, period: Number(attendanceForm.period), records })
      setNotice('Attendance saved successfully.')
      setSelection([])
      setModal('')
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Attendance could not be saved.')
    } finally { setSaving(false) }
  }

  const saveAssignment = async (event) => {
    event.preventDefault()
    const target = assignmentForm.className ? `the entire ${assignmentForm.className} class` : `${selection.length} selected student(s)`
    if (!window.confirm(`Assign “${assignmentForm.title}” to ${target} and notify the students?`)) return
    setSaving(true)
    setError('')
    try {
      await api.post('/academic/assignments', {
        ...assignmentForm, maxMarks: Number(assignmentForm.maxMarks),
        studentIds: assignmentForm.className ? [] : selection
      })
      setNotice('Assignment created and students notified.')
      setSelection([])
      setModal('')
      setAssignmentForm(defaultAssignment)
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Assignment could not be created.')
    } finally { setSaving(false) }
  }

  const saveSubject = async (event) => {
    event.preventDefault()
    if (!window.confirm(`Create ${subjectForm.name} for ${subjectForm.className} and enroll ${selection.length} selected student(s)?`)) return
    setSaving(true)
    setError('')
    try {
      await api.post('/academic/subjects', {
        ...subjectForm,
        year: Number(subjectForm.year),
        studentIds: selection,
        facultyIds: subjectForm.facultyId ? [subjectForm.facultyId] : []
      })
      setNotice('Subject and class enrollment created.')
      setSelection([])
      setModal('')
      setSubjectForm(defaultSubject)
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Subject could not be created.')
    } finally { setSaving(false) }
  }

  const saveMarks = async (event) => {
    event.preventDefault()
    const recipients = selection.length ? selection : [marksForm.studentId]
    const action = editingAssessment ? 'Update this assessment' : `Save these marks for ${recipients.length} student(s)`
    if (!window.confirm(`${action}?`)) return
    setSaving(true)
    setError('')
    try {
      const values = { ...marksForm, obtainedMarks: Number(marksForm.obtainedMarks), maxMarks: Number(marksForm.maxMarks) }
      if (editingAssessment) await api.patch(`/academic/assessments/${editingAssessment}`, values)
      else {
        for (const studentId of recipients) await api.post('/academic/assessments', { ...values, studentId })
      }
      setNotice('Marks saved. Risk status and student notifications have been updated.')
      setSelection([])
      setModal('')
      setEditingAssessment('')
      setMarksForm(defaultMarks)
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Marks could not be saved.')
    } finally { setSaving(false) }
  }

  const sendNotification = async (event) => {
    event.preventDefault()
    if (!window.confirm(`Send this notification to ${selection.length} selected student(s)?`)) return
    setSaving(true)
    setError('')
    try {
      const response = await api.post('/academic/notifications', { ...notificationForm, studentIds: selection })
      setNotice(response.data.message)
      setSelection([])
      setModal('')
      setNotificationForm(defaultNotification)
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Notification could not be sent.')
    } finally { setSaving(false) }
  }

  const editAttendance = async (record, status) => {
    if (!window.confirm(`Change ${record.studentId} attendance to ${status}?`)) return
    try {
      await api.patch(`/academic/attendance/${record._id || record.id}`, { status })
      setNotice('Attendance record updated.')
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Attendance record could not be updated.')
    }
  }

  const editAssessment = (assessment) => {
    setEditingAssessment(assessment._id || assessment.id)
    setMarksForm({
      studentId: assessment.studentId,
      subject: assessment.subject,
      assessmentName: assessment.assessmentName,
      obtainedMarks: String(assessment.obtainedMarks),
      maxMarks: String(assessment.maxMarks),
      assessmentDate: new Date(assessment.assessmentDate).toISOString().slice(0, 10),
      feedback: assessment.feedback || ''
    })
    setTab('Marks')
    setModal('marks')
  }

  const reviewActionPlan = async (assessment) => {
    const input = window.prompt('Review or edit the recommended actions (one per line):', (assessment.actionPlan || []).join('\n'))
    if (input == null) return
    const actionPlan = input.split('\n').map((action) => action.trim()).filter(Boolean)
    if (!actionPlan.length || actionPlan.length > 10) {
      setError('Provide between 1 and 10 action items.')
      return
    }
    if (!window.confirm('Publish this faculty-reviewed action plan to the student?')) return
    try {
      await api.patch(`/academic/assessments/${assessment._id || assessment.id}/action-plan`, { actionPlan })
      setNotice('Faculty-reviewed action plan published to the student.')
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Action plan could not be updated.')
    }
  }

  const gradeSubmission = async (assignment, submission) => {
    const marks = window.prompt(`Enter marks out of ${assignment.maxMarks}:`, String(submission.marks ?? ''))
    if (marks == null) return
    const feedback = window.prompt('Faculty feedback:', submission.feedback || '')
    if (feedback == null || !window.confirm(`Save ${marks}/${assignment.maxMarks} and publish the feedback?`)) return
    try {
      await api.patch(`/academic/assignments/${assignment.id}/submissions/${submission.studentId}`, { marks: Number(marks), feedback })
      setNotice('Assignment grade and feedback published.')
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'The assignment could not be graded.')
    }
  }

  const submitOwnAssignment = async (assignmentId) => {
    if (!window.confirm('Submit this assignment now?')) return
    try {
      await api.post(`/academic/assignments/${assignmentId}/submit`)
      setNotice('Assignment submitted.')
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Assignment could not be submitted.')
    }
  }

  const saveThresholds = async (event) => {
    event.preventDefault()
    if (!window.confirm('Update the college-wide attendance and marks alert thresholds?')) return
    setSaving(true)
    try {
      const response = await api.patch('/academic/settings', {
        attendanceThreshold: Number(thresholdForm.attendanceThreshold),
        marksThreshold: Number(thresholdForm.marksThreshold)
      })
      setNotice('Academic alert thresholds updated.')
      setData((current) => ({ ...current, thresholds: { attendance: response.data.attendanceThreshold, marks: response.data.marksThreshold } }))
      await load()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Thresholds could not be updated.')
    } finally { setSaving(false) }
  }

  useEffect(() => {
    if (!notice) return undefined
    const timeout = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(timeout)
  }, [notice])

  if (loading) return <div className="chart-panel flex items-center justify-center gap-2 py-12 text-slate-600"><LoaderCircle className="animate-spin" size={18} /> Loading academic records…</div>

  const staff = auth?.user?.role !== 'Student'
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-sm uppercase tracking-[0.2em] text-indigo-600">Academic monitoring</div>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">{staff ? 'Students & Academics' : 'My Academic Records'}</h1>
          <p className="mt-1 text-sm text-slate-500">Attendance, assignments, marks, and timely student support.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="secondary-btn" type="button" onClick={() => { setTab('Attendance'); showModal('attendance') }} disabled={!staff}>Add Attendance</button>
          <button className="secondary-btn" type="button" onClick={() => { setTab('Assignments'); showModal('assignment') }} disabled={!staff}>Add Assignment</button>
          <button className="secondary-btn" type="button" onClick={() => { setTab('Marks'); showModal('marks') }} disabled={!staff}>Enter Marks</button>
          <button className="glass-btn gap-2" type="button" onClick={() => showModal('notification')} disabled={!staff}><Send size={15} /> Send Notification</button>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        {tabs.map((item) => <button key={item} type="button" onClick={() => { setTab(item); setModal('') }} className={`rounded-t-xl px-4 py-2 text-sm font-semibold ${tab === item ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-white'}`}>{item}</button>)}
      </div>

      {tab === 'Overview' && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[
              ['Total students', data.summary.totalStudents, Users],
              ['Students at risk', data.summary.studentsAtRisk, AlertTriangle],
              ['Attendance below threshold', data.summary.attendanceBelowThreshold, ClipboardCheck],
              ['Assignments pending', data.summary.assignmentsPending, BookOpen],
              ['Students scoring below threshold', data.summary.studentsBelowThreshold, AlertTriangle],
              ['Unread alerts', data.summary.unreadAlerts, CheckCircle2]
            ].map(([label, value, Icon]) => (
              <div className="metric-card" key={label}><div className="flex justify-between text-sm text-slate-500">{label}<Icon size={18} className="text-indigo-600" /></div><div className="mt-2 text-3xl font-bold text-slate-900">{value ?? 0}</div></div>
            ))}
          </div>
          <section className="chart-panel overflow-x-auto">
            <h2 className="mb-4 text-lg font-semibold">Students Requiring Attention</h2>
            <table className="min-w-full text-left text-sm">
              <thead><tr className="border-b text-xs uppercase text-slate-500"><th className="py-3 pr-4">Student</th><th className="py-3 pr-4">Subject</th><th className="py-3 pr-4">Attendance</th><th className="py-3 pr-4">Latest marks</th><th className="py-3 pr-4">Reason</th><th className="py-3 pr-4">Recommended action</th><th>Actions</th></tr></thead>
              <tbody>{data.attention.map((student) => <tr key={student.studentId} className="border-b border-slate-100">
                <td className="py-3 pr-4"><div className="font-semibold">{student.name}</div><div className="text-xs text-slate-500">{student.studentId}</div></td>
                <td className="py-3 pr-4">{student.riskSubject || '—'}</td>
                <td className="py-3 pr-4">{student.attendance == null ? '—' : `${student.attendance}%`}</td>
                <td className="py-3 pr-4">{formatPercentage(student.latestMarks)}</td>
                <td className="py-3 pr-4">{student.riskReason}</td><td className="py-3 pr-4">{student.recommendedAction}</td>
                <td className="py-3"><div className="flex gap-2"><button className="text-indigo-700 underline" onClick={() => navigate(`/students/${student.studentId}`)}>Details</button><button className="text-indigo-700 underline" onClick={() => { setSelection([student.studentId]); setTab('Students'); showModal('notification') }}>Notify</button><button className="text-indigo-700 underline" onClick={() => student.latestAssessment && editAssessment(student.latestAssessment)}>Academic record</button></div></td>
              </tr>)}</tbody>
            </table>
            {!data.attention.length && <p className="py-6 text-center text-sm text-slate-500">No students currently require attention.</p>}
          </section>
          {auth?.user?.role === 'Admin' && <form onSubmit={saveThresholds} className="chart-panel grid gap-4 sm:grid-cols-3 sm:items-end">
            <label className="text-sm font-medium text-slate-700">Attendance alert threshold (%)<input type="number" min="0" max="100" step="0.1" required value={thresholdForm.attendanceThreshold} onChange={setField(setThresholdForm, 'attendanceThreshold')} /></label>
            <label className="text-sm font-medium text-slate-700">Marks risk threshold (%)<input type="number" min="0" max="100" step="0.1" required value={thresholdForm.marksThreshold} onChange={setField(setThresholdForm, 'marksThreshold')} /></label>
            <button className="glass-btn" disabled={saving}>Save thresholds</button>
          </form>}
        </>
      )}

      {tab === 'Students' && (
        <section className="chart-panel space-y-4">
          <div className="grid gap-3 md:grid-cols-6">
            <input className="md:col-span-2" aria-label="Search students" placeholder="Search name or student ID" value={filters.search} onChange={setField(setFilters, 'search')} />
            <select aria-label="Filter by department" value={filters.department} onChange={setField(setFilters, 'department')}><option value="">All departments</option>{[...new Set(students.map((item) => item.department).filter(Boolean))].map((item) => <option key={item}>{item}</option>)}</select>
            <select aria-label="Filter by year" value={filters.year} onChange={setField(setFilters, 'year')}><option value="">All years</option>{[...new Set(students.map((item) => item.year).filter(Boolean))].sort().map((item) => <option key={item} value={item}>Year {item}</option>)}</select>
            <select aria-label="Filter by subject" value={filters.subject} onChange={setField(setFilters, 'subject')}><option value="">All subjects</option>{subjectOptions.map((item) => <option key={item}>{item}</option>)}</select>
            <select aria-label="Filter by attendance" value={filters.attendance} onChange={setField(setFilters, 'attendance')}><option value="">Any attendance</option><option value="below">Below {data.thresholds.attendance}%</option><option value="above">At/above threshold</option></select>
            <select aria-label="Filter by risk" value={filters.risk} onChange={setField(setFilters, 'risk')}><option value="">All risk levels</option><option>Good</option><option>Needs Improvement</option><option>At Risk</option></select>
          </div>
          {staff && <div className="flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50 p-3">
            <label className="mr-2 flex items-center gap-2 text-sm font-medium"><input className="h-4 w-4" type="checkbox" checked={filteredStudents.length > 0 && filteredStudents.every((student) => selection.includes(student.studentId))} onChange={(event) => selectAll(event.target.checked)} />Select all visible</label>
            <span className="text-sm text-slate-600">{selection.length} selected</span>
            <button className="secondary-btn px-3 py-1.5 text-sm" onClick={() => showModal('attendance')}>Add Attendance</button><button className="secondary-btn px-3 py-1.5 text-sm" onClick={() => showModal('assignment')}>Add Assignment</button><button className="secondary-btn px-3 py-1.5 text-sm" onClick={() => showModal('marks')}>Enter Marks</button><button className="secondary-btn px-3 py-1.5 text-sm" onClick={() => showModal('notification')}>Send Notification</button><button className="secondary-btn px-3 py-1.5 text-sm" disabled={!selection.length} onClick={() => navigate(`/students/${selection[0]}`)}>View Student Details</button>
            {auth?.user?.role === 'Admin' && <button className="secondary-btn px-3 py-1.5 text-sm" onClick={() => showModal('subject')}>Create subject / class</button>}
          </div>}
          <div className="overflow-x-auto"><table className="min-w-full text-left text-sm">
            <thead><tr className="border-b text-xs uppercase text-slate-500">{staff && <th className="py-3 pr-3">Select</th>}<th className="py-3 pr-3">Student ID</th><th className="py-3 pr-3">Name</th><th className="py-3 pr-3">Department</th><th className="py-3 pr-3">Year</th><th className="py-3 pr-3">Attendance</th><th className="py-3 pr-3">Subject-wise attendance</th><th className="py-3 pr-3">Assignments</th><th className="py-3 pr-3">Latest marks</th><th className="py-3 pr-3">Risk</th><th>Details</th></tr></thead>
            <tbody>{filteredStudents.map((student) => <tr key={student.studentId} className="border-b border-slate-100">
              {staff && <td className="py-3 pr-3"><input type="checkbox" aria-label={`Select ${student.name}`} checked={selection.includes(student.studentId)} onChange={() => toggleStudent(student.studentId)} /></td>}
              <td className="py-3 pr-3 font-medium">{student.studentId}</td><td className="py-3 pr-3">{student.name}</td><td className="py-3 pr-3">{student.department}</td><td className="py-3 pr-3">{student.year}</td>
              <td className="py-3 pr-3">{student.attendance == null ? '—' : `${student.attendance}%`}</td><td className="py-3 pr-3">{student.subjectAttendance.map((item) => `${item.subject}: ${item.percentage}%`).join(' · ') || '—'}</td><td className="py-3 pr-3">{student.assignmentStatus}</td><td className="py-3 pr-3">{formatPercentage(student.latestMarks)}</td>
              <td className="py-3 pr-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle(student.riskStatus)}`}>{student.riskStatus}</span></td><td><button className="font-semibold text-indigo-700 underline" onClick={() => navigate(`/students/${student.studentId}`)}>View</button></td>
            </tr>)}</tbody>
          </table></div>
        </section>
      )}

      {tab === 'Attendance' && <section className="chart-panel overflow-x-auto">
        <div className="mb-4 flex items-center justify-between"><div><h2 className="text-lg font-semibold">Attendance history</h2><p className="text-sm text-slate-500">Present and Late count toward attendance; edit an incorrect record below.</p></div><button className="glass-btn" onClick={() => showModal('attendance')} disabled={!staff}>Record attendance</button></div>
        <table className="min-w-full text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="py-3 pr-4">Student</th><th className="py-3 pr-4">Subject</th><th className="py-3 pr-4">Date</th><th className="py-3 pr-4">Class</th><th className="py-3 pr-4">Period</th><th className="py-3 pr-4">Status</th>{staff && <th>Edit status</th>}</tr></thead><tbody>
          {attendance.map((record) => <tr key={record._id || record.id} className="border-b border-slate-100"><td className="py-3 pr-4">{students.find((item) => item.studentId === record.studentId)?.name || record.studentId}</td><td className="py-3 pr-4">{record.subject}</td><td className="py-3 pr-4">{record.date}</td><td className="py-3 pr-4">{record.className}</td><td className="py-3 pr-4">{record.period}</td><td className="py-3 pr-4"><span className={`rounded-full px-2 py-1 text-xs ${statusStyle(record.status)}`}>{record.status}</span></td>{staff && <td><select value={record.status} onChange={(event) => editAttendance(record, event.target.value)}><option>Present</option><option>Absent</option><option>Late</option></select></td>}</tr>)}
        </tbody></table>{!attendance.length && <p className="py-8 text-center text-sm text-slate-500">No attendance has been recorded yet.</p>}
      </section>}

      {tab === 'Assignments' && <section className="space-y-4">
        <div className="flex justify-end"><button className="glass-btn" onClick={() => showModal('assignment')} disabled={!staff}>Create assignment</button></div>
        {assignments.map((assignment) => <article key={assignment.id} className="chart-panel">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-900">{assignment.title}</h2><p className="text-sm text-slate-500">{assignment.subject} · Due {new Date(assignment.dueDate).toLocaleDateString()} · Max {assignment.maxMarks} marks</p>{assignment.overdue && assignment.submissions.some((submission) => submission.status === 'Pending') && <span className="mt-1 inline-block rounded-full bg-rose-100 px-2 py-1 text-xs font-semibold text-rose-700">Overdue work</span>}<p className="mt-2 text-sm text-slate-700">{assignment.description}</p></div>{!staff && assignment.submissions.some((submission) => submission.status === 'Pending') && <button className="secondary-btn" onClick={() => submitOwnAssignment(assignment.id)}>Submit assignment</button>}</div>
          <div className="mt-4 overflow-x-auto"><table className="min-w-full text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="py-2 pr-4">Student</th><th className="py-2 pr-4">Status</th><th className="py-2 pr-4">Marks</th><th className="py-2 pr-4">Feedback</th>{staff && <th>Action</th>}</tr></thead><tbody>{(assignment.submissions || []).map((submission) => <tr key={submission.studentId} className="border-b border-slate-100"><td className="py-2 pr-4">{students.find((item) => item.studentId === submission.studentId)?.name || submission.studentId}</td><td className="py-2 pr-4">{assignment.overdue && submission.status === 'Pending' ? 'Overdue' : submission.status}</td><td className="py-2 pr-4">{submission.marks == null ? '—' : `${submission.marks}/${assignment.maxMarks}`}</td><td className="py-2 pr-4">{submission.feedback || '—'}</td>{staff && <td><button className="text-indigo-700 underline" onClick={() => gradeSubmission(assignment, submission)}>Grade / feedback</button></td>}</tr>)}</tbody></table></div>
        </article>)}
        {!assignments.length && <div className="chart-panel py-8 text-center text-sm text-slate-500">No assignments are available.</div>}
      </section>}

      {tab === 'Marks' && <section className="chart-panel overflow-x-auto">
        <div className="mb-4 flex items-center justify-between"><div><h2 className="text-lg font-semibold">Assessment history</h2><p className="text-sm text-slate-500">Percentages are recalculated from the obtained and maximum marks.</p></div><button className="glass-btn" onClick={() => showModal('marks')} disabled={!staff}>Enter marks</button></div>
        <table className="min-w-full text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="py-3 pr-4">Student</th><th className="py-3 pr-4">Subject</th><th className="py-3 pr-4">Assessment</th><th className="py-3 pr-4">Marks</th><th className="py-3 pr-4">Percentage</th><th className="py-3 pr-4">Status</th><th className="py-3 pr-4">Feedback</th>{staff && <th>Action</th>}</tr></thead><tbody>{assessments.map((assessment) => <tr key={assessment._id || assessment.id} className="border-b border-slate-100"><td className="py-3 pr-4">{students.find((item) => item.studentId === assessment.studentId)?.name || assessment.studentId}</td><td className="py-3 pr-4">{assessment.subject}</td><td className="py-3 pr-4">{assessment.assessmentName}</td><td className="py-3 pr-4">{assessment.obtainedMarks}/{assessment.maxMarks}</td><td className="py-3 pr-4">{formatPercentage(assessment.percentage)}</td><td className="py-3 pr-4"><span className={`rounded-full px-2 py-1 text-xs ${statusStyle(assessment.riskStatus)}`}>{assessment.riskStatus}</span></td><td className="py-3 pr-4">{assessment.feedback || '—'}</td>{staff && <td className="space-x-2"><button className="text-indigo-700 underline" onClick={() => editAssessment(assessment)}>Update</button>{assessment.riskStatus === 'At Risk' && <button className="text-indigo-700 underline" onClick={() => reviewActionPlan(assessment)}>Review plan</button>}</td>}</tr>)}</tbody></table>
        {!assessments.length && <p className="py-8 text-center text-sm text-slate-500">No assessment marks are available.</p>}
      </section>}

      {modal && <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4" role="dialog" aria-modal="true">
        <div className="my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
          <div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-bold text-slate-900">{modal === 'attendance' ? 'Record attendance' : modal === 'assignment' ? 'Create assignment' : modal === 'subject' ? 'Create subject and class enrollment' : modal === 'marks' ? editingAssessment ? 'Update marks' : 'Enter marks' : 'Send student notification'}</h2><button type="button" onClick={() => { setModal(''); setEditingAssessment('') }} className="rounded-lg px-3 py-1 text-slate-500 hover:bg-slate-100">Close</button></div>
          {modal === 'attendance' && <form className="space-y-3" onSubmit={saveAttendance}>
            <div className="grid gap-3 sm:grid-cols-2"><label>Subject<input required maxLength="100" value={attendanceForm.subject} onChange={setField(setAttendanceForm, 'subject')} /></label><label>Date<input required type="date" value={attendanceForm.date} onChange={setField(setAttendanceForm, 'date')} /></label><label>Class<select required value={attendanceForm.className} onChange={setField(setAttendanceForm, 'className')}><option value="">Choose class</option>{classOptions.map((item) => <option key={item}>{item}</option>)}</select></label><label>Period<input required type="number" min="1" max="20" value={attendanceForm.period} onChange={setField(setAttendanceForm, 'period')} /></label></div>
            <div className="space-y-2"><div className="text-sm font-semibold">Present, absent, or late</div>{selectedStudents.map((student) => <label key={student.studentId} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 p-2 text-sm"><span>{student.name} · {student.studentId}</span><select value={attendanceStatuses[student.studentId] || 'Present'} onChange={(event) => setAttendanceStatuses((current) => ({ ...current, [student.studentId]: event.target.value }))}><option>Present</option><option>Absent</option><option>Late</option></select></label>)}</div>
            <button className="glass-btn w-full" disabled={saving}>{saving ? 'Saving…' : 'Save attendance'}</button>
          </form>}
          {modal === 'assignment' && <form className="space-y-3" onSubmit={saveAssignment}>
            <label>Assignment title<input required maxLength="160" value={assignmentForm.title} onChange={setField(setAssignmentForm, 'title')} /></label><label>Subject<input required maxLength="100" list="academic-subject-list" value={assignmentForm.subject} onChange={setField(setAssignmentForm, 'subject')} /></label><datalist id="academic-subject-list">{subjectOptions.map((item) => <option key={item} value={item} />)}</datalist>
            <label>Description and instructions<textarea required maxLength="5000" rows="3" value={assignmentForm.description} onChange={setField(setAssignmentForm, 'description')} /></label>
            <div className="grid gap-3 sm:grid-cols-2"><label>Assigned date<input type="date" required value={assignmentForm.assignedDate} onChange={setField(setAssignmentForm, 'assignedDate')} /></label><label>Due date<input type="date" required min={assignmentForm.assignedDate} value={assignmentForm.dueDate} onChange={setField(setAssignmentForm, 'dueDate')} /></label><label>Maximum marks<input type="number" min="1" max="10000" required value={assignmentForm.maxMarks} onChange={setField(setAssignmentForm, 'maxMarks')} /></label><label>Assign to entire class (optional)<select value={assignmentForm.className} onChange={setField(setAssignmentForm, 'className')}><option value="">Selected students ({selection.length})</option>{classOptions.map((item) => <option key={item}>{item}</option>)}</select></label></div>
            <button className="glass-btn w-full" disabled={saving}>{saving ? 'Creating…' : 'Create assignment and notify students'}</button>
          </form>}
          {modal === 'subject' && <form className="space-y-3" onSubmit={saveSubject}>
            <p className="text-sm text-slate-600">Selected student(s): {selectedStudents.map((student) => student.name).join(', ') || 'none'}</p>
            <label>Subject name<input required maxLength="100" value={subjectForm.name} onChange={setField(setSubjectForm, 'name')} /></label>
            <div className="grid gap-3 sm:grid-cols-2"><label>Department<input required maxLength="100" value={subjectForm.department} onChange={setField(setSubjectForm, 'department')} /></label><label>Year<input required type="number" min="1" max="8" value={subjectForm.year} onChange={setField(setSubjectForm, 'year')} /></label><label>Class name<input required maxLength="100" value={subjectForm.className} onChange={setField(setSubjectForm, 'className')} /></label><label>Authorized faculty<select value={subjectForm.facultyId} onChange={setField(setSubjectForm, 'facultyId')}><option value="">Admin only</option>{faculty.map((person) => <option key={person.id} value={person.id}>{person.name} · {person.email}</option>)}</select></label></div>
            <button className="glass-btn w-full" disabled={saving || !selection.length}>{saving ? 'Creating…' : 'Create subject and enroll selected students'}</button>
          </form>}
          {modal === 'marks' && <form className="space-y-3" onSubmit={saveMarks}>
            {editingAssessment ? <div className="rounded-lg bg-indigo-50 p-3 text-sm">{marksForm.studentId} · {students.find((item) => item.studentId === marksForm.studentId)?.name}</div> : <label>Student<select required value={marksForm.studentId} onChange={setField(setMarksForm, 'studentId')}><option value="">Choose selected student</option>{selectedStudents.map((student) => <option key={student.studentId} value={student.studentId}>{student.studentId} · {student.name}</option>)}</select></label>}
            <div className="grid gap-3 sm:grid-cols-2"><label>Subject<input required maxLength="100" list="academic-subject-list" value={marksForm.subject} onChange={setField(setMarksForm, 'subject')} /></label><label>Assessment name<input required maxLength="160" value={marksForm.assessmentName} onChange={setField(setMarksForm, 'assessmentName')} /></label><label>Obtained marks<input type="number" min="0" step="0.01" required value={marksForm.obtainedMarks} onChange={setField(setMarksForm, 'obtainedMarks')} /></label><label>Maximum marks<input type="number" min="1" step="0.01" required value={marksForm.maxMarks} onChange={setField(setMarksForm, 'maxMarks')} /></label><label>Assessment date<input type="date" required value={marksForm.assessmentDate} onChange={setField(setMarksForm, 'assessmentDate')} /></label></div>
            <label>Faculty feedback<textarea maxLength="2000" rows="2" value={marksForm.feedback} onChange={setField(setMarksForm, 'feedback')} /></label>
            <button className="glass-btn w-full" disabled={saving}>{saving ? 'Saving…' : editingAssessment ? 'Update marks and risk status' : 'Save marks'}</button>
          </form>}
          {modal === 'notification' && <form className="space-y-3" onSubmit={sendNotification}><p className="text-sm text-slate-600">Recipients: {selectedStudents.map((student) => student.name).join(', ')}</p><label>Title<input required maxLength="160" value={notificationForm.title} onChange={setField(setNotificationForm, 'title')} /></label><label>Message<textarea required maxLength="1000" rows="4" value={notificationForm.message} onChange={setField(setNotificationForm, 'message')} /></label><button className="glass-btn w-full" disabled={saving}>{saving ? 'Sending…' : 'Confirm and send notification'}</button></form>}
        </div>
      </div>}
    </div>
  )
}
