import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, CalendarDays, GraduationCap, UserRound } from 'lucide-react'
import api from '../services/api'
import { useAuth } from '../context/AuthContext'
import EarlySuccessPage from './EarlySuccessPage'

export default function StudentDashboardPage() {
  const { auth } = useAuth()
  const [student, setStudent] = useState(null)
  const [academic, setAcademic] = useState({ assessments: [], assignments: [], attendance: [], notifications: [] })
  const [error, setError] = useState('')
  const [academicError, setAcademicError] = useState('')

  useEffect(() => {
    const studentId = auth?.user?.studentId
    if (!studentId) {
      setError('Your account is not linked to a student profile. Contact your administrator.')
      return
    }
    let active = true
    api.get(`/students/${encodeURIComponent(studentId)}`)
      .then((response) => { if (active) setStudent(response.data) })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Your student dashboard could not be loaded.')
      })
    return () => { active = false }
  }, [auth?.user?.studentId])

  useEffect(() => {
    if (!auth?.user?.studentId) return
    let active = true
    Promise.all([
      api.get('/academic/assessments'),
      api.get('/academic/assignments'),
      api.get('/academic/attendance'),
      api.get('/management/notifications')
    ]).then(([marks, assignments, attendance, notifications]) => {
      if (!active) return
      setAcademic({
        assessments: marks.data.assessments || [],
        assignments: assignments.data.assignments || [],
        attendance: attendance.data.records || [],
        notifications: notifications.data || []
      })
    }).catch((requestError) => {
      if (active) setAcademicError(requestError.response?.data?.message || 'Academic updates could not be loaded.')
    })
    return () => { active = false }
  }, [auth?.user?.studentId])

  const markNotificationRead = async (notification) => {
    try {
      await api.patch(`/management/notifications/${encodeURIComponent(notification._id || notification.id)}/read`)
      setAcademic((current) => ({
        ...current,
        notifications: current.notifications.map((item) => (item._id || item.id) === (notification._id || notification.id)
          ? { ...item, readAt: new Date().toISOString() }
          : item)
      }))
    } catch (requestError) {
      setAcademicError(requestError.response?.data?.message || 'Notification could not be marked as read.')
    }
  }

  const subjectAttendance = [...new Set(academic.attendance.map((record) => record.subject))].map((subject) => {
    const records = academic.attendance.filter((record) => record.subject === subject)
    const attended = records.filter((record) => record.status !== 'Absent').length
    return { subject, percentage: records.length ? Number((attended / records.length * 100).toFixed(1)) : 0 }
  })

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-gradient-to-r from-indigo-700 to-blue-600 p-6 text-white shadow-soft">
        <div className="flex items-center gap-2 text-indigo-100"><GraduationCap size={20} /> Student dashboard</div>
        <h1 className="mt-2 text-3xl font-bold">Welcome, {auth?.user?.name || 'Student'}</h1>
        <p className="mt-2 text-indigo-100">Your academic information and support stay private to your account.</p>
      </div>
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {academicError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{academicError}</div>}
      {student && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['CGPA', student.cgpa ?? '—', GraduationCap],
              ['Attendance', student.attendance == null ? '—' : `${student.attendance}%`, CalendarDays],
              ['Academic performance', student.academicPerformance ?? '—', BookOpen],
              ['Success score', student.successScore ?? '—', ArrowRight]
            ].map(([label, value, Icon]) => (
              <div key={label} className="metric-card">
                <div className="flex items-center justify-between text-sm text-slate-500">{label}<Icon size={17} className="text-indigo-600" /></div>
                <div className="mt-2 text-2xl font-bold text-slate-900">{value}</div>
              </div>
            ))}
          </div>
          <EarlySuccessPage compact />
          <div className="grid gap-4 xl:grid-cols-2">
            <section className="chart-panel">
              <div className="mb-3 flex items-center justify-between"><div><h2 className="font-semibold text-slate-900">Academic action plans</h2><p className="text-xs text-slate-500">Recommendations are generated automatically and can be reviewed by faculty.</p></div><BookOpen size={18} className="text-indigo-600" /></div>
              {academic.assessments.filter((assessment) => assessment.riskStatus === 'At Risk').map((assessment) => (
                <article key={assessment._id || assessment.id} className="mb-3 rounded-xl border border-rose-100 bg-rose-50 p-3">
                  <div className="font-semibold text-rose-800">{assessment.subject} · {Number(assessment.percentage).toFixed(2)}% ({assessment.obtainedMarks}/{assessment.maxMarks})</div>
                  <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-indigo-700">AI-generated recommendations · {assessment.actionPlanReviewed ? 'Faculty reviewed' : 'Awaiting faculty review'}</div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{(assessment.actionPlan || []).map((action, index) => <li key={`${index}-${action}`}>{action}</li>)}</ul>
                </article>
              ))}
              {!academic.assessments.some((assessment) => assessment.riskStatus === 'At Risk') && <p className="text-sm text-slate-500">No active marks-related action plan.</p>}
            </section>
            <section className="chart-panel">
              <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-slate-900">Attendance by subject</h2><CalendarDays size={18} className="text-indigo-600" /></div>
              {subjectAttendance.map((item) => <div key={item.subject} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm"><span>{item.subject}</span><span className={item.percentage < 75 ? 'font-semibold text-rose-700' : 'font-semibold text-slate-700'}>{item.percentage}%</span></div>)}
              {!subjectAttendance.length && <p className="text-sm text-slate-500">Attendance records will appear here when published.</p>}
            </section>
            <section className="chart-panel">
              <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-slate-900">My assignments</h2><Link className="text-sm font-semibold text-indigo-700 underline" to="/academics">All academic records</Link></div>
              {academic.assignments.map((assignment) => {
                const submission = assignment.submissions?.find((item) => item.studentId === student.studentId)
                const state = submission?.status || 'Pending'
                const overdue = assignment.overdue && state === 'Pending'
                return <article key={assignment.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 py-3">
                  <div><div className="font-medium text-slate-800">{assignment.title}</div><div className="text-xs text-slate-500">{assignment.subject} · Due {new Date(assignment.dueDate).toLocaleDateString()}</div><div className={`mt-1 text-xs font-semibold ${overdue ? 'text-rose-700' : 'text-slate-600'}`}>{overdue ? 'Overdue' : state}</div></div>
                  {state === 'Pending' && <Link to="/academics" className="text-sm font-semibold text-indigo-700 underline">Submit</Link>}
                </article>
              })}
              {!academic.assignments.length && <p className="text-sm text-slate-500">No assignments are currently assigned.</p>}
            </section>
            <section className="chart-panel">
              <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-slate-900">Notifications</h2><span className="rounded-full bg-rose-100 px-2 py-1 text-xs font-semibold text-rose-700">{academic.notifications.filter((item) => !item.readAt).length} unread</span></div>
              {academic.notifications.slice(0, 6).map((notification) => <article key={notification._id || notification.id} className="flex items-start justify-between gap-3 border-b border-slate-100 py-3">
                <div><div className="font-medium text-slate-800">{notification.title}</div><p className="mt-1 text-sm text-slate-600">{notification.message}</p><time className="text-xs text-slate-400">{new Date(notification.createdAt).toLocaleString()}</time></div>
                {!notification.readAt && <button className="shrink-0 text-xs font-semibold text-indigo-700 underline" onClick={() => markNotificationRead(notification)}>Mark as read</button>}
              </article>)}
              {!academic.notifications.length && <p className="text-sm text-slate-500">You have no notifications.</p>}
            </section>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <Link to={`/students/${encodeURIComponent(student.studentId)}`} className="chart-panel flex items-center justify-between">
              <span><span className="block font-semibold text-slate-900">My performance</span><span className="text-sm text-slate-500">View your profile and academic data</span></span><ArrowRight size={18} className="text-indigo-600" />
            </Link>
            <Link to="/my-mentor" className="chart-panel flex items-center justify-between">
              <span><span className="block font-semibold text-slate-900">My mentor</span><span className="text-sm text-slate-500">Contact your mentor and view support</span></span><UserRound size={18} className="text-indigo-600" />
            </Link>
            <Link to="/study-plan" className="chart-panel flex items-center justify-between">
              <span><span className="block font-semibold text-slate-900">Study timetable</span><span className="text-sm text-slate-500">Review your personalized weekly plan</span></span><CalendarDays size={18} className="text-indigo-600" />
            </Link>
          </div>
        </>
      )}
      {!student && !error && <div className="chart-panel py-8 text-center text-slate-500">Loading your private student dashboard…</div>}
    </div>
  )
}
