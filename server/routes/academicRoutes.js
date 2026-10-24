import express from 'express'
import {
  createAcademicSubject,
  createAssessment,
  createAssignment,
  deleteAcademicSubject,
  deleteAssessment,
  deleteAssignment,
  deleteAttendance,
  getAcademicDashboard,
  getAcademicRiskAlerts,
  getAcademicSettings,
  getAcademicSubjects,
  getAssignments,
  getAssessments,
  getAttendance,
  gradeAssignment,
  recordAttendance,
  reviewAssessmentActionPlan,
  sendAcademicNotification,
  submitAssignment,
  updateAcademicSettings,
  updateAcademicSubject,
  updateAssignment,
  updateAssessment,
  updateAttendance
} from '../controllers/academicController.js'
import { authenticateToken, requireRole } from '../middleware/auth.js'
import { asyncHandler } from '../middleware/asyncHandler.js'

const router = express.Router()
const staff = requireRole('Admin', 'Faculty', 'Mentor')
const academicWriter = requireRole('Admin', 'Faculty', 'Mentor')
const signedIn = requireRole('Admin', 'Faculty', 'Mentor', 'Student')

router.use(authenticateToken)
router.get('/dashboard', signedIn, asyncHandler(getAcademicDashboard))
router.get('/subjects', signedIn, asyncHandler(getAcademicSubjects))
router.post('/subjects', requireRole('Admin'), asyncHandler(createAcademicSubject))
router.patch('/subjects/:id', requireRole('Admin'), asyncHandler(updateAcademicSubject))
router.delete('/subjects/:id', requireRole('Admin'), asyncHandler(deleteAcademicSubject))
router.get('/settings', signedIn, asyncHandler(getAcademicSettings))
router.patch('/settings', requireRole('Admin'), asyncHandler(updateAcademicSettings))
router.get('/attendance', signedIn, asyncHandler(getAttendance))
router.post('/attendance', academicWriter, asyncHandler(recordAttendance))
router.patch('/attendance/:id', academicWriter, asyncHandler(updateAttendance))
router.delete('/attendance/:id', requireRole('Admin'), asyncHandler(deleteAttendance))
router.get('/assignments', signedIn, asyncHandler(getAssignments))
router.post('/assignments', academicWriter, asyncHandler(createAssignment))
router.patch('/assignments/:id', academicWriter, asyncHandler(updateAssignment))
router.delete('/assignments/:id', requireRole('Admin'), asyncHandler(deleteAssignment))
router.post('/assignments/:assignmentId/submit', requireRole('Student'), asyncHandler(submitAssignment))
router.patch('/assignments/:assignmentId/submissions/:studentId', academicWriter, asyncHandler(gradeAssignment))
router.get('/assessments', signedIn, asyncHandler(getAssessments))
router.get('/alerts', signedIn, asyncHandler(getAcademicRiskAlerts))
router.post('/assessments', academicWriter, asyncHandler(createAssessment))
router.patch('/assessments/:id', academicWriter, asyncHandler(updateAssessment))
router.patch('/assessments/:id/action-plan', academicWriter, asyncHandler(reviewAssessmentActionPlan))
router.delete('/assessments/:id', requireRole('Admin'), asyncHandler(deleteAssessment))
router.post('/notifications', staff, asyncHandler(sendAcademicNotification))

export default router
