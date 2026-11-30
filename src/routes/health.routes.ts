import { Router } from 'express';
import { APP_NAME } from '../constants/index.js';
import { getDatabaseConnectionState } from '../config/database.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';

const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const dbState = getDatabaseConnectionState();
    const isDbConnected = dbState === 1;

    return sendSuccess(
      res,
      {
        status: isDbConnected ? 'healthy' : 'degraded',
        database: isDbConnected ? 'connected' : 'disconnected',
      },
      `${APP_NAME} is running`,
    );
  }),
);

export default healthRouter;
