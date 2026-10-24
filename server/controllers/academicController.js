import { randomBytes } from 'node:crypto'
import {
  AcademicAssessment,
  AcademicAssignment,
  AcademicAttendance,
  AcademicRiskAlert,
  AcademicSettings,
  AcademicSubject,
  AcademicSubmission,
  CampusNotification,
  Student,
  User
} from '../models/index.js'
import { dbState, users } from '../services/demoDataService.js'
import { isDatabaseConfigured } from '../services/databaseService.js'
import {
  actionPlanForAssessment,
  assessmentRisk,
  DEFAULT_ATTENDANCE_THRESHOLD,
  DEFAULT_MARKS_THRESHOLD
} from '../services/academicRiskService.js'

const plain = (record) => record?.toObject ? record.toObject() : record
const newId = () => randomBytes(12).toString('hex')
const identitySet = (user = {}) => new Set([user.id, user._id, user.email, user.name]
  .filter(Boolean).map((value) => String(value).toLowerCase()))
const studentClass = (student) => `${student.department} - Year ${student.year}`

function error(res, status, message) {
  return res.status(status).json({ message })
}

function actorId(user) {
  return String(user.id || user._id || user.email)
}

function studentIdFor(user) {
  return String(user.studentId || '')
}

async function allStudents() {
  return isDatabaseConfigured() ? Student.find({ status: { $ne: 'Inactive' } }).lean() : dbState.students.filter((item) => item.status !== 'Inactive')
}

async function findStudent(studentId) {
  if (isDatabaseConfigured()) return Student.findOne({ studentId, status: { $ne: 'Inactive' } }).lean()
  return dbState.students.find((item) => item.studentId === studentId && item.status !== 'Inactive') || null
}

async function subjectRecords(subject = '') {
  if (isDatabaseConfigured()) return AcademicSubject.find(subject ? { name: subject } : {}).lean()
  return subject
    ? dbState.academicSubjects.filter((item) => item.name === subject)
    : dbState.academicSubjects
}

async function isAuthorizedForStudent(user, student, subject = '') {
  if (user.role === 'Admin') return true
  if (!student || !['Faculty', 'Mentor'].includes(user.role)) return false
  const identities = identitySet(user)
  const assigned = [student.mentorId, student.assignedFaculty]
    .filter(Boolean).some((value) => identities.has(String(value).toLowerCase()))
  if (assigned && !subject) return true
  if (assigned && subject && (student.subjectScores || []).some((score) => score.subject === subject)) return true
  if (!subject) return false
  const records = await subjectRecords(subject)
  return records.some((record) => (record.facultyIds || []).some((value) => identities.has(String(value).toLowerCase()))
    && ((record.studentIds || []).includes(student.studentId)
      || record.department === student.department && Number(record.year) === Number(student.year)
      && (!record.className || record.className === studentClass(student))))
}

async function accessibleStudents(user) {
  const students = await allStudents()
  if (user.role === 'Admin') return students
  if (user.role === 'Student') return students.filter((item) => item.studentId === studentIdFor(user))
  const identities = identitySet(user)
  const assignedSubjects = (await subjectRecords()).filter((subject) =>
    (subject.facultyIds || []).some((value) => identities.has(String(value).toLowerCase())))
  const authorized = []
  for (const student of students) {
    const subjectEnrollment = assignedSubjects.some((subject) =>
      (subject.studentIds || []).includes(student.studentId)
      || subject.department === student.department && Number(subject.year) === Number(student.year)
      && (!subject.className || subject.className === studentClass(student)))
    if (await isAuthorizedForStudent(user, student) || subjectEnrollment) authorized.push(student)
  }
  return authorized
}

async function settings() {
  if (isDatabaseConfigured()) {
    const record = await AcademicSettings.findOneAndUpdate(
      { key: 'academic' },
      { $setOnInsert: { attendanceThreshold: DEFAULT_ATTENDANCE_THRESHOLD, marksThreshold: DEFAULT_MARKS_THRESHOLD } },
      { upsert: true, new: true }
    ).lean()
    return record
  }
  return dbState.academicSettings
}

async function saveNotification(studentId, title, message, type, dedupeKey = '', academicLink = {}) {
  let recipient
  if (isDatabaseConfigured()) {
    recipient = await User.findOne({ role: 'Student', studentId, status: { $ne: 'Inactive' } }).select('_id').lean()
  } else {
    recipient = users.find((item) => item.role === 'Student' && item.studentId === studentId && item.status !== 'Inactive')
  }
  if (!recipient) return null
  const record = {
    recipientId: String(recipient.id || recipient._id),
    studentId,
    ...academicLink,
    title,
    message,
    type,
    priority: type === 'risk' || type === 'attendance' ? 'Urgent Support' : 'Information'
  }
  if (dedupeKey) record.dedupeKey = dedupeKey
  if (isDatabaseConfigured()) {
    if (dedupeKey) {
      return CampusNotification.findOneAndUpdate(
        { dedupeKey },
        { $setOnInsert: record },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      )
    }
    return CampusNotification.create(record)
  }
  if (dedupeKey && dbState.notifications.some((item) => item.dedupeKey === dedupeKey)) return null
  const notification = { ...record, id: newId(), readAt: null, createdAt: new Date().toISOString() }
  dbState.notifications.unshift(notification)
  return notification
}

async function attendanceRecords(query = {}) {
  return isDatabaseConfigured()
    ? AcademicAttendance.find(query).sort({ date: -1, period: 1 }).lean()
    : dbState.academicAttendance.filter((item) => Object.entries(query).every(([key, value]) => item[key] === value))
}

async function assessmentRecords(query = {}) {
  return isDatabaseConfigured()
    ? AcademicAssessment.find(query).sort({ assessmentDate: -1, createdAt: -1, _id: -1 }).lean()
    : dbState.academicAssessments.filter((item) => Object.entries(query).every(([key, value]) => item[key] === value))
      .sort((left, right) => new Date(right.assessmentDate) - new Date(left.assessmentDate)
        || new Date(right.createdAt || 0) - new Date(left.createdAt || 0))
}

function attendanceRate(records) {
  return records.length ? Number((records.filter((record) => record.status !== 'Absent').length / records.length * 100).toFixed(1)) : null
}

async function attendanceByStudent(students) {
  const records = await attendanceRecords()
  return new Map(students.map((student) => {
    const own = records.filter((record) => record.studentId === student.studentId)
    return [student.studentId, {
      percentage: attendanceRate(own),
      subjects: [...new Set(own.map((record) => record.subject))].map((subject) => {
        const rows = own.filter((record) => record.subject === subject)
        return { subject, percentage: attendanceRate(rows) }
      })
    }]
  }))
}

