import type { Context } from 'hono';
import { tokenIdOf } from '../auth/access';
import { requireScope } from '../auth/scope';
import { forUser, type ServiceContext, type UserContext } from '../services/context';
import type { AppEnv } from './env';

export function userContext(ctx: ServiceContext, context: Context<AppEnv>): UserContext {
  const access = context.get('access');

  return forUser(ctx, requireScope(access), tokenIdOf(access));
}
