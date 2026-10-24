import test from 'node:test'
import assert from 'node:assert/strict'
import { buildRiskIntelligence } from '../services/riskIntelligenceService.js'
import { generateDemoStudents } from '../services/demoDataService.js'

test('builds a transparent 30-day outlook and placement-specific support plan', () => {
  const assessment = buildRiskIntelligence({
    studentId: 'STU3001',
    name: 'Student',
    academicPerformance: 56,
    attendance: 69,
    assignmentCompletion: 50,
    assignmentMissed: 3,
    placementReadiness: 42,
    aptitudeScore: 40,
    codingScore: 45,
    trend: { academic: 'DECLINING', attendance: 'DECLINING' }
  })

  assert.equal(assessment.prediction.horizonDays, 30)
  assert.equal(assessment.prediction.method, 'transparent-rules')
  assert.ok(assessment.prediction.signalCoverage.available > 0)
  assert.equal(assessment.prediction.signalCoverage.total, 8)
  assert.equal('confidence' in assessment.prediction, false)
  assert.match(assessment.prediction.explanation, /not a probability/i)
  assert.ok(assessment.possibleOutcomes.some((outcome) => /academic/i.test(outcome)))
  assert.ok(assessment.possibleOutcomes.some((outcome) => /placement/i.test(outcome)))
  assert.ok(assessment.recommendations.some((item) => item.category === 'placement' && item.successIndicator))
})

test('uses dated assessment snapshots for a cautious projection and reports coverage only', () => {
  const assessment = buildRiskIntelligence({
    studentId: 'STU3002',
    attendance: 72,
    academicPerformance: 63,
    assignmentCompletion: 70
  }, {
    history: [{
      riskScore: 32,
      assessedAt: new Date(Date.now() - 14 * 86400000),
      categoryRisks: { academic: 37, attendance: 28 }
    }]
  })

  assert.equal(assessment.prediction.available, true)
  assert.ok(assessment.prediction.nextTwoWeeks > 0)
  assert.equal(assessment.history[0].riskScore, 32)
  assert.equal(assessment.history[0].categories.attendance, 28)
})

test('leaves the outlook qualified when evidence is sparse and preserves missing signals', () => {
  const assessment = buildRiskIntelligence({ studentId: 'STU3003' })

  assert.equal(assessment.riskScore, null)
  assert.deepEqual(assessment.prediction.signalCoverage, { available: 0, total: 8 })
  assert.equal('confidence' in assessment.prediction, false)
  assert.equal(assessment.categories.placement, null)
  assert.equal(assessment.dataCoverage.availableCategories, 0)
})

test('flags one near-failing subject even when the overall academic average is strong', () => {
  const assessment = buildRiskIntelligence({
    studentId: 'STU3004',
    academicPerformance: 84,
    subjectScores: [
      { subject: 'Algorithms', currentScore: 35 },
      { subject: 'Networks', currentScore: 90 }
    ]
  })

  assert.equal(assessment.metrics.academic, 84)
  assert.equal(assessment.failureProximity.urgent, true)
  assert.equal(assessment.failureProximity.status, 'Below screening pass mark')
  assert.ok(assessment.reasons.some((reason) => reason.includes('Algorithms is 35%')))
  assert.ok(assessment.possibleOutcomes.some((outcome) => outcome.includes('Algorithms')))
  assert.ok(assessment.recommendations.some((item) => item.category === 'academic' && item.targetDays === 3))
})

test('includes a deterministic synthetic near-failure cohort for the demonstration', () => {
  const students = generateDemoStudents(100)
  const flaggedStudents = students
    .map((student) => buildRiskIntelligence(student))
    .filter((assessment) => assessment.failureProximity.urgent)

  assert.equal(flaggedStudents.length, 8)
  assert.ok(flaggedStudents.every((assessment) => assessment.student.studentId.startsWith('STU10')))
  assert.ok(flaggedStudents.every((assessment) => assessment.failureProximity.belowPassMarkSubjects.includes('Core subject')))
})

test('returns observed protective factors and a three-band risk category', () => {
  const assessment = buildRiskIntelligence({
    studentId: 'STU3007',
    successScore: 82,
    academicPerformance: 88,
    attendance: 91,
    assignmentCompletion: 95,
    placementReadiness: 81
  })

  test('routine recommendations have all fields needed to create an intervention', () => {
    const assessment = buildRiskIntelligence({
      studentId: 'STU3008',
      academicPerformance: 92,
      attendance: 96,
      assignmentCompletion: 100,
      placementReadiness: 88,
      engagementScore: 95
    })

    assert.ok(assessment.recommendations.length)
    for (const recommendation of assessment.recommendations) {
      assert.ok(recommendation.category)
      assert.ok(recommendation.priorityLevel)
      assert.ok(recommendation.responsibleRole)
      assert.ok(recommendation.targetDays > 0)
      assert.ok(recommendation.successIndicator)
    }
  })

  assert.equal(assessment.student.successScore, 82)
  assert.equal(assessment.riskCategory, 'Low')
  assert.ok(assessment.protectiveFactors.some((factor) => factor.name === 'Academic performance'))
  assert.ok(assessment.protectiveFactors.some((factor) => factor.name === 'Attendance'))
})

test('uses the configured institutional screening pass mark', () => {
  const previousPassMark = process.env.STUDENT_PASS_MARK_PERCENT
  process.env.STUDENT_PASS_MARK_PERCENT = '50'

  try {
    const assessment = buildRiskIntelligence({
      studentId: 'STU3005',
      academicPerformance: 82,
      subjectScores: [{ subject: 'Physics', currentScore: 55 }]
    })

    assert.equal(assessment.failureProximity.screeningPassMark.passMark, 50)
    assert.equal(assessment.failureProximity.urgent, false)
    assert.equal(assessment.failureProximity.status, 'Near screening pass mark')
  } finally {
    if (previousPassMark === undefined) delete process.env.STUDENT_PASS_MARK_PERCENT
    else process.env.STUDENT_PASS_MARK_PERCENT = previousPassMark
  }
})

test('does not compare unscaled raw internal marks against a percentage pass mark', () => {
  const assessment = buildRiskIntelligence({
    studentId: 'STU3006',
    academicPerformance: 78,
    subjectScores: [
      { subject: 'Unscaled', internalScore: 18 },
      { subject: 'Scaled', internalScore: 12, maxScore: 30 }
    ]
  })

  assert.deepEqual(assessment.metrics.subjectWarnings.map((subject) => subject.subject), ['Scaled'])
  assert.equal(assessment.metrics.subjectWarnings[0].score, 40)
})
