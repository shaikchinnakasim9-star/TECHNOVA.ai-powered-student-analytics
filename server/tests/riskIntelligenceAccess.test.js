import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createRiskIntervention,
  getRiskIntelligence,
  updateRiskIntervention
} from '../controllers/riskIntelligenceController.js'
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

test('predictive dashboard is scoped to assigned active students and tracks intervention outcomes', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  const assigned = dbState.students[0]
  const originalAssignment = { mentorId: assigned.mentorId, assignedFaculty: assigned.assignedFaculty }
  const previousInterventions = [...dbState.interventions]
  const previousSnapshots = [...dbState.riskAssessments]
  const faculty = { id: 'predictive-test-faculty', email: 'predictive-test@example.edu', role: 'Mentor', name: 'Test Faculty' }
  process.env.MONGODB_URI = '<test-placeholder>'
  assigned.mentorId = undefined
  assigned.assignedFaculty = faculty.email

  try {
    const listResponse = responseRecorder()
    await getRiskIntelligence({ user: faculty }, listResponse)
    assert.equal(listResponse.body.view, 'mentor')
    assert.equal(listResponse.body.dataSource, 'synthetic-demo')
    assert.deepEqual(listResponse.body.assessments.map((item) => item.student.studentId), [assigned.studentId])

    const createResponse = responseRecorder()
    await createRiskIntervention({
      user: faculty,
      params: { studentId: assigned.studentId },
      body: {
        riskType: 'academic',
        priority: 'MEDIUM',
        recommendation: 'Schedule a focused revision check-in.',
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        successIndicator: 'Complete a topic revision and short practice test.'
      }
    }, createResponse)
    assert.equal(createResponse.statusCode, 201)
    assert.equal(createResponse.body.intervention.assignedFaculty, faculty.name)
    assert.ok(createResponse.body.intervention.riskBeforeIntervention != null)

    const interventionId = createResponse.body.intervention.id
    const updateResponse = responseRecorder()
    await updateRiskIntervention({
      user: faculty,
      params: { id: interventionId },
      body: {
        status: 'Completed',
        outcomeRiskScore: createResponse.body.intervention.riskBeforeIntervention - 5,
        outcomeAssessment: 'Improved'
      }
    }, updateResponse)
    assert.equal(updateResponse.statusCode, 200)
    assert.equal(updateResponse.body.intervention.outcomeAssessment, 'Improved')
    assert.equal(updateResponse.body.intervention.followedUpBy, faculty.email)
    assert.equal(updateResponse.body.intervention.outcomeReviewedBy, faculty.email)

    const unauthorizedResponse = responseRecorder()
    await createRiskIntervention({
      user: faculty,
      params: { studentId: dbState.students[1].studentId },
      body: {
        riskType: 'academic',
        priority: 'MEDIUM',
        recommendation: 'Not authorized.',
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        successIndicator: 'Not authorized.'
      }
    }, unauthorizedResponse)
    assert.equal(unauthorizedResponse.statusCode, 404)

    const invalidCategoryResponse = responseRecorder()
    await createRiskIntervention({
      user: faculty,
      params: { studentId: assigned.studentId },
      body: {
        riskType: 'unapproved-category',
        priority: 'MEDIUM',
        recommendation: 'Invalid category.',
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        successIndicator: 'This request should be rejected.'
      }
    }, invalidCategoryResponse)
    assert.equal(invalidCategoryResponse.statusCode, 400)

    const unauthorizedIntervention = {
      id: 'predictive-unassigned-intervention',
      student: dbState.students[1].studentId,
      status: 'Open'
    }
    dbState.interventions.unshift(unauthorizedIntervention)
    const unauthorizedUpdateResponse = responseRecorder()
    await updateRiskIntervention({
      user: faculty,
      params: { id: unauthorizedIntervention.id },
      body: { status: 'Completed' }
    }, unauthorizedUpdateResponse)
    assert.equal(unauthorizedUpdateResponse.statusCode, 404)
  } finally {
    assigned.mentorId = originalAssignment.mentorId
    assigned.assignedFaculty = originalAssignment.assignedFaculty
    dbState.interventions.splice(0, dbState.interventions.length, ...previousInterventions)
    dbState.riskAssessments.splice(0, dbState.riskAssessments.length, ...previousSnapshots)
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})

test('outcome review requires before-and-after indicator evidence', async () => {
  const previousMongoUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = '<test-placeholder>'
  const student = dbState.students[0]
  const originalAssignment = student.assignedFaculty
  const previousInterventions = [...dbState.interventions]
  const faculty = { id: 'outcome-test', email: 'outcome-test@example.edu', role: 'Faculty', name: 'Test Faculty' }
  student.assignedFaculty = faculty.email
  const intervention = {
    id: 'predictive-outcome-test',
    student: student.studentId,
    status: 'Completed',
    riskBeforeIntervention: null,
    outcomeAssessment: 'Not Yet Reviewed'
  }
  dbState.interventions.unshift(intervention)

  try {
    const response = responseRecorder()
    await updateRiskIntervention({
      user: faculty,
      params: { id: intervention.id },
      body: { outcomeAssessment: 'Improved', outcomeRiskScore: 20 }
    }, response)
    assert.equal(response.statusCode, 400)
  } finally {
    student.assignedFaculty = originalAssignment
    dbState.interventions.splice(0, dbState.interventions.length, ...previousInterventions)
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = previousMongoUri
  }
})
