import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User, IUser, UserRole, AdminPermissions, getEffectivePermissions } from '../models/User';
import { AppError } from './errorHandler';

export interface AuthRequest extends Request {
  user?: IUser;
}

interface TokenPayload {
  sub: string;
  role: UserRole;
  type: 'access' | 'refresh';
}

export function signAccessToken(user: IUser): string {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, type: 'access' } satisfies TokenPayload,
    env.JWT_ACCESS_SECRET,
    { expiresIn: '2h' }
  );
}

export function signRefreshToken(user: IUser): string {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, type: 'refresh' } satisfies TokenPayload,
    env.JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
}

export function verifyAccessToken(token: string): TokenPayload {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as TokenPayload;
  if (payload.type !== 'access') throw new Error('Invalid token type');
  return payload;
}

export function verifyRefreshToken(token: string): TokenPayload {
  const payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as TokenPayload;
  if (payload.type !== 'refresh') throw new Error('Invalid token type');
  return payload;
}

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const baseOptions = {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    path: '/',
  } as const;

  res.cookie('accessToken', accessToken, { ...baseOptions, maxAge: 2 * 60 * 60 * 1000 });
  res.cookie('refreshToken', refreshToken, { ...baseOptions, maxAge: 7 * 24 * 60 * 60 * 1000 });
}

export function clearAuthCookies(res: Response): void {
  const baseOptions = {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    path: '/',
  } as const;

  res.clearCookie('accessToken', baseOptions);
  res.clearCookie('refreshToken', baseOptions);
}

export async function authenticate(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    let token: string | undefined = req.cookies?.accessToken;
    const authHeader = req.headers.authorization;
    if (!token && authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7);
    }

    if (!token) {
      return next(new AppError(401, 'Authentication required', 'UNAUTHENTICATED'));
    }

    let payload: TokenPayload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      return next(new AppError(401, 'Invalid or expired session', 'TOKEN_EXPIRED'));
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      return next(new AppError(401, 'Account not found', 'USER_NOT_FOUND'));
    }
    if (user.status !== 'active') {
      return next(
        new AppError(403, `Account is ${user.status}. Access denied.`, 'ACCOUNT_INACTIVE')
      );
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRoles(...roles: UserRole[]) {
  return (req: AuthRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required'));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'You do not have permission to perform this action'));
    }
    next();
  };
}

export function requirePermission(permission: keyof AdminPermissions) {
  return (req: AuthRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required'));
    }
    if (req.user.role === 'master_admin') {
      return next();
    }
    if (req.user.role === 'admin') {
      const perms = getEffectivePermissions(req.user);
      if (perms[permission]) {
        return next();
      }
    }
    return next(
      new AppError(403, `Missing required admin permission: ${permission}`, 'FORBIDDEN_PERMISSION')
    );
  };
}

export function canUserCreateMeet(user: IUser): boolean {
  if (user.role === 'master_admin' || user.role === 'teacher') return true;
  if (user.role === 'admin') {
    return getEffectivePermissions(user).canCreateMeetLinks;
  }
  return false;
}

export function requireCanCreateMeet(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    return next(new AppError(401, 'Authentication required'));
  }
  if (!canUserCreateMeet(req.user)) {
    return next(
      new AppError(
        403,
        'Only authorized Admins and Teachers can create Google Meet links.',
        'MEET_FORBIDDEN'
      )
    );
  }
  next();
}
