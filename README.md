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
```

Those are the only required environment variables.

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

No manual SQL is required. The backend creates these tables automatically:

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
