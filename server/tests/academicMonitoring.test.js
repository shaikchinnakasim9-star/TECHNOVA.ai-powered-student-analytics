import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createAssessment,
  createAcademicSubject,
  getAcademicRiskAlerts,
  recordAttendance,
  reviewAssessmentActionPlan,
  updateAssessment
} from '../controllers/academicController.js'
import { dbState } from '../services/demoDataService.js'
import { actionPlanForAssessment, assessmentRisk } from '../services/academicRiskService.js'

function responseRecorder() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this }
  }
}

test('assessment risk uses percentages, strict thresholds, and configurable cutoffs', () => {
  assert.equal(assessmentRisk(59), 'At Risk')
  assert.equal(assessmentRisk(60), 'Needs Improvement')
  assert.equal(assessmentRisk(42 / 50 * 100), 'Good')
  assert.equal(assessmentRisk(60, 61), 'At Risk')
  assert.equal(assessmentRisk(79.99), 'Needs Improvement')
  assert.throws(() => assessmentRisk(101), RangeError)
  assert.equal(actionPlanForAssessment('DBMS').length, 5)
})

test('marks create alerts below 60, preserve assessment history, and resolve recovered risk', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const snapshots = {
    assessments: [...dbState.academicAssessments],
    alerts: [...dbState.academicRiskAlerts],
    notifications: [...dbState.notifications],
    settings: { ...dbState.academicSettings }
  }
  process.env.MONGODB_URI = '<test-placeholder>'

  try {
    const create = async (obtainedMarks, maxMarks, assessmentName) => {
      const res = responseRecorder()
      await createAssessment({
        user: { id: 'admin-test', role: 'Admin' },
        body: {
          studentId: 'STU1000',
          subject: 'DBMS',
          assessmentName,
          obtainedMarks,
          maxMarks,
          assessmentDate: '2026-10-24',
          feedback: 'Review normalization.'
        }
      }, res)
      return res
    }

    const below = await create(59, 100, 'Test 59')
    assert.equal(below.statusCode, 201)
    assert.equal(below.body.percentage, 59)
    assert.equal(below.body.riskStatus, 'At Risk')
    assert.ok(dbState.academicRiskAlerts.some((alert) => alert.assessmentId === below.body.id))
    assert.ok(dbState.notifications.some((notification) => notification.title === 'Academic Risk Alert – DBMS'))

    const studentAlerts = responseRecorder()
    await getAcademicRiskAlerts({
      user: { id: 'student-test', role: 'Student', studentId: 'STU1000' },
      query: { studentId: 'STU1001' }
    }, studentAlerts)
    assert.ok(studentAlerts.body.alerts.some((alert) => alert.assessmentId === below.body.id))
    assert.ok(studentAlerts.body.alerts.every((alert) => alert.studentId === 'STU1000'))

    const reviewedPlan = responseRecorder()
    await reviewAssessmentActionPlan({
      params: { id: below.body.id },
      user: { id: 'admin-test', role: 'Admin' },
      body: { actionPlan: ['Review DBMS normalization.', 'Meet with your faculty mentor.'] }
    }, reviewedPlan)
    assert.equal(reviewedPlan.statusCode, 200)
    assert.equal(reviewedPlan.body.actionPlanReviewed, true)
    assert.deepEqual(reviewedPlan.body.actionPlan, ['Review DBMS normalization.', 'Meet with your faculty mentor.'])

    const exactThreshold = await create(60, 100, 'Test 60')
    assert.equal(exactThreshold.statusCode, 201)
    assert.equal(exactThreshold.body.riskStatus, 'Needs Improvement')
    assert.equal(dbState.academicRiskAlerts.length, snapshots.alerts.length + 1)

    const scaledMarks = await create(42, 50, 'Test 42 of 50')
    assert.equal(scaledMarks.statusCode, 201)
    assert.equal(scaledMarks.body.percentage, 84)
    assert.equal(scaledMarks.body.riskStatus, 'Good')
    assert.equal(dbState.academicRiskAlerts.length, snapshots.alerts.length + 1)

    const precise = await create(5999.6, 10000, 'Precision boundary')
    assert.equal(precise.body.percentage, 59.996)
    assert.equal(precise.body.riskStatus, 'At Risk')
    assert.equal(dbState.academicRiskAlerts.length, snapshots.alerts.length + 2)

    const updateResponse = responseRecorder()
    await updateAssessment({
      params: { id: below.body.id },
      user: { id: 'admin-test', role: 'Admin' },
      body: { obtainedMarks: 60, maxMarks: 100, feedback: 'Improved.' }
    }, updateResponse)
    assert.equal(updateResponse.statusCode, 200)
    assert.equal(updateResponse.body.percentage, 60)
    assert.equal(updateResponse.body.history.length, 1)
    assert.equal(dbState.academicRiskAlerts.find((alert) => alert.assessmentId === below.body.id).status, 'Resolved')

    for (const [obtainedMarks, maxMarks] of [[-1, 100], [101, 100], [1, 0]]) {
      const invalid = await create(obtainedMarks, maxMarks, `Invalid ${obtainedMarks}/${maxMarks}`)
      assert.equal(invalid.statusCode, 400)
    }

    const unauthorized = responseRecorder()
    await createAssessment({
      user: { id: 'student-test', role: 'Student', studentId: 'STU1000' },
      body: {
        studentId: 'STU1000', subject: 'DBMS', assessmentName: 'Unauthorized',
        obtainedMarks: 30, maxMarks: 100, assessmentDate: '2026-10-24'
      }
    }, unauthorized)
    assert.equal(unauthorized.statusCode, 403)
  } finally {
    dbState.academicAssessments.splice(0, dbState.academicAssessments.length, ...snapshots.assessments)
    dbState.academicRiskAlerts.splice(0, dbState.academicRiskAlerts.length, ...snapshots.alerts)
    dbState.notifications.splice(0, dbState.notifications.length, ...snapshots.notifications)
    Object.assign(dbState.academicSettings, snapshots.settings)
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})

