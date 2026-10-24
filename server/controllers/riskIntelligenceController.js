import {
  AcademicRecord,
  Attendance,
  Engagement,
  FeeRecord,
  Feedback,
  Intervention,
  LMSActivity,
  Placement,
  RiskAssessment,
  SkillAssessment,
  Student,
  StudyProgress,
  SubjectFeedback
} from '../models/index.js'
import { dbState } from '../services/demoDataService.js'
import { isDatabaseConfigured } from '../services/databaseService.js'
import { buildRiskIntelligence, summarizeRiskIntelligence } from '../services/riskIntelligenceService.js'

async function loadRiskData(studentId, user) {
  const isAdministrator = user?.role === 'Admin'
  if (!isDatabaseConfigured()) {
    const students = studentId
      ? dbState.students.filter((student) => student.studentId === studentId && student.status !== 'Inactive')
      : dbState.students.filter((student) =>
          student.status !== 'Inactive' && (
            isAdministrator || isAssignedToStaff(student, user)
          )
        )
    const ids = new Set(students.map((student) => student.studentId))
    return {
      students,
      feedback: (dbState.subjectFeedback || []).filter((item) => ids.has(item.studentId)),
      mentorFeedback: (dbState.feedback || []).filter((item) => ids.has(item.studentId || item.student)),
      fees: [],
      interventions: dbState.interventions.filter((item) => ids.has(item.studentId || item.student)),
      studyProgress: (dbState.studyProgress || []).filter((item) => ids.has(item.studentId)),
      placements: [],
      skillAssessments: (dbState.skillAssessments || []).filter((item) => ids.has(item.studentId)),
      snapshots: (dbState.riskAssessments || []).filter((item) => ids.has(item.studentId))
    }
  }

  const activeFilter = { status: { $ne: 'Inactive' } }
  let studentFilter
  if (studentId) {
    studentFilter = { studentId, ...activeFilter }
  } else if (isAdministrator) {
    studentFilter = activeFilter
  } else {
    const identities = [user?.id, user?._id, user?.email, user?.name].filter(Boolean).map(String)
    if (!identities.length) {
      return { students: [], feedback: [], mentorFeedback: [], fees: [], interventions: [], studyProgress: [], placements: [], skillAssessments: [], snapshots: [] }
    }
    studentFilter = {
      ...activeFilter,
      $or: [
        { mentorId: { $in: identities } },
        { assignedFaculty: { $in: identities.map((identity) => new RegExp(`^${identity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')) } }
      ]
    }
  }
  const students = await Student.find(studentFilter).lean()
  const hasInstitutionalRecords = students.some((student) => !student.isDemoData)
  const eligibleStudents = hasInstitutionalRecords
    ? students.filter((student) => !student.isDemoData)
    : students
  const ids = eligibleStudents.map((student) => student.studentId)
  if (!ids.length) {
    return { students: eligibleStudents, feedback: [], mentorFeedback: [], fees: [], interventions: [], studyProgress: [], placements: [], skillAssessments: [], snapshots: [] }
  }
  const recordFilter = { studentId: { $in: ids } }
  const [feedback, mentorFeedback, fees, interventions, studyProgress, snapshots, attendanceRecords, academicRecords, engagementRecords, lmsRecords, placements, skillAssessments] = await Promise.all([
    SubjectFeedback.find(recordFilter).sort({ createdAt: -1 }).limit(10000).lean(),
    Feedback.find(recordFilter).sort({ createdAt: -1 }).limit(10000).lean(),
    isAdministrator ? FeeRecord.find(recordFilter).limit(10000).lean() : Promise.resolve([]),
    Intervention.find(recordFilter).sort({ createdAt: -1 }).limit(10000).lean(),
    StudyProgress.find(recordFilter).sort({ createdAt: -1 }).limit(10000).lean(),
    RiskAssessment.find(recordFilter).sort({ assessedAt: -1, createdAt: -1 }).limit(10000).lean(),
    Attendance.find(recordFilter).sort({ updatedAt: -1 }).limit(10000).lean(),
    AcademicRecord.find(recordFilter).sort({ semester: -1, updatedAt: -1 }).limit(10000).lean(),
    Engagement.find(recordFilter).sort({ updatedAt: -1 }).limit(10000).lean(),
    LMSActivity.find(recordFilter).sort({ updatedAt: -1 }).limit(10000).lean(),
    Placement.find(recordFilter).sort({ updatedAt: -1 }).limit(10000).lean(),
    SkillAssessment.find(recordFilter).sort({ updatedAt: -1 }).limit(10000).lean()
  ])
    const latestByStudent = (records) => {
      const result = new Map()
      for (const record of records) {
        if (!result.has(record.studentId)) result.set(record.studentId, record)
      }
      return result
    }
    const attendanceByStudent = latestByStudent(attendanceRecords)
    const academicByStudent = latestByStudent(academicRecords)
    const engagementByStudent = latestByStudent(engagementRecords)
    const lmsByStudent = latestByStudent(lmsRecords)
    const placementByStudent = latestByStudent(placements)
    const skillsByStudent = latestByStudent(skillAssessments)
    for (const student of eligibleStudents) {
      const attendance = attendanceByStudent.get(student.studentId)
      const academic = academicByStudent.get(student.studentId)
      const engagement = engagementByStudent.get(student.studentId)
      const lms = lmsByStudent.get(student.studentId)
      const placement = placementByStudent.get(student.studentId)
      const skills = skillsByStudent.get(student.studentId)
      if (student.attendance == null && attendance?.overallAttendance != null) student.attendance = attendance.overallAttendance
      if ((!student.subjectAttendance || !student.subjectAttendance.length) && attendance?.subjectAttendance) student.subjectAttendance = attendance.subjectAttendance
      if (attendance?.monthlyTrend?.length >= 2) {
        const values = attendance.monthlyTrend.map((item) => Number(item.percentage)).filter(Number.isFinite)
        if (values.length >= 2) {
          const difference = values.at(-1) - values[0]
          const direction = difference < -3 ? 'DECLINING' : difference > 3 ? 'IMPROVING' : 'STABLE'
          student.trend = { ...student.trend, attendance: direction }
        }
      }
      if ((!student.subjectScores || !student.subjectScores.length) && academic?.subjectScores) student.subjectScores = academic.subjectScores
      if (student.academicPerformance == null && academic?.internalAssessment != null) {
        student.academicPerformance = academic.internalAssessment
      }
      const studentAcademicHistory = academicRecords.filter((record) => record.studentId === student.studentId)
      if (studentAcademicHistory.length >= 2) {
        const getRecordScore = (record) => {
          const subjectScores = (record.subjectScores || [])
            .map((item) => Number(item.currentScore ?? item.score))
            .filter(Number.isFinite)
          if (subjectScores.length) return subjectScores.reduce((sum, score) => sum + score, 0) / subjectScores.length
          if (record.internalAssessment != null && Number.isFinite(Number(record.internalAssessment))) {
            return Number(record.internalAssessment)
          }
          return record.cgpa != null && Number.isFinite(Number(record.cgpa)) ? Number(record.cgpa) * 10 : null
        }
        const latest = getRecordScore(studentAcademicHistory[0])
        const previous = getRecordScore(studentAcademicHistory[1])
        if (latest !== null && previous !== null) {
          student.trend = {
            ...student.trend,
            academic: latest < previous - 3 ? 'DECLINING' : latest > previous + 3 ? 'IMPROVING' : 'STABLE'
          }
        }
      }
      if (student.academicPerformance == null && academic?.subjectScores?.length) {
        const scores = academic.subjectScores.map((item) => Number(item.currentScore ?? item.score)).filter(Number.isFinite)
        if (scores.length) student.academicPerformance = scores.reduce((sum, score) => sum + score, 0) / scores.length
      }
      if (student.assignmentCompletion == null && lms?.assignmentsCompleted != null) {
        const completed = Number(lms.assignmentsCompleted)
        const missed = Number(lms.assignmentsMissed || 0)
        if (completed + missed > 0) student.assignmentCompletion = completed / (completed + missed) * 100
      }
      if (student.assignmentMissed == null && lms?.assignmentsMissed != null) student.assignmentMissed = lms.assignmentsMissed
      if (student.engagementScore == null && engagement?.engagementScore != null) student.engagementScore = engagement.engagementScore
      if (student.lmsActivity == null && lms?.courseProgress != null) student.lmsActivity = lms.courseProgress
      for (const field of ['aptitudeScore', 'codingScore', 'communicationScore', 'mockInterviewScore', 'resumeScore', 'placementReadiness']) {
        if (student[field] == null && placement?.[field] != null) student[field] = placement[field]
      }
      if (student.placementReadiness == null && placement) {
        const placementScores = [
          placement.aptitudeScore,
          placement.codingScore,
          placement.communicationScore,
          placement.mockInterviewScore,
          placement.resumeScore
        ].map(Number).filter(Number.isFinite)
        if (placementScores.length) student.placementReadiness = placementScores.reduce((sum, score) => sum + score, 0) / placementScores.length
      }
      if (student.skills == null && skills) {
        const skillScores = [...(skills.technical || []), ...(skills.softSkills || [])]
          .map((item) => Number(item.score)).filter(Number.isFinite)
        if (skillScores.length) student.skills = skillScores.reduce((sum, score) => sum + score, 0) / skillScores.length
      }
      if (student.backlogs == null && academic?.backlogs != null) student.backlogs = academic.backlogs
    }
  return { students: eligibleStudents, feedback, mentorFeedback, fees, interventions, studyProgress, placements, skillAssessments, snapshots }
}

function belongsToStudent(record, studentId) {
  return String(record.studentId || record.student || '') === String(studentId)
}

function parseDateInput(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
    ? new Date(`${value}T12:00:00`)
    : new Date(value)
}

function buildAssessments(data) {
  const today = new Date().toISOString().slice(0, 10)
  return data.students.map((student) => {
    const studentId = student.studentId
    return buildRiskIntelligence(student, {
      feedback: [
        ...data.feedback.filter((item) => belongsToStudent(item, studentId)),
        ...data.mentorFeedback.filter((item) => belongsToStudent(item, studentId))
      ],
      interventions: data.interventions.filter((item) => belongsToStudent(item, studentId)),
      studyProgress: data.studyProgress.filter((item) => belongsToStudent(item, studentId)),
      fee: data.fees.find((item) => belongsToStudent(item, studentId)) || null,
      history: data.snapshots.filter((item) =>
        belongsToStudent(item, studentId) &&
        item.riskScore != null &&
        (item.assessedDay ? item.assessedDay < today : new Date(item.assessedAt || item.createdAt) < new Date(`${today}T00:00:00.000Z`))
      )
    })
  })
}

function isAssignedToStaff(student, user) {
  if (!student || !user) return false
  const identities = [user.id, user._id, user.email, user.name].filter(Boolean).map(String)
  const mentorId = String(student.mentorId || '')
  const assignedFaculty = String(student.assignedFaculty || '').toLowerCase()
  return identities.some((identity) => identity === mentorId || identity.toLowerCase() === assignedFaculty)
}

async function canAccessStudent(studentId, user) {
  const student = isDatabaseConfigured()
    ? await Student.findOne({
        studentId,
        ...(user.role === 'Admin' ? {} : { status: { $ne: 'Inactive' } })
      }).select('mentorId assignedFaculty').lean()
    : dbState.students.find((item) => item.studentId === studentId && item.status !== 'Inactive')
  if (user.role === 'Admin') return Boolean(student)
  return ['Mentor', 'Faculty'].includes(user.role) && isAssignedToStaff(student, user)
}

export async function getRiskIntelligence(req, res) {
  const data = await loadRiskData(null, req.user)
  const assessments = buildAssessments(data).sort((left, right) =>
    Number(right.failureProximity.urgent) - Number(left.failureProximity.urgent)
    || right.metrics.subjectWarnings.length - left.metrics.subjectWarnings.length
    || (right.riskScore ?? -1) - (left.riskScore ?? -1)
  )
  const dataSource = !isDatabaseConfigured()
    ? 'synthetic-demo'
    : data.students.length > 0 && data.students.every((student) => student.isDemoData)
      ? 'synthetic-demo'
      : data.students.some((student) => student.isDemoData === undefined)
        ? 'unverified'
        : 'institutional'
  return res.json({
    view: req.user.role.toLowerCase(),
    dataSource,
    persistence: isDatabaseConfigured() ? 'persistent' : 'session-only',
    assessments,
    summary: req.user.role === 'Admin' ? summarizeRiskIntelligence(assessments) : null
  })
}

export async function recordRiskAssessment(req, res) {
  const requestedStudentId = String(req.params.studentId || '').trim().toUpperCase()
  if (!requestedStudentId) return res.status(400).json({ message: 'A student ID is required.' })
  if (!await canAccessStudent(requestedStudentId, req.user)) {
    return res.status(404).json({ message: 'Student not found.' })
  }

  const data = await loadRiskData(requestedStudentId, req.user)
  if (!data.students.length) return res.status(404).json({ message: 'Student not found.' })
  const assessment = buildAssessments(data)[0]
  if (assessment.riskScore === null) {
    return res.status(422).json({ message: 'There is not enough current student data to calculate a risk score.' })
  }

  const now = new Date()
  const assessedDay = now.toISOString().slice(0, 10)
  const snapshot = {
    studentId: requestedStudentId,
    assessedDay,
    assessedAt: now,
    riskScore: assessment.riskScore,
    riskLevel: assessment.riskLevel,
    categoryRisks: assessment.categories,
    factors: assessment.contributors,
    reasons: assessment.reasons,
    dataCoverage: assessment.dataCoverage,
    assessedBy: req.user.email
  }
  if (isDatabaseConfigured()) {
    await RiskAssessment.findOneAndUpdate(
      { studentId: requestedStudentId, assessedDay },
      { $set: snapshot },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    )
  } else {
    dbState.riskAssessments ||= []
    const index = dbState.riskAssessments.findIndex((item) =>
      item.studentId === requestedStudentId && item.assessedDay === assessedDay
    )
    if (index >= 0) dbState.riskAssessments[index] = { ...dbState.riskAssessments[index], ...snapshot }
    else dbState.riskAssessments.push(snapshot)
  }
  return res.status(201).json({ assessment: snapshot })
}

export async function createRiskIntervention(req, res) {
  const studentId = String(req.params.studentId || '').trim().toUpperCase()
  const { riskType, priority, recommendation, dueDate, successIndicator } = req.body || {}
  if (!studentId || !await canAccessStudent(studentId, req.user)) {
    return res.status(404).json({ message: 'Student not found.' })
  }
  if (typeof riskType !== 'string' || !riskType.trim() || riskType.length > 40) {
    return res.status(400).json({ message: 'Choose a valid intervention category.' })
  }
  if (!['academic', 'assignments', 'attendance', 'learning', 'engagement', 'administrative', 'placement', 'general'].includes(riskType.trim().toLowerCase())) {
    return res.status(400).json({ message: 'Choose a supported intervention category.' })
  }
  if (!['LOW', 'MEDIUM', 'HIGH'].includes(priority)) {
    return res.status(400).json({ message: 'Choose a valid intervention priority.' })
  }
  if (typeof recommendation !== 'string' || !recommendation.trim() || recommendation.length > 500) {
    return res.status(400).json({ message: 'An action of 1 to 500 characters is required.' })
  }
  if (typeof successIndicator !== 'string' || !successIndicator.trim() || successIndicator.length > 300) {
    return res.status(400).json({ message: 'A measurable success indicator of 1 to 300 characters is required.' })
  }
  if (req.body.assignedFaculty !== undefined && (
    typeof req.body.assignedFaculty !== 'string'
    || !req.body.assignedFaculty.trim()
    || req.body.assignedFaculty.length > 120
  )) {
    return res.status(400).json({ message: 'assignedFaculty must be a name or email of 1 to 120 characters.' })
  }
  const targetDate = parseDateInput(dueDate)
  if (!dueDate || Number.isNaN(targetDate.getTime()) || targetDate < new Date(new Date().setHours(0, 0, 0, 0))) {
    return res.status(400).json({ message: 'Choose a valid target date that is today or later.' })
  }

  const data = await loadRiskData(studentId, req.user)
  const assessment = buildAssessments(data)[0]
  const assignedFaculty = req.user.role === 'Admin'
    ? String(req.body.assignedFaculty || req.user.name || req.user.email).trim().slice(0, 120)
    : String(req.user.name || req.user.email).slice(0, 120)
  const intervention = {
    studentId,
    studentName: assessment?.student.name || '',
    riskType: riskType.trim().toLowerCase(),
    priority,
    recommendation: recommendation.trim(),
    assignedFaculty,
    createdDate: new Date(),
    dueDate: targetDate,
    followUpDate: targetDate,
    successIndicator: successIndicator.trim(),
    status: 'Open',
    outcomeAssessment: 'Not Yet Reviewed',
    riskBeforeIntervention: assessment?.riskScore ?? null
  }
  if (isDatabaseConfigured()) {
    const record = await Intervention.create(intervention)
    return res.status(201).json({ intervention: { ...record.toObject(), id: record._id.toString() } })
  }
  dbState.interventions.unshift({ ...intervention, student: studentId, id: `int-${Date.now()}` })
  return res.status(201).json({ intervention: dbState.interventions[0] })
}

export async function updateRiskIntervention(req, res) {
  const { id } = req.params
  const allowedFields = ['status', 'actionTaken', 'studentResponse', 'followUpDate', 'outcomeRiskScore', 'outcome', 'outcomeAssessment']
  const update = {}
  for (const field of allowedFields) {
    if (req.body?.[field] !== undefined) update[field] = req.body[field]
  }
  if (!Object.keys(update).length) return res.status(400).json({ message: 'Provide at least one intervention update.' })
  if (update.status !== undefined && !['Open', 'In Progress', 'Completed', 'Escalated'].includes(update.status)) {
    return res.status(400).json({ message: 'Choose a valid intervention status.' })
  }
  if (update.outcomeAssessment !== undefined && !['Improved', 'No Change', 'Needs More Support', 'Not Yet Reviewed'].includes(update.outcomeAssessment)) {
    return res.status(400).json({ message: 'Choose a valid outcome assessment.' })
  }
  for (const field of ['actionTaken', 'studentResponse', 'outcome']) {
    if (update[field] !== undefined && (typeof update[field] !== 'string' || update[field].length > 1000)) {
      return res.status(400).json({ message: `${field} must be 1,000 characters or fewer.` })
    }
  }
  if (update.outcomeRiskScore !== undefined) {
    update.outcomeRiskScore = Number(update.outcomeRiskScore)
    if (!Number.isFinite(update.outcomeRiskScore) || update.outcomeRiskScore < 0 || update.outcomeRiskScore > 100) {
      return res.status(400).json({ message: 'outcomeRiskScore must be a number from 0 to 100.' })
    }
  }
  if (update.followUpDate !== undefined) {
    const followUpDate = parseDateInput(update.followUpDate)
    if (Number.isNaN(followUpDate.getTime())) return res.status(400).json({ message: 'Choose a valid follow-up date.' })
    update.followUpDate = followUpDate
  }
  const followUpFields = ['status', 'actionTaken', 'studentResponse', 'followUpDate', 'outcomeRiskScore', 'outcome', 'outcomeAssessment']
  if (followUpFields.some((field) => update[field] !== undefined)) {
    update.lastFollowUpAt = new Date()
    update.followedUpBy = String(req.user.email || req.user.id || req.user.name || '').slice(0, 160)
  }
  if (update.outcomeAssessment && update.outcomeAssessment !== 'Not Yet Reviewed') {
    update.outcomeReviewedAt = new Date()
    update.outcomeReviewedBy = String(req.user.email || req.user.id || req.user.name || '').slice(0, 160)
  }

  if (isDatabaseConfigured()) {
    if (!/^[a-f\d]{24}$/i.test(id)) return res.status(404).json({ message: 'Intervention not found.' })
    const existing = await Intervention.findById(id).lean()
    if (!existing || !await canAccessStudent(existing.studentId, req.user)) {
      return res.status(404).json({ message: 'Intervention not found.' })
    }
    if (update.outcomeAssessment && update.outcomeAssessment !== 'Not Yet Reviewed'
      && (update.outcomeRiskScore === undefined || existing.riskBeforeIntervention == null)) {
      return res.status(400).json({ message: 'A before-and-after support indicator is required to review an outcome.' })
    }
    const updated = await Intervention.findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true }).lean()
    return res.json({ intervention: { ...updated, id: updated._id.toString() } })
  }
  const existing = dbState.interventions.find((item) => String(item.id || item._id) === id)
  if (!existing || !await canAccessStudent(String(existing.studentId || existing.student), req.user)) {
    return res.status(404).json({ message: 'Intervention not found.' })
  }
  if (update.outcomeAssessment && update.outcomeAssessment !== 'Not Yet Reviewed'
    && (update.outcomeRiskScore === undefined || existing.riskBeforeIntervention == null)) {
    return res.status(400).json({ message: 'A before-and-after support indicator is required to review an outcome.' })
  }
  Object.assign(existing, update)
  return res.json({ intervention: existing })
}
