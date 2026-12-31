import { Router, Request, Response, NextFunction } from 'express';
import { google } from 'googleapis';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import { env } from '../config/env';
import { User, serializeUserForViewer } from '../models/User';
import { MeetSession } from '../models/MeetSession';
import { AuditLog } from '../models/AuditLog';
import {
  authenticate,
  AuthRequest,
  requireCanCreateMeet,
  canUserCreateMeet,
} from '../middleware/auth';
import { encryptSecret, decryptSecret } from '../utils/crypto';
import { sendMessageToRecipient } from '../services/chatService';
import { AppError } from '../middleware/errorHandler';

const router = Router();

const createGoogleMeetSchema = z.object({
  title: z.string().trim().min(2, 'Meeting title is required').max(160),
  recipientIds: z.array(z.string()).default([]),
});

function createOAuth2Client() {
  if (!env.isGoogleConfigured) {
    throw new AppError(
      503,
      'Google OAuth is not configured on this server yet. Please add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.'
    );
  }
  return new google.auth.OAuth2(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.GOOGLE_REDIRECT_URI
  );
}

// Public callback from Google OAuth (verifies signed state JWT)
router.get('/google/callback', async (req: Request, res: Response) => {
  const frontendBase = env.allowedOrigins[0] || 'http://localhost:3000';
  try {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state) {
      return res.redirect(`${frontendBase}/meetings?google=error&reason=missing_params`);
    }

    const decoded = jwt.verify(state, env.JWT_ACCESS_SECRET) as { sub: string; purpose: string };
    if (decoded.purpose !== 'google_oauth') {
      return res.redirect(`${frontendBase}/meetings?google=error&reason=invalid_state`);
    }

    const user = await User.findById(decoded.sub).select('+googleAuth.encryptedRefreshToken');
    if (!user || user.status !== 'active' || !canUserCreateMeet(user)) {
      return res.redirect(`${frontendBase}/meetings?google=error&reason=forbidden`);
    }

    const oauth2Client = createOAuth2Client();
    const { tokens } = await oauth2Client.getToken(code);

    const grantedScopes = (tokens.scope || '').split(/\s+/);
    if (!grantedScopes.some((s) => s.includes('calendar'))) {
      return res.redirect(`${frontendBase}/meetings?google=error&reason=missing_calendar_scope`);
    }

    oauth2Client.setCredentials(tokens);

    let googleEmail = user.googleAuth?.email;
    try {
      const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
      const profile = await oauth2.userinfo.get();
      if (profile.data.email) googleEmail = profile.data.email;
    } catch {
      // Email fetch is optional
    }

    if (tokens.refresh_token) {
      user.googleAuth = {
        connected: true,
        email: googleEmail,
        encryptedRefreshToken: encryptSecret(tokens.refresh_token),
        connectedAt: new Date(),
      };
    } else if (user.googleAuth?.encryptedRefreshToken) {
      user.googleAuth.connected = true;
      user.googleAuth.email = googleEmail;
      user.googleAuth.connectedAt = new Date();
    } else {
      return res.redirect(`${frontendBase}/meetings?google=error&reason=no_refresh_token`);
    }

    await user.save();
    return res.redirect(`${frontendBase}/meetings?google=connected`);
  } catch (err) {
    console.error('[Google OAuth Callback Error]', err);
    return res.redirect(`${frontendBase}/meetings?google=error&reason=oauth_failed`);
  }
});

// All remaining meeting routes require authentication
router.use(authenticate);

// Check Google integration status for the current user
router.get('/google/status', (req: AuthRequest, res: Response) => {
  const user = req.user!;
  res.json({
    serverConfigured: env.isGoogleConfigured,
    canCreateMeet: canUserCreateMeet(user),
    connected: Boolean(user.googleAuth?.connected),
    email: user.googleAuth?.email || null,
  });
});

// Generate Google OAuth authorization URL (Admins with permission & Teachers only)
router.get(
  '/google/auth-url',
  requireCanCreateMeet,
  (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const oauth2Client = createOAuth2Client();
      const state = jwt.sign(
        { sub: req.user!._id.toString(), purpose: 'google_oauth' },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '15m' }
      );

      const url = oauth2Client.generateAuthUrl({
        access_type: 'offline',
        prompt: 'consent',
        scope: [
          'https://www.googleapis.com/auth/calendar.events',
          'https://www.googleapis.com/auth/userinfo.email',
        ],
        state,
      });

      res.json({ url });
    } catch (err) {
      next(err);
    }
  }
);

// Disconnect Google account
router.post(
  '/google/disconnect',
  requireCanCreateMeet,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await User.findByIdAndUpdate(req.user!._id, {
        $set: {
          googleAuth: {
            connected: false,
            email: undefined,
            encryptedRefreshToken: undefined,
            connectedAt: undefined,
          },
        },
      });
      res.json({ message: 'Google account disconnected.' });
    } catch (err) {
      next(err);
    }
  }
);