test('attendance rejects duplicate student, subject, date, and period records', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const previousAttendance = [...dbState.academicAttendance]
  process.env.MONGODB_URI = '<test-placeholder>'

  try {
    const student = dbState.students.find((item) => item.studentId === 'STU1000')
    const body = {
      subject: 'Attendance duplicate test',
      date: '2026-10-24',
      className: `${student.department} - Year ${student.year}`,
      period: 1,
      records: [{ studentId: student.studentId, status: 'Present' }]
    }
    const first = responseRecorder()
    await recordAttendance({ user: { id: 'admin-test', role: 'Admin' }, body }, first)
    assert.equal(first.statusCode, 201)

    const duplicate = responseRecorder()
    await recordAttendance({ user: { id: 'admin-test', role: 'Admin' }, body }, duplicate)
    assert.equal(duplicate.statusCode, 409)
  } finally {
    dbState.academicAttendance.splice(0, dbState.academicAttendance.length, ...previousAttendance)
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})

test('faculty can write only to students enrolled in their authorized subject class', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const snapshots = {
    subjects: [...dbState.academicSubjects],
    assessments: [...dbState.academicAssessments],
    alerts: [...dbState.academicRiskAlerts],
    notifications: [...dbState.notifications]
  }
  process.env.MONGODB_URI = '<test-placeholder>'

  try {
    const enrolled = dbState.students.find((item) => item.studentId === 'STU1000')
    const unauthorized = dbState.students.find((item) => item.studentId !== enrolled.studentId
      && (item.department !== enrolled.department || Number(item.year) !== Number(enrolled.year)))
    assert.ok(unauthorized)
    const subject = responseRecorder()
    await createAcademicSubject({
      user: { id: 'admin-test', role: 'Admin' },
      body: {
        name: 'Authorized course test',
        department: enrolled.department,
        year: enrolled.year,
        className: `${enrolled.department} - Year ${enrolled.year}`,
        studentIds: [enrolled.studentId],
        facultyIds: ['u2']
      }
    }, subject)
    assert.equal(subject.statusCode, 201)

    const authorizedMarks = responseRecorder()
    await createAssessment({
      user: { id: 'u2', email: 'faculty@campuspulse.ai', role: 'Mentor' },
      body: {
        studentId: enrolled.studentId, subject: 'Authorized course test', assessmentName: 'Faculty entry',
        obtainedMarks: 70, maxMarks: 100, assessmentDate: '2026-10-24'
      }
    }, authorizedMarks)
    assert.equal(authorizedMarks.statusCode, 201)

    const blockedMarks = responseRecorder()
    await createAssessment({
      user: { id: 'u2', email: 'faculty@campuspulse.ai', role: 'Mentor' },
      body: {
        studentId: unauthorized.studentId, subject: 'Authorized course test', assessmentName: 'Blocked entry',
        obtainedMarks: 70, maxMarks: 100, assessmentDate: '2026-10-24'
      }
    }, blockedMarks)
    assert.equal(blockedMarks.statusCode, 403)
  } finally {
    dbState.academicSubjects.splice(0, dbState.academicSubjects.length, ...snapshots.subjects)
    dbState.academicAssessments.splice(0, dbState.academicAssessments.length, ...snapshots.assessments)
    dbState.academicRiskAlerts.splice(0, dbState.academicRiskAlerts.length, ...snapshots.alerts)
    dbState.notifications.splice(0, dbState.notifications.length, ...snapshots.notifications)
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})
