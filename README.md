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
- Responsive, keyboard accessible, respects reduced-motion settings

## Tech

| Part | Stack |
|---|---|
| Frontend | HTML, CSS, vanilla JS (ES modules, hash router) |
| 3D | Three.js r170 (CDN) |
| Backend | Node.js 18+ with **zero dependencies** (`node:http`), JSON API, JSON file storage |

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
| GET | `/api/admin?key=ADMIN_KEY` | all bookings and applications |

## Run locally

```bash
node server.js        # http://localhost:3000
```

## Deploy on Render

`render.yaml` is included: **New → Blueprint → pick this repo**, or create a Web Service with start command `node server.js`.

> Render's free plan resets the disk on each restart or deploy, so bookings saved in `data/db.json` are temporary. For permanent storage, attach a Render Disk and set `DATA_DIR`, or move storage to Postgres.

## Next steps

- Real payments with Stripe Checkout
- Learner/instructor accounts and an instructor dashboard to edit availability
- Email/SMS confirmations
