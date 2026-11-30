import mongoose from 'mongoose';
import { env } from './env.js';

let isConnected = false;

export async function connectDatabase(): Promise<typeof mongoose> {
  if (isConnected) {
    return mongoose;
  }

  mongoose.set('strictQuery', true);

  mongoose.connection.on('connected', () => {
    console.log('[database] MongoDB connected');
  });

  mongoose.connection.on('error', (error: Error) => {
    console.error('[database] MongoDB connection error:', error.message);
  });

  mongoose.connection.on('disconnected', () => {
    isConnected = false;
    console.warn('[database] MongoDB disconnected');
  });

  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10_000,
  });
  isConnected = true;

  return mongoose;
}

export async function disconnectDatabase(): Promise<void> {
  if (!isConnected) {
    return;
  }

  await mongoose.disconnect();
  isConnected = false;
}

export function getDatabaseConnectionState(): number {
  return mongoose.connection.readyState;
}
