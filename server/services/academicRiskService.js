export const DEFAULT_ATTENDANCE_THRESHOLD = 75
export const DEFAULT_MARKS_THRESHOLD = 60

export function assessmentRisk(percentage, threshold = DEFAULT_MARKS_THRESHOLD) {
  if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
    throw new RangeError('Assessment percentage must be between 0 and 100.')
  }
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
    throw new RangeError('The marks threshold must be between 0 and 100.')
  }
  if (percentage < threshold) return 'At Risk'
  return percentage >= 80 ? 'Good' : 'Needs Improvement'
}

export function actionPlanForAssessment(subject) {
  return [
    `Review the topics covered in your recent ${subject} assessment.`,
    'Complete any pending assignments for this subject.',
    'Take a practice quiz and track your score.',
    'Meet with your assigned faculty mentor to discuss support.',
    'Review your progress after the next assessment.'
  ]
}
