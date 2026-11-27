# Space Rental Backend

Node.js + Express + TypeScript + MongoDB foundation for the space rental marketplace mobile app (Android / iOS).

This package is intentionally separate from the React Native app in `../apps`.

## Technology stack

- Node.js
- Express.js
- TypeScript
- MongoDB + Mongoose
- Zod (env validation)
- Helmet, CORS, Morgan, express-rate-limit

## Folder structure

```text
backend/
├── src/
│   ├── config/          # Environment + database
│   ├── modules/         # Future feature modules (prepared, empty)
│   │   ├── auth/
│   │   ├── users/
│   │   ├── properties/
│   │   ├── spaces/
│   │   ├── bookings/
│   │   ├── payments/
│   │   ├── reviews/
│   │   └── notifications/
│   ├── middleware/      # Error + 404 handlers
│   ├── routes/          # Versioned API route registration
│   ├── utils/           # Shared helpers
│   ├── types/           # Shared TypeScript types
│   ├── constants/       # App constants
│   ├── app.ts           # Express app configuration
│   └── server.ts        # Process bootstrap + graceful shutdown
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

## Prerequisites

- Node.js 18+
- npm 9+
- MongoDB running locally, or a reachable MongoDB Atlas URI

## Installation

```bash
cd backend
npm install
cp .env.example .env
```

Update `.env` with your secrets and MongoDB URI. Never commit `.env`.

## Environment configuration

| Variable | Description |
|----------|-------------|
| `NODE_ENV` | `development`, `test`, or `production` |
| `PORT` | HTTP port (default `5000`) |
| `API_PREFIX` | API base path (default `/api/v1`) |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_ACCESS_SECRET` | Access token secret (for future auth) |
| `JWT_REFRESH_SECRET` | Refresh token secret (for future auth) |
| `CORS_ORIGIN` | `*` or comma-separated origins |

Missing or invalid env values fail startup with a clear error.

## MongoDB setup

1. Install and start MongoDB locally, **or** create an Atlas cluster.
2. Set `MONGODB_URI` in `.env`.
3. The server connects before listening for requests.

Example local URI:

```text
mongodb://127.0.0.1:27017/space_rental
```

## Scripts

```bash
npm run dev         # Development server with hot reload
npm run typecheck   # TypeScript checks only
npm run build       # Compile to dist/
npm start           # Run compiled production server
```

## Health check

After the server starts:

```text
GET http://localhost:5000/api/v1/health
```

Expected shape:

```json
{
  "success": true,
  "message": "Space Rental API is running",
  "data": {
    "status": "healthy",
    "database": "connected"
  }
}
```

API root:

```text
GET http://localhost:5000/api/v1
```

## Future modules

| Module | Planned responsibilities |
|--------|--------------------------|
| `auth` | Register, login, OTP, tokens, password flows |
| `users` | Profiles, roles, settings |
| `properties` | Host properties, images, location, status |
| `spaces` | Bookable units, capacity, amenities, pricing, availability |
| `bookings` | Requests, confirmation, cancellation, history |
| `payments` | Payment initiation, verification, refunds |
| `reviews` | Ratings and feedback |
| `notifications` | Push / email / booking alerts |

Business endpoints and models are intentionally not implemented in this foundation phase.
# app-backend
