import { Router, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Assignment } from '../models/Assignment';
import { User, serializeUser, serializeUserForViewer } from '../models/User';
import { AuditLog } from '../models/AuditLog';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate);

const createAssignmentSchema = z.object({
  teacherId: z.string().min(1),
  studentId: z.string().min(1),
  notes: z.string().trim().max(300).optional(),
});

router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const query: Record<string, unknown> = { status: 'active' };

    if (user.role === 'teacher') {
      query.teacherId = user._id;
    } else if (user.role === 'student') {
      query.studentId = user._id;
    } else {
      // Master Admin or Admin can optionally filter by teacherId or studentId
      if (typeof req.query.teacherId === 'string' && mongoose.Types.ObjectId.isValid(req.query.teacherId)) {
        query.teacherId = req.query.teacherId;
      }
      if (typeof req.query.studentId === 'string' && mongoose.Types.ObjectId.isValid(req.query.studentId)) {
        query.studentId = req.query.studentId;
      }
    }

    const assignments = await Assignment.find(query)
      .populate('teacherId')
      .populate('studentId')
      .populate('assignedBy', 'fullName role')
      .sort({ createdAt: -1 });

    const formatted = assignments
      .filter((a) => a.teacherId && a.studentId)
      .map((a) => ({
        id: a._id.toString(),
        teacher: serializeUserForViewer(
          a.teacherId as unknown as NonNullable<AuthRequest['user']>,
          user
        ),
        student: serializeUserForViewer(
          a.studentId as unknown as NonNullable<AuthRequest['user']>,
          user
        ),
        notes: a.notes || '',
        createdAt: a.createdAt,
      }));

    res.json({ assignments: formatted });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requirePermission('canAssignTeacherStudent'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = createAssignmentSchema.parse(req.body);
      if (
        !mongoose.Types.ObjectId.isValid(data.teacherId) ||
        !mongoose.Types.ObjectId.isValid(data.studentId)
      ) {
        throw new AppError(400, 'Invalid teacher or student ID');
      }

      const [teacher, student] = await Promise.all([
        User.findById(data.teacherId),
        User.findById(data.studentId),
      ]);

      if (!teacher || teacher.role !== 'teacher' || teacher.status !== 'active') {
        throw new AppError(400, 'Selected teacher must be an active Teacher account.');
      }
      if (!student || student.role !== 'student' || student.status !== 'active') {
        throw new AppError(400, 'Selected student must be an active Student account.');
      }

      let assignment = await Assignment.findOne({
        teacherId: teacher._id,
        studentId: student._id,
      });

      if (assignment) {
        if (assignment.status === 'active') {
          throw new AppError(409, 'This student is already assigned to this teacher.');
        }
        assignment.status = 'active';
        assignment.assignedBy = req.user!._id;
        assignment.notes = data.notes;
        await assignment.save();
      } else {
        assignment = await Assignment.create({
          teacherId: teacher._id,
          studentId: student._id,
          assignedBy: req.user!._id,
          status: 'active',
          notes: data.notes,
        });
      }

      await AuditLog.create({
        actorId: req.user!._id,
        action: 'ASSIGNMENT_CREATED',
        targetId: assignment._id,
        metadata: { teacherId: teacher._id.toString(), studentId: student._id.toString() },
      });

      res.status(201).json({
        assignment: {
          id: assignment._id.toString(),
          teacher: serializeUser(teacher),
          student: serializeUser(student),
          notes: assignment.notes || '',
          createdAt: assignment.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  requirePermission('canAssignTeacherStudent'),
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new AppError(400, 'Invalid assignment ID');
      }

      const assignment = await Assignment.findById(req.params.id);
      if (!assignment || assignment.status !== 'active') {
        throw new AppError(404, 'Assignment not found');
      }

      assignment.status = 'removed';
      await assignment.save();

      await AuditLog.create({
        actorId: req.user!._id,
        action: 'ASSIGNMENT_REMOVED',
        targetId: assignment._id,
        metadata: {
          teacherId: assignment.teacherId.toString(),
          studentId: assignment.studentId.toString(),
        },
      });

      res.json({ message: 'Assignment removed successfully.' });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
