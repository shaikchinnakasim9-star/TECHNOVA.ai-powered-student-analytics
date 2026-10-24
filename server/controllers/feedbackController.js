import { dbState, users } from '../services/demoDataService.js'
import { CampusNotification, SubjectFeedback, Student, User } from '../models/index.js'
import { isDatabaseConfigured } from '../services/databaseService.js'

const mentorRole = (role) => role === 'Mentor' || role === 'Faculty'
const accountId = (user) => String(user?.id || user?._id || '')
const accountIdentifiers = (user = {}) => [user.id, user._id, user.email, user.name].filter(Boolean).map(String)
const matchesAssignedMentor = (student, mentor) => {
  const identities = accountIdentifiers(mentor)
  const mentorId = String(student.mentorId || '')
  const faculty = String(student.assignedFaculty || '').toLowerCase()
  return (mentorId && identities.includes(mentorId))
    || (faculty && identities.some((identity) => faculty === identity.toLowerCase()))
}
const plain = (record) => record?.toObject ? record.toObject() : record

async function findStudent(studentId) {
  return isDatabaseConfigured()
    ? Student.findOne({ studentId }).lean()
    : dbState.students.find((student) => student.studentId === studentId) || null
}

async function findStudentAccount(studentId) {
  return isDatabaseConfigured()
    ? User.findOne({ role: 'Student', studentId }).lean()
    : users.find((user) => user.role === 'Student' && user.studentId === studentId) || null
}

function studentSubjects(student) {
  return [...new Set((student?.subjectScores || []).map((item) =>
    typeof item.subject === 'string' ? item.subject.trim() : ''
  ).filter(Boolean))]
}

async function resolveStudentId(user) {
  if (user.studentId) return user.studentId
  const account = isDatabaseConfigured()
    ? await User.findById(user.id).select('studentId').lean()
    : users.find((entry) => entry.id === user.id || entry.email === user.email)
  return account?.studentId || null
}

