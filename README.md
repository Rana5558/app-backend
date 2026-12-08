# Space Rental Backend

Express + TypeScript + MongoDB API for the space rental marketplace.

## Setup

```bash
cd backend
npm install
cp .env.example .env
```

Set `MONGODB_URI` to your Atlas (or local) connection string.

> If your password has special characters (`@`, `#`, `/`, etc.), URL-encode them.
> In Atlas Network Access, allow your current IP (or `0.0.0.0/0` for temporary dev).

## Run

```bash
npm run dev
# or
npm run build && npm start
```

Health: `GET http://localhost:5000/api/v1/health`

## Seeded demo accounts

On first empty database start, the API seeds:

| Role   | Email               | Password    |
|--------|---------------------|-------------|
| Booker | alex@example.com    | password123 |
| Host   | jordan@example.com  | password123 |

## Main endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/v1/auth/register` | no | Register |
| POST | `/api/v1/auth/login` | no | Login |
| GET | `/api/v1/auth/me` | yes | Current user |
| GET | `/api/v1/spaces` | no | Search/list published spaces (`lat`,`lng`,`radiusKm` for nearby) |
| GET | `/api/v1/spaces/mine` | host | Host listings |
| POST | `/api/v1/spaces` | host | Create listing |
| PUT | `/api/v1/spaces/:id` | host | Update listing |
| GET | `/api/v1/bookings/mine` | yes | My bookings |
| POST | `/api/v1/bookings` | booker | Create unpaid booking (legacy) |
| PATCH | `/api/v1/bookings/:id/status` | yes | Accept/reject/cancel |
| GET | `/api/v1/payments/config` | yes | Razorpay key + mock flag |
| POST | `/api/v1/payments/razorpay/order` | booker | Create Razorpay/mock order |
| POST | `/api/v1/payments/razorpay/verify` | booker | Verify payment + create paid booking |
| POST | `/api/v1/payments/razorpay/mock-complete` | booker | Mock success credentials (mock mode) |
| GET | `/api/v1/messages/conversations` | yes | Inbox |
| POST | `/api/v1/messages/conversations` | yes | Open booking chat |
| GET/POST | `/api/v1/messages/conversations/:id/messages` | yes | Thread |
| GET | `/api/v1/notifications` | yes | In-app notification inbox |
| POST | `/api/v1/notifications/push-token` | yes | Register Expo push token |
| PATCH | `/api/v1/notifications/prefs` | yes | Message/booking alert toggles |
| GET/POST | `/api/v1/users/me/favorites...` | yes | Favorites |

### Razorpay

Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (Dashboard → Test Mode).  
If keys are empty or `RAZORPAY_MOCK=true`, checkout uses a local dummy payment path.

## Scripts

```bash
npm run dev
npm run typecheck
npm run build
npm start
```