// Mode A: Auto-generate a real Google Meet link via connected Google Calendar API
router.post(
  '/create-google',
  requireCanCreateMeet,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const data = createGoogleMeetSchema.parse(req.body);
      const user = await User.findById(req.user!._id).select('+googleAuth.encryptedRefreshToken');
      if (!user) throw new AppError(404, 'User not found');

      if (!user.googleAuth?.connected || !user.googleAuth.encryptedRefreshToken) {
        throw new AppError(
          400,
          'Please connect your Google account first to create a Google Meet link.'
        );
      }

      const oauth2Client = createOAuth2Client();
      const refreshToken = decryptSecret(user.googleAuth.encryptedRefreshToken);
      oauth2Client.setCredentials({ refresh_token: refreshToken });

      const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
      const now = new Date();
      const end = new Date(now.getTime() + 60 * 60 * 1000);

      let eventRes;
      try {
        eventRes = await calendar.events.insert({
          calendarId: 'primary',
          conferenceDataVersion: 1,
          requestBody: {
            summary: `GEQ Academy: ${data.title}`,
            description: `Created via GEQ Academy by ${user.fullName}`,
            start: { dateTime: now.toISOString() },
            end: { dateTime: end.toISOString() },
            anyoneCanAddSelf: true,
            guestsCanInviteOthers: true,
            conferenceData: {
              createRequest: {
                requestId: crypto.randomUUID(),
                conferenceSolutionKey: { type: 'hangoutsMeet' },
              },
            },
          },
        });
      } catch (googleErr: unknown) {
        const gErr = googleErr as {
          code?: number;
          status?: number;
          message?: string;
          errors?: { reason?: string; message?: string }[];
        };
        const status = gErr.code || gErr.status;
        const reason = gErr.errors?.[0]?.reason || '';
        if (status === 403 || reason === 'insufficientPermissions') {
          throw new AppError(
            403,
            'Google Calendar permission is missing. Please click "Disconnect Google", reconnect your Google account, and make sure to check the Google Calendar permission checkbox on Google’s consent screen.'
          );
        }
        if (gErr.message?.includes('invalid_grant')) {
          throw new AppError(
            401,
            'Your Google authorization expired. Please disconnect and reconnect your Google account.'
          );
        }
        throw new AppError(
          502,
          `Google Calendar API error: ${gErr.errors?.[0]?.message || gErr.message || 'Unable to create Google Meet link.'}`
        );
      }

      const meetUrl =
        eventRes.data.hangoutLink ||
        eventRes.data.conferenceData?.entryPoints?.find((ep) => ep.entryPointType === 'video')
          ?.uri;

      if (!meetUrl) {
        throw new AppError(502, 'Google Calendar did not return a Meet link. Please try again.');
      }

      const session = await MeetSession.create({
        createdBy: user._id,
        title: data.title,
        meetUrl,
        googleEventId: eventRes.data.id || undefined,
        source: 'google_api',
        sharedWith: [],
      });

      const sharedRecipients: string[] = [];
      const failedRecipients: { id: string; reason: string }[] = [];

      for (const recipientId of [...new Set(data.recipientIds)]) {
        try {
          await sendMessageToRecipient({
            sender: user,
            recipientId,
            type: 'meet_link',
            content: `Join Google Meet: ${data.title}`,
            meetData: {
              url: meetUrl,
              title: data.title,
              source: 'google_api',
              meetSessionId: session._id,
            },
          });
          sharedRecipients.push(recipientId);
        } catch (err) {
          failedRecipients.push({
            id: recipientId,
            reason: err instanceof Error ? err.message : 'Not permitted',
          });
        }
      }

      if (sharedRecipients.length > 0) {
        session.sharedWith = sharedRecipients as unknown as typeof session.sharedWith;
        await session.save();
      }

      await AuditLog.create({
        actorId: user._id,
        action: 'MEET_CREATED',
        targetId: session._id,
        metadata: { source: 'google_api', sharedCount: sharedRecipients.length },
      });

      res.status(201).json({
        meeting: {
          id: session._id.toString(),
          title: session.title,
          meetUrl: session.meetUrl,
          source: session.source,
          sharedRecipients,
          failedRecipients,
          createdAt: session.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// List meetings created by or shared with the current user
router.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const user = req.user!;
    const query =
      user.role === 'student'
        ? { sharedWith: user._id }
        : user.role === 'master_admin'
          ? {}
          : { $or: [{ createdBy: user._id }, { sharedWith: user._id }] };

    const meetings = await MeetSession.find(query)
      .populate('createdBy')
      .populate('sharedWith')
      .sort({ createdAt: -1 })
      .limit(100);

    res.json({
      meetings: meetings.map((m) => ({
        id: m._id.toString(),
        title: m.title,
        meetUrl: m.meetUrl,
        source: m.source,
        createdBy: m.createdBy
          ? serializeUserForViewer(
              m.createdBy as unknown as NonNullable<AuthRequest['user']>,
              user
            )
          : null,
        sharedWith: (m.sharedWith as unknown as NonNullable<AuthRequest['user']>[])
          .filter(Boolean)
          .map((u) => serializeUserForViewer(u, user)),
        createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
