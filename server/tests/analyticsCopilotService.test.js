import test from 'node:test'
import assert from 'node:assert/strict'
import { answerAnalyticsQuestion } from '../services/analyticsCopilotService.js'

const students = [
  {
    studentId: 'STU1001',
    name: 'Asha',
    department: 'CSE',
    cgpa: 8.2,
    academicPerformance: 83,
    attendance: 88,
    assignmentCompletion: 92,
    aptitudeScore: 72,
    codingScore: 38,
    communicationScore: 68,
    mockInterviewScore: 42,
    resumeScore: 74,
    placementReadinessScore: 58
  },
  {
    studentId: 'STU1002',
    name: 'Ravi',
    department: 'CSE',
    cgpa: 6.1,
    academicPerformance: 48,
    attendance: 55,
    assignmentCompletion: 45,
    aptitudeScore: 42,
    codingScore: 39,
    communicationScore: 51,
    mockInterviewScore: 36,
    resumeScore: 48,
    placementReadinessScore: 43
  },
  {
    studentId: 'STU1003',
    name: 'Meera',
    department: 'ECE',
    cgpa: 7.8,
    academicPerformance: 77,
    attendance: 82,
    assignmentCompletion: 85,
    aptitudeScore: 82,
    codingScore: 80,
    communicationScore: 75,
    mockInterviewScore: 78,
    resumeScore: 80,
    placementReadinessScore: 79
  }
]

test('answers at-risk questions with ranked students and current evidence', () => {
  const reply = answerAnalyticsQuestion('Which students are most at risk this semester?', students)
  assert.match(reply, /Ravi \(STU1002, CSE\)/)
  assert.match(reply, /support indicator, \d+(\.\d+)?\/100/)
  assert.match(reply, /Likely next:/)
  assert.match(reply, /Next action \(Medium priority\):/)
  assert.match(reply, /not validated probabilities/)
})

test('explains placement readiness using available competency averages', () => {
  const reply = answerAnalyticsQuestion('What factors are driving poor placement readiness?', students)
  assert.match(reply, /2 of 3 students/)
  assert.match(reply, /coding/)
  assert.match(reply, /STU1001 \(58\/100\)/)
  assert.match(reply, /Next action: Training & Placement Cell/)
})

test('answers forward-looking questions with conditional outlooks, evidence, and an owner', () => {
  const reply = answerAnalyticsQuestion('What is likely to happen next for at-risk students and what should faculty do?', students)
  assert.match(reply, /may continue to struggle to meet subject benchmarks/)
  assert.match(reply, /Current academic performance is 48\/100/)
  assert.match(reply, /Faculty mentor: agree on one or two subject-specific goals/)
  assert.match(reply, /Historical outcome data is needed to estimate and validate actual likelihoods/)
})

test('finds high-CGPA students with low employability and names the weakest area', () => {
  const reply = answerAnalyticsQuestion('Show me students who have good CGPA but low employability scores.', students)
  assert.match(reply, /Asha \(STU1001, CSE\): CGPA 8.2, readiness 58\/100/)
  assert.match(reply, /weakest recorded area: coding \(38\/100\)/)
  assert.doesNotMatch(reply, /STU1003/)
})

test('prioritizes a department using its risk signals and recommends an owner/action', () => {
  const reply = answerAnalyticsQuestion('What intervention should we prioritize for CSE department?', students)
  assert.match(reply, /Prioritize CSE/)
  assert.match(reply, /Suggested owner: faculty mentors/)
  assert.match(reply, /two weeks/)
})

test('does not invent answers for unsupported questions or absent placement data', () => {
  assert.equal(answerAnalyticsQuestion('Tell me a joke.', students), null)
  const reply = answerAnalyticsQuestion('What factors drive placement readiness?', [{ studentId: 'STU1004' }])
  assert.match(reply, /do not have placement-readiness scores/)
})
