# SkillPass
Vedio Link "https://drive.google.com/file/d/1b_zBRQIawalVwHPGeOaETN8RTnQ1IhZZ/view?usp=drivesdk"
SkillPass is a certificate issuance and verification platform for the Navodaya Skills Mission. The platform is being built in small, testable increments.

## Implemented: course rules and batch qualification

- Create courses and configure a first set of attendance, marks, and optional practical-mark thresholds.
- Create each course with its initial qualifying rules. Those rules are retained with every batch that uses them; creating additional rule versions is not supported.
- Upload CSV files for a training centre. Every row must pass validation before a batch is created. Duplicate candidate name and mobile-number pairs within the same CSV are rejected, with name matching case- and whitespace-insensitively and phone numbers normalized to digits. Qualification failures are reported per candidate; invalid CSVs create neither a batch nor a stored file.
- Accepted files are stored privately in `backend/storage/uploads` under a server-generated name. They are not served by the frontend or API. Docker Compose mounts the same folder into the backend container.
- Download the CSV header template from the workflow. Required columns are `fullName`, `phone`, `attendance`, and `marks`; `practicalMark` is optional unless the course rule requires it. CSV only is supported in this slice.
- No attendance or marks thresholds are assumed as programme policy; an authorized programme administrator must enter the approved values.
- Submit draft batches into district review, then record district and state decisions. An individually rejected candidate is returned to the Training Centre with the officer's reason. The centre can correct and resubmit that candidate, who then returns to District review and proceeds to State review. Other candidates and the batch's approval status are unchanged.
- State approval issues certificates for qualified candidates with no unresolved rejection and no pending correction review.
- Candidates can find issued certificates using their recorded mobile number. Certificates display a QR code that opens the public verification page in a phone's camera or QR reader.

The development workflow uses fixed demo credentials for State Officer, District Officer, and Training Centre accounts. The API issues server-validated in-memory bearer sessions, and each role has separate routes. Sessions are lost when the backend restarts and expire after eight hours. These accounts and sessions are for local demonstration only; use a production identity provider before deployment.

## Local setup

Prerequisites: Docker Desktop with Docker Compose, and a modern browser.

1. Copy `.env.example` to `.env` if you need to change local ports or credentials. The example values are for local development only.
2. From the repository root, run:

   ```sh
   docker compose up --build
   ```

3. Open the Vite app at <http://localhost:5173>. The API liveness check is at <http://localhost:3000/health> and dependency readiness is at <http://localhost:3000/ready>.
4. Stop the stack with `Ctrl+C`, or run `docker compose down`. Add `-v` only when you intentionally want to delete local database and broker data.

The first startup applies the checked-in Prisma migration. PostgreSQL, Redis and RabbitMQ data are stored in named Docker volumes. RabbitMQ's local management console is at <http://localhost:15672> (`guest` / `guest`).

### Run the apps directly on your computer

The backend npm scripts load the root `.env` file automatically. It uses localhost-only PostgreSQL and Redis ports (5433 and 6380) so they do not conflict with default local services. Copy `.env.example` to `.env` on a fresh checkout before running the apps directly.

1. Start the supporting containers only: `docker compose up -d postgres redis rabbitmq`.
2. In one terminal, run `cd backend`, `npm run db:migrate`, then `npm run dev`.
3. In another terminal, run `cd frontend` then `npm run dev`.

The frontend is at <http://localhost:5173> and the API is at <http://localhost:3000>. Keep the supporting containers running while testing the apps directly.

## Architecture and current boundaries

```text
Browser (React/Vite)
        | HTTP
        v
Platform API (Express/TypeScript) ---- PostgreSQL
        |                                  |
        +---- Redis (cache/rate limits)    +-- transactional outbox (planned consumers)
        +---- RabbitMQ (events; planned consumers)
```

The API owns the course, rule-version, batch, candidate, candidate-rejection, approval, and certificate records. Final State approval and certificate issuance happen in one database transaction. Candidate correction records are independently reviewed by District and State Officers. RabbitMQ is provisioned for asynchronous work and Redis for bounded, disposable state; neither is treated as the source of truth. Certificate delivery and message consumers are later increments. Message consumers must be idempotent and event publication must use a transactional outbox before workflows depend on delivery.

