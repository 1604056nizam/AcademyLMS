import { User, IUser } from '../models/User';
import { Assignment } from '../models/Assignment';

export async function canUsersChat(userA: IUser, userB: IUser): Promise<boolean> {
  if (userA._id.equals(userB._id)) return false;
  if (userA.status !== 'active' || userB.status !== 'active') return false;

  const isAdminSide = (role: IUser['role']) => role === 'master_admin' || role === 'admin';

  // Master Admin & Admins can communicate with any active user
  if (isAdminSide(userA.role) || isAdminSide(userB.role)) {
    return true;
  }

  // Strictly block Student-to-Student and Teacher-to-Teacher
  if (userA.role === userB.role) {
    return false;
  }

  // Teacher <-> Student is permitted ONLY if actively assigned
  const teacherId = userA.role === 'teacher' ? userA._id : userB._id;
  const studentId = userA.role === 'student' ? userA._id : userB._id;

  const assignment = await Assignment.exists({
    teacherId,
    studentId,
    status: 'active',
  });

  return Boolean(assignment);
}

export async function getAllowedContacts(user: IUser): Promise<IUser[]> {
  if (user.status !== 'active') return [];

  if (user.role === 'master_admin' || user.role === 'admin') {
    return User.find({
      _id: { $ne: user._id },
      status: 'active',
    }).sort({ role: 1, fullName: 1 });
  }

  const adminUsers = await User.find({
    role: { $in: ['master_admin', 'admin'] },
    status: 'active',
  }).sort({ role: 1, fullName: 1 });

  if (user.role === 'teacher') {
    const assignments = await Assignment.find({
      teacherId: user._id,
      status: 'active',
    }).select('studentId');
    const studentIds = assignments.map((a) => a.studentId);
    const students = studentIds.length
      ? await User.find({ _id: { $in: studentIds }, role: 'student', status: 'active' }).sort({
          fullName: 1,
        })
      : [];
    return [...adminUsers, ...students];
  }

  // Student: ONLY admins/master_admin + their assigned teachers
  const assignments = await Assignment.find({
    studentId: user._id,
    status: 'active',
  }).select('teacherId');
  const teacherIds = assignments.map((a) => a.teacherId);
  const teachers = teacherIds.length
    ? await User.find({ _id: { $in: teacherIds }, role: 'teacher', status: 'active' }).sort({
        fullName: 1,
      })
    : [];

  return [...adminUsers, ...teachers];
}
