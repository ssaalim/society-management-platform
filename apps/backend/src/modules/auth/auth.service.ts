import { Injectable, ForbiddenException, UnauthorizedException, BadRequestException, ConflictException, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { DRIZZLE_PROVIDER, DrizzleDB } from '@core/database/database.module';
import { users, userSocieties, societies, roles, subscriptions, rolePermissions, permissions } from '../../../database/schema';
import { eq, and } from 'drizzle-orm';
import { UserService } from '../user/user.service';
import { jwtSecret } from '@core/auth/jwt-secret';

@Injectable()
export class AuthService {
  constructor(
    @Inject(DRIZZLE_PROVIDER) private readonly db: DrizzleDB,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly userService: UserService,
  ) {}

  /**
   * Verifies email + password and returns the user row. Shared by society sign-in and platform sign-in.
   */
  private async verifyCredentials(dto: { email: string; password?: string }) {
    if (!dto.email) {
      throw new BadRequestException('Email is required.');
    }
    const email = dto.email.trim().toLowerCase();
    const inputPassword = dto.password || '';

    const userRecord = await this.db.query.users.findFirst({
      where: eq(users.email, email),
    });
    if (!userRecord) {
      throw new UnauthorizedException('Invalid email or password.');
    }
    if (!userRecord.isActive) {
      throw new UnauthorizedException('This account has been deactivated. Please contact support.');
    }

    let isPasswordValid = false;
    if (userRecord.password && (userRecord.password.startsWith('$2a$') || userRecord.password.startsWith('$2b$'))) {
      isPasswordValid = await bcrypt.compare(inputPassword, userRecord.password);
    } else if (userRecord.password) {
      // Legacy plain-text password (initial demo seed): must match exactly, then it is upgraded to bcrypt.
      isPasswordValid = inputPassword.length > 0 && userRecord.password === inputPassword;
    }
    // Accounts without a password cannot sign in until one is set.

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!userRecord.password || !userRecord.password.startsWith('$2')) {
      const hashed = await bcrypt.hash(inputPassword, 10);
      await this.db.update(users).set({ password: hashed }).where(eq(users.id, userRecord.id));
    }

    return userRecord;
  }

  /**
   * Society sign-in: returns a society-scoped JWT and the user's memberships. The token carries no society or role;
   * every request names its society (x-tenant-id) and the server checks membership in that society each time.
   */
  async login(dto: { email: string; password?: string }) {
    const userRecord = await this.verifyCredentials(dto);
    return this.sessionFor(userRecord);
  }

  /** A signed-in society session for this user: token plus memberships (used by login and invite activation). */
  async sessionFor(userRecord: typeof users.$inferSelect, opts: { expiresInSeconds?: number; kind?: 'guard' } = {}) {
    const profile = await this.userService.getUserMemberships(userRecord.id);

    const token = this.generateToken(
      {
        id: userRecord.id,
        email: userRecord.email,
        name: userRecord.name || userRecord.email.split('@')[0],
        scope: 'society',
        kind: opts.kind,
      },
      opts.expiresInSeconds,
    );

    return {
      token,
      user: profile.user,
      memberships: profile.memberships,
      isPlatformAdmin: userRecord.isPlatformAdmin,
    };
  }

  /**
   * Platform console sign-in (/platform). Only users flagged as platform admins get a platform-scoped token, which
   * the SuperAdminGuard requires and the TenantGuard refuses, so platform and society sessions never mix.
   */
  async platformLogin(dto: { email: string; password?: string }) {
    const userRecord = await this.verifyCredentials(dto);
    if (!userRecord.isPlatformAdmin) {
      throw new UnauthorizedException('This account is not a platform administrator.');
    }
    const token = this.generateToken({
      id: userRecord.id,
      email: userRecord.email,
      name: userRecord.name || userRecord.email.split('@')[0],
      scope: 'platform',
    });
    return {
      token,
      admin: { id: userRecord.id, email: userRecord.email, name: userRecord.name },
    };
  }

  /**
   * Renews a society session so the apps stay signed in until the user signs out. Guard sessions from a gate device
   * are not renewable: they end with the shift by design. Deactivated accounts and accounts no longer in any society
   * are refused, so the office can still cut someone off.
   */
  async refresh(user: { id: string; kind?: string; scope?: string }) {
    if (user.scope === 'platform') throw new ForbiddenException('Platform sessions cannot be renewed.');
    if (user.kind === 'guard') throw new ForbiddenException('Guard sessions end with the shift. Sign in again with your PIN.');
    const userRecord = await this.db.query.users.findFirst({ where: eq(users.id, user.id) });
    if (!userRecord || !userRecord.isActive) throw new UnauthorizedException('This account has been deactivated. Please contact your society office.');
    const session = await this.sessionFor(userRecord);
    if (!session.memberships.some((m: any) => !m.isExpired)) throw new UnauthorizedException('Your account is no longer linked to a society.');
    return session;
  }

  // No open sign-up: accounts are created by the society office and activated with an invite code (InviteService).


  /**
   * Signs a JWT payload using server's JWT_SECRET.
   */
  private generateToken(payload: { id: string; email: string; name: string; scope: 'society' | 'platform'; kind?: 'guard' }, expiresInSeconds?: number) {
    return this.jwtService.sign(
      {
        sub: payload.id,
        id: payload.id,
        email: payload.email,
        name: payload.name,
        scope: payload.scope,
        ...(payload.kind ? { kind: payload.kind } : {}),
      },
      {
        secret: jwtSecret(this.configService),
        // Society sessions last a year and the apps renew them (POST /auth/refresh), so people stay signed in until they sign out.
        expiresIn: expiresInSeconds ?? (payload.scope === 'platform' ? '12h' : '365d'),
      },
    );
  }
}