async function notifyFeedbackRequest(recipient, student, mentorName, department) {
  const notification = {
    recipientId: accountId(recipient),
    studentId: student.studentId,
    title: 'Subject feedback requested',
    message: `${mentorName} requests subject-understanding feedback for your ${department} courses. Open the feedback form and choose a subject recorded on your student profile.`,
    type: 'feedback-request',
    priority: 'Information'
  }
  if (isDatabaseConfigured()) return CampusNotification.create(notification)
  dbState.notifications.unshift({ ...notification, id: `feedback-request-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createdAt: new Date().toISOString(), readAt: null })
  return null
}

const understandingLabels = {
  1: 'Not understanding',
  2: 'Need a lot of help',
  3: 'Partly understand',
  4: 'Mostly understand',
  5: 'Understand well'
}

export async function createSubjectFeedback(req, res) {
  const { subject, understanding, notes = '', studentId: requestedStudentId } = req.body || {}
  const normalizedSubject = typeof subject === 'string' ? subject.trim() : ''
  const numericUnderstanding = Number(understanding)
  const normalizedNotes = typeof notes === 'string' ? notes.trim() : null

  if (normalizedSubject.length < 2 || normalizedSubject.length > 100) {
    return res.status(400).json({ message: 'Subject must be between 2 and 100 characters.' })
  }
  if (!Number.isInteger(numericUnderstanding) || numericUnderstanding < 1 || numericUnderstanding > 5) {
    return res.status(400).json({ message: 'Understanding must be a rating from 1 to 5.' })
  }
  if (normalizedNotes === null || normalizedNotes.length > 1000) {
    return res.status(400).json({ message: 'Additional feedback must be 1000 characters or fewer.' })
  }

  let studentId = requestedStudentId
  if (req.user.role === 'Student') {
    studentId = await resolveStudentId(req.user)
  }

  const student = typeof studentId === 'string' ? await findStudent(studentId) : null
  if (!student) {
    return res.status(400).json({ message: 'Select a valid student before submitting feedback.' })
  }
  if (req.user.role === 'Student') {
    const allowedSubjects = studentSubjects(student)
    if (!allowedSubjects.includes(normalizedSubject)) {
      return res.status(400).json({ message: 'Choose a subject recorded on your student profile.' })
    }
  }

  const feedback = {
    id: `feedback-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    studentId,
    subject: normalizedSubject,
    understanding: numericUnderstanding,
    understandingLabel: understandingLabels[numericUnderstanding],
    notes: normalizedNotes,
    reportedBy: req.user.email,
    createdAt: new Date().toISOString()
  }

  if (isDatabaseConfigured()) {
    const saved = await SubjectFeedback.create(feedback)
    const record = { ...saved.toObject(), id: saved._id.toString() }
    dbState.subjectFeedback.unshift(record)
    return res.status(201).json({ feedback: record })
  }

  dbState.subjectFeedback.unshift(feedback)
  return res.status(201).json({ feedback })
}

export async function getStudentFeedbackSubjects(req, res) {
  if (req.user.role !== 'Student') return res.status(403).json({ message: 'Only students can view their feedback subjects.' })
  const studentId = await resolveStudentId(req.user)
  const student = studentId ? await findStudent(studentId) : null
  if (!student) return res.status(404).json({ message: 'Your student record could not be found.' })
  return res.json({ data: studentSubjects(student) })
}

export async function requestDepartmentFeedback(req, res) {
  const requestedDepartment = typeof req.body?.department === 'string' ? req.body.department.trim() : ''
  if (!requestedDepartment || requestedDepartment.length > 120) {
    return res.status(400).json({ message: 'Choose a valid department.' })
  }
  if (!mentorRole(req.user.role)) return res.status(403).json({ message: 'Only mentors can request department feedback.' })

  const mentor = isDatabaseConfigured()
    ? await User.findById(req.user.id).select('name mentorPermissions role').lean()
    : users.find((entry) => entry.id === req.user.id || entry.email === req.user.email)
  if (!mentor || mentor.mentorPermissions?.canGiveFeedback === false) {
    return res.status(403).json({ message: 'Your administrator has disabled feedback requests.' })
  }
  const students = isDatabaseConfigured()
    ? await Student.find({ status: { $ne: 'Inactive' } }).select('studentId department mentorId assignedFaculty status').lean()
    : dbState.students.filter((student) => student.status !== 'Inactive')
  const recipients = students.filter((student) =>
    matchesAssignedMentor(student, { ...req.user, name: mentor.name })
      && String(student.department || '').trim().toLowerCase() === requestedDepartment.toLowerCase())
  if (!recipients.length) {
    return res.status(404).json({ message: 'No active assigned students were found in that department.' })
  }

  const recipientAccounts = isDatabaseConfigured()
    ? await User.find({ role: 'Student', studentId: { $in: recipients.map((student) => student.studentId) }, status: { $ne: 'Inactive' } }).lean()
    : recipients.map((student) => users.find((user) => user.role === 'Student' && user.studentId === student.studentId)).filter(Boolean)
  const accountsByStudentId = new Map(recipientAccounts.map((account) => [account.studentId, account]))
  const mentorName = mentor.name || req.user.name || 'Your mentor'
  let sent = 0
  for (const student of recipients) {
    const account = accountsByStudentId.get(student.studentId)
    if (!account) continue
    await notifyFeedbackRequest(account, student, mentorName, requestedDepartment)
    sent += 1
  }
  if (!sent) return res.status(404).json({ message: 'No student accounts were available to receive this feedback request.' })
  return res.status(201).json({ message: 'Department feedback form notifications sent.', department: requestedDepartment, recipientCount: sent })
}

export async function getSubjectFeedback(req, res) {
  const isStudent = req.user.role === 'Student'
  const isMentor = req.user.role === 'Mentor' || req.user.role === 'Faculty'
  const studentId = isStudent ? await resolveStudentId(req.user) : null
  if (isStudent && !studentId) {
    return res.status(404).json({ message: 'Your student record could not be found.' })
  }

  let filter = isStudent ? { studentId } : {}
  let assignedStudentIds = []
  if (isMentor) {
    const mentorAccount = isDatabaseConfigured()
      ? await User.findById(req.user.id).select('name').lean()
      : users.find((entry) => entry.id === req.user.id || entry.email === req.user.email)
    const identities = [req.user.id, req.user.email, mentorAccount?.name].filter(Boolean).map(String)
    const students = isDatabaseConfigured()
      ? await Student.find({ status: { $ne: 'Inactive' } }).select('studentId mentorId assignedFaculty').lean()
      : dbState.students.filter((student) => student.status !== 'Inactive')
    assignedStudentIds = students
      .filter((student) => identities.includes(String(student.mentorId || ''))
        || identities.some((identity) => String(student.assignedFaculty || '').toLowerCase() === identity.toLowerCase()))
      .map((student) => student.studentId)
    filter = { studentId: { $in: assignedStudentIds } }
  }
  const feedback = isDatabaseConfigured()
    ? await SubjectFeedback.find(filter).sort({ createdAt: -1 }).lean()
    : isStudent
      ? dbState.subjectFeedback.filter((entry) => entry.studentId === studentId)
      : isMentor
        ? dbState.subjectFeedback.filter((entry) => assignedStudentIds.includes(entry.studentId))
        : dbState.subjectFeedback

  return res.json({ data: feedback })
}
