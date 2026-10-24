import { buildRiskIntelligence } from './riskIntelligenceService.js'

const numberOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null
  const result = Number(value)
  return Number.isFinite(result) ? result : null
}

function getPlacementReadiness(student) {
  const stored = numberOrNull(student.placementReadinessScore ?? student.placementReadiness)
  if (stored !== null) return stored

  const components = [
    student.aptitudeScore,
    student.codingScore,
    student.communicationScore,
    student.mockInterviewScore,
    student.resumeScore
  ].map(numberOrNull).filter((value) => value !== null)

  return components.length
    ? Number((components.reduce((sum, value) => sum + value, 0) / components.length).toFixed(1))
    : null
}

function getAssessment(student) {
  return buildRiskIntelligence(student)
}

function getOutlook(student, assessment) {
  const academic = numberOrNull(student.academicPerformance)
  const attendance = numberOrNull(student.attendance)
  const assignmentCompletion = numberOrNull(student.assignmentCompletion)
  const readiness = getPlacementReadiness(student)
  const academicTrend = String(student.trend?.academic || student.academicTrend || '').toLowerCase()
  const attendanceTrend = String(student.trend?.attendance || student.attendanceTrend || '').toLowerCase()
  const signals = assessment.categories

  if (signals.academic !== null && (signals.academic >= 35 || academicTrend.includes('declin'))) {
    const falling = academicTrend.includes('declin')
    return {
      outcome: falling
        ? 'If the downward trend continues, subject performance may weaken further over the next few weeks.'
        : 'If current performance persists, the student may continue to struggle to meet subject benchmarks this semester.',
      driver: academic === null ? 'Recorded academic trend is declining.' : `Current academic performance is ${academic}/100${falling ? ' and trending downward' : ''}.`,
      action: 'Faculty mentor: agree on one or two subject-specific goals with the student and review progress weekly.',
      priority: signals.academic >= 55 || falling ? 'High' : 'Medium'
    }
  }

  if (readiness !== null && readiness < 60) {
    const weakSkills = [
      ['aptitude', student.aptitudeScore],
      ['coding', student.codingScore],
      ['communication', student.communicationScore],
      ['mock interviews', student.mockInterviewScore],
      ['resume', student.resumeScore]
    ].map(([name, value]) => ({ name, value: numberOrNull(value) }))
      .filter((item) => item.value !== null)
      .sort((left, right) => left.value - right.value)
    const skill = weakSkills[0]
    return {
      outcome: `Placement readiness is below the 60/100 review benchmark (${readiness}/100); without targeted practice, the student may still be below the benchmark when placements begin.`,
      driver: skill ? `Lowest recorded area: ${skill.name} (${skill.value}/100).` : 'Component-level placement scores are not recorded.',
      action: skill ? `Training & Placement Cell: assign a ${skill.name} practice plan and a mock assessment within two weeks.` : 'Training & Placement Cell: assess aptitude, coding, communication, interview, and resume skills, then set a two-week practice plan.',
      priority: readiness < 45 ? 'High' : 'Medium'
    }
  }

  if (signals.assignments !== null && signals.assignments >= 35) {
    return {
      outcome: 'With coursework still incomplete, the student may continue falling behind on upcoming submissions; backlog risk warrants an early check-in.',
      driver: assignmentCompletion === null ? 'Assignment completion is not recorded, but assignment signals indicate a concern.' : `Assignment completion is ${assignmentCompletion}%.`,
      action: 'Course instructor and faculty mentor: break pending work into milestones and check completion within seven days.',
      priority: signals.assignments >= 55 ? 'High' : 'Medium'
    }
  }

  if (signals.attendance !== null && signals.attendance >= 35) {
    const falling = attendanceTrend.includes('declin')
    return {
      outcome: falling
        ? 'Attendance is already declining; continued missed classes may make it harder to keep up with coursework.'
        : 'If attendance remains low, the student may miss instruction and early academic support this semester.',
      driver: attendance === null ? 'Recorded attendance signals need attention.' : `Attendance is ${attendance}%${falling ? ' and trending downward' : ''}.`,
      action: 'Faculty mentor: discuss attendance barriers privately and agree on a supportive check-in within one week.',
      priority: signals.attendance >= 55 ? 'High' : 'Medium'
    }
  }

  if (signals.engagement !== null && signals.engagement >= 50) {
    return {
      outcome: 'Low recorded engagement may persist, reducing opportunities to notice changes early.',
      driver: 'Participation in recorded campus activities is limited.',
      action: 'Faculty mentor: ask which peer, club, or campus support would feel useful and follow up in two weeks.',
      priority: 'Medium'
    }
  }

  return {
    outcome: 'Available indicators do not show a clear near-term deterioration signal; continue routine monitoring.',
    driver: 'No high-severity measured support category is currently available.',
    action: 'Faculty mentor: confirm the student’s goals and review indicators at the next scheduled check-in.',
    priority: 'Low'
  }
}

