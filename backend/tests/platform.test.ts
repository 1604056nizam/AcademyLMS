import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '../src/config/db';
import { ensureMasterAdminSeeded } from '../src/scripts/seedMasterAdmin';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { AuditLog } from '../src/models/AuditLog';

let mongoServer: MongoMemoryServer;
const app = createApp();

let masterToken = '';
let adminToken = '';
let adminId = '';
let teacher1Token = '';
let teacher1Id = '';
let teacher2Token = '';
let teacher2Id = '';
let student1Token = '';
let student1Id = '';
let student2Token = '';
let student2Id = '';
let assignment1Id = '';
let teacher1Student1ConvId = '';

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await ensureMasterAdminSeeded();
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('GEQ Academy Core Requirements End-to-End Suite', () => {
  it('1. Master Admin is seeded once and can sign in with WhatsApp number + password', async () => {
    await ensureMasterAdminSeeded(); // idempotent check

    const res = await request(app).post('/api/auth/login').send({
      whatsappNumber: env.MASTER_ADMIN_WHATSAPP,
      password: env.MASTER_ADMIN_PASSWORD,
    });

    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('master_admin');
    expect(res.body.accessToken).toBeTruthy();
    masterToken = res.body.accessToken;
  });

  it('2. WhatsApp signup starts as pending and blocks login until approved by Admin/Master Admin', async () => {
    const s1Signup = await request(app).post('/api/auth/signup').send({
      fullName: 'Student One',
      whatsappNumber: '+8801711111111',
      password: 'Password@123',
      role: 'student',
    });
    expect(s1Signup.status).toBe(201);
    expect(s1Signup.body.user.status).toBe('pending');
    student1Id = s1Signup.body.user.id;

    // Login must be blocked while pending
    const blockedLogin = await request(app).post('/api/auth/login').send({
      whatsappNumber: '+8801711111111',
      password: 'Password@123',
    });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.code).toBe('ACCOUNT_PENDING');

    // Master Admin approves Student One
    const approveRes = await request(app)
      .patch(`/api/users/${student1Id}/status`)
      .set('Authorization', `Bearer ${masterToken}`)
      .send({ status: 'active' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.user.status).toBe('active');

    // Now Student One can sign in
    const s1Login = await request(app).post('/api/auth/login').send({
      whatsappNumber: '+8801711111111',
      password: 'Password@123',
    });
    expect(s1Login.status).toBe(200);
    student1Token = s1Login.body.accessToken;
  });

  it('3. Master Admin creates an Admin and dynamically controls their powers', async () => {
    const createAdmin = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${masterToken}`)
      .send({
        fullName: 'Academy Admin',
        whatsappNumber: '+8801722222222',
        password: 'Password@123',
        role: 'admin',
      });
    expect(createAdmin.status).toBe(201);
    expect(createAdmin.body.user.permissions.canManageStudents).toBe(false);
    adminId = createAdmin.body.user.id;

    const adminLogin = await request(app).post('/api/auth/login').send({
      whatsappNumber: '+8801722222222',
      password: 'Password@123',
    });
    adminToken = adminLogin.body.accessToken;

    // Admin cannot create students before Master Admin grants canManageStudents
    const deniedCreate = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Student Two',
        whatsappNumber: '+8801733333333',
        password: 'Password@123',
        role: 'student',
      });
    expect(deniedCreate.status).toBe(403);

    // Admin cannot create Meet links before canCreateMeetLinks is enabled
    const deniedMeet = await request(app)
      .post('/api/meetings/create-google')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Admin Class',
      });
    expect(deniedMeet.status).toBe(403);

    // Master Admin grants selected powers to Admin
    const grantRes = await request(app)
      .patch(`/api/users/${adminId}/permissions`)
      .set('Authorization', `Bearer ${masterToken}`)
      .send({
        canManageStudents: true,
        canAssignTeacherStudent: true,
        canCreateMeetLinks: true,
        canAuditChats: true,
      });
    expect(grantRes.status).toBe(200);
    expect(grantRes.body.user.permissions.canManageStudents).toBe(true);
    expect(grantRes.body.user.permissions.canManageTeachers).toBe(false);

    // Now Admin CAN create Student Two
    const createS2 = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Student Two',
        whatsappNumber: '+8801733333333',
        password: 'Password@123',
        role: 'student',
      });
    expect(createS2.status).toBe(201);
    student2Id = createS2.body.user.id;

    // Admin still CANNOT create Teachers (canManageTeachers is false)
    const deniedTeacher = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Teacher Blocked',
        whatsappNumber: '+8801744444444',
        password: 'Password@123',
        role: 'teacher',
      });
    expect(deniedTeacher.status).toBe(403);

    // Master Admin creates Teacher One and Teacher Two
    const t1 = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${masterToken}`)
      .send({
        fullName: 'Teacher One',
        whatsappNumber: '+8801744444444',
        password: 'Password@123',
        role: 'teacher',
      });
    expect(t1.status).toBe(201);
    teacher1Id = t1.body.user.id;

    const t2 = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${masterToken}`)
      .send({
        fullName: 'Teacher Two',
        whatsappNumber: '+8801755555555',
        password: 'Password@123',
        role: 'teacher',
      });
    expect(t2.status).toBe(201);
    teacher2Id = t2.body.user.id;

    // Log in Student Two, Teacher One, Teacher Two
    student2Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ whatsappNumber: '+8801733333333', password: 'Password@123' })
    ).body.accessToken;
    teacher1Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ whatsappNumber: '+8801744444444', password: 'Password@123' })
    ).body.accessToken;
    teacher2Token = (
      await request(app)
        .post('/api/auth/login')
        .send({ whatsappNumber: '+8801755555555', password: 'Password@123' })
    ).body.accessToken;
  });

  it('4. Many-to-many assignments: Student assigned to multiple teachers & Teacher to multiple students', async () => {
    // Admin (with canAssignTeacherStudent) assigns Student 1 -> Teacher 1, Student 1 -> Teacher 2, Student 2 -> Teacher 1
    const a1 = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ teacherId: teacher1Id, studentId: student1Id, notes: 'Tajweed' });
    expect(a1.status).toBe(201);
    assignment1Id = a1.body.assignment.id;

    const a2 = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ teacherId: teacher2Id, studentId: student1Id, notes: 'Hifz' });
    expect(a2.status).toBe(201);

    const a3 = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ teacherId: teacher1Id, studentId: student2Id, notes: 'Arabic' });
    expect(a3.status).toBe(201);

    // Student 1 sees 2 teachers
    const s1Assign = await request(app)
      .get('/api/assignments')
      .set('Authorization', `Bearer ${student1Token}`);
    expect(s1Assign.body.assignments).toHaveLength(2);

    // Teacher 1 sees 2 students
    const t1Assign = await request(app)
      .get('/api/assignments')
      .set('Authorization', `Bearer ${teacher1Token}`);
    expect(t1Assign.body.assignments).toHaveLength(2);
  });

  it('5. Strict 1-on-1 chat rules: blocks Student<->Student, Student<->Unassigned Teacher, and Teacher<->Teacher', async () => {
    // Student 1 contacts must NOT include Student 2
    const s1Contacts = await request(app)
      .get('/api/chat/contacts')
      .set('Authorization', `Bearer ${student1Token}`);
    const s1ContactIds = s1Contacts.body.contacts.map((c: { id: string }) => c.id);
    expect(s1ContactIds).not.toContain(student2Id);
    expect(s1ContactIds).toContain(teacher1Id);
    expect(s1ContactIds).toContain(teacher2Id);
    expect(s1ContactIds).toContain(adminId);

    // Direct attempt: Student 1 -> Student 2 MUST return 403
    const studentToStudent = await request(app)
      .post('/api/chat/conversations')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ recipientId: student2Id });
    expect(studentToStudent.status).toBe(403);
    expect(studentToStudent.body.code).toBe('CHAT_FORBIDDEN');

    // Direct attempt: Student 2 -> Unassigned Teacher 2 MUST return 403
    const unassignedChat = await request(app)
      .post('/api/chat/conversations')
      .set('Authorization', `Bearer ${student2Token}`)
      .send({ recipientId: teacher2Id });
    expect(unassignedChat.status).toBe(403);

    // Direct attempt: Teacher 1 -> Teacher 2 MUST return 403
    const teacherToTeacher = await request(app)
      .post('/api/chat/conversations')
      .set('Authorization', `Bearer ${teacher1Token}`)
      .send({ recipientId: teacher2Id });
    expect(teacherToTeacher.status).toBe(403);

    // Allowed: Student 1 -> Assigned Teacher 1
    const allowedConv = await request(app)
      .post('/api/chat/conversations')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ recipientId: teacher1Id });
    expect(allowedConv.status).toBe(200);
    teacher1Student1ConvId = allowedConv.body.conversation.id;

    const sendMsg = await request(app)
      .post(`/api/chat/conversations/${teacher1Student1ConvId}/messages`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ content: 'Assalamu Alaikum Teacher!' });
    expect(sendMsg.status).toBe(201);
    expect(sendMsg.body.message.content).toBe('Assalamu Alaikum Teacher!');

    // Allowed: Student 1 -> Admin
    const studentToAdmin = await request(app)
      .post('/api/chat/conversations')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ recipientId: adminId });
    expect(studentToAdmin.status).toBe(200);
  });

  it('6. Chat Audit allows Master Admin and permitted Admin read-only access and logs audit trail', async () => {
    const auditList = await request(app)
      .get('/api/audit/conversations')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditList.status).toBe(200);
    expect(auditList.body.conversations.some((c: { id: string }) => c.id === teacher1Student1ConvId)).toBe(
      true
    );

    const auditMsgs = await request(app)
      .get(`/api/audit/conversations/${teacher1Student1ConvId}/messages`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditMsgs.status).toBe(200);
    expect(auditMsgs.body.messages).toHaveLength(1);

    const logEntry = await AuditLog.findOne({ action: 'CHAT_AUDIT_VIEWED' });
    expect(logEntry).toBeTruthy();

    // Master Admin revokes canAuditChats -> Admin immediately loses access
    await request(app)
      .patch(`/api/users/${adminId}/permissions`)
      .set('Authorization', `Bearer ${masterToken}`)
      .send({ canAuditChats: false });

    const revokedAudit = await request(app)
      .get('/api/audit/conversations')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(revokedAudit.status).toBe(403);
  });

  it('7. Google Meet links: manual route is disabled, Students strictly blocked, and OAuth connection is required', async () => {
    // Manual Meet paste endpoint is turned off (404)
    const manualDisabled = await request(app)
      .post('/api/meetings/create-manual')
      .set('Authorization', `Bearer ${teacher1Token}`)
      .send({
        title: 'Disabled Manual Meet',
        meetUrl: 'https://meet.google.com/abc-defg-hij',
      });
    expect(manualDisabled.status).toBe(404);

    // Student cannot connect Google OAuth or create Meet links
    const studentOAuth = await request(app)
      .get('/api/meetings/google/auth-url')
      .set('Authorization', `Bearer ${student1Token}`);
    expect(studentOAuth.status).toBe(403);
    expect(studentOAuth.body.code).toBe('MEET_FORBIDDEN');

    const studentMeet = await request(app)
      .post('/api/meetings/create-google')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({
        title: 'Unauthorized Student Meet',
      });
    expect(studentMeet.status).toBe(403);
    expect(studentMeet.body.code).toBe('MEET_FORBIDDEN');

    // Teacher must connect Google OAuth before auto-creating a Meet link
    const teacherNoOAuth = await request(app)
      .post('/api/meetings/create-google')
      .set('Authorization', `Bearer ${teacher2Token}`)
      .send({
        title: 'Hifz Live Class',
        recipientIds: [student1Id],
      });
    expect(teacherNoOAuth.status).toBe(400);
    expect(teacherNoOAuth.body.error).toContain('connect your Google account');

    // Student can view shared meetings endpoint (empty until teacher creates one via OAuth)
    const s1Meetings = await request(app)
      .get('/api/meetings')
      .set('Authorization', `Bearer ${student1Token}`);
    expect(s1Meetings.status).toBe(200);
    expect(Array.isArray(s1Meetings.body.meetings)).toBe(true);
  });

  it('8. Removing an assignment immediately revokes messaging between that teacher and student', async () => {
    const del = await request(app)
      .delete(`/api/assignments/${assignment1Id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(del.status).toBe(200);

    const blockedMsg = await request(app)
      .post(`/api/chat/conversations/${teacher1Student1ConvId}/messages`)
      .set('Authorization', `Bearer ${teacher1Token}`)
      .send({ content: 'Are you still there?' });
    expect(blockedMsg.status).toBe(403);
  });

  it('9. Strict phone-number masking hides WhatsApp numbers between Teachers and Students while preserving Admin visibility', async () => {
    // Teacher 2 sees Student 1 in contacts & assignments, but whatsappNumber MUST be null
    const t2Contacts = await request(app)
      .get('/api/chat/contacts')
      .set('Authorization', `Bearer ${teacher2Token}`);
    const studentInT2 = t2Contacts.body.contacts.find(
      (c: { id: string }) => c.id === student1Id
    );
    expect(studentInT2).toBeTruthy();
    expect(studentInT2.whatsappNumber).toBeNull();

    const t2Assignments = await request(app)
      .get('/api/assignments')
      .set('Authorization', `Bearer ${teacher2Token}`);
    expect(t2Assignments.body.assignments[0].student.whatsappNumber).toBeNull();

    // Student 1 sees Teacher 2 in contacts & meetings, but whatsappNumber MUST be null
    const s1Contacts = await request(app)
      .get('/api/chat/contacts')
      .set('Authorization', `Bearer ${student1Token}`);
    const teacherInS1 = s1Contacts.body.contacts.find(
      (c: { id: string }) => c.id === teacher2Id
    );
    expect(teacherInS1).toBeTruthy();
    expect(teacherInS1.whatsappNumber).toBeNull();

    // Student 1 still sees their OWN whatsappNumber on /api/auth/me
    const s1Me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${student1Token}`);
    expect(s1Me.body.user.whatsappNumber).toBe('+8801711111111');

    // Master Admin still sees full WhatsApp numbers in contacts
    const masterContacts = await request(app)
      .get('/api/chat/contacts')
      .set('Authorization', `Bearer ${masterToken}`);
    const s1ForMaster = masterContacts.body.contacts.find(
      (c: { id: string }) => c.id === student1Id
    );
    expect(s1ForMaster.whatsappNumber).toBe('+8801711111111');
  });

  it('10. Free Web Push notification endpoints return auto-generated VAPID key and manage subscriptions', async () => {
    const keyRes = await request(app)
      .get('/api/notifications/vapid-public-key')
      .set('Authorization', `Bearer ${student1Token}`);
    expect(keyRes.status).toBe(200);
    expect(typeof keyRes.body.publicKey).toBe('string');
    expect(keyRes.body.publicKey.length).toBeGreaterThan(20);

    const subPayload = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/example-test-endpoint-123',
      keys: {
        p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
        auth: 'tBHItJI5svbpez7KI4CCXg',
      },
    };

    const subRes = await request(app)
      .post('/api/notifications/subscribe')
      .set('Authorization', `Bearer ${student1Token}`)
      .send(subPayload);
    expect(subRes.status).toBe(201);

    const unsubRes = await request(app)
      .post('/api/notifications/unsubscribe')
      .set('Authorization', `Bearer ${student1Token}`)
      .send({ endpoint: subPayload.endpoint });
    expect(unsubRes.status).toBe(200);
  });
});
