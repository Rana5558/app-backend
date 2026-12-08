import { Router } from 'express';
import { APP_NAME } from '../constants/index.js';
import { sendSuccess } from '../utils/apiResponse.js';
import healthRouter from './health.routes.js';
import authRouter from '../modules/auth/auth.routes.js';
import spaceRouter from '../modules/spaces/space.routes.js';
import propertyRouter from '../modules/properties/property.routes.js';
import bookingRouter from '../modules/bookings/booking.routes.js';
import paymentRouter from '../modules/payments/payment.routes.js';
import messageRouter from '../modules/messages/message.routes.js';
import notificationRouter from '../modules/notifications/notification.routes.js';
import userRouter from '../modules/users/user.routes.js';
import reviewRouter from '../modules/reviews/review.routes.js';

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
apiRouter.use('/properties', propertyRouter);
apiRouter.use('/bookings', bookingRouter);
apiRouter.use('/payments', paymentRouter);
apiRouter.use('/messages', messageRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/reviews', reviewRouter);

export default apiRouter;
