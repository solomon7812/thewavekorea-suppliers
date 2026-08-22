import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env.js';
import { healthRouter } from './routes/health.js';
import { ocrRouter } from './routes/ocr.js';
import { submitRouter } from './routes/submit.js';
import { bookingRouter } from './routes/booking.js';
import { adminRouter } from './routes/admin.js';
import { globalLimiter, ocrLimiter, submitLimiter, bookingLimiter, adminLimiter } from './middleware/rateLimiters.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-site' },
  }),
);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || env.allowedOrigins.includes(origin)) return cb(null, true);
      cb(new Error('허용되지 않은 Origin 입니다.'));
    },
    credentials: false,
  }),
);

app.use(express.json({ limit: '256kb' }));
app.use(globalLimiter);

app.use(healthRouter);
app.use(bookingLimiter, bookingRouter);
app.use(ocrLimiter, ocrRouter);
app.use(submitLimiter, submitRouter);
app.use(adminLimiter, adminRouter);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(env.port, () => {
  console.log(`passport-ocr-backend listening on :${env.port} (${env.nodeEnv})`);
});
