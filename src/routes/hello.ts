import { Router } from 'express';
import { z } from 'zod';
import { createExampleClient } from '../clients/exampleClient.js';
import { greet } from '../services/helloService.js';
import { HttpError } from '../types/http.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const QuerySchema = z.object({
  name: z.string().max(64).optional(),
});

export const helloRouter: Router = Router();

helloRouter.get(
  '/hello',
  asyncHandler(async (req, res) => {
    const parsed = QuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new HttpError(400, 'Invalid query parameters');
    }

    const exampleClient = createExampleClient({ logger: req.logger });
    const result = await greet({ exampleClient }, parsed.data.name ?? '');

    res.json(result);
  }),
);
