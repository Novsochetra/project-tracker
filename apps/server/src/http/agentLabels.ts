import { AGENT_LABEL_FIELDS_REFUSED, personOnlyLabelFields } from '@tracker/shared';
import { createMiddleware } from 'hono/factory';
import { forbidden } from '../errors';
import type { AppEnv } from './env';

// A label's color, template and instructions are the person's: the instructions go into every
// ticket an agent reads with it. Checked before the body is validated, so nothing changes. A body
// that isn't JSON goes on to the validator, which refuses it.
export const agentNamesLabels = createMiddleware<AppEnv>(async (context, next) => {
  if (context.get('actor').kind !== 'human') {
    const body: unknown = await context.req.json().catch(() => null);
    if (personOnlyLabelFields(body).length > 0) throw forbidden(AGENT_LABEL_FIELDS_REFUSED);
  }

  await next();
});
