import { Injectable, UnauthorizedException, Inject } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import {
  AuthenticatedUser,
  IDENTITY_REPOSITORY,
  IIdentityRepository,
} from '../interfaces/identity.interfaces';

export interface JwtAccessPayload {
  sub: string;
  sid: string;
  roles: string[];
  sv?: number;
  type: 'access';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @Inject(IDENTITY_REPOSITORY) private readonly identityRepo: IIdentityRepository,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_ACCESS_SECRET', 'dev-access-secret-change-me'),
    });
  }

  async validate(payload: JwtAccessPayload): Promise<AuthenticatedUser> {
    if (payload.type !== 'access' || !payload.sub || !payload.sid) {
      throw new UnauthorizedException('Invalid access token');
    }

    // Session and user are read together, in one round trip: this runs on every authenticated request.
    // Nothing is cached, so a revoked session or a disabled account is refused on the very next request.
    const { session, user } = await this.identityRepo.findAuthContext(payload.sid, payload.sub);
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Session is revoked or expired');
    }

    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new UnauthorizedException('Account is inactive or unavailable');
    }

    if (payload.sv !== undefined && payload.sv !== user.securityVersion) {
      throw new UnauthorizedException('Token invalidated by security event');
    }

    return {
      userId: user.id,
      sessionId: session.id,
      roles: user.roles,
      email: user.email,
      mobileNumber: user.mobileNumber,
    };
  }
}
