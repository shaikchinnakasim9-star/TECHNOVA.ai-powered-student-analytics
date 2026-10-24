import assert from 'node:assert/strict'
import test from 'node:test'
import { getEarlySuccess, markEarlySuccessNotificationRead } from '../controllers/earlySuccessController.js'
import { createSubjectFeedback, getStudentFeedbackSubjects, getSubjectFeedback, requestDepartmentFeedback } from '../controllers/feedbackController.js'
import { createMentorRecord, getMentorStudents } from '../controllers/roleManagementController.js'
import { getStudentById } from '../controllers/studentController.js'
import { dbState, users } from '../services/demoDataService.js'

function responseRecorder() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    }
  }
}

test('mentors can view assigned profiles and alerts but cannot access unassigned students', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const student = dbState.students[0]
  const originalAssignment = {
    mentorId: student.mentorId,
    assignedFaculty: student.assignedFaculty,
    phone: student.phone,
    department: student.department,
    subjectScores: student.subjectScores
  }
  const unassignedStudent = dbState.students[1]
  const originalUnassignedDepartment = unassignedStudent.department
  const previousUsers = [...users]
  const previousChecks = [...(dbState.earlySuccessChecks || [])]
  const previousNotifications = [...(dbState.earlySuccessNotifications || [])]
  const previousCampusNotifications = [...dbState.notifications]
  const previousMentorRecords = [...dbState.mentorRecords]
  const previousFeedback = [...(dbState.subjectFeedback || [])]
  const mentor = { id: 'mentor-access-test', email: 'mentor-access-test@example.edu', role: 'Mentor', name: 'Test Mentor' }
  process.env.MONGODB_URI = '<test-placeholder>'
  users.push(mentor)
  student.mentorId = mentor.id
  student.phone = '+1 555 0100'
  student.department = 'AIML'
  student.subjectScores = [{ subject: 'Machine Learning' }]
  unassignedStudent.department = 'AIML'
  dbState.subjectFeedback = [
    { id: 'assigned-feedback', studentId: student.studentId, subject: 'Math', understanding: 2 },
    { id: 'unassigned-feedback', studentId: dbState.students[1].studentId, subject: 'Physics', understanding: 1 }
  ]

  try {
    const assignedProfileResponse = responseRecorder()
    await getStudentById({ user: mentor, params: { id: student.studentId } }, assignedProfileResponse)
    assert.equal(assignedProfileResponse.statusCode, 200)
    assert.equal(assignedProfileResponse.body.studentId, student.studentId)
    assert.equal(assignedProfileResponse.body.phone, student.phone)

    const assignedStudentsResponse = responseRecorder()
    await getMentorStudents({ user: mentor }, assignedStudentsResponse)
    assert.deepEqual(assignedStudentsResponse.body.map((item) => item.studentId), [student.studentId])
    assert.equal(assignedStudentsResponse.body[0].attendance, student.attendance)
    assert.ok(['LOW', 'MEDIUM', 'HIGH'].includes(assignedStudentsResponse.body[0].riskLevel))

    const feedbackResponse = responseRecorder()
    await getSubjectFeedback({ user: mentor }, feedbackResponse)
    assert.deepEqual(feedbackResponse.body.data.map((item) => item.id), ['assigned-feedback'])

    const requestResponse = responseRecorder()
    await requestDepartmentFeedback({ user: mentor, body: { department: 'AIML' } }, requestResponse)
    assert.equal(requestResponse.statusCode, 201)
    assert.equal(requestResponse.body.recipientCount, 1)
    assert.ok(dbState.notifications.some((notification) =>
      notification.studentId === student.studentId && notification.type === 'feedback-request'))
    assert.ok(!dbState.notifications.some((notification) =>
      notification.studentId === unassignedStudent.studentId && notification.type === 'feedback-request'))

    const studentAccount = users.find((user) => user.role === 'Student' && user.studentId === student.studentId)
    const subjectsResponse = responseRecorder()
    await getStudentFeedbackSubjects({ user: studentAccount }, subjectsResponse)
    assert.deepEqual(subjectsResponse.body.data, ['Machine Learning'])
    const invalidFeedbackResponse = responseRecorder()
    await createSubjectFeedback({
      user: studentAccount,
      body: { subject: 'CSE-only subject', understanding: 3, notes: '' }
    }, invalidFeedbackResponse)
    assert.equal(invalidFeedbackResponse.statusCode, 400)

    const alertResponse = responseRecorder()
    await createMentorRecord({
      user: mentor,
      params: { studentId: student.studentId },
      body: {
        type: 'Alert',
        title: 'Attendance check-in',
        message: 'Your attendance has dropped. Please contact me so we can agree on supportive next steps.'
      }
    }, alertResponse)
    assert.equal(alertResponse.statusCode, 201)
    const alertNotification = dbState.notifications.find((notification) =>
      notification.recipientId === studentAccount.id && notification.title === 'New mentor alert')
    assert.ok(alertNotification)
    assert.match(alertNotification.message, /attendance has dropped/)

    const unassignedProfileResponse = responseRecorder()
    await getStudentById({ user: mentor, params: { id: dbState.students[1].studentId } }, unassignedProfileResponse)
    assert.equal(unassignedProfileResponse.statusCode, 404)

    const assignedAlertResponse = responseRecorder()
    await getEarlySuccess({ user: mentor, query: { studentId: student.studentId } }, assignedAlertResponse)
    assert.equal(assignedAlertResponse.statusCode, 200)
    assert.equal(assignedAlertResponse.body.assessment.student.studentId, student.studentId)

    dbState.earlySuccessNotifications.push({
      id: 'assigned-alert-read',
      studentId: student.studentId,
      status: 'Unread'
    })
    const markAssignedAlertResponse = responseRecorder()
    await markEarlySuccessNotificationRead({
      user: mentor,
      params: { notificationId: 'assigned-alert-read' },
      body: { studentId: student.studentId }
    }, markAssignedAlertResponse)
    assert.equal(markAssignedAlertResponse.statusCode, 200)
    assert.equal(markAssignedAlertResponse.body.notification.status, 'Read')

    const unassignedAlertResponse = responseRecorder()
    await getEarlySuccess({ user: mentor, query: { studentId: dbState.students[1].studentId } }, unassignedAlertResponse)
    assert.equal(unassignedAlertResponse.statusCode, 404)

    dbState.earlySuccessNotifications.push({
      id: 'unassigned-alert-read',
      studentId: dbState.students[1].studentId,
      status: 'Unread'
    })
    const markUnassignedAlertResponse = responseRecorder()
    await markEarlySuccessNotificationRead({
      user: mentor,
      params: { notificationId: 'unassigned-alert-read' },
      body: { studentId: dbState.students[1].studentId }
    }, markUnassignedAlertResponse)
    assert.equal(markUnassignedAlertResponse.statusCode, 404)
  } finally {
    if (originalAssignment.mentorId === undefined) delete student.mentorId
    else student.mentorId = originalAssignment.mentorId
    if (originalAssignment.assignedFaculty === undefined) delete student.assignedFaculty
    else student.assignedFaculty = originalAssignment.assignedFaculty
    if (originalAssignment.phone === undefined) delete student.phone
    else student.phone = originalAssignment.phone
    if (originalAssignment.department === undefined) delete student.department
    else student.department = originalAssignment.department
    if (originalAssignment.subjectScores === undefined) delete student.subjectScores
    else student.subjectScores = originalAssignment.subjectScores
    if (originalUnassignedDepartment === undefined) delete unassignedStudent.department
    else unassignedStudent.department = originalUnassignedDepartment
    users.splice(0, users.length, ...previousUsers)
    dbState.earlySuccessChecks = previousChecks
    dbState.earlySuccessNotifications = previousNotifications
    dbState.subjectFeedback = previousFeedback
    dbState.notifications.splice(0, dbState.notifications.length, ...previousCampusNotifications)
    dbState.mentorRecords.splice(0, dbState.mentorRecords.length, ...previousMentorRecords)
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})
