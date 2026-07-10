# China Import Ethiopia

Production-ready full-stack website for a China import business in Ethiopia.

The project uses plain HTML, CSS, and JavaScript on the frontend, with a Node.js and Express backend. PostgreSQL tables are created automatically from the backend on first run, and images are uploaded to Cloudinary.

## Features

- Public pages: Home, Products, Product Details, Categories, Cart, Contact
- Admin dashboard with JWT login
- Super Admin and Admin roles
- Super Admin management for creating, editing, deleting, and resetting admin passwords
- Full CRUD for categories, products, settings, social links, announcements, and carts
- Product variants for sizes, colors, models, SKUs, variant stock status, and variant price adjustments
- Cloudinary image uploads with secure URLs stored in PostgreSQL
- Cart submission with generated IDs like `CART-2026-AB73X`
- Automatic Neon PostgreSQL schema creation and first Super Admin seed
- Helmet, CORS, rate limiting, bcrypt password hashing, validation checks, and centralized error handling

## Requirements

- Node.js 18.18 or newer
- Neon PostgreSQL database URL
- Cloudinary account credentials

## Installation

```powershell
cd C:\china-import-ethiopia
npm install
Copy-Item .env.example .env
```

Fill in `.env`:

```env
DATABASE_URL=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
JWT_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://localhost:3000/api/marketplace/auth/google/callback
SELLER_SESSION_SECRET=
SELLER_FRONTEND_URL=http://localhost:3000/sell/dashboard.html
CHAPA_SECRET_KEY=
CHAPA_WEBHOOK_SECRET=
MARKETPLACE_PAYMENT_CALLBACK_URL=http://localhost:3000/api/marketplace/payments/webhooks/chapa
MARKETPLACE_PAYMENT_RETURN_URL=http://localhost:3000/sell/payment-success.html
MARKETPLACE_PAYMENT_CANCEL_URL=http://localhost:3000/sell/payment-failed.html
APP_BASE_URL=http://localhost:3000
```

`DATABASE_URL`, `JWT_SECRET`, and Cloudinary credentials are required for the existing store/admin features. The Google and seller session variables are required to enable marketplace seller login.

For seller Google Sign-In, create OAuth credentials in Google Cloud Console and add these redirect URIs:

- Local redirect URI: `http://localhost:3000/api/marketplace/auth/google/callback`
- Production redirect URI: `https://hubeshahub.onrender.com/api/marketplace/auth/google/callback`
- Local JavaScript origin: `http://localhost:3000`
- Production JavaScript origin: `https://hubeshahub.onrender.com`

Do not commit real Google credentials or session secrets.

## Marketplace Listing Fees and Chapa

Seller listing fees use Chapa redirect checkout. Use Chapa test credentials in `.env` during development and switch to live credentials only by changing environment variables.

Chapa endpoints used by the backend:

- Initialize transaction: `POST https://api.chapa.co/v1/transaction/initialize`
- Verify transaction: `GET https://api.chapa.co/v1/transaction/verify/:tx_ref`
- Webhook receiver: `/api/marketplace/payments/webhooks/chapa`

The frontend never receives Chapa secrets and cannot publish listings. Listings are published only after backend verification confirms a successful ETB payment for the trusted internal amount, seller, listing, and fee plan.

For Render production on `https://hubeshahub.onrender.com`, configure:

```env
CHAPA_SECRET_KEY=<Chapa Test Secret Key or Live Secret Key>
CHAPA_WEBHOOK_SECRET=<Chapa webhook/encryption secret used for webhook signature verification>
MARKETPLACE_PAYMENT_CALLBACK_URL=https://hubeshahub.onrender.com/api/marketplace/payments/webhooks/chapa
MARKETPLACE_PAYMENT_RETURN_URL=https://hubeshahub.onrender.com/sell/payment-success.html
MARKETPLACE_PAYMENT_CANCEL_URL=https://hubeshahub.onrender.com/sell/payment-failed.html
APP_BASE_URL=https://hubeshahub.onrender.com
```

The Chapa public key is not used by this backend redirect checkout flow and must not be placed in frontend code unless a future client-side payment flow is added.

Run listing expiry manually or from a Render Cron Job:

```powershell
npm run marketplace:expire-listings
```

Recommended cron schedule: hourly or daily, depending on business preference. The command is idempotent.

## Running Locally

```powershell
npm start
```

Open:

- Public site: `http://localhost:3000`
- Admin login: `http://localhost:3000/admin/login.html`

Verify the public API routes:

```powershell
npm run test:public-api
```

To test a deployed Render service:

```powershell
$env:TEST_API_BASE_URL="https://china-import-ethiopia.onrender.com"
npm run test:public-api
```

On first database run, the backend automatically creates all tables and seeds:

- Username: `superadmin`
- Password: `ChangeMe123!`

Change this password from the Admins page after logging in.

If the default development login ever stops working, reset or create it safely:

```powershell
npm run reset-superadmin
```

This command connects to the configured database, creates missing tables if needed, and resets `superadmin` to `ChangeMe123!`.

## Database

No manual SQL is required. The backend creates first-party tables automatically and runs recorded migrations from `backend/migrations` on startup.

- `admins`
- `categories`
- `products`
- `product_images`
- `product_variants`
- `carts`
- `cart_items`
- `site_settings`
- `homepage_sections`
- `contact_information` is represented through editable `site_settings`
- `social_links`
- `announcements`

Relationships and constraints are created programmatically in `backend/models/schema.js`.

Marketplace seller authentication uses Google OAuth on the website only. Seller sessions are stored in PostgreSQL in `seller_sessions` using a separate httpOnly cookie named `habesha_marketplace_seller.sid`; admin JWT login remains separate.

## Product Variants

Products can have variants without creating separate product records. Use the Admin Products page and fill `Variants JSON` with entries like:

```json
[
  {
    "name": "Size 42 / Black",
    "sku": "SHOE-42-BLK",
    "size": "42",
    "color": "Black",
    "model": "",
    "price_adjustment": 0,
    "stock_status": "in_stock",
    "display_order": 1,
    "is_active": true
  }
]
```

When a product has active variants, customers must choose one before adding it to the cart. Cart items store both the variant ID and a readable variant label for fulfillment.

## Image Workflow

1. Admin selects an image in the dashboard.
2. Express receives the file in memory through Multer.
3. The backend uploads it to Cloudinary.
4. Cloudinary returns a `secure_url`.
5. The URL is stored in PostgreSQL.
6. The public site renders the image from Cloudinary.

Images are never stored locally.

## Folder Structure

```text
frontend/
  index.html
  products.html
  product.html
  categories.html
  cart.html
  contact.html
  css/
  js/
  admin/
backend/
  server.js
  config/
  middleware/
  controllers/
  routes/
  models/
  uploads/
.env.example
README.md
```

## Deployment

Deploy to any Node.js host that supports persistent environment variables, such as Render, Railway, Fly.io, or a VPS.

1. Set the five required environment variables.
2. Install dependencies with `npm install`.
3. Start with `npm start`.

The database initialization runs automatically during server startup.