The Prisma model includes immutable rule versions, batches, candidates, individual candidate rejections, approvals, certificates, audit events, and outbox events. The public mobile-number lookup is intentionally a demo convenience, not identity verification; production should add OTP or an equivalent verification step. Role identity is also demo-only.

### Current workflow API

- `GET /api/v1/courses` — list courses with the latest rule version.
- `POST /api/v1/auth/login` — exchange one of the local demo accounts for a bearer session.
- `GET /api/v1/auth/me` — return the current demo user.
- `POST /api/v1/auth/logout` — revoke the current demo session.
- `POST /api/v1/courses` — create a course and its initial rule version (`STATE_OFFICER` bearer session).
- `GET /api/v1/courses/:courseId/rules` — read the course's existing immutable rule history.
- `POST /api/v1/batches/import` — multipart upload using `courseId`, `centerId`, and a `file` CSV field (`TRAINING_CENTRE`).
- `GET /api/v1/batches` — list batches and their review status.
- `GET /api/v1/batches/:batchId` — read candidate qualification details and approval history.
- `POST /api/v1/batches/:batchId/submit` — submit a draft to district review (`TRAINING_CENTRE`).
- `POST /api/v1/batches/:batchId/decisions` — record the pending district or state batch decision; send `stage` (`DISTRICT` or `STATE`), `decision` (`APPROVE`, `REJECT`, or `REQUEST_CHANGES`), and a reason for rejection/change requests. The authenticated account is recorded as the actor.
- `POST /api/v1/batches/:batchId/candidates/:candidateId/rejection` — reject one candidate during the active district or state review stage with `stage` and a required `reason`. This does not reject the whole batch.
- `GET /api/v1/batches/corrections` — list individually rejected candidates for the Training Centre.
- `POST /api/v1/batches/:batchId/candidates/:candidateId/correction` — update the candidate's name, phone, attendance, marks, and optional practical mark, then resubmit to District review.
- `POST /api/v1/batches/:batchId/candidates/:candidateId/correction-approval` — approve a corrected candidate at the District or State stage; the current stage must match the candidate's correction status.
- `GET /api/v1/certificates/lookup?phone=...` — public candidate lookup by recorded phone number; returns only certificate details.
- `GET /api/v1/certificates/:certificateNo` — public certificate verification endpoint used by certificate QR codes.

CSV uploads are limited to 10 MB. The uploaded file is saved only after the CSV and every candidate row validate; qualification results may include candidates who do not meet the course thresholds.

The batch approval state flow is `DRAFT` → `DISTRICT_REVIEW` → `STATE_REVIEW` → `APPROVED`. A batch rejection moves to `REJECTED`; a batch change request moves to `NEEDS_CHANGES`. Individual candidate corrections have a separate path: `REJECTED` → Training Centre correction → `DISTRICT_REVIEW` → `STATE_REVIEW` → `APPROVED`. Every rejection and correction submission remains auditable. Whole-batch correction and resubmission after a batch-level change request are not included.

In the demo, the State Officer can create courses with initial qualifying rules and review State-stage approvals; the Training Centre can read the shared catalogue, select a course, and upload candidate results. Additional rule versions cannot be created. Existing centre IDs from previous batches are suggested; for a centre's first upload, enter its centre ID. Training Centres can submit drafts, and District Officers decide district-stage reviews. Role-specific screens and API authorization use the demo session but are not production identity management.

## Frontend structure and styling

The frontend uses Tailwind CSS utility classes only; `src/index.css` contains the Tailwind entry import. Workflow pages are grouped under `frontend/src/features/`, and API requests and response types live in `frontend/src/api.ts`. Backend domain routes, validation, and transition logic are grouped under `backend/src/modules/`.

## Development and checks

```sh
docker compose up --build
docker compose exec backend npm test
docker compose exec backend npm run build
docker compose exec frontend npm run build
```

The Dockerfiles also build each app independently. The compose setup uses Vite/`tsx` watch mode for local development.
