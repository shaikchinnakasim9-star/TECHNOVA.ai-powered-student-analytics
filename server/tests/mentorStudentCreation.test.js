import assert from 'node:assert/strict'
import test from 'node:test'
import { createStudent, getMentorStudents } from '../controllers/roleManagementController.js'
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

test('mentor-created students are assigned to that mentor and their profiles are accessible', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const previousStudents = [...dbState.students]
  const previousUsers = [...users]
  const mentor = {
    id: 'mentor-create-student-test',
    name: 'Test Mentor',
    email: 'mentor-create-student-test@example.edu',
    role: 'Mentor',
    department: 'CSE',
    status: 'Active'
  }
  const otherMentor = {
    id: 'other-mentor-create-student-test',
    name: 'Other Mentor',
    email: 'other-mentor-create-student-test@example.edu',
    role: 'Mentor',
    department: 'ECE',
    status: 'Active'
  }
  const studentId = `NEW${Date.now()}`
  process.env.MONGODB_URI = '<test-placeholder>'
  users.push(mentor, otherMentor)

  try {
    const createResponse = responseRecorder()
    await createStudent({
      user: mentor,
      body: {
        name: 'New Mentor Student',
        studentId,
        email: `${studentId.toLowerCase()}@example.edu`,
        phone: '+1 555 0101',
        year: 2,
        mentorId: otherMentor.id
      }
    }, createResponse)

    assert.equal(createResponse.statusCode, 201)
    assert.equal(createResponse.body.student.mentorId, mentor.id)
    assert.equal(createResponse.body.student.assignedFaculty, mentor.name)
    assert.equal(createResponse.body.student.department, mentor.department)
    assert.ok(createResponse.body.temporaryPassword)

    const rosterResponse = responseRecorder()
    await getMentorStudents({ user: mentor }, rosterResponse)
    assert.ok(rosterResponse.body.some((student) => student.studentId === studentId))

    const profileResponse = responseRecorder()
    await getStudentById({ user: mentor, params: { id: studentId } }, profileResponse)
    assert.equal(profileResponse.statusCode, 200)
    assert.equal(profileResponse.body.studentId, studentId)
    assert.equal(profileResponse.body.phone, '+1 555 0101')
  } finally {
    dbState.students.splice(0, dbState.students.length, ...previousStudents)
    users.splice(0, users.length, ...previousUsers)
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})