function answerTopRisk(students) {
  const ranked = students.map((student) => ({
    student,
    assessment: getAssessment(student)
  })).filter(({ assessment }) => assessment.riskScore !== null)
    .sort((left, right) => right.assessment.riskScore - left.assessment.riskScore)
    .slice(0, 5)

  if (!ranked.length) {
    return 'I cannot rank student support indicators because the cohort has no usable attendance, academic, or engagement data.'
  }

  const lines = ranked.map(({ student, assessment }) => {
    const drivers = assessment.contributors.slice(0, 2).map((factor) => factor.name).join(', ') || 'no clear driver recorded'
    const department = student.department || 'department unavailable'
    const outlook = getOutlook(student, assessment)
    return `• ${student.name || student.studentId} (${student.studentId}, ${department}): ${assessment.riskLevel} current support indicator, ${assessment.riskScore}/100; drivers: ${drivers}. Likely next: ${outlook.outcome} ${outlook.driver} Next action (${outlook.priority} priority): ${outlook.action}`
  })
  return `Top students to review, ranked by current support indicators:\n${lines.join('\n')}\nOutlooks are conditional screening guidance based on current recorded signals, not validated probabilities. Historical outcome data is needed to estimate and validate actual likelihoods.`
}

function answerPlacementDrivers(students, department) {
  const cohort = students.filter((student) => !department || student.department?.toLowerCase() === department.toLowerCase())
  const measured = cohort.map((student) => ({
    student,
    readiness: getPlacementReadiness(student)
  })).filter((item) => item.readiness !== null)

  if (!measured.length) {
    return `I do not have placement-readiness scores${department ? ` for ${department}` : ''} in the current student records.`
  }

  const low = measured.filter((item) => item.readiness < 60)
  const averageReadiness = measured.reduce((sum, item) => sum + item.readiness, 0) / measured.length
  const componentNames = [
    ['aptitudeScore', 'aptitude'],
    ['codingScore', 'coding'],
    ['communicationScore', 'communication'],
    ['mockInterviewScore', 'mock interviews'],
    ['resumeScore', 'resume']
  ]
  const componentAverages = componentNames.map(([key, label]) => {
    const values = measured.map(({ student }) => numberOrNull(student[key])).filter((value) => value !== null)
    return values.length
      ? { label, average: values.reduce((sum, value) => sum + value, 0) / values.length, count: values.length }
      : null
  }).filter(Boolean).sort((left, right) => left.average - right.average)
  const weakest = componentAverages.slice(0, 2)
  const lowExamples = low.slice(0, 5).map(({ student, readiness }) =>
    `${student.studentId} (${readiness}/100)`
  )
  const action = weakest[0]
    ? `Training & Placement Cell: offer a ${weakest[0].label} practice plan and reassess in two weeks.`
    : 'Training & Placement Cell: assess individual placement skills and set practice goals.'

  return `${department ? `${department}: ` : ''}${low.length} of ${measured.length} students with a recorded readiness score are below 60; average readiness is ${averageReadiness.toFixed(1)}/100. ${
    weakest.length
      ? `Lowest recorded competency averages: ${weakest.map((item) => `${item.label} ${item.average.toFixed(1)}/100 (n=${item.count})`).join(', ')}.`
      : 'Competency-level scores are not recorded, so specific drivers cannot be compared.'
  } ${
    lowExamples.length ? `Examples: ${lowExamples.join(', ')}.` : 'No students are below the 60-point review threshold.'
  } Next action: ${action} These are benchmark-based screening signals, not validated placement probabilities.`
}

function answerAcademicPlacementGap(students) {
  const matches = students.filter((student) => {
    const cgpa = numberOrNull(student.cgpa)
    const readiness = getPlacementReadiness(student)
    return cgpa !== null && cgpa >= 7 && readiness !== null && readiness < 60
  }).slice(0, 10)

  if (!matches.length) {
    return 'No students currently match the rule CGPA ≥ 7.0 and placement readiness < 60, or the required CGPA/readiness data is missing.'
  }

  return `Students meeting CGPA ≥ 7.0 with placement readiness < 60:\n${matches.map((student) => {
    const readiness = getPlacementReadiness(student)
    const scores = [
      ['aptitude', student.aptitudeScore],
      ['coding', student.codingScore],
      ['communication', student.communicationScore],
      ['mock interviews', student.mockInterviewScore]
    ].map(([name, value]) => ({ name, value: numberOrNull(value) }))
      .filter((item) => item.value !== null)
      .sort((left, right) => left.value - right.value)
    const driver = scores[0] ? `; weakest recorded area: ${scores[0].name} (${scores[0].value}/100)` : ''
    return `• ${student.name || student.studentId} (${student.studentId}, ${student.department || 'department unavailable'}): CGPA ${student.cgpa}, readiness ${readiness}/100${driver}.`
  }).join('\n')}\nThe thresholds are explicit filters, not a model prediction.`
}

