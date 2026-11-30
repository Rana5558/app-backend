import { Router } from 'express';
import { APP_NAME } from '../constants/index.js';
import { sendSuccess } from '../utils/apiResponse.js';
import healthRouter from './health.routes.js';
import authRouter from '../modules/auth/auth.routes.js';
import spaceRouter from '../modules/spaces/space.routes.js';
import bookingRouter from '../modules/bookings/booking.routes.js';
import userRouter from '../modules/users/user.routes.js';

const apiRouter = Router();

apiRouter.get('/', (_req, res) => {
  sendSuccess(
    res,
    {
      name: APP_NAME,
      version: 'v1',
    },
    'Welcome to the Space Rental API',
  );
});

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/spaces', spaceRouter);
apiRouter.use('/bookings', bookingRouter);

export default apiRouter;
