import assert from 'node:assert/strict'
import test from 'node:test'
import { postChatMessage } from '../controllers/chatController.js'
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

test('mentor chat only reveals assigned student progress', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const student = dbState.students[0]
  const originalMentorId = student.mentorId
  const mentor = { id: 'chat-mentor-test', role: 'Mentor', email: 'chat-mentor@example.edu', name: 'Chat Mentor' }
  student.mentorId = mentor.id
  delete process.env.MONGODB_URI

  try {
    const assignedResponse = responseRecorder()
    await postChatMessage({ user: mentor, body: { message: `Show progress for ${student.studentId}` } }, assignedResponse)
    assert.match(assignedResponse.body.reply, new RegExp(student.studentId))

    const unassignedResponse = responseRecorder()
    await postChatMessage({ user: mentor, body: { message: `Show progress for ${dbState.students[1].studentId}` } }, unassignedResponse)
    assert.match(unassignedResponse.body.reply, /only help with progress for students assigned to you/i)
  } finally {
    if (originalMentorId === undefined) delete student.mentorId
    else student.mentorId = originalMentorId
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})

test('non-admin chat does not expose platform-wide analytics', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  delete process.env.MONGODB_URI

  try {
    const response = responseRecorder()
    await postChatMessage({ user: { id: 'teacher-test', role: 'Teacher' }, body: { message: 'Show the overall dashboard summary' } }, response)
    assert.doesNotMatch(response.body.reply, /currently tracks \d+ students/i)
  } finally {
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})