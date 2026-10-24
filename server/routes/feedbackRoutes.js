import express from 'express'
import { createSubjectFeedback, getStudentFeedbackSubjects, getSubjectFeedback, requestDepartmentFeedback } from '../controllers/feedbackController.js'
import { authenticateToken, requireRole } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

const router = express.Router()

router.use(authenticateToken)
router.get('/subjects', requireRole('Student'), asyncHandler(getStudentFeedbackSubjects))
router.post('/requests', requireRole('Mentor', 'Faculty'), asyncHandler(requestDepartmentFeedback))
router.get('/', requireRole('Admin', 'Student', 'Mentor', 'Faculty'), asyncHandler(getSubjectFeedback))
router.post('/', requireRole('Admin', 'Student'), asyncHandler(createSubjectFeedback))

export default router
