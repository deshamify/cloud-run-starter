import { Router } from 'express';
import { healthRouter } from './health.js';
import { helloRouter } from './hello.js';

export const apiRouter: Router = Router();
apiRouter.use(helloRouter);

export const rootRouter: Router = Router();
rootRouter.use(healthRouter);
rootRouter.use('/api', apiRouter);