async function notifyLowAttendance(studentId, subject, percentage, threshold) {
  if (percentage == null || percentage >= threshold) return
  await saveNotification(
    studentId,
    `Attendance Alert – ${subject}`,
    `Your ${subject} attendance is ${percentage}%, below the ${threshold}% threshold. Attend upcoming classes and contact your faculty mentor if you need support.`,
    'attendance',
    `attendance:${studentId}:${subject}:${threshold}`,
    { subject }
  )
}

async function notifyAssessment(assessment, threshold) {
  if (assessment.percentage < threshold) {
    const plan = assessment.actionPlan?.length ? assessment.actionPlan : actionPlanForAssessment(assessment.subject)
    await saveNotification(
      assessment.studentId,
      `Academic Risk Alert – ${assessment.subject}`,
      `Your recent ${assessment.subject} marks are ${assessment.obtainedMarks}/${assessment.maxMarks} (${assessment.percentage}%), below the ${threshold}% threshold. ${plan.join(' ')}`,
      'risk',
      '',
      { subject: assessment.subject, assessmentId: String(assessment._id || assessment.id) }
    )
  } else {
    await saveNotification(
      assessment.studentId,
      `Marks updated – ${assessment.subject}`,
      `Your ${assessment.assessmentName} marks for ${assessment.subject} are now ${assessment.obtainedMarks}/${assessment.maxMarks} (${assessment.percentage}%). Faculty feedback: ${assessment.feedback || 'No additional feedback.'}`,
      'marks',
      '',
      { subject: assessment.subject, assessmentId: String(assessment._id || assessment.id) }
    )
  }
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function validRecordId(value) {
  return !isDatabaseConfigured() || /^[a-f\d]{24}$/i.test(String(value || ''))
}

function validateMarks(obtained, maximum) {
  if (obtained == null || maximum == null
    || typeof obtained === 'string' && !obtained.trim()
    || typeof maximum === 'string' && !maximum.trim()) return false
  const earned = Number(obtained)
  const max = Number(maximum)
  return Number.isFinite(earned) && Number.isFinite(max) && max > 0 && earned >= 0 && earned <= max
}

async function allowedStudents(user, studentIds, subject = '') {
  if (!Array.isArray(studentIds) || studentIds.length === 0 || studentIds.some((id) => typeof id !== 'string' || !id.trim())) {
    return { error: 'Select at least one valid student.' }
  }
  const uniqueIds = [...new Set(studentIds.map((id) => id.trim()))]
  if (uniqueIds.length !== studentIds.length) return { error: 'A student can only be selected once.' }
  const students = []
  for (const id of uniqueIds) {
    const student = await findStudent(id)
    if (!student) return { error: `Student ${id} was not found or is inactive.` }
    if (!await isAuthorizedForStudent(user, student, subject)) return { error: `You are not authorized to manage ${id} for ${subject || 'this class'}.`, forbidden: true }
    students.push(student)
  }
  return { students }
}

export async function getAcademicDashboard(req, res) {
  const students = await accessibleStudents(req.user)
  const allAssessments = await assessmentRecords()
  const assessmentByStudent = new Map()
  for (const assessment of allAssessments) {
    if (!assessmentByStudent.has(assessment.studentId)) assessmentByStudent.set(assessment.studentId, assessment)
  }
  const attendanceMap = await attendanceByStudent(students)
  const assignments = isDatabaseConfigured()
    ? await AcademicAssignment.find().lean()
    : dbState.academicAssignments
  const submissions = isDatabaseConfigured()
    ? await AcademicSubmission.find().lean()
    : dbState.academicSubmissions
  const threshold = await settings()
  const rows = students.map((student) => {
    const attendance = attendanceMap.get(student.studentId)
    const latestMarks = assessmentByStudent.get(student.studentId)
    const assignmentIds = new Set(assignments.filter((assignment) => assignment.studentIds.includes(student.studentId)).map((assignment) => String(assignment._id || assignment.id)))
    const ownSubmissions = submissions.filter((submission) => assignmentIds.has(String(submission.assignmentId)) && submission.studentId === student.studentId)
    const pendingAssignments = assignments.filter((assignment) => assignmentIds.has(String(assignment._id || assignment.id))
      && !ownSubmissions.some((submission) => String(submission.assignmentId) === String(assignment._id || assignment.id)
        && ['Submitted', 'Late', 'Graded'].includes(submission.status))).length
    const latestRiskStatus = latestMarks?.riskStatus || 'Good'
    const attendanceAtRisk = attendance?.percentage != null && attendance.percentage < threshold.attendanceThreshold
    return {
      studentId: student.studentId,
      name: student.name,
      department: student.department,
      year: student.year,
      className: studentClass(student),
      attendance: attendance?.percentage ?? student.attendance ?? null,
      subjectAttendance: attendance?.subjects || [],
      assignmentStatus: pendingAssignments ? `${pendingAssignments} Pending` : 'Up to date',
      pendingAssignments,
      latestMarks: latestMarks?.percentage ?? null,
      latestAssessment: latestMarks || null,
      riskStatus: latestRiskStatus === 'At Risk' || attendanceAtRisk ? 'At Risk' : latestRiskStatus,
      marksRiskStatus: latestRiskStatus,
      riskReason: latestRiskStatus === 'At Risk'
        ? `${latestMarks.subject} marks below ${threshold.marksThreshold}%`
        : attendance?.percentage != null && attendance.percentage < threshold.attendanceThreshold
          ? `Attendance below ${threshold.attendanceThreshold}%`
          : '',
      riskSubject: latestRiskStatus === 'At Risk'
        ? latestMarks.subject
        : attendance?.subjects.find((item) => item.percentage < threshold.attendanceThreshold)?.subject || latestMarks?.subject || '',
      recommendedAction: latestMarks?.riskStatus === 'At Risk'
        ? latestMarks.actionPlan?.[0] || `Review recent ${latestMarks.subject} topics`
        : attendance?.percentage != null && attendance.percentage < threshold.attendanceThreshold
          ? 'Attend upcoming classes and contact faculty'
          : 'Continue current study plan'
    }
  })
  const concernStudents = rows.filter((student) => student.riskStatus === 'At Risk'
    || student.attendance != null && student.attendance < threshold.attendanceThreshold)
  const unreadAlerts = isDatabaseConfigured()
    ? await CampusNotification.countDocuments({ type: { $in: ['risk', 'attendance'] }, readAt: null })
    : dbState.notifications.filter((item) => ['risk', 'attendance'].includes(item.type) && !item.readAt).length
  const visibleStudentIds = new Set(students.map((student) => student.studentId))
  const visibleAssignmentIds = new Set(assignments
    .filter((assignment) => assignment.studentIds.some((id) => visibleStudentIds.has(id)))
    .map((assignment) => String(assignment._id || assignment.id)))
  const visiblePendingCount = submissions.filter((item) => visibleAssignmentIds.has(String(item.assignmentId))
    && visibleStudentIds.has(item.studentId) && ['Pending', 'Late'].includes(item.status)).length
  return res.json({
    thresholds: { attendance: threshold.attendanceThreshold, marks: threshold.marksThreshold },
    summary: {
      totalStudents: students.length,
      studentsAtRisk: new Set(concernStudents.map((item) => item.studentId)).size,
      attendanceBelowThreshold: rows.filter((item) => item.attendance != null && item.attendance < threshold.attendanceThreshold).length,
      assignmentsPending: visiblePendingCount,
      studentsBelowThreshold: new Set(rows.filter((item) => item.marksRiskStatus === 'At Risk').map((item) => item.studentId)).size,
      unreadAlerts
    },
    students: rows,
    attention: concernStudents
  })
}

export async function getAcademicSubjects(req, res) {
  const records = isDatabaseConfigured() ? await AcademicSubject.find().lean() : dbState.academicSubjects
  const students = await accessibleStudents(req.user)
  const identities = identitySet(req.user)
  const known = new Map()
  records.forEach((item) => {
    if (req.user.role === 'Admin' || (item.facultyIds || []).some((id) => identities.has(String(id).toLowerCase()))) {
      known.set(item.name, item)
    }
  })
  students.forEach((student) => (student.subjectScores || []).forEach((score) => {
    if (score.subject) known.set(score.subject, known.get(score.subject) || { name: score.subject, department: student.department, year: student.year, className: studentClass(student) })
  }))
  return res.json({
    subjects: [...known.values()].map(({ name, department, year, className }) => ({ name, department, year, className })),
    classes: [...new Set(students.map(studentClass))]
  })
}

export async function createAcademicSubject(req, res) {
  const name = String(req.body?.name || '').trim()
  const department = String(req.body?.department || '').trim()
  const year = Number(req.body?.year)
  const className = String(req.body?.className || '').trim()
  const facultyInput = req.body?.facultyIds ?? []
  if (!Array.isArray(facultyInput) || facultyInput.some((id) => typeof id !== 'string' || !id.trim())) {
    return error(res, 400, 'Choose valid faculty accounts.')
  }
  const facultyIds = [...new Set(facultyInput.map((id) => id.trim()))]
  const studentIds = Array.isArray(req.body?.studentIds) ? [...new Set(req.body.studentIds.map(String))] : []
  if (!name || name.length > 100 || !department || !className || !Number.isInteger(year) || year < 1 || year > 8) {
    return error(res, 400, 'Provide a subject, department, year, and class.')
  }
  const eligible = await allowedStudents(req.user, studentIds, name)
  if (eligible.error) return error(res, eligible.forbidden ? 403 : 400, eligible.error)
  if (eligible.students.some((student) => student.department !== department || Number(student.year) !== year)) {
    return error(res, 400, 'All enrolled students must match the subject department and year.')
  }
  if (facultyIds.some((id) => typeof id !== 'string' || !id.trim())) return error(res, 400, 'Choose valid faculty accounts.')
  const facultyAccounts = isDatabaseConfigured()
    ? await User.find({ _id: { $in: facultyIds }, role: { $in: ['Faculty', 'Mentor'] }, status: { $ne: 'Inactive' } }).select('_id').lean()
    : users.filter((user) => facultyIds.includes(String(user.id || user._id)) && ['Faculty', 'Mentor'].includes(user.role) && user.status !== 'Inactive')
  if (facultyAccounts.length !== new Set(facultyIds).size) return error(res, 400, 'One or more selected faculty accounts are invalid.')
  const record = { name, department, year, className, facultyIds, studentIds }
  const saved = isDatabaseConfigured()
    ? await AcademicSubject.create(record)
    : { ...record, id: newId(), createdAt: new Date().toISOString() }
  if (!isDatabaseConfigured()) dbState.academicSubjects.push(saved)
  return res.status(201).json(saved)
}

export async function getAttendance(req, res) {
  let studentId = String(req.query.studentId || '')
  if (req.user.role === 'Student') {
    studentId = studentIdFor(req.user)
    if (!studentId) return error(res, 404, 'Your student profile could not be found.')
  }
  if (studentId) {
    const student = await findStudent(studentId)
    if (!student) return error(res, 404, 'Student not found.')
    if (req.user.role !== 'Student' && !await isAuthorizedForStudent(req.user, student, String(req.query.subject || ''))) {
      return error(res, 403, 'You are not authorized to view this student’s attendance.')
    }
  }
  const query = {}
  if (studentId) query.studentId = studentId
  if (req.query.subject) query.subject = String(req.query.subject)
  let records = await attendanceRecords(query)
  if (req.user.role === 'Student') {
    records = records.filter((item) => item.studentId === studentId)
  } else if (req.user.role !== 'Admin') {
    const visible = []
    for (const item of records) {
      const student = await findStudent(item.studentId)
      if (await isAuthorizedForStudent(req.user, student, item.subject)) visible.push(item)
    }
    records = visible
  }
  return res.json({ records, summary: attendanceRate(records) })
}

export async function recordAttendance(req, res) {
  const subject = String(req.body?.subject || '').trim()
  const date = String(req.body?.date || '')
  const className = String(req.body?.className || '').trim()
  const period = Number(req.body?.period)
  const records = req.body?.records
  if (!subject || subject.length > 100 || !validDate(date) || !className || !Number.isInteger(period) || period < 1 || period > 20 || !Array.isArray(records) || !records.length) {
    return error(res, 400, 'Provide a subject, class, valid date, period, and attendance records.')
  }
  const ids = records.map((record) => typeof record?.studentId === 'string' ? record.studentId.trim() : record?.studentId)
  if (ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length
    || records.some((record) => !['Present', 'Absent', 'Late'].includes(record?.status))) {
    return error(res, 400, 'Each selected student must have exactly one Present, Absent, or Late status.')
  }
  const access = await allowedStudents(req.user, ids, subject)
  if (access.error) return error(res, access.forbidden ? 403 : 400, access.error)
  const classEnrollment = await subjectRecords(subject)
  if (access.students.some((student) => studentClass(student) !== className
    && !classEnrollment.some((item) => item.className === className
      && ((item.studentIds || []).includes(student.studentId)
        || item.department === student.department && Number(item.year) === Number(student.year))))) {
    return error(res, 400, 'Selected students must belong to the chosen class.')
  }
  const existing = await attendanceRecords({ subject, date, period })
  const duplicates = new Set(existing.map((record) => record.studentId))
  if (ids.some((id) => duplicates.has(id))) return error(res, 409, 'Attendance already exists for a selected student, subject, date, and period. Edit the existing record instead.')
  const payload = records.map(({ status }, index) => ({
    studentId: ids[index], subject, date, className, period, status, recordedBy: actorId(req.user)
  }))
  if (isDatabaseConfigured()) {
    try {
      await AcademicAttendance.insertMany(payload, { ordered: true })
    } catch (err) {
      if (err.code === 11000) return error(res, 409, 'Attendance already exists for this student, subject, date, and period.')
      throw err
    }
  } else {
    dbState.academicAttendance.push(...payload.map((item) => ({ ...item, id: newId(), createdAt: new Date().toISOString() })))
  }
  const threshold = (await settings()).attendanceThreshold
  const updated = await attendanceRecords({ subject })
  for (const id of ids) {
    const rate = attendanceRate(updated.filter((record) => record.studentId === id))
    await notifyLowAttendance(id, subject, rate, threshold)
  }
  return res.status(201).json({ message: 'Attendance saved.', count: payload.length })
}

export async function updateAttendance(req, res) {
  if (!validRecordId(req.params.id)) return error(res, 400, 'Attendance record ID is invalid.')
  const record = isDatabaseConfigured()
    ? await AcademicAttendance.findById(req.params.id)
    : dbState.academicAttendance.find((item) => item.id === req.params.id)
  if (!record) return error(res, 404, 'Attendance record not found.')
  const student = await findStudent(record.studentId)
  if (!await isAuthorizedForStudent(req.user, student, record.subject)) return error(res, 403, 'You are not authorized to edit this attendance record.')
  if (req.body?.status !== undefined && !['Present', 'Absent', 'Late'].includes(req.body.status)) return error(res, 400, 'Choose Present, Absent, or Late.')
  const status = req.body?.status || record.status
  if (isDatabaseConfigured()) {
    record.status = status
    record.editedBy = actorId(req.user)
    await record.save()
  } else Object.assign(record, { status, editedBy: actorId(req.user) })
  const threshold = (await settings()).attendanceThreshold
  const ownRecords = await attendanceRecords({ studentId: record.studentId, subject: record.subject })
  await notifyLowAttendance(record.studentId, record.subject, attendanceRate(ownRecords), threshold)
  return res.json(plain(record))
}

export async function getAssignments(req, res) {
  const all = isDatabaseConfigured()
    ? await AcademicAssignment.find().sort({ dueDate: 1 }).lean()
    : [...dbState.academicAssignments].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
  const ownStudentId = studentIdFor(req.user)
  const authorizedIds = req.user.role === 'Student'
    ? new Set([ownStudentId])
    : new Set((await accessibleStudents(req.user)).map((student) => student.studentId))
  const scoped = req.user.role === 'Student'
    ? all.filter((assignment) => assignment.studentIds.includes(ownStudentId))
    : all.filter((assignment) => assignment.studentIds.some((id) => authorizedIds.has(id)))
  const ids = scoped.map((item) => String(item._id || item.id))
  const submissions = isDatabaseConfigured()
    ? await AcademicSubmission.find({ assignmentId: { $in: ids } }).lean()
    : dbState.academicSubmissions.filter((item) => ids.includes(String(item.assignmentId)))
  const now = new Date()
  const todayKey = now.toISOString().slice(0, 10)
  for (const assignment of scoped) {
    if (req.user.role !== 'Student') continue
    const id = String(assignment._id || assignment.id)
    const submission = submissions.find((item) => String(item.assignmentId) === id && item.studentId === ownStudentId)
    if (submission && submission.status !== 'Pending') continue
    const dueKey = new Date(assignment.dueDate).toISOString().slice(0, 10)
    if (dueKey < todayKey) {
      await saveNotification(ownStudentId, `Overdue assignment – ${assignment.title}`, `Your ${assignment.subject} assignment is overdue. Submit it as soon as possible.`, 'assignment-overdue', `assignment-overdue:${id}:${ownStudentId}`, { subject: assignment.subject, assignmentId: id })
    } else if (new Date(`${dueKey}T00:00:00.000Z`).getTime() - new Date(`${todayKey}T00:00:00.000Z`).getTime() <= 3 * 86400000) {
      await saveNotification(ownStudentId, `Assignment due soon – ${assignment.title}`, `Your ${assignment.subject} assignment is due on ${new Date(assignment.dueDate).toLocaleDateString()}.`, 'assignment-deadline', `assignment-due:${id}:${ownStudentId}`, { subject: assignment.subject, assignmentId: id })
    }
  }
  return res.json({
    assignments: scoped.map((assignment) => ({
      ...assignment,
      id: String(assignment._id || assignment.id),
      overdue: new Date(assignment.dueDate).toISOString().slice(0, 10) < todayKey,
      studentIds: assignment.studentIds.filter((id) => authorizedIds.has(id)),
      submissions: submissions.filter((submission) => String(submission.assignmentId) === String(assignment._id || assignment.id)
        && authorizedIds.has(submission.studentId))
    }))
  })
}

export async function createAssignment(req, res) {
  const title = String(req.body?.title || '').trim()
  const subject = String(req.body?.subject || '').trim()
  const description = String(req.body?.description || '').trim()
  const assignedDate = req.body?.assignedDate || new Date().toISOString().slice(0, 10)
  const dueDate = req.body?.dueDate
  const maxMarks = Number(req.body?.maxMarks)
  let studentIds = Array.isArray(req.body?.studentIds) ? req.body.studentIds : []
  const className = String(req.body?.className || '').trim()
  if (!title || title.length > 160 || !subject || !description || description.length > 5000
    || !validDate(String(assignedDate)) || !validDate(String(dueDate || ''))
    || new Date(dueDate) < new Date(assignedDate) || !Number.isFinite(maxMarks) || maxMarks < 1 || maxMarks > 10000) {
    return error(res, 400, 'Provide a title, subject, description, valid dates, and maximum marks.')
  }
  if (className) {
    const eligible = await accessibleStudents(req.user)
    studentIds = eligible.filter((student) => studentClass(student) === className).map((student) => student.studentId)
  }
  const access = await allowedStudents(req.user, studentIds, subject)
  if (access.error) return error(res, access.forbidden ? 403 : 400, access.error)
  const record = {
    title, subject, description, assignedDate: new Date(assignedDate), dueDate: new Date(dueDate),
    maxMarks, className: className || undefined, studentIds: access.students.map((student) => student.studentId),
    createdBy: actorId(req.user)
  }
  const saved = isDatabaseConfigured()
    ? await AcademicAssignment.create(record)
    : { ...record, id: newId(), createdAt: new Date().toISOString() }
  if (!isDatabaseConfigured()) dbState.academicAssignments.unshift(saved)
  for (const student of access.students) {
    const assignmentId = String(saved._id || saved.id)
    await saveNotification(student.studentId, `New assignment – ${title}`, `${subject}: ${description} Due ${new Date(dueDate).toLocaleDateString()}.`, 'assignment', '', { subject, assignmentId })
    if (isDatabaseConfigured()) await AcademicSubmission.create({ assignmentId, studentId: student.studentId, status: 'Pending' })
    else dbState.academicSubmissions.push({ assignmentId, studentId: student.studentId, status: 'Pending', id: newId() })
  }
  return res.status(201).json(saved)
}

export async function submitAssignment(req, res) {
  if (!validRecordId(req.params.assignmentId)) return error(res, 400, 'Assignment ID is invalid.')
  const studentId = studentIdFor(req.user)
  const assignment = isDatabaseConfigured()
    ? await AcademicAssignment.findById(req.params.assignmentId).lean()
    : dbState.academicAssignments.find((item) => item.id === req.params.assignmentId)
  if (!assignment || !studentId || !assignment.studentIds.includes(studentId)) return error(res, 404, 'Assignment not found.')
  const existingSubmission = isDatabaseConfigured()
    ? await AcademicSubmission.findOne({ assignmentId: assignment._id, studentId }).lean()
    : dbState.academicSubmissions.find((item) => item.assignmentId === assignment.id && item.studentId === studentId)
  if (existingSubmission && existingSubmission.status !== 'Pending') return error(res, 409, 'This assignment has already been submitted.')
  const submittedAt = new Date()
  const status = submittedAt.toISOString().slice(0, 10) > new Date(assignment.dueDate).toISOString().slice(0, 10) ? 'Late' : 'Submitted'
  const saved = isDatabaseConfigured()
    ? await AcademicSubmission.findOneAndUpdate(
      { assignmentId: assignment._id, studentId },
      { $set: { status, submittedAt, updatedBy: actorId(req.user) } },
      { new: true, upsert: true, runValidators: true }
    ).lean()
    : (() => {
      let submission = dbState.academicSubmissions.find((item) => item.assignmentId === assignment.id && item.studentId === studentId)
      if (!submission) {
        submission = { assignmentId: assignment.id, studentId, id: newId() }
        dbState.academicSubmissions.push(submission)
      }
      Object.assign(submission, { status, submittedAt: submittedAt.toISOString(), updatedBy: actorId(req.user) })
      return submission
    })()
  return res.json(saved)
}

export async function gradeAssignment(req, res) {
  if (!validRecordId(req.params.assignmentId)) return error(res, 400, 'Assignment ID is invalid.')
  const assignment = isDatabaseConfigured()
    ? await AcademicAssignment.findById(req.params.assignmentId).lean()
    : dbState.academicAssignments.find((item) => item.id === req.params.assignmentId)
  if (!assignment || !assignment.studentIds.includes(req.params.studentId)) return error(res, 404, 'Assignment or assigned student not found.')
  const student = await findStudent(req.params.studentId)
  if (!await isAuthorizedForStudent(req.user, student, assignment.subject)) return error(res, 403, 'You are not authorized to grade this assignment.')
  const marks = Number(req.body?.marks)
  const feedback = String(req.body?.feedback || '').trim()
  if (!validateMarks(req.body?.marks, assignment.maxMarks) || marks > assignment.maxMarks || feedback.length > 2000) return error(res, 400, `Marks must be between 0 and ${assignment.maxMarks}; feedback must be under 2000 characters.`)
  const query = { assignmentId: assignment._id || assignment.id, studentId: req.params.studentId }
  const update = { status: 'Graded', marks, feedback, updatedBy: actorId(req.user) }
  const saved = isDatabaseConfigured()
    ? await AcademicSubmission.findOneAndUpdate(query, { $set: update }, { new: true, upsert: true, runValidators: true }).lean()
    : (() => {
      let submission = dbState.academicSubmissions.find((item) => String(item.assignmentId) === String(query.assignmentId) && item.studentId === query.studentId)
      if (!submission) {
        submission = { ...query, id: newId() }
        dbState.academicSubmissions.push(submission)
      }
      Object.assign(submission, update)
      return submission
    })()
  await saveNotification(req.params.studentId, `Feedback published – ${assignment.title}`, `${assignment.subject}: ${feedback || `Your assignment was graded ${marks}/${assignment.maxMarks}.`}`, 'feedback', '', { subject: assignment.subject, assignmentId: String(assignment._id || assignment.id) })
  return res.json(saved)
}

export async function getAssessments(req, res) {
  const query = {}
  let visibleIds = null
  if (req.user.role === 'Student') {
    const own = studentIdFor(req.user)
    if (!own) return error(res, 404, 'Your student profile could not be found.')
    query.studentId = own
  } else if (req.query.studentId) {
    const student = await findStudent(String(req.query.studentId))
    if (!student || !await isAuthorizedForStudent(req.user, student, String(req.query.subject || ''))) return error(res, 403, 'You are not authorized to view these marks.')
    query.studentId = student.studentId
  } else if (req.user.role !== 'Admin') {
    visibleIds = new Set((await accessibleStudents(req.user)).map((student) => student.studentId))
  }
  if (req.query.subject) query.subject = String(req.query.subject)
  let assessments = await assessmentRecords(query)
  if (!['Admin', 'Student'].includes(req.user.role)) {
    if (visibleIds) assessments = assessments.filter((item) => visibleIds.has(item.studentId))
    const authorized = []
    for (const assessment of assessments) {
      const student = await findStudent(assessment.studentId)
      if (await isAuthorizedForStudent(req.user, student, assessment.subject)) authorized.push(assessment)
    }
    assessments = authorized
  }
  return res.json({ assessments })
}

export async function getAcademicRiskAlerts(req, res) {
  const query = {}
  if (req.user.role === 'Student') {
    const own = studentIdFor(req.user)
    if (!own) return error(res, 404, 'Your student profile could not be found.')
    query.studentId = own
  } else if (req.query.studentId) {
    const student = await findStudent(String(req.query.studentId))
    if (!student) return error(res, 404, 'Student not found.')
    if (!await isAuthorizedForStudent(req.user, student, String(req.query.subject || ''))) {
      return error(res, 403, 'You are not authorized to view this student’s risk alerts.')
    }
    query.studentId = student.studentId
  }
  if (req.query.subject) query.subject = String(req.query.subject)
  if (req.query.status && !['Open', 'Resolved'].includes(String(req.query.status))) {
    return error(res, 400, 'Risk alert status must be Open or Resolved.')
  }
  if (req.query.status && ['Open', 'Resolved'].includes(String(req.query.status))) query.status = String(req.query.status)
  let alerts = isDatabaseConfigured()
    ? await AcademicRiskAlert.find(query).sort({ updatedAt: -1 }).lean()
    : dbState.academicRiskAlerts.filter((item) => Object.entries(query).every(([key, value]) => item[key] === value))
  if (!['Admin', 'Student'].includes(req.user.role)) {
    const visible = []
    for (const alert of alerts) {
      const student = await findStudent(alert.studentId)
      if (await isAuthorizedForStudent(req.user, student, alert.subject)) visible.push(alert)
    }
    alerts = visible
  }
  return res.json({ alerts })
}

async function saveRiskRecord(assessment, threshold, previousAlert = null) {
  const isAtRisk = assessment.percentage < threshold
  const actionPlan = isAtRisk
    ? assessment.actionPlan?.length ? assessment.actionPlan : actionPlanForAssessment(assessment.subject)
    : []
  const id = String(assessment._id || assessment.id)
  if (isDatabaseConfigured()) {
    if (isAtRisk) {
      await AcademicRiskAlert.findOneAndUpdate(
        { assessmentId: id },
        { $set: { studentId: assessment.studentId, subject: assessment.subject, percentage: assessment.percentage, threshold, status: 'Open', actionPlan } },
        { upsert: true, new: true, runValidators: true }
      )
    } else if (previousAlert) {
      await AcademicRiskAlert.updateOne({ assessmentId: id }, { $set: { status: 'Resolved', percentage: assessment.percentage } })
    }
  } else if (isAtRisk) {
    const alert = dbState.academicRiskAlerts.find((item) => item.assessmentId === id)
    const value = { studentId: assessment.studentId, assessmentId: id, subject: assessment.subject, percentage: assessment.percentage, threshold, status: 'Open', actionPlan }
    if (alert) Object.assign(alert, value)
    else dbState.academicRiskAlerts.push({ ...value, id: newId(), createdAt: new Date().toISOString() })
  } else if (previousAlert) previousAlert.status = 'Resolved'
  if (isDatabaseConfigured() && assessment.save) {
    assessment.riskStatus = assessmentRisk(assessment.percentage, threshold)
    assessment.actionPlan = actionPlan
    await assessment.save()
  } else {
    assessment.riskStatus = assessmentRisk(assessment.percentage, threshold)
    assessment.actionPlan = actionPlan
  }
  return assessment
}

async function resolveOtherSubjectAlerts(studentId, subject, currentAssessmentId) {
  if (isDatabaseConfigured()) {
    await AcademicRiskAlert.updateMany(
      { studentId, subject, assessmentId: { $ne: currentAssessmentId }, status: 'Open' },
      { $set: { status: 'Resolved' } }
    )
    return
  }
  dbState.academicRiskAlerts.forEach((alert) => {
    if (alert.studentId === studentId && alert.subject === subject
      && alert.assessmentId !== currentAssessmentId && alert.status === 'Open') {
      alert.status = 'Resolved'
    }
  })
}

async function alertForAssessment(assessmentId) {
  return isDatabaseConfigured()
    ? AcademicRiskAlert.findOne({ assessmentId })
    : dbState.academicRiskAlerts.find((item) => item.assessmentId === assessmentId) || null
}

export async function createAssessment(req, res) {
  const studentId = String(req.body?.studentId || '').trim()
  const subject = String(req.body?.subject || '').trim()
  const assessmentName = String(req.body?.assessmentName || '').trim()
  const assessmentDate = String(req.body?.assessmentDate || '')
  const feedback = String(req.body?.feedback || '').trim()
  const maximum = Number(req.body?.maxMarks)
  const obtained = Number(req.body?.obtainedMarks)
  if (!studentId || !subject || subject.length > 100 || !assessmentName || assessmentName.length > 160
    || !validDate(assessmentDate) || !validateMarks(obtained, maximum) || feedback.length > 2000) {
    return error(res, 400, 'Enter a valid student, subject, assessment name, date, and marks within the maximum.')
  }
  const student = await findStudent(studentId)
  if (!student) return error(res, 404, 'Student not found.')
  if (!await isAuthorizedForStudent(req.user, student, subject)) return error(res, 403, 'You are not authorized to enter marks for this student and subject.')
  const threshold = (await settings()).marksThreshold
  const percentage = obtained / maximum * 100
  const actionPlan = percentage < threshold ? actionPlanForAssessment(subject) : []
  const record = {
    studentId, subject, assessmentName, obtainedMarks: obtained, maxMarks: maximum,
    percentage, assessmentDate: new Date(assessmentDate), feedback,
    riskStatus: assessmentRisk(percentage, threshold), actionPlan,
    history: [], recordedBy: actorId(req.user)
  }
  const saved = isDatabaseConfigured()
    ? await AcademicAssessment.create(record)
    : { ...record, id: newId(), createdAt: new Date().toISOString() }
  if (!isDatabaseConfigured()) dbState.academicAssessments.unshift(saved)
  await resolveOtherSubjectAlerts(studentId, subject, String(saved._id || saved.id))
  await saveRiskRecord(saved, threshold)
  if (saved.riskStatus === 'At Risk') {
    const id = String(saved._id || saved.id)
    await saveNotification(studentId, `Academic Risk Alert – ${subject}`, `Your recent ${subject} marks are ${obtained}/${maximum} (${percentage}%), below the ${threshold}% threshold. ${actionPlan.join(' ')}`, 'risk', '', { subject, assessmentId: String(saved._id || saved.id) })
    if (!isDatabaseConfigured() && !dbState.academicRiskAlerts.some((item) => item.assessmentId === id)) {
      dbState.academicRiskAlerts.push({ studentId, assessmentId: id, subject, percentage, threshold, status: 'Open', actionPlan, id: newId() })
    }
  } else {
    await notifyAssessment(saved, threshold)
  }
  return res.status(201).json(saved)
}

export async function updateAssessment(req, res) {
  if (!validRecordId(req.params.id)) return error(res, 400, 'Assessment ID is invalid.')
  const record = isDatabaseConfigured()
    ? await AcademicAssessment.findById(req.params.id)
    : dbState.academicAssessments.find((item) => item.id === req.params.id)
  if (!record) return error(res, 404, 'Assessment not found.')
  const student = await findStudent(record.studentId)
  if (!await isAuthorizedForStudent(req.user, student, record.subject)) return error(res, 403, 'You are not authorized to update these marks.')
  const obtained = Number(req.body?.obtainedMarks)
  const maximum = req.body?.maxMarks === undefined ? Number(record.maxMarks) : Number(req.body.maxMarks)
  const feedback = req.body?.feedback === undefined ? record.feedback : String(req.body.feedback).trim()
  if (!validateMarks(obtained, maximum) || feedback.length > 2000) return error(res, 400, 'Marks must be between zero and the maximum; feedback must be under 2000 characters.')
  const threshold = (await settings()).marksThreshold
  const previousAlert = await alertForAssessment(String(record._id || record.id))
  if (record.history) record.history.push({
    obtainedMarks: record.obtainedMarks, maxMarks: record.maxMarks, percentage: record.percentage,
    feedback: record.feedback, updatedBy: actorId(req.user), updatedAt: new Date()
  })
  record.obtainedMarks = obtained
  record.maxMarks = maximum
  record.percentage = obtained / maximum * 100
  record.feedback = feedback
  if (isDatabaseConfigured()) {
    record.markModified('history')
    await saveRiskRecord(record, threshold, previousAlert)
  } else await saveRiskRecord(record, threshold, previousAlert)
  await resolveOtherSubjectAlerts(record.studentId, record.subject, String(record._id || record.id))
  await notifyAssessment(record, threshold)
  return res.json(plain(record))
}

export async function reviewAssessmentActionPlan(req, res) {
  if (!validRecordId(req.params.id)) return error(res, 400, 'Assessment ID is invalid.')
  const record = isDatabaseConfigured()
    ? await AcademicAssessment.findById(req.params.id)
    : dbState.academicAssessments.find((item) => item.id === req.params.id)
  if (!record) return error(res, 404, 'Assessment not found.')
  const student = await findStudent(record.studentId)
  if (!await isAuthorizedForStudent(req.user, student, record.subject)) return error(res, 403, 'You are not authorized to review this action plan.')
  const actionPlan = req.body?.actionPlan
  if (!Array.isArray(actionPlan) || actionPlan.length < 1 || actionPlan.length > 10
    || actionPlan.some((action) => typeof action !== 'string' || !action.trim() || action.trim().length > 300)) {
    return error(res, 400, 'Provide 1 to 10 action items, each no longer than 300 characters.')
  }
  const cleanPlan = actionPlan.map((action) => action.trim())
  if (isDatabaseConfigured()) {
    record.actionPlan = cleanPlan
    record.actionPlanReviewed = true
    record.actionPlanReviewedBy = actorId(req.user)
    record.actionPlanReviewedAt = new Date()
    await record.save()
    await AcademicRiskAlert.updateOne(
      { assessmentId: String(record._id) },
      { $set: { actionPlan: cleanPlan, reviewedBy: actorId(req.user) } }
    )
  } else {
    Object.assign(record, {
      actionPlan: cleanPlan,
      actionPlanReviewed: true,
      actionPlanReviewedBy: actorId(req.user),
      actionPlanReviewedAt: new Date().toISOString()
    })
    const alert = dbState.academicRiskAlerts.find((item) => item.assessmentId === record.id)
    if (alert) Object.assign(alert, { actionPlan: cleanPlan, reviewedBy: actorId(req.user) })
  }
  await saveNotification(record.studentId, `Updated support plan – ${record.subject}`, 'Your faculty mentor reviewed and updated your recommended academic action plan.', 'feedback', '', { subject: record.subject, assessmentId: String(record._id || record.id) })
  return res.json(plain(record))
}

export async function getAcademicSettings(req, res) {
  const current = await settings()
  return res.json({ attendanceThreshold: current.attendanceThreshold, marksThreshold: current.marksThreshold })
}

export async function updateAcademicSettings(req, res) {
  if (req.body?.attendanceThreshold == null || req.body?.marksThreshold == null
    || typeof req.body.attendanceThreshold === 'string' && !req.body.attendanceThreshold.trim()
    || typeof req.body.marksThreshold === 'string' && !req.body.marksThreshold.trim()) {
    return error(res, 400, 'Attendance and marks thresholds are required.')
  }
  const attendanceThreshold = Number(req.body?.attendanceThreshold)
  const marksThreshold = Number(req.body?.marksThreshold)
  if (!Number.isFinite(attendanceThreshold) || attendanceThreshold < 0 || attendanceThreshold > 100
    || !Number.isFinite(marksThreshold) || marksThreshold < 0 || marksThreshold > 100) {
    return error(res, 400, 'Attendance and marks thresholds must be percentages from 0 to 100.')
  }
  const updated = { attendanceThreshold, marksThreshold, updatedBy: actorId(req.user) }
  if (isDatabaseConfigured()) {
    const record = await AcademicSettings.findOneAndUpdate(
      { key: 'academic' }, { $set: updated, $setOnInsert: { key: 'academic' } },
      { upsert: true, new: true, runValidators: true }
    ).lean()
    const assessments = await AcademicAssessment.find()
    for (const assessment of assessments) {
      const previousStatus = assessment.riskStatus
      const alert = await alertForAssessment(String(assessment._id))
      await saveRiskRecord(assessment, marksThreshold, alert)
      if (previousStatus !== assessment.riskStatus) await notifyAssessment(assessment, marksThreshold)
    }
    const attendance = await attendanceRecords()
    for (const studentId of new Set(attendance.map((item) => item.studentId))) {
      const studentAttendance = attendance.filter((item) => item.studentId === studentId)
      for (const subject of new Set(studentAttendance.map((item) => item.subject))) {
        await notifyLowAttendance(
          studentId,
          subject,
          attendanceRate(studentAttendance.filter((item) => item.subject === subject)),
          attendanceThreshold
        )
      }
    }
    return res.json({ attendanceThreshold: record.attendanceThreshold, marksThreshold: record.marksThreshold })
  }
  Object.assign(dbState.academicSettings, updated)
  for (const assessment of dbState.academicAssessments) {
    const previousStatus = assessment.riskStatus
    const alert = await alertForAssessment(assessment.id)
    await saveRiskRecord(assessment, marksThreshold, alert)
    if (previousStatus !== assessment.riskStatus) await notifyAssessment(assessment, marksThreshold)
  }
  for (const studentId of new Set(dbState.academicAttendance.map((item) => item.studentId))) {
    const studentAttendance = dbState.academicAttendance.filter((item) => item.studentId === studentId)
    for (const subject of new Set(studentAttendance.map((item) => item.subject))) {
      await notifyLowAttendance(
        studentId,
        subject,
        attendanceRate(studentAttendance.filter((item) => item.subject === subject)),
        attendanceThreshold
      )
    }
  }
  return res.json({ attendanceThreshold, marksThreshold })
}

export async function sendAcademicNotification(req, res) {
  const title = String(req.body?.title || '').trim()
  const message = String(req.body?.message || '').trim()
  const studentIds = req.body?.studentIds
  if (!title || title.length > 160 || !message || message.length > 1000 || !Array.isArray(studentIds) || !studentIds.length) {
    return error(res, 400, 'Provide a title, message, and at least one recipient.')
  }
  const access = await allowedStudents(req.user, studentIds)
  if (access.error) return error(res, access.forbidden ? 403 : 400, access.error)
  for (const student of access.students) await saveNotification(student.studentId, title, message, 'message')
  return res.status(201).json({ message: `Notification sent to ${access.students.length} student(s).` })
}

export async function updateAcademicSubject(req, res) {
  if (!validRecordId(req.params.id)) return error(res, 400, 'Subject ID is invalid.')
  const record = isDatabaseConfigured()
    ? await AcademicSubject.findById(req.params.id)
    : dbState.academicSubjects.find((item) => item.id === req.params.id)
  if (!record) return error(res, 404, 'Subject not found.')
  const department = req.body?.department === undefined ? record.department : String(req.body.department).trim()
  const year = req.body?.year === undefined ? Number(record.year) : Number(req.body.year)
  const className = req.body?.className === undefined ? record.className : String(req.body.className).trim()
  const facultyIds = req.body?.facultyIds === undefined ? record.facultyIds : req.body.facultyIds
  const studentIds = req.body?.studentIds === undefined ? record.studentIds : req.body.studentIds
  if (!department || department.length > 100 || !className || className.length > 100 || !Number.isInteger(year) || year < 1 || year > 8
    || !Array.isArray(facultyIds) || facultyIds.some((id) => typeof id !== 'string' || !id.trim())
    || !Array.isArray(studentIds) || studentIds.some((id) => typeof id !== 'string' || !id.trim())) {
    return error(res, 400, 'Provide a valid department, year, class, faculty list, and student list.')
  }
  const uniqueStudentIds = [...new Set(studentIds)]
  for (const studentId of uniqueStudentIds) {
    const student = await findStudent(studentId)
    if (!student || student.department !== department || Number(student.year) !== year) {
      return error(res, 400, 'Enrolled students must be active and match the subject department and year.')
    }
  }
  const uniqueFacultyIds = [...new Set(facultyIds)]
  const validFaculty = isDatabaseConfigured()
    ? await User.find({ _id: { $in: uniqueFacultyIds }, role: { $in: ['Faculty', 'Mentor'] }, status: { $ne: 'Inactive' } }).select('_id').lean()
    : users.filter((user) => uniqueFacultyIds.includes(String(user.id || user._id)) && ['Faculty', 'Mentor'].includes(user.role) && user.status !== 'Inactive')
  if (validFaculty.length !== uniqueFacultyIds.length) return error(res, 400, 'One or more selected faculty accounts are invalid.')
  Object.assign(record, { department, year, className, facultyIds: uniqueFacultyIds, studentIds: uniqueStudentIds })
  if (isDatabaseConfigured()) await record.save()
  return res.json(plain(record))
}

export async function deleteAcademicSubject(req, res) {
  if (!validRecordId(req.params.id)) return error(res, 400, 'Subject ID is invalid.')
  if (isDatabaseConfigured()) {
    const deleted = await AcademicSubject.findByIdAndDelete(req.params.id)
    return deleted ? res.json({ message: 'Subject deleted.' }) : error(res, 404, 'Subject not found.')
  }
  const index = dbState.academicSubjects.findIndex((item) => item.id === req.params.id)
  if (index < 0) return error(res, 404, 'Subject not found.')
  dbState.academicSubjects.splice(index, 1)
  return res.json({ message: 'Subject deleted.' })
}

export async function updateAssignment(req, res) {
  if (!validRecordId(req.params.id)) return error(res, 400, 'Assignment ID is invalid.')
  const record = isDatabaseConfigured()
    ? await AcademicAssignment.findById(req.params.id)
    : dbState.academicAssignments.find((item) => item.id === req.params.id)
  if (!record) return error(res, 404, 'Assignment not found.')
  for (const studentId of record.studentIds) {
    const student = await findStudent(studentId)
    if (!await isAuthorizedForStudent(req.user, student, record.subject)) return error(res, 403, 'You are not authorized to edit this assignment.')
  }
  const title = req.body?.title === undefined ? record.title : String(req.body.title).trim()
  const description = req.body?.description === undefined ? record.description : String(req.body.description).trim()
  const dueDate = req.body?.dueDate === undefined ? record.dueDate : new Date(req.body.dueDate)
  const maxMarks = req.body?.maxMarks === undefined ? Number(record.maxMarks) : Number(req.body.maxMarks)
  if (!title || title.length > 160 || !description || description.length > 5000
    || Number.isNaN(dueDate.getTime()) || dueDate < new Date(record.assignedDate)
    || !Number.isFinite(maxMarks) || maxMarks < 1 || maxMarks > 10000) {
    return error(res, 400, 'Provide a valid title, description, due date, and maximum marks.')
  }
  const assignmentId = String(record._id || record.id)
  const grades = isDatabaseConfigured()
    ? await AcademicSubmission.find({ assignmentId, marks: { $exists: true } }).select('marks').lean()
    : dbState.academicSubmissions.filter((item) => String(item.assignmentId) === assignmentId && item.marks != null)
  if (grades.some((item) => item.marks > maxMarks)) return error(res, 400, 'The maximum marks cannot be lower than an existing grade.')
  Object.assign(record, { title, description, dueDate, maxMarks })
  if (isDatabaseConfigured()) await record.save()
  return res.json(plain(record))
}

export async function deleteAssignment(req, res) {
  if (!validRecordId(req.params.id)) return error(res, 400, 'Assignment ID is invalid.')
  if (isDatabaseConfigured()) {
    const record = await AcademicAssignment.findById(req.params.id).lean()
    if (!record) return error(res, 404, 'Assignment not found.')
    await AcademicSubmission.deleteMany({ assignmentId: record._id })
    await AcademicAssignment.deleteOne({ _id: record._id })
  } else {
    const index = dbState.academicAssignments.findIndex((item) => item.id === req.params.id)
    if (index < 0) return error(res, 404, 'Assignment not found.')
    const [record] = dbState.academicAssignments.splice(index, 1)
    dbState.academicSubmissions = dbState.academicSubmissions.filter((item) => String(item.assignmentId) !== String(record.id))
  }
  return res.json({ message: 'Assignment and its submissions deleted.' })
}

export async function deleteAttendance(req, res) {
  if (!validRecordId(req.params.id)) return error(res, 400, 'Attendance record ID is invalid.')
  if (isDatabaseConfigured()) {
    const deleted = await AcademicAttendance.findByIdAndDelete(req.params.id)
    return deleted ? res.json({ message: 'Attendance record deleted.' }) : error(res, 404, 'Attendance record not found.')
  }
  const index = dbState.academicAttendance.findIndex((item) => item.id === req.params.id)
  if (index < 0) return error(res, 404, 'Attendance record not found.')
  dbState.academicAttendance.splice(index, 1)
  return res.json({ message: 'Attendance record deleted.' })
}

export async function deleteAssessment(req, res) {
  if (!validRecordId(req.params.id)) return error(res, 400, 'Assessment ID is invalid.')
  if (isDatabaseConfigured()) {
    const deleted = await AcademicAssessment.findByIdAndDelete(req.params.id)
    if (!deleted) return error(res, 404, 'Assessment not found.')
    await AcademicRiskAlert.deleteOne({ assessmentId: String(deleted._id) })
    return res.json({ message: 'Assessment and its risk alert deleted.' })
  }
  const index = dbState.academicAssessments.findIndex((item) => item.id === req.params.id)
  if (index < 0) return error(res, 404, 'Assessment not found.')
  dbState.academicAssessments.splice(index, 1)
  dbState.academicRiskAlerts = dbState.academicRiskAlerts.filter((item) => item.assessmentId !== req.params.id)
  return res.json({ message: 'Assessment and its risk alert deleted.' })
}