function answerDepartmentPriority(students, department) {
  const departments = department
    ? [department]
    : [...new Set(students.map((student) => student.department).filter(Boolean))]
  const summaries = departments.map((name) => {
    const cohort = students.filter((student) => student.department?.toLowerCase() === name.toLowerCase())
    const assessed = cohort.map(getAssessment).filter((assessment) => assessment.riskScore !== null)
    if (!assessed.length) return null
    const averageRisk = assessed.reduce((sum, assessment) => sum + assessment.riskScore, 0) / assessed.length
    const averageByCategory = Object.keys(assessed[0].categories).map((category) => {
      const values = assessed.map((assessment) => assessment.categories[category]).filter((value) => value !== null)
      return values.length
        ? { category, average: values.reduce((sum, value) => sum + value, 0) / values.length }
        : null
    }).filter(Boolean).sort((left, right) => right.average - left.average)
    return { name, assessed: assessed.length, averageRisk, leadingCategory: averageByCategory[0] }
  }).filter(Boolean).sort((left, right) => right.averageRisk - left.averageRisk)

  if (!summaries.length) {
    return `I do not have enough current student data to prioritize${department ? ` ${department}` : ' a department'}.`
  }

  const priority = summaries[0]
  const actionByCategory = {
    academic: 'pair students with a faculty mentor for subject-specific weekly goals',
    attendance: 'have mentors check privately for attendance barriers and agree on a two-week follow-up',
    assignments: 'run a short assignment catch-up clinic with milestone tracking',
    engagement: 'offer opt-in peer groups or relevant campus activities',
    learning: 'prioritize targeted tutoring and a structured study plan',
    performanceTrend: 'review recent performance changes with faculty and agree on early checkpoints',
    administrative: 'connect students privately with the appropriate student-support office'
  }
  const category = priority.leadingCategory?.category
  const action = actionByCategory[category] || 'review the students with the highest current support indicators and agree on targeted next steps'
  const remaining = summaries.slice(1, 3).map((item) => `${item.name} ${item.averageRisk.toFixed(1)}/100`)

  return `Prioritize ${priority.name}: its ${priority.assessed} assessed students have the highest average support indicator (${priority.averageRisk.toFixed(1)}/100) in the current data. The largest cohort-level signal is ${category || 'not available'}${priority.leadingCategory ? ` (${priority.leadingCategory.average.toFixed(1)}/100)` : ''}. Recommended next step: ${action}. Suggested owner: faculty mentors${category === 'administrative' ? ' with student support' : ''}; review progress in two weeks.${remaining.length ? ` Next highest averages: ${remaining.join(', ')}.` : ''}`
}

export function answerAnalyticsQuestion(message, students = []) {
  const question = String(message || '').toLowerCase()
  const department = students.map((student) => student.department).filter(Boolean)
    .sort((left, right) => right.length - left.length)
    .find((name) => question.includes(name.toLowerCase()))

  if (/\b(cgpa|gpa|good grades|good cgpa)\b/.test(question) &&
      /\b(placement|employability|readiness|employable)\b/.test(question)) {
    return answerAcademicPlacementGap(students)
  }

  if (/\b(placement|employability|aptitude|coding|interview)\b/.test(question) &&
      /\b(why|factor|driver|readiness|ready|low|poor|improve)\b/.test(question)) {
    return answerPlacementDrivers(students, department)
  }

  if (department && /\b(department|prioriti[sz]e|intervention|recommend|action|support)\b/.test(question)) {
    return answerDepartmentPriority(students, department)
  }

  if (/\b(most at risk|highest risk|top risk|at[- ]risk students|students at risk)\b/.test(question)) {
    return answerTopRisk(students)
  }

  if (/\b(what intervention|which intervention|intervention should|department.*intervention|prioriti[sz]e.*department)\b/.test(question)) {
    return answerDepartmentPriority(students, department)
  }

  if (/\b(likely|likelihood|forecast|predict|prediction|next|future|what will happen)\b/.test(question) &&
      /\b(student|students|semester|backlog|placement|attendance|engagement|academic|at risk|risk)\b/.test(question)) {
    return answerTopRisk(students)
  }

  return null
}
