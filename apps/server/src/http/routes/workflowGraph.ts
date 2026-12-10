import { workflowInput } from '@tracker/shared';
import { Hono } from 'hono';
import type { ServiceContext } from '../../services/context';
import { getWorkflow, saveWorkflow } from '../../services/workflowGraph';
import type { AppEnv } from '../env';
import { personEditsWorkflow } from '../personOnly';
import { userContext } from '../userContext';
import { jsonBody } from '../validation';

export const workflowGraphRoutes = (ctx: ServiceContext) =>
  new Hono<AppEnv>()
    .get('/projects/:key/workflow', async (context) =>
      context.json(await getWorkflow(userContext(ctx, context), context.req.param('key'))),
    )
    .put('/projects/:key/workflow', personEditsWorkflow, jsonBody(workflowInput), async (context) =>
      context.json(
        await saveWorkflow(
          userContext(ctx, context),
          context.req.param('key'),
          context.req.valid('json'),
        ),
      ),
    );
