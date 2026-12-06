# SteerNest

**Find, compare & book driving instructors.** A 3D, ultra-modern marketplace where learner drivers browse instructor profiles, check live timetables, compare prices and test-centre fees, and book lessons online.

## Features

- **3D hero** (Three.js): a learner car with an L-plate and roof sign driving on an endless glowing road, floating instructor pins, a traffic light and mouse/scroll camera motion
- **Instructor search**: postcode, automatic/manual, gender, max price, language and sorting
- **Full instructor profiles**: bio, DVSA grade (ADI/PDI), pass rate, badges, car, areas covered, reviews
- **Live timetable**: rolling 4 weeks of bookable slots; booked slots are blocked for everyone
- **Packages with automatic discounts**: 1h, 2h, 10h (save 6%), 20h (save 10%), from £35/hour
- **Test centres & fees**: DVSA fees (£62 weekday / £75 evenings and weekends, £23 theory) plus each instructor's test package price per test centre
- **Checkout → confirmation → My lessons**: cancel 24h+ ahead, add the lesson to your calendar (.ics)
- **For instructors**: application form to join the platform
- **Live chat with AI auto-reply**: answers questions about prices, postcodes, test fees, booking and cancellations instantly; hands over to a real person when needed. Call and WhatsApp buttons included.
- **Admin dashboard** (`/#/admin`): see bookings, instructor applications and live chats, and reply to customers
- **Postgres database** (Neon) for bookings, applications and chats — falls back to a JSON file if no database is set

> All instructors except Mohammed Ali are **demo placeholder profiles** (made-up names). Edit them in `js/data.js`.
- Responsive, keyboard accessible, respects reduced-motion settings

## Tech

| Part | Stack |
|---|---|
| Frontend | HTML, CSS, vanilla JS (ES modules, hash router) |
| 3D | Three.js r170 (CDN) |
| Backend | Node.js 18+ with **zero dependencies** (`node:http`), JSON API |
| Database | Postgres on Neon via its HTTPS SQL API (`DATABASE_URL`), JSON-file fallback |
| AI chat | Claude via the Anthropic API when `ANTHROPIC_API_KEY` is set; built-in knowledge-base assistant otherwise |

### Environment variables

| Name | What it does |
|---|---|
| `DATABASE_URL` | Neon Postgres connection string (tables: bookings, applications, conversations, messages) |
| `ADMIN_KEY` | password for the admin dashboard |
| `ANTHROPIC_API_KEY` | optional — turns on Claude-powered chat replies |
| `TZ` | `Europe/London` |

### API

| Method | Path | |
|---|---|---|
| GET | `/api/health` | health check |
| GET | `/api/instructors` / `/api/instructors/:id` | instructor data (+ booked slots) |
| GET | `/api/instructors/:id/taken` | booked slots |
| GET | `/api/test-centres`, `/api/packages` | reference data |
| GET | `/api/bookings?email=` | a learner's bookings |
| POST | `/api/bookings` | create a booking (price calculated on the server, double-booking blocked) |
| POST | `/api/bookings/:id/cancel` | cancel (24h rule) |
| POST | `/api/applications` | instructor application |
| POST | `/api/chat` | send a chat message, get the assistant's reply |
| GET | `/api/chat/:id?after=` | new messages (team replies) |
| POST | `/api/chat/human` | ask for a person |
| GET | `/api/admin` (header `x-admin-key`) | bookings, applications, chats |
| POST | `/api/admin/chats/:id/reply` | reply to a customer as the team |

## Run locally

```bash
node server.js        # http://localhost:3000
```

## Deploy on Render

`render.yaml` is included: **New → Blueprint → pick this repo**, or create a Web Service with start command `node server.js`.

> Set `DATABASE_URL` so data is kept permanently — without it, the JSON-file fallback is wiped whenever Render restarts the free service.

## Next steps

- Real payments with Stripe Checkout
- Replace the demo instructor profiles with real instructors
- Learner/instructor accounts and an instructor dashboard to edit availability
- Email/SMS confirmations
