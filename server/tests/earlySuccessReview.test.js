import assert from 'node:assert/strict'
import test from 'node:test'
import { reviewEarlySuccessNotification } from '../controllers/earlySuccessController.js'
import { dbState } from '../services/demoDataService.js'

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

test('faculty can confirm an alert for an assigned student with a review audit trail', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const student = dbState.students[0]
  const originalMentorId = student.mentorId
  const notifications = dbState.earlySuccessNotifications || []
  const previousNotifications = [...notifications]
  const mentor = { id: 'review-mentor', email: 'review@example.edu', role: 'Mentor', name: 'Review Mentor' }
  student.mentorId = mentor.id
  dbState.earlySuccessNotifications = [{
    id: 'review-confirmed',
    studentId: student.studentId,
    reviewStatus: 'Pending'
  }]
  process.env.MONGODB_URI = '<test-placeholder>'

  try {
    const response = responseRecorder()
    await reviewEarlySuccessNotification({
      user: mentor,
      params: { notificationId: 'review-confirmed' },
      body: { studentId: student.studentId, reviewStatus: 'Confirmed', reviewNote: 'Confirmed with the instructor.' }
    }, response)

    assert.equal(response.statusCode, 200)
    assert.equal(response.body.notification.reviewStatus, 'Confirmed')
    assert.equal(response.body.notification.reviewNote, 'Confirmed with the instructor.')
    assert.equal(response.body.notification.reviewedBy, mentor.email)
    assert.ok(response.body.notification.reviewedAt instanceof Date)
  } finally {
    if (originalMentorId === undefined) delete student.mentorId
    else student.mentorId = originalMentorId
    dbState.earlySuccessNotifications = previousNotifications
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})

test('correction and dismissal require an explanation', async () => {
  const response = responseRecorder()
  await reviewEarlySuccessNotification({
    user: { id: 'admin', role: 'Admin', email: 'admin@example.edu' },
    params: { notificationId: 'does-not-matter' },
    body: { studentId: 'STU1000', reviewStatus: 'Dismissed', reviewNote: '  ' }
  }, response)
  assert.equal(response.statusCode, 400)
  assert.match(response.body.message, /explaining the correction or dismissal/)
})

test('faculty cannot review alerts belonging to an unassigned student', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = '<test-placeholder>'
  try {
    const response = responseRecorder()
    await reviewEarlySuccessNotification({
      user: { id: 'unassigned-mentor', role: 'Faculty', email: 'faculty@example.edu' },
      params: { notificationId: 'unassigned-alert' },
      body: { studentId: dbState.students[1].studentId, reviewStatus: 'Dismissed', reviewNote: 'Verified incorrect.' }
    }, response)
    assert.equal(response.statusCode, 404)
  } finally {
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})

test('review input rejects unsupported decisions and oversized notes', async () => {
  const invalidDecision = responseRecorder()
  await reviewEarlySuccessNotification({
    user: { role: 'Admin' },
    params: { notificationId: 'alert' },
    body: { studentId: 'STU1000', reviewStatus: 'Ignore' }
  }, invalidDecision)
  assert.equal(invalidDecision.statusCode, 400)

  const longNote = responseRecorder()
  await reviewEarlySuccessNotification({
    user: { role: 'Admin' },
    params: { notificationId: 'alert' },
    body: { studentId: 'STU1000', reviewStatus: 'Confirmed', reviewNote: 'a'.repeat(501) }
  }, longNote)
  assert.equal(longNote.statusCode, 400)
})
